"use client";
import { useEffect, useState } from "react";
import { Plus, Bell, Globe, Building } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";

interface Notice { id: string; propertyId: string | null; title: string; description: string; publishDate: string; expiryDate: string | null; isGlobal: boolean; createdAt: string; }
interface Property { id: string; name: string; }

export default function NoticesPage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ propertyId: "", title: "", description: "", publishDate: new Date().toISOString().split("T")[0], expiryDate: "", isGlobal: false });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchData = async () => {
    setLoading(true);
    const [notRes, propRes] = await Promise.all([
      api.get<Notice[]>("/api/notices"),
      api.get<Property[]>("/api/properties"),
    ]);
    if (notRes.success && notRes.data) setNotices(notRes.data);
    if (propRes.success && propRes.data) setProperties(propRes.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await api.post("/api/notices", { ...form, propertyId: form.propertyId || null });
    setSaving(false);
    if (res.success) { success("Notice published!"); setModal(false); fetchData(); }
    else error(res.error || "Failed to publish");
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Notices</h1>
          <p className="text-slate-500 text-sm mt-1">{notices.length} notice{notices.length !== 1 ? "s" : ""} published</p>
        </div>
        <button onClick={() => { setForm({ propertyId: "", title: "", description: "", publishDate: new Date().toISOString().split("T")[0], expiryDate: "", isGlobal: false }); setModal(true); }} className="btn-primary">
          <Plus className="w-4 h-4" />New Notice
        </button>
      </div>

      {notices.length === 0 ? (
        <div className="card p-8">
          <EmptyState icon={Bell} title="No notices yet" description="Create your first notice for tenants" action={<button onClick={() => setModal(true)} className="btn-primary"><Plus className="w-4 h-4" />New Notice</button>} />
        </div>
      ) : (
        <div className="space-y-4">
          {notices.map(n => (
            <div key={n.id} className="card p-5 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-semibold text-slate-900">{n.title}</h3>
                    {n.isGlobal
                      ? <span className="badge bg-brand-100 text-brand-700"><Globe className="w-3 h-3 mr-1" />Global</span>
                      : <span className="badge bg-slate-100 text-slate-600"><Building className="w-3 h-3 mr-1" />Property</span>
                    }
                  </div>
                  <p className="text-slate-600 text-sm mt-2">{n.description}</p>
                </div>
                <div className="text-right text-xs text-slate-500 ml-4 shrink-0">
                  <p>Published: {formatDate(n.publishDate)}</p>
                  {n.expiryDate && <p className="mt-1">Expires: {formatDate(n.expiryDate)}</p>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modal} onClose={() => setModal(false)} title="Create Notice">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Title *</label>
            <input className="input" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} required placeholder="Notice title..." />
          </div>
          <div>
            <label className="label">Description *</label>
            <textarea className="input" rows={4} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} required placeholder="Notice details..." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Publish Date *</label>
              <input className="input" type="date" value={form.publishDate} onChange={e => setForm(p => ({ ...p, publishDate: e.target.value }))} required />
            </div>
            <div>
              <label className="label">Expiry Date</label>
              <input className="input" type="date" value={form.expiryDate} onChange={e => setForm(p => ({ ...p, expiryDate: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">Property (leave empty for all)</label>
            <select className="input" value={form.propertyId} onChange={e => setForm(p => ({ ...p, propertyId: e.target.value }))}>
              <option value="">All Properties</option>
              {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <input type="checkbox" id="isGlobal" checked={form.isGlobal} onChange={e => setForm(p => ({ ...p, isGlobal: e.target.checked }))} className="w-4 h-4 rounded border-slate-300" />
            <label htmlFor="isGlobal" className="text-sm text-slate-700">Show to all users (global notice)</label>
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Publishing..." : "Publish Notice"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
