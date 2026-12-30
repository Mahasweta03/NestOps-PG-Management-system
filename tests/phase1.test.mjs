// Run through tests/run-integration.mjs, which provides the app and database.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import bcrypt from "bcryptjs";
import { inviteToken, resetToken, standInEnv, startMail } from "./stand-ins.mjs";

const { TEST_BASE_URL, TEST_DATABASE, TEST_SQL_SERVER } = process.env;
assert.match(TEST_DATABASE ?? "", /^nestops_test_\d+$/, "Run this with: npm run test:integration");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const tenantIds = [];
let counter = 0;
/** A file that starts like a real PNG. */
const png = text => new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), text], "pan.png", { type: "image/png" });

function sql(statement) {
  const result = spawnSync("sqlcmd", ["-S", TEST_SQL_SERVER, "-d", TEST_DATABASE, "-E", "-b", "-I", "-h", "-1", "-W", "-Q", `SET NOCOUNT ON; ${statement}`], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout.trim();
}

async function call(method, url, token, body) {
  const form = body instanceof FormData;
  const res = await fetch(TEST_BASE_URL + url, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(!form && { "Content-Type": "application/json" }) },
    body: form ? body : body && JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}

async function ok(...args) {
  const res = await call(...args);
  assert.equal(res.success, true, `${args[0]} ${args[1]}: ${res.status} ${res.error}`);
  return res.data;
}

/** Adds an account to the database: people join through emailed invites, which have their own tests. */
async function register(role, { email, password = "test-password", name } = {}) {
  const n = ++counter;
  const [userId, tenantId] = [randomUUID(), randomUUID()];
  email ??= `${role}${n}-${process.pid}@example.test`;
  const profile = role === "tenant" ? ["tenants (id, ", `'${tenantId}', `] : [`${role === "owner" ? "owners" : "staff"} (`, ""];
  sql(`INSERT INTO users (id, email, password_hash, role) VALUES ('${userId}', '${email}', '${bcrypt.hashSync(password, 4)}', '${role}');
    INSERT INTO ${profile[0]}user_id, name, phone) VALUES (${profile[1]}'${userId}', '${name ?? `${role} ${n}`}', '9000000000')`);
  if (role === "tenant") tenantIds.push(tenantId);
  const { token } = await ok("POST", "/api/auth/login", null, { email, password });
  return { token, userId, email, ...(role === "tenant" && { tenantId }) };
}

async function createProperty(owner) {
  return ok("POST", "/api/properties", owner.token, { name: "Test PG", address: "1 Road", city: "Pune", state: "MH", pincode: "411001", description: "Keep me" });
}

async function createRoom(owner, propertyId, capacity = 3) {
  const room = await ok("POST", "/api/rooms", owner.token, { propertyId, roomNumber: `R${++counter}`, capacity, monthlyRent: 9000 });
  const rooms = await ok("GET", `/api/rooms?propertyId=${propertyId}`, owner.token);
  return { id: room.id, beds: rooms.find(r => r.id === room.id).beds.sort((a, b) => a.bedNumber - b.bedNumber).map(b => b.id) };
}

const bedStatus = id => sql(`SELECT status FROM beds WHERE id = '${id}'`);
const tenantBed = id => sql(`SELECT ISNULL(bed_id, 'NULL') FROM tenants WHERE id = '${id}'`);
const allocate = (as, tenantId, body) => call("PUT", `/api/tenants/${tenantId}`, as.token, body);

const email = user => sql(`SELECT email FROM users WHERE id = '${user.userId}'`);
const addStaff = (as, member, propertyId) => ok("POST", "/api/staff", as.token, { email: email(member), propertyId });

let owner, otherOwner, staff, property, room;

before(async () => {
  // A new system lets exactly one person become the owner, even when two try at once.
  if (sql("SELECT COUNT(*) FROM users WHERE role = 'owner'") === "0") {
    assert.equal((await ok("GET", "/api/auth/register")).ownerSetup, true);
    const first = n => call("POST", "/api/auth/register", null, { name: "First", email: `first${n}@example.test`, password: "test-password", role: "owner" });
    assert.deepEqual((await Promise.all([first(1), first(2)])).map(r => r.status).sort(), [201, 403]);
    assert.equal(sql("SELECT COUNT(*) FROM users"), "1");
  }
  owner = await register("owner");
  otherOwner = await register("owner");
  staff = await register("staff");
  property = await createProperty(owner);
  room = await createRoom(owner, property.id);
  await addStaff(owner, staff, property.id);
});

after(() => {
  for (const id of tenantIds) rmSync(path.join("storage", "uploads", "kyc", id), { recursive: true, force: true });
});

async function placedTenant(bedId, extra = {}) {
  const tenant = await register("tenant");
  const res = await allocate(owner, tenant.tenantId, { propertyId: property.id, roomId: room.id, bedId, status: "active", rentAmount: "9000", ...extra });
  assert.equal(res.status, 200, res.error);
  return tenant;
}

test("several tenants can be without a bed", async () => {
  await register("tenant");
  await register("tenant");
  assert.ok(Number(sql("SELECT COUNT(*) FROM tenants WHERE bed_id IS NULL")) >= 2);
});

test("every create operation generates a unique ID and keeps its relationships", async () => {
  const tenant = await placedTenant("");
  const form = () => {
    const data = new FormData();
    data.set("file", png("test"));
    data.set("docType", "pan");
    return data;
  };
  const createAll = async n => ({
    complaint: await ok("POST", "/api/complaints", tenant.token, { category: "plumbing", title: "Leak", description: "Tap" }),
    visitor: await ok("POST", "/api/visitors", tenant.token, { visitorName: "V", visitorPhone: "1", purpose: "Visit", expectedDate: "2027-01-05" }),
    rent: await ok("POST", "/api/rent", owner.token, { tenantId: tenant.tenantId, amount: 9000.5, dueDate: "2027-01-05", month: n, year: 2027 }),
    expense: await ok("POST", "/api/expenses", owner.token, { propertyId: property.id, category: "water", amount: 120.25, description: "Bill", date: "2027-01-01" }),
    notice: await ok("POST", "/api/notices", owner.token, { propertyId: property.id, title: "N", description: "D", publishDate: "2027-01-01" }),
    bed: await ok("POST", "/api/beds", owner.token, { roomId: room.id, bedNumber: 50 + n }),
  });
  const [first, second] = [await createAll(1), await createAll(2)];
  const ids = [...Object.values(first), ...Object.values(second)].map(row => row.id);
  for (const id of ids) assert.match(id, UUID);
  assert.equal(new Set(ids).size, 12);
  assert.equal(first.complaint.tenantId, tenant.tenantId);
  assert.equal(first.visitor.propertyId, property.id);
  assert.equal(first.rent.roomId, room.id);
  assert.equal(Number(first.rent.amount), 9000.5);
  assert.equal(first.bed.roomId, room.id);

  const upload = await ok("POST", "/api/kyc", tenant.token, form());
  assert.match(upload.id, UUID);
  assert.equal(upload.tenantId, tenant.tenantId);
  const again = await ok("POST", "/api/kyc", tenant.token, form());
  assert.equal(again.id, upload.id, "re-uploading keeps the existing document ID");
});

test("owners and staff can both decide visitors, and the first approver is kept", async () => {
  const tenant = await placedTenant("");
  const visitor = () => ok("POST", "/api/visitors", tenant.token, { visitorName: "V", visitorPhone: "1", purpose: "Visit", expectedDate: "2027-01-05" });
  const byOwner = await visitor();
  const byStaff = await visitor();
  assert.equal((await ok("PUT", `/api/visitors/${byOwner.id}`, owner.token, { status: "approved" })).approvedById, owner.userId);
  assert.equal((await ok("PUT", `/api/visitors/${byStaff.id}`, staff.token, { status: "rejected" })).approvedById, staff.userId);

  assert.equal((await call("PUT", `/api/visitors/${byOwner.id}`, staff.token, { status: "approved" })).status, 409);
  const checkedIn = await ok("PUT", `/api/visitors/${byOwner.id}`, staff.token, { status: "checked_in" });
  assert.equal(checkedIn.approvedById, owner.userId);
  assert.ok(checkedIn.checkInTime);

  const pending = await visitor();
  assert.equal((await call("PUT", `/api/visitors/${pending.id}`, tenant.token, { status: "approved" })).status, 403);
  assert.equal((await call("PUT", `/api/visitors/${pending.id}`, otherOwner.token, { status: "approved" })).status, 403);
  assert.equal((await call("PUT", `/api/visitors/${pending.id}`, owner.token, { status: "nonsense" })).status, 400);

  const inactive = await register("staff");
  await addStaff(owner, inactive, property.id);
  sql(`UPDATE users SET is_active = 0 WHERE id = '${inactive.userId}'`);
  assert.equal((await call("PUT", `/api/visitors/${pending.id}`, inactive.token, { status: "approved" })).status, 401);
  assert.equal(sql(`SELECT status FROM visitors WHERE id = '${pending.id}'`), "pending");
});

test("bed lifecycle: none, assigned, reassigned, moved out, reused", async () => {
  const [bedA, bedB] = room.beds;
  const tenant = await placedTenant("");
  assert.equal(tenantBed(tenant.tenantId), "NULL", "an empty string is stored as NULL");

  const base = { propertyId: property.id, roomId: room.id, status: "active", rentAmount: "9000" };
  await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { ...base, bedId: bedA, moveInDate: "2027-01-01", moveOutDate: "2027-06-30" });
  assert.equal(bedStatus(bedA), "occupied");

  const moved = await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { ...base, bedId: bedB });
  assert.equal(bedStatus(bedA), "available");
  assert.equal(bedStatus(bedB), "occupied");
  assert.match(moved.moveInDate, /^2027-01-01/, "dates that were not sent are kept");
  assert.match(moved.moveOutDate, /^2027-06-30/);

  const cleared = await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { moveOutDate: null });
  assert.equal(sql(`SELECT ISNULL(CONVERT(varchar, move_out_date), 'NULL') FROM tenants WHERE id = '${tenant.tenantId}'`), "NULL", "an explicit null clears a date");
  assert.equal(cleared.moveOutDate ?? null, null);
  assert.equal(cleared.bedId, bedB);
  assert.equal(Number(cleared.rentAmount), 9000);

  // The Manage form still sends the old bed when the status changes to moved out.
  const out = await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { ...base, bedId: bedB, status: "moved_out", moveOutDate: "2027-07-01" });
  assert.equal(tenantBed(tenant.tenantId), "NULL");
  assert.match(out.moveInDate, /^2027-01-01/);
  assert.equal(bedStatus(bedB), "available");

  const next = await placedTenant(bedB);
  assert.equal(tenantBed(next.tenantId), bedB);
  await ok("PUT", `/api/tenants/${next.tenantId}`, owner.token, { ...base, bedId: "" });
  assert.equal(bedStatus(bedB), "available");
});

