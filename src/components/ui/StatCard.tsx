import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type Tone = "brand" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  brand: "bg-brand-50 text-brand-600",
  success: "bg-green-50 text-green-700",
  warning: "bg-amber-50 text-amber-700",
  danger: "bg-red-50 text-red-700",
};

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ElementType;
  tone?: Tone;
  /** Makes the whole card a link. */
  href?: string;
}

export function StatCard({ label, value, sub, icon: Icon, tone = "brand", href }: StatCardProps) {
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-slate-600">{label}</span>
        {Icon && <span className={cn("p-2 -mt-1 -mr-1 rounded-lg shrink-0", tones[tone])}><Icon className="w-4 h-4" /></span>}
      </span>
      <span className="block mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</span>
      {sub && <span className="block mt-1 text-xs text-slate-500">{sub}</span>}
    </>
  );
  if (!href) return <div className="stat-card">{body}</div>;
  return <Link href={href} className="stat-card block transition hover:border-brand-300 hover:shadow-raised">{body}</Link>;
}
