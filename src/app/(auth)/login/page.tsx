"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { AuthCard } from "@/components/auth/AuthCard";
import { useRedirectSignedIn } from "@/lib/use-redirect-signed-in";
import { useToast } from "@/components/ui/Toast";

export default function LoginPage() {
  const { login } = useAuth();
  useRedirectSignedIn();
  const { error: showError } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // True only on a new system that has no owner yet
  const [ownerSetup, setOwnerSetup] = useState(false);
  useEffect(() => {
    api.get<{ ownerSetup: boolean }>("/api/auth/register").then(res => setOwnerSetup(Boolean(res.data?.ownerSetup)), () => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const result = await login(email, password);
    setSubmitting(false);
    if (!result.success) {
      showError(result.error || "Login failed");
    }
  };

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your account">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="label" htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  className="input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="password">Password</label>
                  <Link href="/forgot-password" className="text-xs text-brand-600 font-medium hover:text-brand-700 mb-1">Forgot password?</Link>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPw ? "text" : "password"}
                    autoComplete="current-password"
                    className="input pr-10"
                    placeholder="••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPw ? "Hide password" : "Show password"}
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full justify-center py-2.5 text-base"
              >
                {submitting ? "Signing in…" : "Sign in"}
              </button>
            </form>

            <div className="mt-4 text-center text-sm text-slate-500">
              {ownerSetup ? (
                <>New system? <Link href="/register" className="text-brand-600 font-medium hover:text-brand-700">Set up the owner account</Link></>
              ) : "New here? Ask your PG owner for an invite."}
            </div>
    </AuthCard>
  );
}
