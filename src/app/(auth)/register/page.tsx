"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Home, User } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { AuthCard } from "@/components/auth/AuthCard";
import { GoogleSignIn } from "@/components/auth/GoogleSignIn";
import { useRedirectSignedIn } from "@/lib/use-redirect-signed-in";
import { useToast } from "@/components/ui/Toast";

const roles = [
  { value: "owner", label: "PG Owner", desc: "Manage properties & tenants", icon: Home },
  { value: "tenant", label: "Tenant", desc: "View room, rent & more", icon: User },
];

export default function RegisterPage() {
  const { register } = useAuth();
  useRedirectSignedIn();
  const { error: showError } = useToast();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", confirmPassword: "", role: "tenant" });
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // True only on a new system that has no owner yet
  const [ownerSetup, setOwnerSetup] = useState(false);
  useEffect(() => {
    api.get<{ ownerSetup: boolean }>("/api/auth/register").then(res => setOwnerSetup(Boolean(res.data?.ownerSetup)), () => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      showError("Passwords do not match");
      return;
    }
    if (form.password.length < 6) {
      showError("Password must be at least 6 characters");
      return;
    }
    setSubmitting(true);
    const result = await register(form);
    setSubmitting(false);
    if (!result.success) {
      showError(result.error || "Registration failed");
    }
  };

  return (
    <AuthCard wide title="Create account" subtitle={ownerSetup ? "Set up NestOps as the owner, or join as a tenant" : "Register as a tenant"}>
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

            {ownerSetup && (
              <div>
                <label className="label">Select Your Role</label>
                <div className="grid grid-cols-2 gap-3">
                  {roles.map(role => {
                    const Icon = role.icon;
                    const isSelected = form.role === role.value;
                    return (
                      <button
                        key={role.value}
                        type="button"
                        onClick={() => setForm(p => ({ ...p, role: role.value }))}
                        className={`p-3 rounded-xl border-2 text-left transition-all ${
                          isSelected
                            ? "border-brand-500 bg-brand-50"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <Icon className={`w-5 h-5 mb-1 ${
                          isSelected
                            ? "text-brand-600"
                            : "text-slate-400"
                        }`} />
                        <div className="font-medium text-xs text-slate-900">{role.label}</div>
                        <div className="text-xs text-slate-500">{role.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full justify-center py-2.5 text-base">
              {submitting ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <GoogleSignIn role={form.role} note={`You'll be registered as: ${roles.find(r => r.value === form.role)?.label}`} />

          <p className="mt-4 text-center text-xs text-slate-500">Staff join by invitation. Ask your PG owner to send you one.</p>
          <div className="mt-4 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="text-brand-600 font-medium hover:text-brand-700">Sign in</Link>
          </div>
    </AuthCard>
  );
}
