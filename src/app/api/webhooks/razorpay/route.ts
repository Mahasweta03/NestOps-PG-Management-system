import { NextRequest } from "next/server";
import { syncOrder, validSignature } from "@/lib/razorpay";
import { apiResponse, apiError } from "@/lib/utils";

/** Razorpay calls this when a payment succeeds, even if the tenant closed the page. */
export async function POST(req: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return apiError("Webhook is not configured", 503);

  const body = await req.text(); // the signature covers the exact bytes sent
  if (!validSignature(body, req.headers.get("x-razorpay-signature"), secret)) return apiError("Invalid signature", 400);

  try {
    const orderId = JSON.parse(body)?.payload?.payment?.entity?.order_id;
    if (typeof orderId === "string") await syncOrder(orderId);
    return apiResponse({ received: true });
  } catch (err) {
    console.error("Razorpay webhook error:", err);
    return apiError("Failed to process webhook", 500); // Razorpay retries
  }
}
