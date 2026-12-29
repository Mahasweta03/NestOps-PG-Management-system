"use client";
import { useEffect, useState } from "react";
import { CreditCard, MessageSquare, ShieldCheck, UserCheck, Bell, ChevronRight, FileText, Megaphone, User, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency, formatDate } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { PageLoader } from "@/components/ui/LoadingSpinner";

interface TenantProfile {
  id: string; status: string; rentAmount: string | null; moveInDate: string | null;
  user: { name: string; email: string; phone: string | null } | null;
  property: { name: string; city: string } | null;
  room: { roomNumber: string } | null;
  bed: { bedNumber: number } | null;
  kycVerified: number; kycTotal: number;
  kycDocuments: Array<{ status: string }>;
  pendingRent: { amount: string; dueDate: string; status: string } | null;
  complaints: Array<{ status: string }>;
  visitors: Array<{ status: string }>;
  notices: Array<{ id: string; title: string; publishDate: string; description: string }>;
}

export default function TenantDashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<TenantProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<TenantProfile>("/api/tenants/me").then(res => {
      if (res.success && res.data) setProfile(res.data);
      setLoading(false);
    });
  }, []);

  if (loading) return <PageLoader />;

  const openComplaints = profile?.complaints.filter(c => !["closed", "resolved"].includes(c.status)).length || 0;
  const upcomingVisitors = profile?.visitors.filter(v => v.status === "pending" || v.status === "approved").length || 0;

  return (
    <div className="space-y-6">
      <div className="bg-brand-900 rounded-xl p-6 lg:p-8 text-white">
        <h1 className="text-2xl font-bold">Welcome, {profile?.user?.name?.split(" ")[0] || user?.name?.split(" ")[0]}</h1>
        {profile?.room ? (
          <dl className="flex flex-wrap gap-x-10 gap-y-4 mt-5">
            {[
              { label: "Property", value: profile.property?.name },
              { label: "Room", value: profile.room.roomNumber },
              { label: "Bed", value: profile.bed?.bedNumber },
            ].filter(item => item.value).map(item => (
              <div key={item.label}>
                <dt className="text-xs text-brand-200">{item.label}</dt>
                <dd className="font-semibold">{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-brand-200 text-sm mt-1">Room not yet assigned. Please contact your PG owner.</p>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard href="/tenant/rent" icon={CreditCard} tone="warning" label="Rent due" value={formatCurrency(profile?.pendingRent?.amount || 0)}
          sub={profile?.pendingRent
            ? <span className="flex flex-wrap items-center gap-2">Due {formatDate(profile.pendingRent.dueDate)} <StatusBadge status={profile.pendingRent.status} /></span>
            : "Nothing to pay"} />
        <StatCard href="/tenant/complaints" icon={MessageSquare} label="Complaints" value={openComplaints} sub="Open" />
        <StatCard href="/tenant/kyc" icon={ShieldCheck} tone="success" label="KYC documents" value={`${profile?.kycVerified || 0}/${profile?.kycTotal || 4}`} sub="Verified" />
        <StatCard href="/tenant/visitors" icon={UserCheck} label="Visitors" value={upcomingVisitors} sub="Upcoming" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Notices */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-brand-600" />Notices
            </h2>
            <Link href="/tenant/notices" className="text-xs text-brand-600 hover:underline flex items-center gap-1">
              View All <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          {profile?.notices && profile.notices.length > 0 ? (
            <div className="space-y-3">
              {profile.notices.slice(0, 3).map(n => (
                <div key={n.id} className="p-3 rounded-lg border border-slate-200">
                  <p className="font-medium text-slate-900 text-sm">{n.title}</p>
                  <p className="text-xs text-slate-500 mt-1">{formatDate(n.publishDate)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 text-center py-4">No notices</p>
          )}
        </div>

        {/* Quick Links */}
        <div className="card p-5">
          <h2 className="font-semibold text-slate-900 mb-4">Quick actions</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              { href: "/tenant/rent", icon: CreditCard, label: "Pay rent" },
              { href: "/tenant/complaints", icon: Wrench, label: "Raise a complaint" },
              { href: "/tenant/visitors", icon: Users, label: "Register a visitor" },
              { href: "/tenant/kyc", icon: FileText, label: "KYC documents" },
              { href: "/tenant/profile", icon: User, label: "My profile" },
              { href: "/tenant/notices", icon: Megaphone, label: "All notices" },
            ].map(({ href, icon: Icon, label }) => (
              <Link key={href} href={href} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3.5 text-sm font-medium text-slate-700 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800">
                <Icon className="w-4 h-4 shrink-0 text-brand-600" />{label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
