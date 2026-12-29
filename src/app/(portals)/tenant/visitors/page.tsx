"use client";
import { useEffect, useState } from "react";
import { Copy, Download, MessageCircle, Plus, QrCode, UserCheck } from "lucide-react";
import { api } from "@/lib/api";
import { downloadPass, GatePass, whatsAppLink, type Pass } from "@/components/visitors/GatePass";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface Visitor { id: string; visitorName: string; visitorPhone: string; purpose: string; expectedDate: string; expectedTime: string | null; status: string; createdAt: string; }

export default function TenantVisitors() {
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [filter, setFilter] = useState("upcoming");
  const [form, setForm] = useState({ visitorName: "", visitorPhone: "", purpose: "", expectedDate: "", expectedTime: "" });
  const [saving, setSaving] = useState(false);
  const [pass, setPass] = useState<(Pass & { visitorPhone: string }) | null>(null);
  const [cancelling, setCancelling] = useState<Visitor | null>(null);
  const { success, error } = useToast();

  const openPass = async (id: string) => {
    const res = await api.get<Pass & { visitorPhone: string }>(`/api/visitors/${id}/pass`).catch(() => null);
    if (res?.success && res.data) setPass(res.data);
    else error(res?.error || "Could not open the gate pass");
  };

  const cancelVisit = async () => {
    if (!cancelling) return;
    const res = await api.put(`/api/visitors/${cancelling.id}`, { status: "cancelled" }).catch(() => null);
    if (res?.success) success("Visit cancelled");
    else error(res?.error || "Could not cancel the visit");
    setCancelling(null);
    fetchData();
  };

  const fetchData = async () => {
    const res = await api.get<Visitor[]>("/api/visitors");
    if (res.success && res.data) setVisitors(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await api.post("/api/visitors", form);
    setSaving(false);
    if (res.success) { success("Visitor registered!"); setModal(false); setForm({ visitorName: "", visitorPhone: "", purpose: "", expectedDate: "", expectedTime: "" }); fetchData(); }
    else error(res.error || "Failed to register");
  };

  const upcoming = visitors.filter(v => ["pending", "approved"].includes(v.status));
  const history = visitors.filter(v => ["checked_in", "checked_out", "rejected", "cancelled"].includes(v.status));
  const displayed = filter === "upcoming" ? upcoming : history;

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Visitors</h1>
          <p className="text-slate-500 text-sm mt-1">Manage your visitor requests</p>
        </div>
        <button onClick={() => setModal(true)} className="btn-primary">
          <Plus className="w-4 h-4" />Register Visitor
        </button>
      </div>

      {/* Filter */}
      <div className="flex gap-2">
        {[{ key: "upcoming", label: `Upcoming (${upcoming.length})` }, { key: "history", label: `History (${history.length})` }].map(tab => (
          <button key={tab.key} onClick={() => setFilter(tab.key)}
            className={cn("px-4 py-2 rounded-lg text-sm font-medium transition-colors",
              filter === tab.key ? "bg-brand-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            )}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Visitors List */}
      {displayed.length === 0 ? (
        <div className="card p-8">
          <EmptyState icon={UserCheck}
            title={filter === "upcoming" ? "No upcoming visitors" : "No visitor history"}
            description={filter === "upcoming" ? "Register a visitor who is planning to visit you" : "Past visitor records will appear here"}
            action={filter === "upcoming" ? <button onClick={() => setModal(true)} className="btn-primary"><Plus className="w-4 h-4" />Register Visitor</button> : undefined}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map(v => (
            <div key={v.id} className="card p-4 hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center text-purple-700 font-bold">
                    {v.visitorName.charAt(0)}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">{v.visitorName}</p>
                    <p className="text-xs text-slate-500">{v.visitorPhone}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{v.purpose}</p>
                  </div>
                </div>
                <div className="text-right">
                  <StatusBadge status={v.status} />
                  <p className="text-xs text-slate-500 mt-1">{formatDate(v.expectedDate)}</p>
                  {v.expectedTime && <p className="text-xs text-slate-500">{v.expectedTime}</p>}
                </div>
              </div>
              {["pending", "approved", "checked_in"].includes(v.status) && (
                <div className="flex justify-end gap-2 mt-3">
                  {["pending", "approved"].includes(v.status) && <button onClick={() => setCancelling(v)} className="btn-secondary text-xs py-1.5">Cancel visit</button>}
                  {v.status !== "pending" && <button onClick={() => openPass(v.id)} className="btn-primary text-xs py-1.5"><QrCode className="w-3.5 h-3.5" />Gate Pass</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={!!pass} onClose={() => setPass(null)} title="Gate Pass" size="sm">
        {pass && (
          <div className="space-y-3">
            <GatePass pass={pass} />
            {pass.link && (
              <>
                <a href={whatsAppLink(pass, pass.visitorPhone)} target="_blank" rel="noopener noreferrer" className="btn-primary w-full justify-center">
                  <MessageCircle className="w-4 h-4" />Share on WhatsApp
                </a>
                <div className="grid grid-cols-2 gap-3">
                  <button onClick={() => downloadPass(pass).catch(() => error("Could not create the image"))} className="btn-secondary justify-center"><Download className="w-4 h-4" />Image</button>
                  <button onClick={() => navigator.clipboard.writeText(pass.link!).then(() => success("Link copied"), () => error("Could not copy the link"))} className="btn-secondary justify-center"><Copy className="w-4 h-4" />Copy link</button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog isOpen={!!cancelling} onClose={() => setCancelling(null)} onConfirm={cancelVisit} title="Cancel visit"
        message={`${cancelling?.visitorName}'s visit will be cancelled and their gate pass will stop working.`} confirmText="Cancel visit" confirmVariant="danger" />

      {/* Register Visitor Modal */}
      <Modal isOpen={modal} onClose={() => setModal(false)} title="Register Visitor">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Visitor Name *</label>
              <input className="input" value={form.visitorName} onChange={e => setForm(p => ({ ...p, visitorName: e.target.value }))} required placeholder="Full name" />
            </div>
            <div>
              <label className="label">Phone *</label>
              <input className="input" value={form.visitorPhone} onChange={e => setForm(p => ({ ...p, visitorPhone: e.target.value }))} required placeholder="+91 98765 43210" />
            </div>
          </div>
          <div>
            <label className="label">Purpose of Visit *</label>
            <input className="input" value={form.purpose} onChange={e => setForm(p => ({ ...p, purpose: e.target.value }))} required placeholder="e.g., Family visit, Package delivery" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Expected Date *</label>
              <input className="input" type="date" value={form.expectedDate} onChange={e => setForm(p => ({ ...p, expectedDate: e.target.value }))} required min={new Date().toISOString().split("T")[0]} />
            </div>
            <div>
              <label className="label">Expected Time</label>
              <input className="input" type="time" value={form.expectedTime} onChange={e => setForm(p => ({ ...p, expectedTime: e.target.value }))} />
            </div>
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Registering..." : "Register Visitor"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
