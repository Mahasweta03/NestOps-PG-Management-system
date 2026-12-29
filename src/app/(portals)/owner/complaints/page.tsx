"use client";
import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge, PriorityBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface Complaint {
  id: string; tenantId: string; category: string; priority: string; title: string; description: string;
  status: string; resolutionNotes: string | null; resolvedAt: string | null; createdAt: string;
  tenantName: string; roomNumber: string; propertyName: string;
}

const statuses = ["open", "assigned", "in_progress", "resolved", "closed"];

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [updateForm, setUpdateForm] = useState({ status: "open", resolutionNotes: "" });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchData = async () => {
    setLoading(true);
    const res = await api.get<Complaint[]>("/api/complaints");
    if (res.success && res.data) setComplaints(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const filtered = complaints.filter(c => filter === "all" || c.status === filter);

  const openUpdate = (c: Complaint) => {
    setSelected(c);
    setUpdateForm({ status: c.status, resolutionNotes: c.resolutionNotes || "" });
  };

  const handleUpdate = async () => {
    if (!selected) return;
    setSaving(true);
    const res = await api.put(`/api/complaints/${selected.id}`, updateForm);
    setSaving(false);
    if (res.success) { success("Complaint updated!"); setSelected(null); fetchData(); }
    else error(res.error || "Failed to update");
  };

  const counts: Record<string, number> = { all: complaints.length };
  complaints.forEach(c => { counts[c.status] = (counts[c.status] || 0) + 1; });

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Complaints</h1>
        <p className="text-slate-500 text-sm mt-1">Manage and resolve tenant complaints</p>
      </div>

      {/* Status Filter */}
      <div className="flex gap-2 flex-wrap">
        {[{ key: "all", label: "All" }, ...statuses.map(s => ({ key: s, label: s.replace("_", " ").replace(/\b\w/g, c => c.toUpperCase()) }))].map(tab => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={cn("px-4 py-2 rounded-lg text-sm font-medium transition-colors capitalize",
              filter === tab.key ? "bg-brand-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            )}
          >
            {tab.label} ({counts[tab.key] || 0})
          </button>
        ))}
      </div>

      {/* Complaints Grid */}
      {filtered.length === 0 ? (
        <div className="card p-8">
          <EmptyState icon={MessageSquare} title="No complaints" description="No complaints match the selected filter" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map(c => (
            <div key={c.id} className="card p-4 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <h3 className="font-semibold text-slate-900">{c.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{c.tenantName} • Room {c.roomNumber} • {c.propertyName}</p>
                </div>
                <PriorityBadge priority={c.priority} />
              </div>
              <p className="text-sm text-slate-600 mb-3 line-clamp-2">{c.description}</p>
              <div className="flex items-center justify-between">
                <div className="flex gap-2 items-center">
                  <StatusBadge status={c.status} />
                  <span className="text-xs text-slate-500 capitalize">{c.category}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{formatDate(c.createdAt)}</span>
                  <button onClick={() => openUpdate(c)} className="btn-secondary text-xs py-1.5">Update</button>
                </div>
              </div>
              {c.resolutionNotes && (
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <p className="text-xs text-slate-500">Resolution: {c.resolutionNotes}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Update Modal */}
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title="Update Complaint">
        <div className="space-y-4">
          {selected && (
            <div className="bg-slate-50 rounded-xl p-4">
              <h4 className="font-semibold text-slate-900">{selected.title}</h4>
              <p className="text-sm text-slate-600 mt-1">{selected.description}</p>
              <div className="flex gap-2 mt-2">
                <PriorityBadge priority={selected.priority} />
                <span className="text-xs text-slate-500 capitalize">{selected.category}</span>
              </div>
              <p className="text-xs text-slate-500 mt-2">Tenant: {selected.tenantName} • Room {selected.roomNumber}</p>
            </div>
          )}
          <div>
            <label className="label">Status</label>
            <select className="input" value={updateForm.status} onChange={e => setUpdateForm(p => ({ ...p, status: e.target.value }))}>
              {statuses.map(s => <option key={s} value={s}>{s.replace("_", " ").replace(/\b\w/g, c => c.toUpperCase())}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Resolution Notes</label>
            <textarea className="input" rows={3} value={updateForm.resolutionNotes} onChange={e => setUpdateForm(p => ({ ...p, resolutionNotes: e.target.value }))} placeholder="Describe the resolution or next steps..." />
          </div>
          <div className="flex gap-3">
            <button onClick={() => setSelected(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={handleUpdate} disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Saving..." : "Update Complaint"}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