test("a bed goes to only one tenant, even for simultaneous requests", async () => {
  const bed = room.beds[2];
  const rivals = await Promise.all([1, 2, 3, 4, 5].map(() => register("tenant")));
  const results = await Promise.all(rivals.map(t => allocate(owner, t.tenantId, { propertyId: property.id, roomId: room.id, bedId: bed, status: "notice_period" })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409, 409, 409, 409]);
  assert.equal(sql(`SELECT COUNT(*) FROM tenants WHERE bed_id = '${bed}'`), "1");
  assert.equal(bedStatus(bed), "occupied");
  assert.equal(sql(`SELECT COUNT(*) FROM tenants WHERE id IN (${rivals.map(t => `'${t.tenantId}'`)}) AND property_id IS NULL`), "4");
});

test("a failure part-way through rolls back the whole allocation", async () => {
  const extra = await createRoom(owner, property.id, 2);
  const tenant = await register("tenant");
  await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { propertyId: property.id, roomId: extra.id, bedId: extra.beds[0], status: "active" });
  sql(`EXEC('CREATE TRIGGER fail_bed ON beds AFTER UPDATE AS IF EXISTS (SELECT 1 FROM inserted WHERE id = ''${extra.beds[1]}'') THROW 50000, ''forced failure'', 1;')`);
  try {
    assert.equal((await allocate(owner, tenant.tenantId, { bedId: extra.beds[1] })).status, 500);
  } finally {
    sql("DROP TRIGGER fail_bed");
  }
  assert.equal(tenantBed(tenant.tenantId), extra.beds[0]);
  assert.deepEqual(extra.beds.map(bedStatus), ["occupied", "available"]);
  await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { bedId: extra.beds[1] });
  assert.deepEqual(extra.beds.map(bedStatus), ["available", "occupied"]);
});

test("invalid allocations are rejected and change nothing", async () => {
  const mine = await createRoom(owner, property.id, 2);
  const theirs = await createProperty(otherOwner);
  const theirRoom = await createRoom(otherOwner, theirs.id, 1);
  const tenant = await register("tenant");
  const place = { propertyId: property.id, roomId: mine.id, bedId: mine.beds[0], status: "active" };
  await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, place);

  assert.equal((await allocate(otherOwner, tenant.tenantId, { propertyId: theirs.id, roomId: theirRoom.id, bedId: theirRoom.beds[0] })).status, 403);
  assert.equal((await allocate(owner, tenant.tenantId, { bedId: theirRoom.beds[0] })).status, 400);
  assert.equal((await allocate(owner, tenant.tenantId, { roomId: theirRoom.id })).status, 400);
  assert.equal((await allocate(owner, tenant.tenantId, { status: "nonsense" })).status, 400);
  assert.equal((await allocate(owner, tenant.tenantId, { moveInDate: "nonsense" })).status, 400);
  await ok("PUT", `/api/beds/${mine.beds[1]}`, owner.token, { status: "maintenance" });
  assert.equal((await allocate(owner, tenant.tenantId, { bedId: mine.beds[1] })).status, 409);
  assert.equal(tenantBed(tenant.tenantId), mine.beds[0]);
  assert.deepEqual(mine.beds.map(bedStatus), ["occupied", "maintenance"]);

  // Changing only the room releases a bed that belongs to the old one.
  await ok("PUT", `/api/tenants/${tenant.tenantId}`, owner.token, { roomId: room.id });
  assert.equal(tenantBed(tenant.tenantId), "NULL");
  assert.equal(bedStatus(mine.beds[0]), "available");
});

