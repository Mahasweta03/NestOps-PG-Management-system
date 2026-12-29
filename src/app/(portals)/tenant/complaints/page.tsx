"use client";
import { useEffect, useState } from "react";
import { Plus, MessageSquare } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge, PriorityBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface Complaint { id: string; category: string; priority: string; title: string; description: string; status: string; resolutionNotes: string | null; createdAt: string; updatedAt: string; }

const categories = ["electrical", "plumbing", "cleaning", "internet", "furniture", "other"];
const priorities = ["low", "medium", "high", "critical"];
const catLabels: Record<string, string> = { electrical: "Electrical", plumbing: "Plumbing", cleaning: "Cleaning", internet: "Internet", furniture: "Furniture", other: "Other" };

export default function TenantComplaints() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ category: "electrical", priority: "medium", title: "", description: "" });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchData = async () => {
    const res = await api.get<Complaint[]>("/api/complaints");
    if (res.success && res.data) setComplaints(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await api.post("/api/complaints", form);
    setSaving(false);
    if (res.success) { success("Complaint submitted!"); setModal(false); setForm({ category: "electrical", priority: "medium", title: "", description: "" }); fetchData(); }
    else error(res.error || "Failed to submit");
  };

  const handleClose = async (id: string) => {
    const res = await api.put(`/api/complaints/${id}`, { status: "closed" });
    if (res.success) { success("Complaint closed"); fetchData(); }
    else error("Failed to close");
  };

  const filtered = complaints.filter(c => {
    if (filter === "all") return true;
    if (filter === "open") return ["open", "assigned", "in_progress"].includes(c.status);
    if (filter === "resolved") return ["resolved", "closed"].includes(c.status);
    return c.status === filter;
  });

  const counts = {
    all: complaints.length,
    open: complaints.filter(c => ["open", "assigned", "in_progress"].includes(c.status)).length,
    resolved: complaints.filter(c => ["resolved", "closed"].includes(c.status)).length,
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Complaints</h1>
          <p className="text-slate-500 text-sm mt-1">{complaints.length} complaint{complaints.length !== 1 ? "s" : ""}</p>
        </div>
        <button onClick={() => setModal(true)} className="btn-primary">
          <Plus className="w-4 h-4" />New Complaint
        </button>
      </div>

      {/* Filter */}
      <div className="flex gap-2">
        {[{ key: "all", label: "All" }, { key: "open", label: "Open" }, { key: "resolved", label: "Resolved" }].map(tab => (
          <button key={tab.key} onClick={() => setFilter(tab.key)}
            className={cn("px-4 py-2 rounded-lg text-sm font-medium transition-colors",
              filter === tab.key ? "bg-brand-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            )}>
            {tab.label} ({counts[tab.key as keyof typeof counts] ?? 0})
          </button>
        ))}
      </div>

      {/* Cards */}
      {filtered.length === 0 ? (
        <div className="card p-8">
          <EmptyState icon={MessageSquare} title="No complaints yet" description="Raise a complaint if you face any issues in your room or common areas"
            action={<button onClick={() => setModal(true)} className="btn-primary"><Plus className="w-4 h-4" />New Complaint</button>}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map(c => (
            <div key={c.id} className="card p-4 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="font-semibold text-slate-900">{c.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{catLabels[c.category] || c.category}</p>
                </div>
                <PriorityBadge priority={c.priority} />
              </div>
              <p className="text-sm text-slate-600 mb-3 line-clamp-2">{c.description}</p>
              {c.resolutionNotes && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-2 mb-3 text-xs text-green-800">
                  <strong>Resolution:</strong> {c.resolutionNotes}
                </div>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StatusBadge status={c.status} />
                  <span className="text-xs text-slate-500">{formatDate(c.createdAt)}</span>
                </div>
                {["resolved"].includes(c.status) && (
                  <button onClick={() => handleClose(c.id)} className="text-xs text-slate-500 hover:text-slate-700 underline">Close</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New Complaint Modal */}
      <Modal isOpen={modal} onClose={() => setModal(false)} title="Submit Complaint">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category *</label>
              <select className="input" value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
                {categories.map(c => <option key={c} value={c}>{catLabels[c]}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Priority *</label>
              <select className="input" value={form.priority} onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}>
                {priorities.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Title *</label>
            <input className="input" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} required placeholder="Brief title of the issue" />
          </div>
          <div>
            <label className="label">Description *</label>
            <textarea className="input" rows={4} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} required placeholder="Describe the issue in detail..." />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Submitting..." : "Submit Complaint"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
