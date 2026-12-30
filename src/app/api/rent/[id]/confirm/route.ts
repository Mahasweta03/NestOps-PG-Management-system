import { NextRequest } from "next/server";
import { db, and, eq } from "@/db/query-builder";
import { rentPayments, tenants } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { razorpayKeys, syncOrder, validSignature } from "@/lib/razorpay";
import { apiResponse, apiError } from "@/lib/utils";

/** Checks with Razorpay whether the tenant's payment went through. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Forbidden", 403);
    const keys = razorpayKeys();
    if (!keys) return apiError("Online payment is not set up yet", 503);

    const { id } = await params;
    const { paymentId, signature } = await req.json();
    const [tenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
    const [rent] = tenant
      ? await db.select().from(rentPayments).where(and(eq(rentPayments.id, id), eq(rentPayments.tenantId, tenant.id)))
      : [];
    if (!rent?.gatewayOrderId) return apiError("Payment not found", 404);
    if (paymentId && !validSignature(`${rent.gatewayOrderId}|${paymentId}`, signature, keys.keySecret)) {
      return apiError("Payment could not be verified", 400);
    }

    return apiResponse({ paid: rent.status === "paid" || await syncOrder(rent.gatewayOrderId) });
  } catch (err) {
    console.error("Rent confirm error:", err);
    return apiError("Could not check the payment", 502);
  }
}
