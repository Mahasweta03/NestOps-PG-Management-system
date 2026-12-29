"use client";
import { useEffect, useState } from "react";
import { UserCheck, LogIn, LogOut, Clock, CheckCircle, XCircle, Search } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { StatusBadge } from "@/components/ui/Badge";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";

interface Visitor {
  id: string; visitorName: string; visitorPhone: string; purpose: string;
  expectedDate: string; expectedTime: string | null; status: string;
  checkInTime: string | null; checkOutTime: string | null;
  tenantName: string; roomNumber: string; propertyName: string;
}

export default function StaffDashboard() {
  const { user } = useAuth();
  const [allVisitors, setAllVisitors] = useState<Visitor[]>([]);
  const [todayVisitors, setTodayVisitors] = useState<Visitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [processing, setProcessing] = useState("");
  const { success, error } = useToast();

  const fetchData = async () => {
    setLoading(true);
    const [todayRes, allRes] = await Promise.all([
      api.get<Visitor[]>("/api/visitors?today=true"),
      api.get<Visitor[]>("/api/visitors"),
    ]);
    if (todayRes.success && todayRes.data) setTodayVisitors(todayRes.data);
    if (allRes.success && allRes.data) setAllVisitors(allRes.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const updateStatus = async (id: string, status: string) => {
    setProcessing(id);
    const res = await api.put(`/api/visitors/${id}`, { status });
    setProcessing("");
    if (res.success) { success(`Visitor ${status.replace("_", " ")}`); fetchData(); }
    else error("Failed to update");
  };

  const filtered = todayVisitors.filter(v => {
    if (!search) return true;
    const q = search.toLowerCase();
    return v.visitorName.toLowerCase().includes(q) || v.visitorPhone.includes(q) || v.tenantName.toLowerCase().includes(q);
  });

  const summary = {
    total: todayVisitors.length,
    checkins: todayVisitors.filter(v => v.status === "checked_in" || v.status === "checked_out").length,
    checkouts: todayVisitors.filter(v => v.status === "checked_out").length,
    pending: todayVisitors.filter(v => v.status === "pending").length,
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Welcome, {user?.name?.split(" ")[0]}</h1>
        <p className="text-slate-500 text-sm mt-1">{user?.propertyName ? `Visitors at ${user.propertyName} today` : "Today's visitors"}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Today's Visitors" value={summary.total} icon={UserCheck} />
        <StatCard label="Check-Ins" value={summary.checkins} icon={LogIn} />
        <StatCard label="Check-Outs" value={summary.checkouts} icon={LogOut} />
        <StatCard label="Pending Approvals" value={summary.pending} icon={Clock} tone="warning" />
      </div>

      {/* Today's Visitor Log + Check-in/out */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Visitor Log */}
        <div className="card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between p-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-900">Today's Visitor Log</h2>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                className="input pl-9 w-52 text-sm py-1.5"
                placeholder="Search visitor..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={UserCheck} title="No visitors today" description="No visitor records for today" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="border-b border-slate-100 bg-slate-50">
                  <tr>
                    <th className="table-th">Visitor</th>
                    <th className="table-th">Tenant / Room</th>
                    <th className="table-th">Time</th>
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
                        <p className="text-xs text-slate-500">{v.purpose}</p>
                      </td>
                      <td className="table-td">
                        <p className="text-sm">{v.tenantName}</p>
                        <p className="text-xs text-slate-500">Room {v.roomNumber}</p>
                      </td>
                      <td className="table-td">
                        <p className="text-sm">{v.expectedTime || "—"}</p>
                        {v.checkInTime && <p className="text-xs text-green-600">In: {new Date(v.checkInTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>}
                        {v.checkOutTime && <p className="text-xs text-slate-500">Out: {new Date(v.checkOutTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>}
                      </td>
                      <td className="table-td"><StatusBadge status={v.status} /></td>
                      <td className="table-td">
                        <div className="flex gap-1.5">
                          {v.status === "pending" && (
                            <>
                              <button onClick={() => updateStatus(v.id, "approved")} disabled={processing === v.id}
                                className="text-xs bg-green-50 text-green-700 border border-green-200 px-2 py-1 rounded-lg font-medium hover:bg-green-100">
                                Approve
                              </button>
                              <button onClick={() => updateStatus(v.id, "rejected")} disabled={processing === v.id}
                                className="text-xs bg-red-50 text-red-700 border border-red-200 px-2 py-1 rounded-lg font-medium hover:bg-red-100">
                                Reject
                              </button>
                            </>
                          )}
                          {v.status === "approved" && (
                            <button onClick={() => updateStatus(v.id, "checked_in")} disabled={processing === v.id}
                              className="text-xs bg-brand-600 text-white px-2 py-1 rounded-lg font-medium hover:bg-brand-700">
                              Check In
                            </button>
                          )}
                          {v.status === "checked_in" && (
                            <button onClick={() => updateStatus(v.id, "checked_out")} disabled={processing === v.id}
                              className="text-xs bg-slate-700 text-white px-2 py-1 rounded-lg font-medium hover:bg-slate-800">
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

        {/* Quick Check-in/out Panel */}
        <div className="space-y-4">
          <div className="card p-5">
            <h3 className="font-semibold text-slate-900 mb-4">Quick Actions</h3>
            <div className="space-y-3">
              {todayVisitors.filter(v => v.status === "pending").slice(0, 3).map(v => (
                <div key={v.id} className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <p className="font-medium text-slate-900 text-sm">{v.visitorName}</p>
                  <p className="text-xs text-slate-500">→ {v.tenantName} (Room {v.roomNumber})</p>
                  <div className="flex gap-2 mt-2">
                    <button onClick={() => updateStatus(v.id, "approved")} className="flex-1 text-xs bg-green-600 text-white py-1.5 rounded-lg font-medium hover:bg-green-700">
                      Approve
                    </button>
                    <button onClick={() => updateStatus(v.id, "rejected")} className="flex-1 text-xs bg-red-100 text-red-700 py-1.5 rounded-lg font-medium hover:bg-red-200">
                      Reject
                    </button>
                  </div>
                </div>
              ))}
              {todayVisitors.filter(v => v.status === "pending").length === 0 && (
                <p className="text-sm text-slate-500 text-center py-4">No pending approvals</p>
              )}
            </div>
          </div>

          <div className="card p-5">
            <h3 className="font-semibold text-slate-900 mb-3">Currently Inside</h3>
            <div className="space-y-2">
              {todayVisitors.filter(v => v.status === "checked_in").map(v => (
                <div key={v.id} className="flex items-center justify-between bg-brand-50 border border-brand-200 rounded-xl p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{v.visitorName}</p>
                    <p className="text-xs text-slate-500">Room {v.roomNumber}</p>
                  </div>
                  <button onClick={() => updateStatus(v.id, "checked_out")}
                    className="text-xs bg-slate-700 text-white px-3 py-1 rounded-lg font-medium hover:bg-slate-800">
                    Out
                  </button>
                </div>
              ))}
              {todayVisitors.filter(v => v.status === "checked_in").length === 0 && (
                <p className="text-sm text-slate-500 text-center py-3">No visitors inside</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