test("archiving changes only the status", async () => {
  const p = await createProperty(owner);
  const columns = "CONCAT_WS('|', name, address, city, state, pincode, description, owner_id)";
  const before = sql(`SELECT ${columns} FROM properties WHERE id = '${p.id}'`);
  assert.equal((await ok("PUT", `/api/properties/${p.id}`, owner.token, { status: "archived" })).status, "archived");
  assert.equal((await ok("PUT", `/api/properties/${p.id}`, owner.token, { status: "active" })).description, "Keep me");
  assert.equal(sql(`SELECT ${columns} FROM properties WHERE id = '${p.id}'`), before);
  assert.equal((await call("PUT", `/api/properties/${p.id}`, otherOwner.token, { status: "archived" })).status, 404);

  const edited = await ok("PUT", `/api/properties/${p.id}`, owner.token, { name: "Renamed", description: "" });
  assert.equal(edited.name, "Renamed");
  assert.equal(edited.description, null, "a description can still be cleared on purpose");
});

test("owner settings are saved", async () => {
  const user = await register("owner");
  await ok("PUT", "/api/auth/me", user.token, { name: " New Name ", phone: "9111111111" });
  const me = await ok("GET", "/api/auth/me", user.token);
  assert.deepEqual([me.name, me.phone], ["New Name", "9111111111"]);
  assert.equal((await call("PUT", "/api/auth/me", user.token, { name: " " })).status, 400);
  const tenant = await register("tenant");
  assert.equal((await call("PUT", "/api/auth/me", tenant.token, { name: "X" })).status, 403);
  await ok("PUT", "/api/auth/me", staff.token, { name: "Guard", phone: "9222222222" });
  const guard = await ok("GET", "/api/auth/me", staff.token);
  assert.deepEqual([guard.name, guard.phone, guard.propertyName], ["Guard", "9222222222", "Test PG"]);

  const change = (currentPassword, newPassword) => call("PUT", "/api/auth/password", user.token, { currentPassword, newPassword });
  assert.equal((await change("wrong-password", "changed-password")).status, 400);
  assert.equal((await change("test-password", "short")).status, 400);
  const elsewhere = (await ok("POST", "/api/auth/login", null, { email: me.email, password: "test-password" })).token;
  const changed = await change("test-password", "changed-password");
  assert.equal(changed.status, 200);
  for (const old of [elsewhere, user.token]) assert.equal((await call("GET", "/api/auth/me", old)).status, 401, "earlier sessions end");
  user.token = changed.data.token;
  const login = password => call("POST", "/api/auth/login", null, { email: me.email, password });
  assert.equal((await login("test-password")).status, 401);
  assert.equal((await login("changed-password")).status, 200);

  const url = "/api/auth/notifications";
  assert.deepEqual(await ok("GET", url, user.token), { complaints: true, rent: true, kyc: true, visitors: true });
  for (const rent of [false, true, false]) {
    const wanted = { complaints: true, rent, kyc: false, visitors: true };
    await ok("PUT", url, user.token, wanted);
    assert.deepEqual(await ok("GET", url, user.token), wanted);
  }
  assert.equal((await call("PUT", url, user.token, { rent: "yes" })).status, 400);
});

