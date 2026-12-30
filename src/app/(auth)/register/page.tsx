"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { AuthCard } from "@/components/auth/AuthCard";
import { useRedirectSignedIn } from "@/lib/use-redirect-signed-in";
import { useToast } from "@/components/ui/Toast";
import { MIN_PASSWORD_LENGTH } from "@/lib/utils";

export default function RegisterPage() {
  const { register } = useAuth();
  useRedirectSignedIn();
  const { error: showError } = useToast();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", confirmPassword: "" });
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // True only on a new system that has no owner yet
  const [ownerSetup, setOwnerSetup] = useState<boolean | null>(null);
  useEffect(() => {
    api.get<{ ownerSetup: boolean }>("/api/auth/register").then(res => setOwnerSetup(Boolean(res.data?.ownerSetup)), () => setOwnerSetup(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      showError("Passwords do not match");
      return;
    }
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      showError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
      return;
    }
    setSubmitting(true);
    const result = await register(form);
    setSubmitting(false);
    if (!result.success) {
      showError(result.error || "Registration failed");
    }
  };

  if (!ownerSetup) {
    return (
      <AuthCard title="Accounts are by invitation" subtitle={ownerSetup === null ? "Checking..." : "Ask your PG owner for an invite. The email has a link to create your account."}>
        <Link href="/login" className="text-sm text-brand-600 font-medium hover:text-brand-700">Go to sign in</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard wide title="Set up NestOps" subtitle="Create the owner account. Staff and tenants join by invitation.">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Full Name</label>
                <input className="input" placeholder="Rahul Sharma" value={form.name}
                  onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
              </div>
              <div>
                <label className="label">Phone</label>
                <input className="input" placeholder="+91 98765 43210" value={form.phone}
                  onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} />
              </div>
            </div>

            <div>
              <label className="label">Email address</label>
              <input type="email" className="input" placeholder="you@example.com" value={form.email}
                onChange={e => setForm(p => ({ ...p, email: e.target.value }))} required />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Password</label>
                <div className="relative">
                  <input type={showPw ? "text" : "password"} className="input pr-10" placeholder="••••••••"
                    value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))} required />
                  <button type="button" onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="label">Confirm Password</label>
                <input type="password" className="input" placeholder="••••••••"
                  value={form.confirmPassword} onChange={e => setForm(p => ({ ...p, confirmPassword: e.target.value }))} required />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full justify-center py-2.5 text-base">
              {submitting ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <div className="mt-4 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="text-brand-600 font-medium hover:text-brand-700">Sign in</Link>
          </div>
    </AuthCard>
  );
}
