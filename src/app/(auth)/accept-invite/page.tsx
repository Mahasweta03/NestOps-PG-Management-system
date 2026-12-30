"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { AuthCard } from "@/components/auth/AuthCard";
import { useToast } from "@/components/ui/Toast";
import { MIN_PASSWORD_LENGTH } from "@/lib/utils";

interface Invite { name: string; email: string; role: "staff" | "tenant"; propertyName: string }

export default function AcceptInvitePage() {
  const router = useRouter();
  const { login } = useAuth();
  const { error } = useToast();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [problem, setProblem] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", password: "", confirmPassword: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.post<Invite>("/api/auth/accept-invite", { token: window.location.hash.slice(1) }).then(
      res => {
        if (!res.success || !res.data) { setProblem(res.error || "Could not open the invite"); return; }
        setInvite(res.data);
        setForm(f => ({ ...f, name: res.data!.name }));
      },
      () => setProblem("Network error"),
    );
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    if (form.password !== form.confirmPassword) { error("Passwords do not match"); return; }
    setSaving(true);
    const res = await api.post("/api/auth/accept-invite", { token: window.location.hash.slice(1), name: form.name, phone: form.phone, password: form.password })
      .catch(() => ({ success: false, error: "Network error" }));
    if (!res.success) { setSaving(false); error(res.error || "Could not create the account"); return; }
    const signedIn = await login(invite.email, form.password);
    router.replace(signedIn.success ? `/${invite.role}/dashboard` : "/login");
  };

  if (!invite) {
    return (
      <AuthCard title="Your invite" subtitle={problem || "Checking your invite..."}>
        {problem && <Link href="/login" className="text-sm text-brand-600 font-medium hover:text-brand-700">Go to sign in</Link>}
      </AuthCard>
    );
  }

  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }) });
  return (
    <AuthCard title={invite.role === "staff" ? "Create your staff account" : "Create your account"}
      subtitle={invite.role === "staff" ? `You'll manage visitors for ${invite.propertyName}.` : `Welcome to ${invite.propertyName}.`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">Email address</label>
          <input id="email" type="email" className="input bg-slate-50" autoComplete="username" value={invite.email} readOnly />
        </div>
        <div>
          <label className="label" htmlFor="name">Full Name</label>
          <input id="name" className="input" required {...field("name")} />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone</label>
          <input id="phone" className="input" {...field("phone")} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" className="input" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required {...field("password")} />
        </div>
        <div>
          <label className="label" htmlFor="confirm-password">Confirm Password</label>
          <input id="confirm-password" type="password" className="input" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required {...field("confirmPassword")} />
        </div>
        <button type="submit" disabled={saving} className="btn-primary w-full justify-center py-2.5 text-base">
          {saving ? "Creating account..." : "Create Account"}
        </button>
      </form>
    </AuthCard>
  );
}