test("only the tenant and their owner can open a KYC document", async () => {
  const tenant = await placedTenant("");
  const other = await placedTenant("");
  const data = new FormData();
  data.set("file", png("file contents"));
  data.set("docType", "pan");
  const doc = await ok("POST", "/api/kyc", tenant.token, data);
  const open = token => fetch(`${TEST_BASE_URL}/api/kyc/${doc.id}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

  for (const { token } of [tenant, owner]) {
    const res = await open(token);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.ok((await res.text()).endsWith("file contents"));
  }
  for (const { token } of [other, otherOwner, staff]) assert.equal((await open(token)).status, 403);
  assert.equal((await open(null)).status, 401);
  sql(`UPDATE kyc_documents SET storage_path = '/../package.json' WHERE id = '${doc.id}'`);
  assert.equal((await open(owner.token)).status, 404);
});

test("KYC uploads cannot choose where they are stored", async () => {
  const tenant = await register("tenant");
  const data = new FormData();
  data.set("file", png("x"));
  data.set("docType", "../../x");
  assert.equal((await call("POST", "/api/kyc", tenant.token, data)).status, 400);
});

test("demo data is refused when there is anything to lose", async () => {
  const counts = () => sql("SELECT CONCAT((SELECT COUNT(*) FROM users), ',', (SELECT COUNT(*) FROM tenants), ',', (SELECT COUNT(*) FROM properties), ',', (SELECT COUNT(*) FROM visitors))");
  const before = counts();
  assert.equal((await call("POST", "/api/seed", owner.token, {})).status, 409);
  assert.equal(counts(), before);
});

test("rent is marked paid only when Razorpay has the money", async () => {
  const hmac = (secret, content) => createHmac("sha256", secret).update(content).digest("hex");
  const orders = new Map(); // order ID -> { amount, payments }
  const gateway = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const reply = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    const [, , kind, id, action] = req.url.split("/");
    if (req.headers.authorization !== `Basic ${Buffer.from("rzp_test_key:key-secret").toString("base64")}`) return reply(401, {});
    if (kind === "orders" && req.method === "POST") {
      const orderId = `order_${orders.size + 1}_${Date.now()}`;
      orders.set(orderId, { amount: JSON.parse(raw).amount, payments: [] });
      return reply(200, { id: orderId });
    }
    if (kind === "orders" && action === "payments") {
      return orders.has(id) ? reply(200, { items: orders.get(id).payments }) : reply(400, { error: { description: "unknown order" } });
    }
    const payment = [...orders.values()].flatMap(o => o.payments).find(p => p.id === id);
    if (action === "capture" && payment) return reply(200, Object.assign(payment, { status: "captured" }));
    reply(404, {});
  });
  await new Promise(resolve => gateway.listen(Number(new URL(process.env.RAZORPAY_API_URL).port), "127.0.0.1", resolve));

  try {
    const tenant = await placedTenant("");
    const other = await placedTenant("");
    let month = 0;
    const newRent = () => ok("POST", "/api/rent", owner.token, { tenantId: tenant.tenantId, amount: 9000.5, dueDate: "2027-02-05", month: ++month, year: 2028 });
    const checkout = (id, as = tenant) => call("POST", `/api/rent/${id}/checkout`, as.token, {});
    const confirm = (id, body = {}, as = tenant) => call("POST", `/api/rent/${id}/confirm`, as.token, body);
    const asSeenByOwner = async id => (await ok("GET", "/api/rent", owner.token)).find(p => p.id === id);
    const pay = (orderId, extra = {}) => {
      const payment = { id: `pay_${orderId}`, amount: 900050, currency: "INR", status: "captured", method: "upi", ...extra };
      orders.get(orderId).payments.push(payment);
      return payment;
    };
    const webhook = async (orderId, secret) => {
      const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { order_id: orderId } } } });
      return (await fetch(`${TEST_BASE_URL}/api/webhooks/razorpay`, { method: "POST", headers: { "x-razorpay-signature": hmac(secret, body) }, body })).status;
    };

    // Normal payment
    const first = await newRent();
    assert.equal((await checkout(first.id, other)).status, 404);
    assert.equal((await checkout(first.id, owner)).status, 403);
    const { data: started } = await checkout(first.id);
    assert.equal(started.amount, 900050, "the amount comes from the rent record, in paise");
    assert.equal((await checkout(first.id)).data.orderId, started.orderId, "a second attempt reuses the order");
    assert.equal((await confirm(first.id)).data.paid, false, "nothing paid yet");
    const paid = pay(started.orderId, { status: "authorized" });
    assert.equal((await confirm(first.id, { paymentId: paid.id, signature: "forged" })).status, 400);
    assert.equal((await confirm(first.id, {}, other)).status, 404);
    assert.equal((await asSeenByOwner(first.id)).status, "pending");
    assert.equal((await confirm(first.id, { paymentId: paid.id, signature: hmac("key-secret", `${started.orderId}|${paid.id}`) })).data.paid, true);
    const seen = await asSeenByOwner(first.id);
    assert.deepEqual([seen.status, seen.paymentMethod, seen.gatewayPaymentId], ["paid", "upi", paid.id]);
    assert.ok(seen.paidDate);
    assert.equal((await checkout(first.id)).status, 409, "paid rent cannot be paid again");

    // The tenant closed the page: Razorpay's webhook reports it
    const second = await newRent();
    const { data: { orderId } } = await checkout(second.id);
    pay(orderId);
    assert.equal(await webhook(orderId, "wrong-secret"), 400);
    assert.equal((await asSeenByOwner(second.id)).status, "pending");
    assert.equal(await webhook(orderId, "webhook-secret"), 200);
    assert.equal(await webhook(orderId, "webhook-secret"), 200, "repeated webhooks are harmless");
    assert.equal((await asSeenByOwner(second.id)).status, "paid");

    // Wrong amount or a failed payment never counts
    const third = await newRent();
    const { data: { orderId: thirdOrder } } = await checkout(third.id);
    pay(thirdOrder, { amount: 100 });
    pay(thirdOrder, { status: "failed" });
    assert.equal((await confirm(third.id)).data.paid, false);
    assert.equal((await asSeenByOwner(third.id)).status, "pending");

    // Simultaneous clicks share one order, and an unknown order is replaced
    const fourth = await newRent();
    const both = await Promise.all([checkout(fourth.id), checkout(fourth.id)]);
    assert.equal(both[0].data.orderId, both[1].data.orderId);
    orders.delete(both[0].data.orderId);
    assert.notEqual((await checkout(fourth.id)).data.orderId, both[0].data.orderId);
  } finally {
    gateway.closeAllConnections();
    gateway.close();
  }
});

test("a forgotten password is reset only through the emailed link", async () => {
  const mail = await startMail();
  const email = `forgot${Date.now()}@example.test`;
  const forgot = address => call("POST", "/api/auth/forgot-password", null, { email: address });
  const reset = (token, password) => call("POST", "/api/auth/reset-password", null, { token, password });
  const login = async password => (await call("POST", "/api/auth/login", null, { email, password })).status;
  try {
    const user = await register("tenant", { email, password: "old-password" });
    const unknown = await forgot("nobody@example.test");
    const known = await forgot(email);
    assert.deepEqual(known, unknown, "the reply does not reveal who has an account");
    const message = await mail.waitFor(1);
    assert.equal(message.to, email);
    assert.ok(message.body.includes(`${standInEnv.APP_URL}/reset-password#`));
    const token = resetToken(message);
    assert.equal(sql(`SELECT COUNT(*) FROM password_reset_tokens WHERE token_hash = '${token}'`), "0", "only a hash is stored");

    await forgot(email);
    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.equal(mail.messages.length, 1, "no second email within a minute, and none to unknown addresses");

    assert.equal((await reset("0".repeat(64), "new-password")).status, 400);
    assert.equal((await reset(token, "short")).status, 400);
    assert.equal(await login("old-password"), 200);
    const both = await Promise.all([reset(token, "new-password"), reset(token, "new-password")]);
    assert.deepEqual(both.map(r => r.status).sort(), [200, 400], "a link works once");
    assert.deepEqual([await login("old-password"), await login("new-password")], [401, 200]);
    assert.equal((await call("GET", "/api/auth/me", user.token)).status, 401, "earlier sessions end");

    await forgot(email);
    const second = resetToken(await mail.waitFor(2));
    sql(`UPDATE password_reset_tokens SET expires_at = DATEADD(MINUTE, -1, GETDATE()) WHERE user_id = '${user.userId}'`);
    assert.equal((await reset(second, "late-password")).status, 400, "an expired link is refused");
    assert.equal(await login("new-password"), 200);
  } finally {
    mail.close();
  }
});

test("staff can read visitors and general notices", async () => {
  await ok("POST", "/api/notices", owner.token, { title: "For everyone", description: "D", publishDate: "2027-01-01", isGlobal: true });
  assert.ok((await ok("GET", "/api/notices", staff.token)).some(n => n.title === "For everyone"));
  assert.ok(Array.isArray(await ok("GET", "/api/visitors", staff.token)));
});

test("staff only reach the property their owner gave them", async () => {
  const tenant = await placedTenant("");
  const visitor = await ok("POST", "/api/visitors", tenant.token, { visitorName: "V", visitorPhone: "1", purpose: "Visit", expectedDate: "2027-01-05" });
  const otherProperty = await createProperty(otherOwner);
  const secondProperty = await createProperty(owner);
  const member = await register("staff");
  const sees = async () => (await ok("GET", "/api/visitors", member.token)).some(v => v.id === visitor.id);
  const decide = () => call("PUT", `/api/visitors/${visitor.id}`, member.token, { status: "approved" });
  const add = async (as, propertyId) => (await call("POST", "/api/staff", as.token, { email: email(member), propertyId })).status;
  const move = async (as, propertyId) => (await call("PUT", "/api/staff", as.token, { id: member.userId, propertyId })).status;

  // Nobody has added them
  assert.deepEqual(await ok("GET", "/api/visitors", member.token), []);
  assert.deepEqual(await ok("GET", `/api/rooms?propertyId=${property.id}`, member.token), []);
  assert.equal((await decide()).status, 403);
  assert.equal((await ok("GET", "/api/auth/me", member.token)).propertyName, null);
  assert.equal((await call("GET", `/api/tenants/${tenant.tenantId}`, staff.token)).status, 403);

  // Only an owner can add them, to their own property, and nobody can take another owner's staff
  assert.equal(await add(member, property.id), 403);
  assert.equal(await add(owner, otherProperty.id), 404);
  assert.equal(await add(otherOwner, otherProperty.id), 201);
  assert.equal(await sees(), false);
  assert.equal((await decide()).status, 403);
  assert.equal(await add(owner, property.id), 409);
  assert.equal(await move(owner, property.id), 404);
  assert.ok(!(await ok("GET", "/api/staff", owner.token)).some(m => m.id === member.userId));
  assert.equal(await move(otherOwner, property.id), 404);

  assert.equal(await move(otherOwner, null), 200);
  assert.equal(await add(owner, property.id), 201);
  assert.equal(await sees(), true);
  assert.equal((await ok("GET", `/api/rooms?propertyId=${property.id}`, member.token)).length > 0, true);
  assert.equal(await move(owner, secondProperty.id), 200);
  assert.equal(await sees(), false);
  assert.equal(await move(owner, property.id), 200);
  assert.equal((await decide()).status, 200);
});

