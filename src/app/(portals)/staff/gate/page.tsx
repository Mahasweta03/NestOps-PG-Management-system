"use client";
import { useState } from "react";
import { Camera, CheckCircle, LogIn, LogOut, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { QrScanner } from "@/components/visitors/QrScanner";
import { useToast } from "@/components/ui/Toast";

interface Result {
  valid: boolean; reason: string | null; action: "checked_in" | "checked_out" | null;
  visitor?: { id: string; name: string; phone: string; purpose: string; tenantName: string; roomNumber: string | null; expectedTime: string | null; checkInTime: string | null };
}

export default function GateCheckPage() {
  const { success, error } = useToast();
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const check = async (value: string) => {
    setScanning(false);
    setResult(null);
    setBusy(true);
    const res = await api.post<Result>("/api/gate-pass/check", { code: value }).catch(() => null);
    setBusy(false);
    if (res?.success && res.data) setResult(res.data);
    else error(res?.error || "Could not check the pass");
  };

  const confirm = async () => {
    if (!result?.visitor || !result.action) return;
    setBusy(true);
    const res = await api.put(`/api/visitors/${result.visitor.id}`, { status: result.action }).catch(() => null);
    setBusy(false);
    if (!res?.success) { error(res?.error || "Could not save"); return; }
    success(`${result.visitor.name} checked ${result.action === "checked_in" ? "in" : "out"}`);
    setResult(null);
    setCode("");
  };

  const visitor = result?.visitor;
  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h1 className="page-title">Gate Check</h1>
        <p className="text-slate-500 text-sm mt-1">Scan a visitor&apos;s gate pass or type its 6-digit code</p>
      </div>

      <div className="card p-5 space-y-4">
        {scanning && <QrScanner onScan={check} />}
        <button onClick={() => { setResult(null); setScanning(!scanning); }} className={`${scanning ? "btn-secondary" : "btn-primary"} w-full justify-center py-2.5`}>
          <Camera className="w-4 h-4" />{scanning ? "Stop camera" : "Scan QR code"}
        </button>
        <form onSubmit={e => { e.preventDefault(); check(code); }} className="flex gap-3">
          <input className="input flex-1 text-center text-lg tracking-widest tabular-nums" aria-label="6-digit code" placeholder="6-digit code"
            inputMode="numeric" autoComplete="off" pattern="[0-9]{3} ?[0-9]{3}" title="6 digits" maxLength={7} required
            value={code} onChange={e => setCode(e.target.value)} />
          <button type="submit" disabled={busy} className="btn-secondary">Check</button>
        </form>
      </div>

      {result && (
        <div role="status" className={`rounded-xl border-2 p-5 ${result.valid ? "border-green-500 bg-green-50" : "border-red-500 bg-red-50"}`}>
          <p className={`flex items-center gap-2 text-xl font-bold ${result.valid ? "text-green-800" : "text-red-800"}`}>
            {result.valid ? <CheckCircle className="w-6 h-6" /> : <XCircle className="w-6 h-6" />}
            {result.valid ? (result.action === "checked_out" ? "Valid, leaving" : "Valid") : "Not valid"}
          </p>
          {result.reason && <p className="mt-1 font-medium text-red-800">{result.reason}</p>}
          {visitor && (
            <div className="mt-4 text-slate-900">
              <p className="text-lg font-semibold">{visitor.name}</p>
              <p>Visiting {visitor.tenantName}{visitor.roomNumber ? ` in Room ${visitor.roomNumber}` : ""}</p>
              <p className="text-sm text-slate-600 mt-1">{visitor.phone} • {visitor.purpose}{visitor.expectedTime ? ` • Expected ${visitor.expectedTime}` : ""}</p>
            </div>
          )}
          {result.action && (
            <button onClick={confirm} disabled={busy} className="btn-primary w-full justify-center py-2.5 mt-5">
              {result.action === "checked_in" ? <><LogIn className="w-4 h-4" />Check In</> : <><LogOut className="w-4 h-4" />Check Out</>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
