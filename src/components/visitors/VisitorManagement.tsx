"use client";
import { useEffect, useState } from "react";
import { UserCheck, CheckCircle, XCircle, LogIn, LogOut } from "lucide-react";
import { api } from "@/lib/api";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface Visitor {
  id: string; visitorName: string; visitorPhone: string; purpose: string; expectedDate: string;
  expectedTime: string | null; status: string; checkInTime: string | null; checkOutTime: string | null;
  tenantName: string; roomNumber: string; propertyName: string;
}

export function VisitorManagement() {
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const { success, error } = useToast();

  const fetchData = async () => {
    setLoading(true);
    const res = await api.get<Visitor[]>("/api/visitors");
    if (res.success && res.data) setVisitors(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const updateStatus = async (id: string, status: string) => {
    const res = await api.put(`/api/visitors/${id}`, { status });
    if (res.success) { success(`Visitor ${status.replace("_", " ")}`); fetchData(); }
    else error(res.error || "Failed to update");
  };

  const filtered = visitors.filter(v => filter === "all" || v.status === filter);
  const counts: Record<string, number> = { all: visitors.length };
  visitors.forEach(v => { counts[v.status] = (counts[v.status] || 0) + 1; });

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Visitor Management</h1>
        <p className="text-slate-500 text-sm mt-1">Review and manage visitor requests</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-slate-900">{counts.pending || 0}</p>
          <p className="text-xs text-slate-500 mt-1">Pending Approval</p>
        </div>
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-green-700">{counts.approved || 0}</p>
          <p className="text-xs text-slate-500 mt-1">Approved</p>
        </div>
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-brand-700">{counts.checked_in || 0}</p>
          <p className="text-xs text-slate-500 mt-1">Checked In</p>
        </div>
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-slate-600">{counts.checked_out || 0}</p>
          <p className="text-xs text-slate-500 mt-1">Checked Out</p>
        </div>
      </div>

      {/* Filter */}
      <div className="flex gap-2 flex-wrap">
        {[
          { key: "all", label: "All" },
          { key: "pending", label: "Pending" },
          { key: "approved", label: "Approved" },
          { key: "checked_in", label: "Checked In" },
          { key: "checked_out", label: "Checked Out" },
          { key: "rejected", label: "Rejected" },
          { key: "cancelled", label: "Cancelled" },
        ].map(tab => (
          <button key={tab.key} onClick={() => setFilter(tab.key)}
            className={cn("px-4 py-2 rounded-lg text-sm font-medium transition-colors",
              filter === tab.key ? "bg-brand-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            )}>
            {tab.label} ({counts[tab.key] || 0})
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={UserCheck} title="No visitors" description="No visitor records match the filter" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-th">Visitor</th>
                  <th className="table-th">Purpose</th>
                  <th className="table-th">Tenant / Room</th>
                  <th className="table-th">Expected</th>
                  <th className="table-th">Check-in/out</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(v => (
                  <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-td">
                      <p className="font-medium text-slate-900">{v.visitorName}</p>
                      <p className="text-xs text-slate-500">{v.visitorPhone}</p>
                    </td>
                    <td className="table-td text-slate-600">{v.purpose}</td>
                    <td className="table-td">
                      <p className="text-sm">{v.tenantName}</p>
                      <p className="text-xs text-slate-500">Room {v.roomNumber} • {v.propertyName}</p>
                    </td>
                    <td className="table-td">
                      <p className="text-sm">{formatDate(v.expectedDate)}</p>
                      {v.expectedTime && <p className="text-xs text-slate-500">{v.expectedTime}</p>}
                    </td>
                    <td className="table-td">
                      {v.checkInTime && <p className="text-xs text-green-600">In: {new Date(v.checkInTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>}
                      {v.checkOutTime && <p className="text-xs text-slate-500">Out: {new Date(v.checkOutTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>}
                    </td>
                    <td className="table-td"><StatusBadge status={v.status} /></td>
                    <td className="table-td">
                      <div className="flex gap-1.5">
                        {v.status === "pending" && (
                          <>
                            <button onClick={() => updateStatus(v.id, "approved")} className="text-xs bg-green-50 text-green-700 border border-green-200 px-2 py-1 rounded-lg font-medium hover:bg-green-100">
                              Approve
                            </button>
                            <button onClick={() => updateStatus(v.id, "rejected")} className="text-xs bg-red-50 text-red-700 border border-red-200 px-2 py-1 rounded-lg font-medium hover:bg-red-100">
                              Reject
                            </button>
                          </>
                        )}
                        {v.status === "approved" && (
                          <button onClick={() => updateStatus(v.id, "checked_in")} className="text-xs bg-brand-50 text-brand-700 border border-brand-200 px-2 py-1 rounded-lg font-medium hover:bg-brand-100">
                            Check In
                          </button>
                        )}
                        {v.status === "checked_in" && (
                          <button onClick={() => updateStatus(v.id, "checked_out")} className="text-xs bg-slate-100 text-slate-700 border border-slate-200 px-2 py-1 rounded-lg font-medium hover:bg-slate-200">
                            Check Out
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