test("monthly rent is created once and becomes overdue", async () => {
  const landlord = await register("owner");
  const pg = await createProperty(landlord);
  const flat = await createRoom(landlord, pg.id);
  const place = async (extra = {}) => {
    const tenant = await register("tenant");
    const res = await allocate(landlord, tenant.tenantId, { propertyId: pg.id, roomId: flat.id, bedId: "", status: "active", rentAmount: "9000", ...extra });
    assert.equal(res.status, 200, res.error);
    return tenant;
  };
  const settings = body => call("PUT", "/api/rent/settings", landlord.token, body);
  const rents = tenant => ok("GET", "/api/rent", tenant.token);
  const sent = tenant => sql(`SELECT ISNULL(STRING_AGG(title, ',') WITHIN GROUP (ORDER BY title), '') FROM notifications WHERE user_id = '${tenant.userId}'`);

  assert.deepEqual(await ok("GET", "/api/rent/settings", landlord.token), { autoRent: true, dueDay: 5 });
  for (const dueDay of [0, 29, 1.5, "5"]) assert.equal((await settings({ autoRent: true, dueDay })).status, 400);
  assert.equal((await call("PUT", "/api/rent/settings", staff.token, { autoRent: true, dueDay: 5 })).status, 403);

  // Switched off
  assert.equal((await settings({ autoRent: false, dueDay: 28 })).status, 200);
  const tenant = await place();
  assert.deepEqual(await rents(tenant), []);

  // Switched on: one record, even when several pages load at once
  assert.equal((await settings({ autoRent: true, dueDay: 28 })).status, 200);
  await Promise.all(Array.from({ length: 6 }, () => rents(tenant)));
  const now = new Date();
  const [rent, ...extra] = await rents(tenant);
  assert.equal(extra.length, 0);
  const due = now.getDate() <= 28 ? new Date(now.getFullYear(), now.getMonth(), 28) : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5);
  assert.deepEqual([rent.month, rent.year, Number(rent.amount), rent.status, new Date(rent.dueDate).getTime()], [now.getMonth() + 1, now.getFullYear(), 9000, "pending", due.getTime()]);
  assert.equal(sent(tenant), "Rent due");
  const again = await call("POST", "/api/rent", landlord.token, { tenantId: tenant.tenantId, amount: 1, dueDate: "2027-02-05", month: rent.month, year: rent.year });
  assert.equal(again.status, 409);

  // Not charged: moved out, or without a rent amount
  const gone = await place({ status: "moved_out" });
  const free = await place();
  sql(`UPDATE tenants SET rent_amount = NULL WHERE id = '${free.tenantId}'; DELETE FROM rent_payments WHERE tenant_id = '${free.tenantId}'`);
  assert.deepEqual([await rents(gone), await rents(free)], [[], []]);

  // Still on time on the due date itself, late the day after, and told only once
  const setDue = hours => sql(`UPDATE rent_payments SET due_date = DATEADD(HOUR, ${-hours}, SYSUTCDATETIME()) WHERE id = '${rent.id}'`);
  setDue(23);
  assert.equal((await rents(tenant))[0].status, "pending");
  setDue(25);
  assert.equal((await ok("GET", "/api/rent", landlord.token)).find(r => r.id === rent.id).status, "overdue");
  await rents(tenant);
  assert.equal(sent(tenant), "Rent due,Rent overdue");
  await ok("PUT", `/api/rent/${rent.id}`, landlord.token, { status: "paid", paidDate: "2027-01-01", paymentMethod: "cash" });
  assert.equal((await rents(tenant))[0].status, "paid");
});

test("notifications reach the right people and follow the owner's preferences", async () => {
  const boss = await register("owner");
  const pg = await createProperty(boss);
  const flat = await createRoom(boss, pg.id);
  const guard = await register("staff");
  await addStaff(boss, guard, pg.id);
  const tenant = await register("tenant");
  assert.equal((await allocate(boss, tenant.tenantId, { propertyId: pg.id, roomId: flat.id, bedId: "", status: "active", rentAmount: "9000" })).status, 200);
  const inbox = user => ok("GET", "/api/notifications", user.token);
  const titles = async user => (await inbox(user)).items.map(n => n.title).sort();
  const clear = () => sql(`DELETE FROM notifications WHERE user_id IN ('${boss.userId}', '${guard.userId}', '${tenant.userId}')`);
  const visit = () => ok("POST", "/api/visitors", tenant.token, { visitorName: "V", visitorPhone: "1", purpose: "Visit", expectedDate: "2027-01-05" });
  const complain = () => ok("POST", "/api/complaints", tenant.token, { category: "plumbing", title: "Leak", description: "D" });
  const upload = () => {
    const data = new FormData();
    data.set("file", png("x"));
    data.set("docType", "pan");
    return ok("POST", "/api/kyc", tenant.token, data);
  };
  clear();

  const [visitor, complaint, doc] = [await visit(), await complain(), await upload()];
  assert.deepEqual(await titles(boss), ["KYC document uploaded", "New complaint", "Visitor request"]);
  assert.deepEqual(await titles(guard), ["Visitor request"]);
  await ok("PUT", `/api/visitors/${visitor.id}`, guard.token, { status: "approved" });
  await ok("PUT", `/api/complaints/${complaint.id}`, boss.token, { status: "in_progress" });
  await ok("PUT", `/api/kyc/${doc.id}/reject`, boss.token, { reason: "Blurry" });
  await ok("POST", "/api/notices", boss.token, { title: "Water off", description: "D", publishDate: "2027-01-01", propertyId: pg.id });
  assert.deepEqual(await titles(tenant), ["Complaint in progress", "KYC document rejected", "New notice", "Visitor approved"]);
  assert.deepEqual(await titles(guard), ["New notice", "Visitor request"]);
  assert.ok(!(await titles(otherOwner)).includes("New complaint"));

  // Opening the bell marks only your own as read
  assert.equal((await inbox(boss)).unread, 3);
  await ok("PUT", "/api/notifications", boss.token, {});
  assert.equal((await inbox(boss)).unread, 0);
  assert.equal((await inbox(tenant)).unread, 4);
  assert.equal((await call("GET", "/api/notifications")).status, 401);

  // Switched off in Settings
  clear();
  await ok("PUT", "/api/auth/notifications", boss.token, { complaints: false, rent: true, kyc: false, visitors: false });
  await visit(); await complain(); await upload();
  assert.deepEqual(await titles(boss), []);
  assert.deepEqual(await titles(guard), ["Visitor request"]);
});

