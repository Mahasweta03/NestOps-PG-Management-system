"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { GatePass, type Pass } from "@/components/visitors/GatePass";
import { Logo } from "@/components/ui/Logo";

export default function PassPage() {
  const [pass, setPass] = useState<Pass | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const load = () => api.post<Pass>("/api/gate-pass", { token: window.location.hash.slice(1) }).then(
      res => {
        if (res.success && res.data) { setPass(res.data); setProblem(""); }
        else { setPass(null); setProblem(res.error || "Could not open the gate pass"); }
      },
      () => setProblem("Network error"),
    );
    load();
    const refresh = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("hashchange", load);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("hashchange", load);
    };
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col items-center p-6">
      <Logo className="my-6" />
      <div className="w-full max-w-sm">
        <h1 className="page-title text-center mb-4">Gate Pass</h1>
        {pass ? <GatePass pass={pass} /> : <p className="text-center text-slate-600" role="status">{problem || "Loading..."}</p>}
      </div>
    </main>
  );
}
