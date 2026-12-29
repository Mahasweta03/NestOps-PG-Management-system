"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { StatCard } from "@/components/ui/StatCard";
import { CategoryChart, RevenueChart } from "@/components/ui/Charts";
import { Breakdown, kycSegments, occupancySegments, rentSegments } from "@/components/ui/Breakdown";
import { PageLoader } from "@/components/ui/LoadingSpinner";

interface Analytics {
  summary: { properties: number; tenants: number; occupancyRate: number; pendingRent: number; totalRevenue: number; openComplaints: number; totalExpenses: number; netRevenue: number; };
  monthlyRevenue: Array<{ month: string; revenue: number }>;
  occupancyOverview: { occupied: number; available: number; maintenance: number };
  expensesByCategory: Array<{ category: string; amount: number }>;
  rentSummary: { paid: number; pending: number; overdue: number };
  kycSummary: { verified: number; pending: number; rejected: number };
}

const catLabels: Record<string, string> = {
  electricity: "Electricity", water: "Water", maintenance: "Maintenance",
  cleaning: "Cleaning", internet: "Internet", staff: "Staff", other: "Other",
};

export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<Analytics>("/api/analytics").then(res => {
      if (res.success && res.data) setData(res.data);
      setLoading(false);
    });
  }, []);

  if (loading) return <PageLoader />;

  const expData = data?.expensesByCategory.map(e => ({ name: catLabels[e.category] || e.category, amount: e.amount })) || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Reports & Analytics</h1>
        <p className="text-slate-500 text-sm mt-1">Comprehensive insights for your PG business</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Revenue" value={formatCurrency(data?.summary.totalRevenue || 0)} />
        <StatCard label="Total Expenses" value={formatCurrency(data?.summary.totalExpenses || 0)} />
        <StatCard label="Net Revenue" value={formatCurrency(data?.summary.netRevenue || 0)} />
        <StatCard label="Pending Rent" value={formatCurrency(data?.summary.pendingRent || 0)} />
        <StatCard label="Occupancy Rate" value={`${data?.summary.occupancyRate || 0}%`} />
        <StatCard label="Active Tenants" value={data?.summary.tenants || 0} />
        <StatCard label="Properties" value={data?.summary.properties || 0} />
        <StatCard label="Open Complaints" value={data?.summary.openComplaints || 0} />
      </div>

      <div className="card p-5">
        <h2 className="text-slate-900 mb-4">Monthly revenue</h2>
        <RevenueChart data={data?.monthlyRevenue || []} height={280} />
      </div>

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card p-5">
            <h2 className="text-slate-900 mb-5">Beds</h2>
            <Breakdown segments={occupancySegments(data.occupancyOverview)} />
          </div>
          <div className="card p-5">
            <h2 className="text-slate-900 mb-5">Rent records</h2>
            <Breakdown segments={rentSegments(data.rentSummary)} />
          </div>
          <div className="card p-5">
            <h2 className="text-slate-900 mb-5">KYC documents</h2>
            <Breakdown segments={kycSegments(data.kycSummary)} />
          </div>
        </div>
      )}

      {expData.length > 0 && (
        <div className="card p-5">
          <h2 className="text-slate-900 mb-4">Expenses by category</h2>
          <CategoryChart data={expData} />
        </div>
      )}
    </div>
  );
}
