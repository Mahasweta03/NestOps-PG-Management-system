import { NextRequest } from "next/server";
import { db, and, eq } from "@/db/query-builder";
import { execute, query, mssql } from "@/db";
import { rentPayments, tenants } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { razorpay, razorpayKeys, RazorpayError, syncOrder, toPaise } from "@/lib/razorpay";
import { apiResponse, apiError } from "@/lib/utils";

/** Starts an online payment for the tenant's own rent and returns what Razorpay Checkout needs. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Forbidden", 403);
    const keys = razorpayKeys();
    if (!keys) return apiError("Online payment is not set up yet. Please contact your PG owner.", 503);

    const { id } = await params;
    const [tenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
    const [rent] = tenant
      ? await db.select().from(rentPayments).where(and(eq(rentPayments.id, id), eq(rentPayments.tenantId, tenant.id)))
      : [];
    if (!rent) return apiError("Rent record not found", 404);
    if (rent.status === "paid") return apiError("This rent is already paid", 409);

    const amount = toPaise(rent.amount);
    let orderId: string | null = rent.gatewayOrderId;
    if (orderId) {
      try {
        // The last attempt may have succeeded without the browser reporting back.
        if (await syncOrder(orderId)) return apiResponse({ paid: true });
      } catch (err) {
        // Unknown order, e.g. after switching from test to live keys: start a new one.
        if (!(err instanceof RazorpayError) || ![400, 404].includes(err.status)) throw err;
        orderId = null;
      }
    }

    if (!orderId) {
      const order = await razorpay<{ id: string }>("/orders", { amount, currency: "INR", receipt: rent.id });
      // Only one order is kept per rent record. An order can be paid once, so rent cannot be paid twice.
      await execute(
        `UPDATE rent_payments SET gateway_order_id = @order, updated_at = GETDATE()
         WHERE id = @id AND ISNULL(gateway_order_id, '') = @previous`,
        {
          id:       { value: rent.id,                   type: mssql.NVarChar },
          order:    { value: order.id,                  type: mssql.NVarChar },
          previous: { value: rent.gatewayOrderId ?? "", type: mssql.NVarChar },
        }
      );
      const [saved] = await query<{ gateway_order_id: string }>(
        "SELECT gateway_order_id FROM rent_payments WHERE id = @id", { id: { value: rent.id, type: mssql.NVarChar } }
      );
      orderId = saved.gateway_order_id;
    }

    return apiResponse({ paid: false, keyId: keys.keyId, orderId, amount });
  } catch (err) {
    console.error("Rent checkout error:", err);
    return apiError("Could not start the payment. Please try again.", 502);
  }
}
