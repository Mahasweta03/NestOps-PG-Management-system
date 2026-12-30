import { NextRequest } from "next/server";
import { db, eq, inArray } from "@/db/query-builder";
import { users, staff as staffProfiles, properties, rooms, beds, tenants, kycDocuments, rentPayments, complaints, expenses, visitors, notices } from "@/db/schema";
import { generatePassword, getAuthUser, hashPassword } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

// Demo dates are relative to today, so freshly loaded data never looks old. Times are UTC midnight.
const day = (offset: number) => new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + offset));
const monthDay = (monthOffset: number, date: number) => new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth() + monthOffset, date));
const dayName = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });

export async function POST(req: NextRequest) {
  let started: string | null = null;
  const created = { users: [] as string[], properties: [] as string[] };
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    // Demo data only goes into an empty system, so nothing is ever deleted to make room for it.
    const owner = { id: authUser.userId };
    const existingUsers = await db.select({ id: users.id }).from(users).limit(2);
    const existing = [
      ...await db.select({ id: properties.id }).from(properties).limit(1),
      ...await db.select({ id: notices.id }).from(notices).limit(1),
    ];
    if (existing.length || existingUsers.length !== 1 || existingUsers[0].id !== owner.id) {
      return apiError("Demo data can only be loaded into an empty system. Nothing was changed.", 409);
    }
    started = authUser.userId;

    // Create users, each with its own random password. Only the hashes are stored.
    const logins: { name: string; role: string; email: string; password: string }[] = [];
    const newLogin = async (name: string, role: string, email: string) => {
      const password = generatePassword();
      logins.push({ name, role, email, password });
      return hashPassword(password);
    };

    const [staff] = await db.insert(users).values({
      email: "staff@nestops.com",
      passwordHash: await newLogin("Suresh Gupta", "staff", "staff@nestops.com"),
      role: "staff",
    }).returning();
    created.users.push(staff.id);

    await db.insert(staffProfiles).values({ userId: staff.id, name: "Suresh Gupta", phone: "9876543211" });

    const tenantUsers = [
      { name: "Rahul Sharma", email: "tenant@nestops.com", phone: "9876543212" },
      { name: "Priya Singh", email: "priya@nestops.com", phone: "9876543213" },
      { name: "Amit Patel", email: "amit@nestops.com", phone: "9876543214" },
      { name: "Sneha Reddy", email: "sneha@nestops.com", phone: "9876543215" },
      { name: "Karan Mehta", email: "karan@nestops.com", phone: "9876543216" },
      { name: "Divya Nair", email: "divya@nestops.com", phone: "9876543217" },
      { name: "Rohit Verma", email: "rohit@nestops.com", phone: "9876543218" },
      { name: "Ananya Das", email: "ananya@nestops.com", phone: "9876543219" },
    ];

    const createdTenantUsers = [];
    for (const tu of tenantUsers) {
      const [u] = await db.insert(users).values({
        email: tu.email,
        passwordHash: await newLogin(tu.name, "tenant", tu.email),
        role: "tenant",
      }).returning();
      created.users.push(u.id);
      createdTenantUsers.push({ ...u, name: tu.name, phone: tu.phone });
    }

    // Create properties
    const [prop1] = await db.insert(properties).values({
      ownerId: owner.id,
      name: "NestOps Koramangala",
      address: "45, 5th Block, 80 Feet Road",
      city: "Bangalore",
      state: "Karnataka",
      pincode: "560034",
      description: "Premium PG accommodation in the heart of Koramangala with all modern amenities.",
    }).returning();

    created.properties.push(prop1.id);
    await db.update(staffProfiles).set({ propertyId: prop1.id }).where(eq(staffProfiles.userId, staff.id));

    const [prop2] = await db.insert(properties).values({
      ownerId: owner.id,
      name: "NestOps Indiranagar",
      address: "12, 12th Main, HAL 2nd Stage",
      city: "Bangalore",
      state: "Karnataka",
      pincode: "560008",
      description: "Comfortable PG in Indiranagar near metro station.",
    }).returning();

    created.properties.push(prop2.id);

    // Create rooms for prop1
    const roomData1 = [
      { roomNumber: "A-101", floor: 1, type: "double" as const, capacity: 2, monthlyRent: "12000" },
      { roomNumber: "A-102", floor: 1, type: "triple" as const, capacity: 3, monthlyRent: "10000" },
      { roomNumber: "A-201", floor: 2, type: "double" as const, capacity: 2, monthlyRent: "12000" },
      { roomNumber: "A-202", floor: 2, type: "single" as const, capacity: 1, monthlyRent: "15000" },
      { roomNumber: "A-203", floor: 2, type: "triple" as const, capacity: 3, monthlyRent: "10000" },
      { roomNumber: "A-301", floor: 3, type: "double" as const, capacity: 2, monthlyRent: "12000" },
    ];

    const prop1Rooms = [];
    for (const rd of roomData1) {
      const [r] = await db.insert(rooms).values({ propertyId: prop1.id, ...rd }).returning();
      prop1Rooms.push(r);
    }

    // Create rooms for prop2
    const roomData2 = [
      { roomNumber: "B-101", floor: 1, type: "double" as const, capacity: 2, monthlyRent: "14000" },
      { roomNumber: "B-102", floor: 1, type: "triple" as const, capacity: 3, monthlyRent: "11000" },
      { roomNumber: "B-201", floor: 2, type: "double" as const, capacity: 2, monthlyRent: "14000" },
      { roomNumber: "B-202", floor: 2, type: "single" as const, capacity: 1, monthlyRent: "18000" },
    ];

    const prop2Rooms = [];
    for (const rd of roomData2) {
      const [r] = await db.insert(rooms).values({ propertyId: prop2.id, ...rd }).returning();
      prop2Rooms.push(r);
    }

    // Create beds for all rooms
    const allRooms = [...prop1Rooms, ...prop2Rooms];
    const bedMap: Record<string, string[]> = {};

    for (const room of allRooms) {
      const bedIds = [];
      for (let i = 1; i <= room.capacity; i++) {
        const [bed] = await db.insert(beds).values({
          roomId: room.id,
          bedNumber: i,
          status: "available",
        }).returning();
        bedIds.push(bed.id);
      }
      bedMap[room.id] = bedIds;
    }

    // Create tenants and allocate rooms/beds
    const tenantAllocations = [
      { userIdx: 0, propId: prop1.id, roomIdx: 0, bedIdx: 0, rent: "12000" }, // Rahul - A-101, Bed 1
      { userIdx: 1, propId: prop1.id, roomIdx: 0, bedIdx: 1, rent: "12000" }, // Priya - A-101, Bed 2
      { userIdx: 2, propId: prop1.id, roomIdx: 1, bedIdx: 0, rent: "10000" }, // Amit - A-102, Bed 1
      { userIdx: 3, propId: prop1.id, roomIdx: 1, bedIdx: 1, rent: "10000" }, // Sneha - A-102, Bed 2
      { userIdx: 4, propId: prop1.id, roomIdx: 2, bedIdx: 0, rent: "12000" }, // Karan - A-201, Bed 1
      { userIdx: 5, propId: prop2.id, roomIdx: 6, bedIdx: 0, rent: "14000" }, // Divya - B-101, Bed 1
      { userIdx: 6, propId: prop2.id, roomIdx: 6, bedIdx: 1, rent: "14000" }, // Rohit - B-101, Bed 2
      { userIdx: 7, propId: prop2.id, roomIdx: 7, bedIdx: 0, rent: "11000" }, // Ananya - B-102, Bed 1
    ];

    // Each moved in during a different month, all before the rent history below starts.
    const moveInDays = [10, 14, 8, 21, 17, 5, 19, 2];
    const moveIn = (i: number, daysLater = 0) => monthDay(i - 11, moveInDays[i] + daysLater);
    const people = [
      { dateOfBirth: "1998-05-15", contact: "Suresh Sharma", relation: "Father" },
      { dateOfBirth: "2000-11-23", contact: "Anita Singh", relation: "Mother" },
      { dateOfBirth: "1996-02-08", contact: "Nilesh Patel", relation: "Father" },
      { dateOfBirth: "1999-07-30", contact: "Kavya Reddy", relation: "Sibling" },
      { dateOfBirth: "1997-09-12", contact: "Sunita Mehta", relation: "Mother" },
      { dateOfBirth: "2001-03-27", contact: "Ramesh Nair", relation: "Father" },
      { dateOfBirth: "1995-12-04", contact: "Pooja Verma", relation: "Sibling" },
      { dateOfBirth: "2002-06-18", contact: "Mitali Das", relation: "Mother" },
    ];
    const createdTenants = [];
    for (const alloc of tenantAllocations) {
      const room = allRooms[alloc.roomIdx];
      const bedId = bedMap[room.id][alloc.bedIdx];

      await db.update(beds).set({ status: "occupied" }).where(
        eq(beds.id, bedId)
      );

      const [t] = await db.insert(tenants).values({
        userId: createdTenantUsers[alloc.userIdx].id,
        name: createdTenantUsers[alloc.userIdx].name,
        phone: createdTenantUsers[alloc.userIdx].phone,
        propertyId: alloc.propId,
        roomId: room.id,
        bedId,
        rentAmount: alloc.rent,
        status: "active",
        moveInDate: moveIn(alloc.userIdx),
        dateOfBirth: people[alloc.userIdx].dateOfBirth,
        emergencyContactName: people[alloc.userIdx].contact,
        emergencyContactPhone: `987650010${alloc.userIdx + 1}`,
        emergencyContactRelation: people[alloc.userIdx].relation,
      }).returning();
      createdTenants.push(t);
    }

    // Mark one bed as maintenance
    const maintenanceBed = bedMap[prop1Rooms[3].id][0]; // A-202 Bed 1
    await db.update(beds).set({ status: "maintenance" }).where(
      eq(beds.id, maintenanceBed)
    );

    // KYC documents for first tenant (Rahul)
    await db.insert(kycDocuments).values([
      {
        tenantId: createdTenants[0].id,
        docType: "government_id",
        fileName: "aadhaar.jpg",
        fileSize: 512000,
        mimeType: "image/jpeg",
        storagePath: "/uploads/kyc/sample/aadhaar.jpg",
        status: "verified",
        verifiedById: owner.id,
        createdAt: moveIn(0, 1),
        verifiedAt: moveIn(0, 2),
      },
      {
        tenantId: createdTenants[0].id,
        docType: "pan",
        fileName: "pan.jpg",
        fileSize: 256000,
        mimeType: "image/jpeg",
        storagePath: "/uploads/kyc/sample/pan.jpg",
        status: "under_review",
      },
      {
        tenantId: createdTenants[0].id,
        docType: "address_proof",
        fileName: "address.pdf",
        fileSize: 1024000,
        mimeType: "application/pdf",
        storagePath: "/uploads/kyc/sample/address.pdf",
        status: "verified",
        verifiedById: owner.id,
        createdAt: moveIn(0, 1),
        verifiedAt: moveIn(0, 3),
      },
    ]);

    // KYC for other tenants
    for (let i = 1; i < 5; i++) {
      const statuses: Array<"uploaded" | "verified" | "rejected" | "under_review"> = ["uploaded", "verified", "under_review", "rejected", "verified"];
      await db.insert(kycDocuments).values([
        {
          tenantId: createdTenants[i].id,
          docType: "government_id",
          fileName: "aadhaar.jpg",
          fileSize: 512000,
          mimeType: "image/jpeg",
          storagePath: "/uploads/kyc/sample/aadhaar.jpg",
          status: statuses[i] || "uploaded",
          ...(statuses[i] === "verified" && { createdAt: moveIn(i, 1), verifiedAt: moveIn(i, 2), verifiedById: owner.id }),
          ...(statuses[i] === "rejected" && { rejectionReason: "The photo is blurry. Please upload a clearer copy." }),
        },
        {
          tenantId: createdTenants[i].id,
          docType: "pan",
          fileName: "pan.jpg",
          fileSize: 256000,
          mimeType: "image/jpeg",
          storagePath: "/uploads/kyc/sample/pan.jpg",
          status: "uploaded",
        },
      ]);
    }

    // Rent payments (last 3 months)
    const currentDate = new Date();
    const months = [
      { month: currentDate.getMonth() - 1, year: currentDate.getFullYear(), status: "paid" as const },
      { month: currentDate.getMonth() - 2, year: currentDate.getFullYear(), status: "paid" as const },
      { month: currentDate.getMonth(), year: currentDate.getFullYear(), status: "pending" as const },
    ];

    for (const tenant of createdTenants) {
      const room = allRooms.find(r => r.id === tenant.roomId);
      if (!room) continue;

      for (const m of months) {
        const adjMonth = ((m.month + 12) % 12) + 1;
        const adjYear = m.month < 0 ? m.year - 1 : m.year;

        await db.insert(rentPayments).values({
          tenantId: tenant.id,
          propertyId: tenant.propertyId!,
          roomId: room.id,
          amount: tenant.rentAmount || "12000",
          dueDate: new Date(adjYear, adjMonth - 1, 5),
          paidDate: m.status === "paid" ? new Date(adjYear, adjMonth - 1, 3) : null,
          paymentMethod: m.status === "paid" ? "upi" : null,
          status: m.status,
          month: adjMonth,
          year: adjYear,
        });
      }
    }

    // Complaints
    const complaintData = [
      {
        tenantId: createdTenants[0].id,
        propertyId: prop1.id,
        roomId: prop1Rooms[0].id,
        category: "electrical" as const,
        priority: "high" as const,
        createdAt: day(-4),
        title: "AC Not Cooling",
        description: "The air conditioner in room A-101 is not cooling properly. Room temperature is unbearable.",
        status: "in_progress" as const,
      },
      {
        tenantId: createdTenants[1].id,
        propertyId: prop1.id,
        roomId: prop1Rooms[0].id,
        category: "plumbing" as const,
        priority: "medium" as const,
        createdAt: day(-3),
        title: "Water Leakage in Bathroom",
        description: "There is a water leakage from the bathroom tap. Water is being wasted.",
        status: "open" as const,
      },
      {
        tenantId: createdTenants[2].id,
        propertyId: prop1.id,
        roomId: prop1Rooms[1].id,
        category: "internet" as const,
        priority: "high" as const,
        createdAt: day(-2),
        title: "WiFi Not Working",
        description: "Internet connection has been down for 2 days. Affecting work from home.",
        status: "assigned" as const,
      },
      {
        tenantId: createdTenants[3].id,
        propertyId: prop1.id,
        roomId: prop1Rooms[1].id,
        category: "cleaning" as const,
        priority: "low" as const,
        createdAt: day(-12),
        title: "Common Area Not Clean",
        description: "The common area on floor 1 needs thorough cleaning.",
        status: "resolved" as const,
        resolutionNotes: "Cleaning done by staff.",
        resolvedAt: day(-10),
      },
      {
        tenantId: createdTenants[4].id,
        propertyId: prop1.id,
        roomId: prop1Rooms[2].id,
        category: "furniture" as const,
        priority: "medium" as const,
        createdAt: day(-1),
        title: "Broken Chair",
        description: "The study chair in the room is broken and needs replacement.",
        status: "open" as const,
      },
    ];

    for (const cd of complaintData) {
      await db.insert(complaints).values(cd);
    }

    // Expenses
    // Never later than today, whatever day the data is loaded.
    const thisMonth = (date: number) => monthDay(0, Math.min(date, new Date().getDate()));
    const [currentMonth, lastMonth] = [0, -1].map(m => monthDay(m, 1).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" }));
    const expenseData = [
      { propertyId: prop1.id, category: "electricity" as const, amount: "8500", description: "Monthly electricity bill", date: thisMonth(1) },
      { propertyId: prop1.id, category: "water" as const, amount: "2000", description: `Water bill for ${currentMonth}`, date: thisMonth(1) },
      { propertyId: prop1.id, category: "maintenance" as const, amount: "3500", description: "AC servicing and repairs", date: thisMonth(5) },
      { propertyId: prop1.id, category: "cleaning" as const, amount: "1500", description: "Monthly cleaning charges", date: thisMonth(10) },
      { propertyId: prop1.id, category: "internet" as const, amount: "2000", description: "Monthly internet bill", date: thisMonth(1) },
      { propertyId: prop1.id, category: "staff" as const, amount: "15000", description: `Staff salary for ${currentMonth}`, date: thisMonth(1) },
      { propertyId: prop2.id, category: "electricity" as const, amount: "6500", description: "Monthly electricity bill", date: thisMonth(1) },
      { propertyId: prop2.id, category: "water" as const, amount: "1800", description: `Water bill for ${currentMonth}`, date: thisMonth(1) },
      { propertyId: prop2.id, category: "maintenance" as const, amount: "2500", description: "General maintenance", date: thisMonth(8) },
      // Previous months
      { propertyId: prop1.id, category: "electricity" as const, amount: "7800", description: `${lastMonth} electricity bill`, date: monthDay(-1, 1) },
      { propertyId: prop1.id, category: "water" as const, amount: "1900", description: `${lastMonth} water bill`, date: monthDay(-1, 1) },
      { propertyId: prop1.id, category: "staff" as const, amount: "15000", description: `${lastMonth} staff salary`, date: monthDay(-1, 1) },
    ];

    for (const ed of expenseData) {
      await db.insert(expenses).values({ ...ed, ownerId: owner.id });
    }

    // Visitors
    const today = new Date();
    const visitorData = [
      {
        tenantId: createdTenants[0].id,
        propertyId: prop1.id,
        visitorName: "Sandeep Kumar",
        visitorPhone: "9876501234",
        purpose: "Family Visit",
        expectedDate: new Date(today.setHours(14, 0, 0, 0)),
        expectedTime: "14:00",
        status: "approved" as const,
      },
      {
        tenantId: createdTenants[1].id,
        propertyId: prop1.id,
        visitorName: "Meera Singh",
        visitorPhone: "9876502345",
        purpose: "Friend Visit",
        expectedDate: new Date(),
        expectedTime: "16:00",
        status: "pending" as const,
      },
      {
        tenantId: createdTenants[2].id,
        propertyId: prop1.id,
        visitorName: "Vikram Patel",
        visitorPhone: "9876503456",
        purpose: "Package Delivery",
        expectedDate: new Date(),
        expectedTime: "11:00",
        status: "checked_in" as const,
        checkInTime: new Date(),
      },
      {
        tenantId: createdTenants[3].id,
        propertyId: prop1.id,
        visitorName: "Lakshmi Reddy",
        visitorPhone: "9876504567",
        purpose: "Interview",
        expectedDate: new Date(Date.now() - 86400000),
        expectedTime: "10:00",
        status: "checked_out" as const,
        checkInTime: new Date(Date.now() - 86400000),
        checkOutTime: new Date(Date.now() - 82800000),
      },
      {
        tenantId: createdTenants[4].id,
        propertyId: prop1.id,
        visitorName: "Arjun Mehta",
        visitorPhone: "9876505678",
        purpose: "Friend Visit",
        expectedDate: new Date(Date.now() + 86400000),
        expectedTime: "18:00",
        status: "pending" as const,
      },
    ];

    for (const vd of visitorData) {
      await db.insert(visitors).values(vd);
    }

    // Notices
    await db.insert(notices).values([
      {
        ownerId: owner.id,
        propertyId: prop1.id,
        title: `Electricity Maintenance - ${dayName(day(5))}`,
        description: `There will be a planned electricity maintenance on ${dayName(day(5))} from 10 AM to 2 PM. Please make necessary arrangements.`,
        publishDate: day(-2),
        expiryDate: day(6),
        isGlobal: false,
      },
      {
        ownerId: owner.id,
        title: "Water Supply Timings Updated",
        description: `Water supply timings have been updated to 6 AM - 9 AM and 6 PM - 9 PM effective from ${dayName(monthDay(0, 1))}.`,
        publishDate: monthDay(0, -3),
        isGlobal: true,
      },
      {
        ownerId: owner.id,
        propertyId: prop1.id,
        title: "New Gym Equipment Installed",
        description: "We have installed new gym equipment on the terrace. All residents can use it from 6 AM to 10 PM.",
        publishDate: day(-9),
        isGlobal: false,
      },
      {
        ownerId: owner.id,
        title: "Office Holiday Notice",
        description: `The office will be closed for a holiday on ${dayName(day(2))}. Security will be available 24/7.`,
        publishDate: day(-1),
        expiryDate: day(3),
        isGlobal: true,
      },
    ]);

    return apiResponse({ message: "Demo data loaded", logins });
  } catch (err) {
    console.error("Seed error:", err);
    if (started) {
      try {
        await removeDemoData(started, created);
      } catch (cleanupError) {
        console.error("Seed cleanup error:", cleanupError);
      }
    }
    return apiError("Failed to load demo data", 500);
  }
}

