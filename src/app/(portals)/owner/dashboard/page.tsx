"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Users, TrendingUp, CreditCard, RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { StatusBadge, PriorityBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { StatCard } from "@/components/ui/StatCard";
import { RevenueChart } from "@/components/ui/Charts";
import { Breakdown, kycSegments, occupancySegments, rentSegments } from "@/components/ui/Breakdown";
import { SkeletonCard } from "@/components/ui/LoadingSpinner";

interface Analytics {
  summary: {
    properties: number;
    tenants: number;
    occupancyRate: number;
    pendingRent: number;
    totalRevenue: number;
    openComplaints: number;
    thisMonthExpenses: number;
  };
  monthlyRevenue: Array<{ month: string; revenue: number }>;
  occupancyOverview: { occupied: number; available: number; maintenance: number };
  expensesByCategory: Array<{ category: string; amount: number }>;
  rentSummary: { paid: number; pending: number; overdue: number };
  kycSummary: { verified: number; pending: number; rejected: number };
  recentComplaints: Array<{
    id: string; title: string; roomId: string | null; priority: string; status: string; createdAt: string;
  }>;
  pendingRents: Array<{
    id: string; tenantId: string; amount: string; dueDate: string; status: string;
  }>;
}

export default function OwnerDashboard() {
  const { user } = useAuth();
  const { success, error } = useToast();
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [demoLogins, setDemoLogins] = useState<{ name: string; role: string; email: string; password: string }[]>([]);

  const fetchData = async () => {
    setLoading(true);
    const res = await api.get<Analytics>("/api/analytics");
    if (res.success && res.data) setData(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const handleSeed = async () => {
    setSeeding(true);
    const res = await api.post<{ logins: typeof demoLogins }>("/api/seed", {});
    if (res.success && res.data) { success("Demo data loaded!"); setDemoLogins(res.data.logins); }
    else error(res.error || "Failed to load demo data");
    await fetchData();
    setSeeding(false);
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };

  return (
    <div className="space-y-6">
      <Modal isOpen={demoLogins.length > 0} onClose={() => setDemoLogins([])} title="Demo logins">
        <p className="text-sm text-slate-600 mb-4">Copy these now. They are shown only once.</p>
        <table className="w-full text-sm">
          <tbody>
            {demoLogins.map(l => (
              <tr key={l.email} className="border-b border-slate-100 last:border-0">
                <td className="py-2 text-slate-900">{l.name}<span className="block text-xs text-slate-500 capitalize">{l.role}</span></td>
                <td className="py-2 text-slate-600">{l.email}</td>
                <td className="py-2 font-mono text-right">{l.password}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title">
            {getGreeting()}, {user?.name?.split(" ")[0]}
          </h1>
          <p className="text-slate-500 mt-1 text-sm">Here&apos;s what&apos;s happening with your PG today.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={fetchData} className="btn-secondary" title="Refresh" aria-label="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
          {data?.summary.properties === 0 && (
            <button onClick={handleSeed} disabled={seeding} className="btn-primary text-sm">
              {seeding ? "Setting up..." : "Load demo data"}
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          <>
            <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
          </>
        ) : (
          <>
            <StatCard icon={Building2} label="Properties" value={data?.summary.properties || 0} sub="Active" href="/owner/properties" />
            <StatCard icon={Users} label="Tenants" value={data?.summary.tenants || 0} sub="Active" href="/owner/tenants" />
            <StatCard icon={TrendingUp} label="Occupancy" value={`${data?.summary.occupancyRate || 0}%`} sub="Beds occupied" href="/owner/rooms" />
            <StatCard icon={CreditCard} label="Pending rent" value={formatCurrency(data?.summary.pendingRent || 0)} sub="To be collected" tone="warning" href="/owner/rent" />
          </>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-5 lg:col-span-2">
          <h2 className="text-slate-900 mb-4">Monthly revenue</h2>
          <RevenueChart data={data?.monthlyRevenue || []} />
        </div>
        <div className="card p-5">
          <h2 className="text-slate-900">Beds</h2>
          <p className="mt-3 mb-5">
            <span className="text-4xl font-bold tracking-tight text-slate-900">{data?.summary.occupancyRate || 0}%</span>
            <span className="ml-2 text-sm text-slate-500">occupied</span>
          </p>
          {data && <Breakdown segments={occupancySegments(data.occupancyOverview)} emptyText="No beds yet" />}
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Complaints */}
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900">Recent complaints</h2>
            <Link href="/owner/complaints" className="text-sm font-medium text-brand-600 hover:text-brand-700">View all</Link>
          </div>
          {data?.recentComplaints && data.recentComplaints.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="table-th pl-0">Complaint</th>
                    <th className="table-th">Priority</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentComplaints.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="table-td pl-0 font-medium text-slate-900 truncate max-w-[180px]">{c.title}</td>
                      <td className="table-td"><PriorityBadge priority={c.priority} /></td>
                      <td className="table-td"><StatusBadge status={c.status} /></td>
                      <td className="table-td text-slate-500">{formatDate(c.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-8 text-slate-500 text-sm">No complaints yet</div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-slate-900">Rent records</h2>
              <Link href="/owner/rent" className="text-sm font-medium text-brand-600 hover:text-brand-700">View all</Link>
            </div>
            {data && <Breakdown segments={rentSegments(data.rentSummary)} emptyText="No rent records yet" />}
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-slate-900">KYC documents</h2>
              <Link href="/owner/kyc" className="text-sm font-medium text-brand-600 hover:text-brand-700">Review</Link>
            </div>
            {data && <Breakdown segments={kycSegments(data.kycSummary)} emptyText="No documents yet" />}
          </div>
        </div>
      </div>
    </div>
  );
}
