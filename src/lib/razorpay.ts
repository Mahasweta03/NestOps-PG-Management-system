import { createHmac, timingSafeEqual } from "crypto";
import { execute, query, mssql } from "@/db";
import { notifyOwner } from "@/lib/notify";

interface RazorpayPayment { id: string; amount: number; currency: string; status: string; method: string }

export class RazorpayError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Keys come from the Razorpay dashboard. Without them online payment is switched off. */
export function razorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  return keyId && keySecret ? { keyId, keySecret } : null;
}

/** Razorpay amounts are in paise. */
export const toPaise = (amount: string | number) => Math.round(Number(amount) * 100);

export async function razorpay<T>(path: string, body?: unknown): Promise<T> {
  const keys = razorpayKeys();
  if (!keys) throw new RazorpayError("Razorpay is not configured", 503);
  const res = await fetch(`${process.env.RAZORPAY_API_URL || "https://api.razorpay.com"}/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new RazorpayError(data?.error?.description || "Razorpay request failed", res.status);
  return data as T;
}

export function validSignature(content: string, signature: unknown, secret: string): boolean {
  if (typeof signature !== "string") return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(content).digest("hex"));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Asks Razorpay whether an order was paid and, if so, marks its rent record as paid.
 * Razorpay is always asked directly, so nothing the browser sends can mark rent as paid.
 * Safe to call any number of times.
 */
export async function syncOrder(orderId: string): Promise<boolean> {
  const order = { value: orderId, type: mssql.NVarChar };
  const [rent] = await query<{ amount: number; property_id: string; tenant: string }>(
    "SELECT r.amount, r.property_id, t.name AS tenant FROM rent_payments r JOIN tenants t ON t.id = r.tenant_id WHERE gateway_order_id = @order", { order }
  );
  if (!rent) return false;

  const { items } = await razorpay<{ items: RazorpayPayment[] }>(`/orders/${encodeURIComponent(orderId)}/payments`);
  const correct = items.filter(p => p.currency === "INR" && p.amount === toPaise(rent.amount));
  let payment = correct.find(p => p.status === "captured");
  if (!payment) {
    // Authorized money is returned to the payer unless it is captured.
    const authorized = correct.find(p => p.status === "authorized");
    if (!authorized) return false;
    payment = await razorpay<RazorpayPayment>(
      `/payments/${encodeURIComponent(authorized.id)}/capture`, { amount: authorized.amount, currency: "INR" }
    );
    if (payment.status !== "captured") return false;
  }

  const method = payment.method === "upi" ? "upi" : payment.method === "netbanking" ? "bank_transfer" : "other";
  const result = await execute(
    `UPDATE rent_payments
     SET status = 'paid', paid_date = SYSUTCDATETIME(), payment_method = @method, gateway_payment_id = @payment, updated_at = GETDATE()
     WHERE gateway_order_id = @order AND gateway_payment_id IS NULL`,
    { order, method: { value: method, type: mssql.NVarChar }, payment: { value: payment.id, type: mssql.NVarChar } }
  );
  if (result.rowsAffected[0]) {
    await notifyOwner(rent.property_id, "rent", { title: "Rent paid online", body: `${rent.tenant} paid ₹${Number(rent.amount).toLocaleString("en-IN")}`, link: "/owner/rent" });
  }
  return true;
}
