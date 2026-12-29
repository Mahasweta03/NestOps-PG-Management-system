"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth/AuthCard";
import { useToast } from "@/components/ui/Toast";

export default function ForgotPasswordPage() {
  const { error } = useToast();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    const res = await api.post("/api/auth/forgot-password", { email }).catch(() => ({ success: false, error: "Network error" }));
    setSending(false);
    if (res.success) setSent(true);
    else error(res.error || "Could not send the reset link");
  };

  return (
    <AuthCard
      title={sent ? "Check your email" : "Forgot password?"}
      subtitle={sent ? `If ${email} has an account, we've sent it a link to choose a new password.` : "We'll email you a link to choose a new one."}
    >
      {sent ? (
        <p className="text-sm text-slate-600">The link expires in 1 hour. If you don&apos;t see it, check your spam folder.</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email address</label>
            <input id="email" type="email" className="input" placeholder="you@example.com" autoComplete="email"
              value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <button type="submit" disabled={sending} className="btn-primary w-full justify-center py-2.5 text-base">
            {sending ? "Sending..." : "Send Reset Link"}
          </button>
        </form>
      )}
      <div className="mt-4 text-center text-sm">
        <Link href="/login" className="text-brand-600 font-medium hover:text-brand-700">Back to sign in</Link>
      </div>
    </AuthCard>
  );
}