/** Undoes a failed load. Only touches rows belonging to users and properties the load created. */
async function removeDemoData(ownerId: string, created: { users: string[]; properties: string[] }) {
  const propertyIds = created.properties;
  const tenantIds = (await db.select({ id: tenants.id }).from(tenants).where(inArray(tenants.userId, created.users))).map(t => t.id);
  const roomIds = (await db.select({ id: rooms.id }).from(rooms).where(inArray(rooms.propertyId, propertyIds))).map(r => r.id);

  await db.delete(notices).where(eq(notices.ownerId, ownerId)); // there were none before the load
  await db.delete(visitors).where(inArray(visitors.propertyId, propertyIds));
  await db.delete(expenses).where(inArray(expenses.propertyId, propertyIds));
  await db.delete(complaints).where(inArray(complaints.propertyId, propertyIds));
  await db.delete(rentPayments).where(inArray(rentPayments.propertyId, propertyIds));
  await db.delete(kycDocuments).where(inArray(kycDocuments.tenantId, tenantIds));
  await db.delete(tenants).where(inArray(tenants.id, tenantIds));
  await db.delete(staffProfiles).where(inArray(staffProfiles.userId, created.users));
  await db.delete(beds).where(inArray(beds.roomId, roomIds));
  await db.delete(rooms).where(inArray(rooms.id, roomIds));
  await db.delete(properties).where(inArray(properties.id, propertyIds));
  await db.delete(users).where(inArray(users.id, created.users));
}
