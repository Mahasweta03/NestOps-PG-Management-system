"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART, axisProps, formatThousands, tooltipStyle } from "@/lib/chart";
import { formatCurrency } from "@/lib/utils";

export function RevenueChart({ data, height = 240 }: { data: Array<{ month: string; revenue: number }>; height?: number }) {
  if (data.length === 0) return <p className="flex items-center justify-center text-sm text-slate-500" style={{ height }}>No revenue data yet</p>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis dataKey="month" {...axisProps} dy={6} />
        <YAxis {...axisProps} width={56} tickFormatter={formatThousands} />
        <Tooltip contentStyle={tooltipStyle} formatter={v => [formatCurrency(Number(v ?? 0)), "Revenue"]} />
        <Area type="linear" dataKey="revenue" stroke={CHART.brand} strokeWidth={2} fill={CHART.brand} fillOpacity={0.1} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Amounts per category, largest first. */
export function CategoryChart({ data }: { data: Array<{ name: string; amount: number }> }) {
  const sorted = [...data].sort((a, b) => b.amount - a.amount);
  return (
    <ResponsiveContainer width="100%" height={sorted.length * 38 + 12}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 0, right: 72, left: 0, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" {...axisProps} width={92} />
        <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={tooltipStyle} formatter={v => [formatCurrency(Number(v ?? 0)), "Amount"]} />
        <Bar dataKey="amount" fill={CHART.brand} barSize={16} radius={[0, 4, 4, 0]}
          label={{ position: "right", fontSize: 12, fill: "#334155", formatter: (v: unknown) => formatCurrency(Number(v ?? 0)) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
