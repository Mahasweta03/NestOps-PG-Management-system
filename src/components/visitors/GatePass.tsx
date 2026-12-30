"use client";
import { giveFileToApp, inAndroidApp } from "@/lib/android-app";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { formatDate } from "@/lib/utils";

export interface Pass {
  state: "valid" | "not_yet" | "expired" | "inside" | "used" | "cancelled";
  link: string | null; code: string | null;
  visitorName: string; tenantName: string; propertyName: string; expectedDate: string; expectedTime: string | null;
}

const messages: Record<Pass["state"], { text: string; style: string }> = {
  valid: { text: "Valid today", style: "bg-green-50 text-green-800" },
  not_yet: { text: "Valid on the date below", style: "bg-brand-50 text-brand-800" },
  inside: { text: "Checked in. Show this again when leaving.", style: "bg-brand-50 text-brand-800" },
  used: { text: "This pass has been used", style: "bg-slate-100 text-slate-700" },
  expired: { text: "This pass has expired", style: "bg-red-50 text-red-800" },
  cancelled: { text: "This visit was cancelled", style: "bg-red-50 text-red-800" },
};

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;
const when = (pass: Pass) => formatDate(pass.expectedDate) + (pass.expectedTime ? `, around ${pass.expectedTime}` : "");

export function GatePass({ pass }: { pass: Pass }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (pass.link) QRCode.toDataURL(pass.link, { width: 480, margin: 2 }).then(setQr, () => {});
  }, [pass.link]);
  const message = messages[pass.state];

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden text-center bg-white">
      <p className={`px-4 py-2.5 text-sm font-semibold ${message.style}`}>{message.text}</p>
      <div className="p-5">
        {pass.code && (
          <>
            <div className="w-56 h-56 mx-auto">
              {/* eslint-disable-next-line @next/next/no-img-element -- generated in the browser */}
              {qr && <img src={qr} alt="Gate pass QR code" className="w-full h-full" />}
            </div>
            <p className="text-3xl font-bold tracking-widest tabular-nums text-slate-900 mt-1" data-testid="pass-code">{spaced(pass.code)}</p>
            <p className="text-xs text-slate-500 mt-1">Show the QR code or tell the guard this number</p>
          </>
        )}
        <dl className="mt-5 space-y-2 text-sm text-left">
          {[["Visitor", pass.visitorName], ["Visiting", pass.tenantName], ["Property", pass.propertyName], ["Date", when(pass)]].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4"><dt className="text-slate-500">{label}</dt><dd className="font-medium text-slate-900 text-right break-words min-w-0">{value}</dd></div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Saves the pass as a picture, for visitors who cannot open the link. */
export async function downloadPass(pass: Pass) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 860;
  const draw = canvas.getContext("2d")!;
  const line = (value: string, y: number, font: string, color = "#0f172a") => {
    draw.font = `${font} system-ui, sans-serif`;
    draw.fillStyle = color;
    draw.fillText(value, 320, y, 580);
  };
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, pass.link!, { width: 400, margin: 2 });
  draw.fillStyle = "#ffffff";
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.textAlign = "center";
  line("NestOps Gate Pass", 60, "bold 32px");
  draw.drawImage(qr, 120, 85, 400, 400);
  line(spaced(pass.code!), 545, "bold 56px");
  line(pass.visitorName, 620, "bold 32px");
  line(`Visiting ${pass.tenantName}`, 668, "26px", "#475569");
  line(pass.propertyName, 708, "26px", "#475569");
  line(when(pass), 748, "26px", "#475569");
  line("One entry and one exit on this date", 810, "20px", "#64748b");
  if (inAndroidApp()) {
    const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (image) await giveFileToApp(image, `gate-pass-${pass.code}`, true);
    return;
  }
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `gate-pass-${pass.code}.png`;
  link.click();
}

/** Opens WhatsApp with the message written; the tenant still has to press send. */
export function whatsAppLink(pass: Pass, phone: string) {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  const message = `Hi ${pass.visitorName}, here is your gate pass to visit ${pass.tenantName} at ${pass.propertyName} on ${when(pass)}.\n\nGate code: ${pass.code}\n${pass.link}\n\nPlease show it to the guard when you arrive and when you leave.`;
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(message)}`;
}
