"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth/AuthCard";
import { useToast } from "@/components/ui/Toast";
import { MIN_PASSWORD_LENGTH } from "@/lib/utils";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { success, error } = useToast();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) { error("Passwords do not match"); return; }
    setSaving(true);
    const res = await api.post("/api/auth/reset-password", { token: window.location.hash.slice(1), password })
      .catch(() => ({ success: false, error: "Network error" }));
    setSaving(false);
    if (!res.success) { error(res.error || "Could not reset the password"); return; }
    success("Password changed! Sign in with your new password.");
    router.replace("/login");
  };

  return (
    <AuthCard title="Choose a new password" subtitle="Use at least 6 characters.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="password">New Password</label>
          <input id="password" type="password" className="input" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH}
            value={password} onChange={e => setPassword(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="confirm-password">Confirm New Password</label>
          <input id="confirm-password" type="password" className="input" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH}
            value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
        </div>
        <button type="submit" disabled={saving} className="btn-primary w-full justify-center py-2.5 text-base">
          {saving ? "Saving..." : "Change Password"}
        </button>
      </form>
      <div className="mt-4 text-center text-sm">
        <Link href="/forgot-password" className="text-brand-600 font-medium hover:text-brand-700">Request a new link</Link>
      </div>
    </AuthCard>
  );
}
