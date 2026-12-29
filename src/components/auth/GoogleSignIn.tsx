"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/ui/Toast";

interface GoogleId {
  initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

function loadGoogle(): Promise<GoogleId> {
  if (window.google) return Promise.resolve(window.google.accounts.id);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => window.google ? resolve(window.google.accounts.id) : reject(new Error("Google did not load"));
    script.onerror = () => { script.remove(); reject(new Error("Google did not load")); };
    document.head.appendChild(script);
  });
}

/**
 * Google's own button. Shows nothing until GOOGLE_CLIENT_ID is set.
 * Without a role it only signs in existing accounts; with one it registers a new account.
 */
export function GoogleSignIn({ role, note }: { role?: string; note?: string }) {
  const { loginWithGoogle } = useAuth();
  const { error } = useToast();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const registering = role !== undefined;

  const signIn = async (credential: string) => {
    const result = await loginWithGoogle(credential, role);
    if (!result.success) error(result.error || "Google sign-in failed");
  };
  const signInRef = useRef(signIn);
  useEffect(() => { signInRef.current = signIn; });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await api.get<{ clientId: string | null }>("/api/auth/google");
      if (!res.data?.clientId) return;
      const google = await loadGoogle();
      if (cancelled || !buttonRef.current) return;
      google.initialize({ client_id: res.data.clientId, callback: r => signInRef.current(r.credential) });
      google.renderButton(buttonRef.current, { theme: "outline", size: "large", text: registering ? "signup_with" : "signin_with", width: 320 });
      setReady(true);
    })().catch(err => console.error("Google sign-in unavailable:", err));
    return () => { cancelled = true; };
  }, [registering]);

  return (
    <div className={ready ? "mt-5" : "hidden"}>
      <div className="flex items-center gap-3 mb-4 text-xs text-slate-500">
        <span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" />
      </div>
      <div ref={buttonRef} className="flex justify-center" />
      {note && <p className="mt-2 text-center text-xs text-slate-500">{note}</p>}
    </div>
  );
}
