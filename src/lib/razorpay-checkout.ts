import { inAndroidApp } from "@/lib/android-app";
import { api } from "@/lib/api";

interface CheckoutResponse { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void } }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error("Could not load the payment page. Check your internet connection.")); };
    document.head.appendChild(script);
  });
}

/** Opens the payment window. Resolves to true once the rent is paid, false if the tenant closed it. */
export async function payRent(rentId: string, description: string, user: { name?: string; email?: string; phone?: string | null } | null): Promise<boolean> {
  const started = await api.post<{ paid: boolean; keyId: string; orderId: string; amount: number }>(`/api/rent/${rentId}/checkout`, {});
  if (!started.success || !started.data) throw new Error(started.error || "Could not start the payment");
  const checkout = started.data;
  if (checkout.paid) return true;
  await loadCheckout();

  const response = await new Promise<CheckoutResponse | null>(resolve => {
    new window.Razorpay!({
      key: checkout.keyId,
      order_id: checkout.orderId,
      amount: checkout.amount,
      currency: "INR",
      name: "NestOps",
      description,
      prefill: { name: user?.name, email: user?.email, contact: user?.phone || undefined },
      // Lets the Android app open GPay, PhonePe and other UPI apps from inside it.
      ...(inAndroidApp() && { webview_intent: true }),
      theme: { color: "#2563eb" },
      // UPI apps (GPay, PhonePe, Paytm...) first, then the other methods.
      config: { display: { blocks: { upi: { name: "Pay with UPI", instruments: [{ method: "upi" }] } }, sequence: ["block.upi"], preferences: { show_default_blocks: true } } },
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });

  const confirmed = await api.post<{ paid: boolean }>(`/api/rent/${rentId}/confirm`, response
    ? { paymentId: response.razorpay_payment_id, signature: response.razorpay_signature }
    : {});
  if (confirmed.data?.paid) return true;
  if (response) throw new Error("Payment received by Razorpay but not confirmed yet. Do not pay again; refresh in a few minutes.");
  return false;
}
