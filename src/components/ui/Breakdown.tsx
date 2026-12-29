import { CHART } from "@/lib/chart";

export interface Segment { label: string; value: number; color: string }

/** How a total splits into a few states: one bar, with every count written out below it. */
export function Breakdown({ segments, emptyText = "No data yet" }: { segments: Segment[]; emptyText?: string }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  if (total === 0) return <p className="py-6 text-center text-sm text-slate-500">{emptyText}</p>;
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 rounded-full overflow-hidden" aria-hidden="true">
        {segments.filter(s => s.value > 0).map(s => (
          <div key={s.label} title={`${s.label}: ${s.value}`} style={{ flexGrow: s.value, backgroundColor: s.color }} />
        ))}
      </div>
      <dl className="mt-4 space-y-2.5">
        {segments.map(s => (
          <div key={s.label} className="flex items-center gap-2 text-sm">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
            <dt className="text-slate-600">{s.label}</dt>
            <dd className="ml-auto font-semibold text-slate-900 tabular-nums">{s.value}</dd>
            <dd className="w-10 text-right text-xs text-slate-500 tabular-nums">{Math.round((s.value / total) * 100)}%</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export const occupancySegments = (o: { occupied: number; available: number; maintenance: number }): Segment[] => [
  { label: "Occupied", value: o.occupied, color: CHART.brand },
  { label: "Available", value: o.available, color: CHART.open },
  { label: "Maintenance", value: o.maintenance, color: CHART.warning },
];

export const rentSegments = (r: { paid: number; pending: number; overdue: number }): Segment[] => [
  { label: "Paid", value: r.paid, color: CHART.good },
  { label: "Pending", value: r.pending, color: CHART.warning },
  { label: "Overdue", value: r.overdue, color: CHART.bad },
];

export const kycSegments = (k: { verified: number; pending: number; rejected: number }): Segment[] => [
  { label: "Verified", value: k.verified, color: CHART.good },
  { label: "Pending review", value: k.pending, color: CHART.warning },
  { label: "Rejected", value: k.rejected, color: CHART.bad },
];