test("nobody can sign up on their own, and staff join through an owner's invite", async () => {
  const mail = await startMail();
  const id = Date.now();
  const address = `guard${id}@example.test`;
  const invite = (as, body = {}) => call("POST", "/api/staff", as.token, { name: "New <b>Guard</b>", email: address, propertyId: property.id, ...body });
  const accept = (token, body) => call("POST", "/api/auth/accept-invite", null, { token, ...body });
  const details = { name: "New Guard", phone: "9333333333", password: "guard-password" };
  const pending = async as => (await ok("GET", "/api/staff/invites", as.token)).filter(i => i.email === address);
  const accounts = () => sql(`SELECT COUNT(*) FROM users WHERE email = '${address}'`);
  const later = () => sql(`UPDATE invites SET created_at = DATEADD(MINUTE, -2, created_at) WHERE email = '${address}'`);
  try {
    assert.equal((await ok("GET", "/api/auth/register")).ownerSetup, false);
    for (const role of ["owner", "tenant", "staff", "admin", ["staff"], undefined]) {
      assert.equal((await call("POST", "/api/auth/register", null, { name: "X", email: address, password: "test-password", role })).status, 403);
    }
    assert.equal(accounts(), "0");

    // Who can invite, and whom
    const tenant = await register("tenant");
    const theirs = await createProperty(otherOwner);
    for (const as of [tenant, staff]) assert.equal((await invite(as)).status, 403);
    assert.equal((await invite(owner, { propertyId: theirs.id })).status, 404);
    assert.equal((await invite(owner, { name: " " })).status, 400);
    for (const bad of ["x", "a@b.test,c@d.test", "A <a@b.test>"]) assert.equal((await invite(owner, { email: bad })).status, 400);
    assert.equal((await invite(owner, { email: email(tenant) })).status, 409);
    assert.equal(mail.messages.length, 0);

    // Sent once a minute; a new invite replaces the old link
    assert.deepEqual((await Promise.all([invite(owner), invite(owner)])).map(r => r.status).sort(), [201, 429]);
    const message = await mail.waitFor(1);
    assert.equal(message.to, address);
    assert.ok(message.body.includes(`${standInEnv.APP_URL}/accept-invite#`));
    assert.ok(!message.body.split("<p>").slice(1).join("").includes("<b>"), "names cannot add HTML to the email");
    const old = inviteToken(message);
    assert.equal(sql(`SELECT COUNT(*) FROM invites WHERE token_hash = '${old}'`), "0", "only a hash is stored");
    later();
    assert.equal((await invite(owner)).status, 201);
    const cancelled = inviteToken(await mail.waitFor(2));
    assert.equal((await accept(old)).status, 400);
    assert.equal((await accept(cancelled)).data.email, address);

    // Only the owner who sent it can see or cancel it
    const [{ id: inviteId }] = await pending(owner);
    assert.equal((await pending(otherOwner)).length, 0);
    assert.equal((await call("DELETE", `/api/staff/invites?id=${inviteId}`, otherOwner.token)).status, 404);
    await ok("DELETE", `/api/staff/invites?id=${inviteId}`, owner.token);
    assert.equal((await accept(cancelled, details)).status, 400);

    // Expired
    assert.equal((await invite(owner)).status, 201);
    const token = inviteToken(await mail.waitFor(3));
    const expires = days => sql(`UPDATE invites SET expires_at = DATEADD(DAY, ${days}, SYSUTCDATETIME()) WHERE email = '${address}'`);
    expires(-1);
    assert.equal((await accept(token, details)).status, 400);
    assert.equal((await pending(owner))[0].expired, true);
    expires(1);

    // Accepted once, with the invited email and property and nothing else
    assert.equal((await accept("0".repeat(64), details)).status, 400);
    assert.equal((await accept(token, { ...details, password: "short" })).status, 400);
    assert.equal(accounts(), "0");
    const both = await Promise.all([1, 2].map(() => accept(token, { ...details, email: "other@example.test", role: "owner" })));
    assert.equal(both.filter(r => r.status === 201).length, 1);
    assert.equal(accounts(), "1");
    const { token: signedIn, user } = await ok("POST", "/api/auth/login", null, { email: address, password: details.password });
    assert.deepEqual([user.role, user.name], ["staff", "New Guard"]);
    assert.equal((await ok("GET", "/api/auth/me", signedIn)).propertyName, "Test PG");
    assert.ok((await ok("GET", "/api/staff", owner.token)).some(m => m.id === user.id));
    assert.equal((await pending(owner)).length, 0);
  } finally {
    mail.close();
  }
});

test("tenants join through an owner's invite", async () => {
  const mail = await startMail();
  const n = Date.now();
  let sent = 0;
  const home = await createRoom(owner, property.id);
  const address = i => `renter${i}-${n}@example.test`;
  const invite = (i, body = {}, as = owner) => call("POST", "/api/tenants/invites", as.token, { name: "Neha", email: address(i), propertyId: property.id, ...body });
  const accept = (token, body = { name: "Neha S", phone: "9444444444", password: "neha-password" }) => call("POST", "/api/auth/accept-invite", null, { token, ...body });
  const pending = async (as, i) => (await ok("GET", "/api/tenants/invites", as.token)).filter(x => x.email === address(i));
  const joined = async i => (await ok("GET", "/api/tenants", owner.token)).find(t => t.user.email === address(i));
  const nextToken = async () => inviteToken(await mail.waitFor(++sent));
  try {
    // Who can invite, and with what
    const tenant = await register("tenant");
    for (const as of [tenant, staff]) {
      assert.equal((await invite(1, {}, as)).status, 403);
      assert.equal((await call("GET", "/api/tenants/invites", as.token)).status, 403);
    }
    assert.equal((await invite(1, {}, otherOwner)).status, 404, "not their property");
    const theirs = await createProperty(otherOwner);
    const theirRoom = await createRoom(otherOwner, theirs.id);
    for (const [body, status] of [
      [{ name: " " }, 400], [{ email: "x" }, 400], [{ rentAmount: "-1" }, 400], [{ moveInDate: "nonsense" }, 400],
      [{ roomId: theirRoom.id }, 400], [{ roomId: home.id, bedId: theirRoom.beds[0] }, 400], [{ bedId: home.beds[0] }, 400],
      [{ email: tenant.email }, 409],
    ]) assert.equal((await invite(1, body)).status, status, JSON.stringify(body));
    const taken = home.beds[2];
    await placedTenant(taken, { roomId: home.id });
    assert.equal((await invite(1, { roomId: home.id, bedId: taken })).status, 409);
    assert.equal(mail.messages.length, 0);

    // Everything the owner chose is there once the tenant joins
    assert.equal((await invite(1, { roomId: home.id, bedId: home.beds[0], rentAmount: "8500", moveInDate: "2026-12-01" })).status, 201);
    const first = await nextToken();
    assert.equal(mail.messages[0].to, address(1));
    const opened = (await accept(first, {})).data;
    assert.deepEqual([opened.email, opened.role, opened.propertyName], [address(1), "tenant", "Test PG"]);
    assert.equal((await accept(first, { name: "N", password: "too-short" })).status, 400);
    assert.equal((await accept(first)).status, 201);
    assert.equal((await accept(first)).status, 400, "a link works once");
    const neha = await joined(1);
    tenantIds.push(neha.id);
    assert.deepEqual([neha.user.name, neha.status, neha.bedId, Number(neha.rentAmount), neha.moveInDate.slice(0, 10)], ["Neha S", "active", home.beds[0], 8500, "2026-12-01"]);
    assert.equal(bedStatus(home.beds[0]), "occupied");
    const login = await ok("POST", "/api/auth/login", null, { email: address(1), password: "neha-password" });
    assert.equal((await ok("GET", "/api/auth/me", login.token)).tenantId, neha.id);
    assert.ok((await ok("GET", "/api/notifications", owner.token)).items.some(x => x.title === "Tenant joined" && x.body.includes("Neha S")));

    // Several people invited to the same bed join at the same moment: one gets it, the others join without it
    const group = [2, 3, 6, 7, 8, 9];
    for (const i of group) assert.equal((await invite(i, { roomId: home.id, bedId: home.beds[1] })).status, 201);
    const tokens = [];
    for (const _ of group) tokens.push(await nextToken());
    assert.deepEqual((await Promise.all(tokens.map(token => accept(token)))).map(r => r.status), group.map(() => 201));
    const together = (await ok("GET", "/api/tenants", owner.token)).filter(t => group.some(i => t.user.email === address(i)));
    tenantIds.push(...together.map(t => t.id));
    assert.equal(together.length, group.length);
    assert.deepEqual(together.filter(t => t.bedId).map(t => [t.bedId, t.status]), [[home.beds[1], "active"]]);
    assert.equal(together.filter(t => t.status === "pending").length, group.length - 1);

    // Cancelled and expired links stop working, and only for the owner who sent them
    assert.equal((await invite(4)).status, 201);
    const cancelled = await nextToken();
    const [{ id }] = await pending(owner, 4);
    assert.equal((await pending(otherOwner, 4)).length, 0);
    assert.equal((await call("DELETE", `/api/tenants/invites?id=${id}`, otherOwner.token)).status, 404);
    assert.equal((await call("DELETE", `/api/staff/invites?id=${id}`, owner.token)).status, 404, "staff invites are separate");
    await ok("DELETE", `/api/tenants/invites?id=${id}`, owner.token);
    assert.equal((await accept(cancelled)).status, 400);
    assert.equal((await invite(5)).status, 201);
    const expired = await nextToken();
    assert.equal((await invite(5)).status, 429, "one email a minute");
    sql(`UPDATE invites SET expires_at = DATEADD(DAY, -1, SYSUTCDATETIME()) WHERE email = '${address(5)}'`);
    assert.equal((await accept(expired)).status, 400);
    assert.equal((await pending(owner, 5))[0].expired, true);
  } finally {
    mail.close();
  }
});

