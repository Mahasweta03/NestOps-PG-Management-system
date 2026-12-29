"use client";
import { useEffect, useState } from "react";
import { Plus, MapPin, Home, Users, Bed, TrendingUp, Edit, Archive, Building2, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";

interface Property {
  id: string; name: string; address: string; city: string; state: string; pincode: string;
  description: string | null; status: string; roomCount: number; totalBeds: number;
  occupiedBeds: number; tenantCount: number; occupancyRate: number; createdAt: string;
}

const emptyForm = { name: "", address: "", city: "", state: "", pincode: "", description: "" };

export default function PropertiesPage() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Property | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchProperties = async () => {
    setLoading(true);
    const res = await api.get<Property[]>("/api/properties");
    if (res.success && res.data) setProperties(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchProperties(); }, []);

  const openAdd = () => { setEditing(null); setForm(emptyForm); setModal(true); };
  const openEdit = (p: Property) => {
    setEditing(p);
    setForm({ name: p.name, address: p.address, city: p.city, state: p.state, pincode: p.pincode, description: p.description || "" });
    setModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = editing
      ? await api.put(`/api/properties/${editing.id}`, { ...form, status: editing.status })
      : await api.post("/api/properties", form);
    setSaving(false);
    if (res.success) {
      success(editing ? "Property updated!" : "Property created!");
      setModal(false);
      fetchProperties();
    } else {
      error(res.error || "Failed to save");
    }
  };

  const handleArchive = async (p: Property) => {
    const archived = p.status === "archived";
    const res = await api.put(`/api/properties/${p.id}`, { status: archived ? "active" : "archived" });
    if (res.success) { success(archived ? "Property unarchived" : "Property archived"); fetchProperties(); }
    else error(`Failed to ${archived ? "unarchive" : "archive"} property`);
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Properties</h1>
          <p className="text-slate-500 text-sm mt-1">{properties.length} propert{properties.length !== 1 ? "ies" : "y"}</p>
        </div>
        <button onClick={openAdd} className="btn-primary">
          <Plus className="w-4 h-4" />Add Property
        </button>
      </div>

      {properties.length === 0 ? (
        <div className="card p-8">
          <EmptyState
            icon={Building2}
            title="No properties yet"
            description="Add your first PG property to get started"
            action={<button onClick={openAdd} className="btn-primary"><Plus className="w-4 h-4" />Add Property</button>}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {properties.map(p => (
            <div key={p.id} className="card p-5 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{p.name}</h3>
                    <StatusBadge status={p.status} />
                  </div>
                  <div className="flex items-center gap-1 text-slate-500 text-sm mt-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{p.address}, {p.city}, {p.state} - {p.pincode}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3 mb-4">
                <StatMini icon={Home} label="Rooms" value={p.roomCount} />
                <StatMini icon={Bed} label="Beds" value={p.totalBeds} />
                <StatMini icon={Users} label="Tenants" value={p.tenantCount} />
                <StatMini icon={TrendingUp} label="Occupancy" value={`${p.occupancyRate}%`} />
              </div>

              {p.description && (
                <p className="text-xs text-slate-500 mb-4 line-clamp-2">{p.description}</p>
              )}

              {/* Occupancy bar */}
              <div className="mb-4">
                <div className="flex justify-between text-xs text-slate-500 mb-1">
                  <span>{p.occupiedBeds} occupied</span>
                  <span>{p.totalBeds - p.occupiedBeds} available</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${p.occupancyRate}%` }} />
                </div>
              </div>

              <div className="flex gap-2">
                <button onClick={() => openEdit(p)} className="btn-secondary text-xs py-1.5">
                  <Edit className="w-3.5 h-3.5" />Edit
                </button>
                <button onClick={() => handleArchive(p)} className="btn-secondary text-xs py-1.5 text-slate-500">
                  {p.status === "archived" ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                  {p.status === "archived" ? "Unarchive" : "Archive"}
                </button>
                <a href={`/owner/rooms?propertyId=${p.id}`} className="btn-secondary text-xs py-1.5 ml-auto">
                  View Rooms →
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modal} onClose={() => setModal(false)} title={editing ? "Edit Property" : "Add Property"}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Property Name *</label>
            <input className="input" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required placeholder="e.g., NestOps Koramangala" />
          </div>
          <div>
            <label className="label">Address *</label>
            <input className="input" value={form.address} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} required placeholder="Street address" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">City *</label>
              <input className="input" value={form.city} onChange={e => setForm(p => ({ ...p, city: e.target.value }))} required placeholder="Bangalore" />
            </div>
            <div>
              <label className="label">State *</label>
              <input className="input" value={form.state} onChange={e => setForm(p => ({ ...p, state: e.target.value }))} required placeholder="Karnataka" />
            </div>
          </div>
          <div>
            <label className="label">Pincode *</label>
            <input className="input" value={form.pincode} onChange={e => setForm(p => ({ ...p, pincode: e.target.value }))} required placeholder="560001" maxLength={6} />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input" rows={3} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Brief description of the PG..." />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
              {saving ? "Saving..." : editing ? "Update Property" : "Create Property"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function StatMini({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string | number }) {
  return (
    <div className="bg-slate-50 rounded-lg p-2.5 text-center">
      <Icon className="w-4 h-4 text-slate-400 mx-auto mb-1" />
      <p className="text-sm font-semibold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}