test("a tenant who moved out can sign in for 30 more days", async () => {
  const tenant = await placedTenant("");
  const me = () => call("GET", "/api/auth/me", tenant.token);
  const login = password => call("POST", "/api/auth/login", null, { email: tenant.email, password });
  const movedOut = () => sql(`SELECT CASE WHEN move_out_date IS NULL THEN 'none' ELSE CONVERT(VARCHAR(10), DATEDIFF(DAY, move_out_date, GETDATE())) END FROM tenants WHERE id = '${tenant.tenantId}'`);
  const age = days => sql(`UPDATE tenants SET move_out_date = DATEADD(DAY, -${days}, GETDATE()) WHERE id = '${tenant.tenantId}'`);
  await allocate(owner, tenant.tenantId, { status: "moved_out" });
  assert.equal(movedOut(), "0", "the date is recorded without being asked for");
  assert.equal((await me()).status, 200);
  age(29);
  await allocate(owner, tenant.tenantId, { rentAmount: "9000" });
  assert.equal(movedOut(), "29", "later changes keep the date");
  assert.equal((await me()).status, 200);
  age(31);
  assert.equal((await me()).status, 401, "a session that was already open ends too");
  const refused = await login("test-password");
  assert.equal(refused.status, 403);
  assert.match(refused.error, /30 days/);
  assert.equal((await login("wrong-password")).status, 401, "only someone with the password learns why");
  await allocate(owner, tenant.tenantId, { status: "active" });
  assert.equal(movedOut(), "none");
  assert.equal((await login("test-password")).status, 200);
});

test("password guessing is stopped", async () => {
  const [target, other] = [await register("tenant"), await register("tenant")];
  const login = (user, password) => call("POST", "/api/auth/login", null, { email: user.email, password });
  const guesses = await Promise.all(Array.from({ length: 8 }, (_, i) => login(target, `guess-${i}`)));
  assert.equal(guesses.filter(r => r.status === 401).length, 5, "even when sent all at once");
  assert.equal(guesses.filter(r => r.status === 429).length, 3);
  assert.equal((await login(target, "test-password")).status, 429);
  assert.equal((await login({ email: target.email.toUpperCase() }, "test-password")).status, 429);
  assert.equal((await login(other, "test-password")).status, 200, "other people are not affected");
  assert.equal((await call("GET", "/api/auth/me", target.token)).status, 200, "nor is someone already signed in");
  for (const body of [{ email: { a: 1 }, password: "x" }, { email: "a@b.test", password: ["x"] }]) {
    assert.equal((await call("POST", "/api/auth/login", null, body)).status, 400);
  }
});

test("uploads are checked by content, and replaced documents are deleted", async () => {
  const tenant = await register("tenant");
  const upload = (file, docType = "pan") => {
    const data = new FormData();
    data.set("file", file);
    data.set("docType", docType);
    return call("POST", "/api/kyc", tenant.token, data);
  };
  const stored = () => readdirSync(path.join("storage", "uploads", "kyc", tenant.tenantId));
  assert.equal((await upload(new File(["<script>alert(1)</script>"], "pan.png", { type: "image/png" }))).status, 400);
  assert.equal((await upload(png(Buffer.alloc(6 * 1024 * 1024)))).status, 413);
  await assert.rejects(async () => stored(), { code: "ENOENT" }, "nothing was saved");
  const first = await upload(png("one"));
  assert.equal(first.status, 201);
  const [before] = stored();
  // The type comes from the content, not from the name
  const second = await upload(new File(["%PDF-1.7 two"], "pan.png", { type: "image/png" }));
  assert.deepEqual([second.status, second.data.id, second.data.mimeType], [201, first.data.id, "application/pdf"]);
  assert.equal(stored().length, 1);
  assert.notEqual(stored()[0], before);
  const statuses = [];
  for (let i = 0; i < 20; i++) statuses.push((await upload(png("x"))).status);
  assert.equal(statuses.at(-1), 429, "uploads are limited");
});

test("pages carry the browser protection headers", async () => {
  const { headers } = await fetch(`${TEST_BASE_URL}/login`);
  assert.match(headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.equal(headers.get("x-powered-by"), null);
});

test("every tenant gets a numeric Tenant ID, and owners can set the move-in date", async () => {
  const created = await Promise.all(Array.from({ length: 5 }, () => register("tenant")));
  const numbers = await Promise.all(created.map(async t => (await ok("GET", "/api/tenants/me", t.token)).tenantNumber));
  assert.equal(new Set(numbers).size, 5);
  for (const n of numbers) assert.match(String(n), new RegExp(`^${new Date().getFullYear()}\\d{4}$`));

  const tenant = await placedTenant("", { moveInDate: "2026-03-08" });
  const seen = async () => (await ok("GET", "/api/tenants", owner.token)).find(t => t.id === tenant.tenantId);
  const first = await seen();
  assert.equal(first.moveInDate.slice(0, 10), "2026-03-08");
  await allocate(owner, tenant.tenantId, { status: "notice_period" });
  assert.deepEqual([(await seen()).tenantNumber, (await seen()).moveInDate], [first.tenantNumber, first.moveInDate]);
  await allocate(owner, tenant.tenantId, { moveInDate: null });
  assert.equal((await seen()).moveInDate ?? null, null);
});

test("net revenue takes all expenses from all revenue", async () => {
  const landlord = await register("owner");
  const pg = await createProperty(landlord);
  const flat = await createRoom(landlord, pg.id);
  const tenant = await register("tenant");
  assert.equal((await allocate(landlord, tenant.tenantId, { propertyId: pg.id, roomId: flat.id, bedId: "", status: "active", rentAmount: "9000" })).status, 200);
  const rent = await ok("POST", "/api/rent", landlord.token, { tenantId: tenant.tenantId, amount: 9000, dueDate: "2026-01-05", month: 1, year: 2026 });
  await ok("PUT", `/api/rent/${rent.id}`, landlord.token, { status: "paid", paidDate: "2026-01-05", paymentMethod: "cash" });
  const spend = (amount, date) => ok("POST", "/api/expenses", landlord.token, { propertyId: pg.id, category: "water", amount, description: "D", date });
  await spend(1000, new Date().toISOString().slice(0, 10));
  await spend(2500, "2025-01-15");
  const { summary } = await ok("GET", "/api/analytics", landlord.token);
  assert.deepEqual([summary.totalRevenue, summary.thisMonthExpenses, summary.totalExpenses, summary.netRevenue], [9000, 1000, 3500, 5500]);
});

test("a gate pass allows one entry and one exit, on the approved date", async () => {
  const [tenant, other] = [await placedTenant(""), await placedTenant("")];
  const now = new Date();
  const date = days => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const visit = (days = 0) => ok("POST", "/api/visitors", tenant.token, { visitorName: "Meera", visitorPhone: "9000000001", purpose: "Friend", expectedDate: date(days), expectedTime: "16:00" });
  const set = (id, status, as = staff) => call("PUT", `/api/visitors/${id}`, as.token, { status });
  const passOf = (id, as = tenant) => call("GET", `/api/visitors/${id}/pass`, as.token);
  const check = async (code, as = staff) => (await call("POST", "/api/gate-pass/check", as.token, { code })).data;
  const open = token => call("POST", "/api/gate-pass", null, { token });
  const approved = async days => { const v = await visit(days); assert.equal((await set(v.id, "approved")).status, 200); return { id: v.id, ...(await passOf(v.id)).data }; };

  // No approval, no pass; and only the tenant can hand it out
  const visitor = await visit();
  assert.equal((await passOf(visitor.id)).status, 409);
  assert.equal((await set(visitor.id, "checked_in")).status, 409);
  assert.equal((await set(visitor.id, "approved")).status, 200);
  const { data: pass } = await passOf(visitor.id);
  assert.match(pass.code, /^\d{6}$/);
  const token = /^https:\/\/nestops\.example\.test\/pass#([0-9a-f]{32})$/.exec(pass.link)[1];
  assert.equal((await passOf(visitor.id)).data.code, pass.code, "opening it again keeps the same pass");
  assert.equal((await passOf(visitor.id, other)).status, 404);
  for (const as of [staff, owner]) {
    assert.equal((await passOf(visitor.id, as)).status, 403);
    const listed = (await ok("GET", "/api/visitors", as.token)).find(v => v.id === visitor.id);
    assert.ok(!JSON.stringify(listed).includes(token) && !JSON.stringify(listed).includes(pass.code), "lists do not reveal passes");
  }

  // What the visitor sees
  const seen = (await open(token)).data;
  assert.deepEqual([seen.state, seen.visitorName, seen.propertyName, seen.code], ["valid", "Meera", "Test PG", pass.code]);
  assert.ok(!/phone|room/i.test(Object.keys(seen).join()));
  for (const bad of ["0".repeat(32), "x", null, pass.code]) assert.equal((await open(bad)).status, 404);

  // The guard: by code, by link, in, and out
  assert.equal((await call("POST", "/api/gate-pass/check", null, { code: pass.code })).status, 401);
  for (const as of [tenant, owner]) assert.equal((await call("POST", "/api/gate-pass/check", as.token, { code: pass.code })).status, 403);
  for (const code of [pass.code, `${pass.code.slice(0, 3)} ${pass.code.slice(3)}`, pass.link]) {
    const result = await check(code);
    assert.deepEqual([result.valid, result.action, result.visitor.name, result.visitor.id], [true, "checked_in", "Meera", visitor.id]);
  }
  assert.match((await check("https://example.test/")).reason, /not a NestOps/);
  assert.match((await check("0".repeat(32))).reason, /No pass/);
  const entries = await Promise.all([1, 2, 3].map(() => set(visitor.id, "checked_in")));
  assert.deepEqual(entries.map(r => r.status).sort(), [200, 409, 409], "one entry, even when pressed at the same moment");
  assert.equal((await check(pass.code)).action, "checked_out");
  assert.equal((await set(visitor.id, "cancelled", tenant)).status, 409);
  assert.equal((await set(visitor.id, "checked_out")).status, 200);
  const used = await check(pass.link);
  assert.deepEqual([used.valid, used.action], [false, null]);
  assert.match(used.reason, /already been used/);
  for (const status of ["checked_in", "approved", "cancelled"]) assert.notEqual((await set(visitor.id, status)).status, 200);
  assert.equal((await set(visitor.id, "pending")).status, 400);
  assert.deepEqual([(await open(token)).data.state, (await open(token)).data.code], ["used", null]);
  const told = (await ok("GET", "/api/notifications", tenant.token)).items.map(n => n.title);
  assert.deepEqual(told.filter(t => t.startsWith("Visitor")).sort(), ["Visitor approved", "Visitor arrived", "Visitor left"]);

  // Wrong date
  const [early, late] = [await approved(1), await approved(-1)];
  assert.match((await check(early.code)).reason, /not today/);
  assert.deepEqual([late.state, late.code, late.link], ["expired", null, null]);
  assert.match((await check(sql(`SELECT pass_code FROM visitors WHERE id = '${late.id}'`))).reason, /expired/);

  // Cancelled, by the tenant only
  const cancelled = await approved(0);
  assert.equal((await set(cancelled.id, "cancelled", other)).status, 403);
  assert.equal((await set(cancelled.id, "cancelled", owner)).status, 403);
  assert.equal((await set(cancelled.id, "cancelled", tenant)).status, 200);
  assert.match((await check(cancelled.code)).reason, /cancelled/);
  assert.equal((await set(cancelled.id, "checked_in")).status, 409);

  // Another property's guard
  const elsewhere = await register("staff");
  await addStaff(otherOwner, elsewhere, (await createProperty(otherOwner)).id);
  const today = await approved(0);
  assert.deepEqual(await check(today.link, elsewhere), { valid: false, reason: "This pass is for another property" });
  const unlinked = await register("staff");
  assert.equal((await call("POST", "/api/gate-pass/check", unlinked.token, { code: today.code })).status, 403);
});
