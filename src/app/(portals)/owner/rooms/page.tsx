"use client";
import { useEffect, useState } from "react";
import { Plus, Bed, Users, BedDouble, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface BedInfo { id: string; bedNumber: number; status: string; tenant: { id: string; name: string; } | null; }
interface Room { id: string; propertyId: string; roomNumber: string; floor: number; type: string; capacity: number; monthlyRent: string; description: string | null; propertyName: string; beds: BedInfo[]; occupiedCount: number; availableCount: number; maintenanceCount: number; }
interface Property { id: string; name: string; }

const bedStatusColors: Record<string, string> = {
  available: "bg-white border-slate-200 text-green-700",
  occupied: "bg-brand-50 border-brand-200 text-brand-800",
  maintenance: "bg-amber-50 border-amber-200 text-amber-800",
};

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedProp, setSelectedProp] = useState("");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [bedModal, setBedModal] = useState<Room | null>(null);
  const [form, setForm] = useState({ propertyId: "", roomNumber: "", floor: "1", type: "double", capacity: "2", monthlyRent: "", description: "" });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchRooms = async (propId?: string) => {
    setLoading(true);
    const url = propId ? `/api/rooms?propertyId=${propId}` : "/api/rooms";
    const res = await api.get<Room[]>(url);
    if (res.success && res.data) setRooms(res.data);
    setLoading(false);
  };

  const fetchProperties = async () => {
    const res = await api.get<Property[]>("/api/properties");
    if (res.success && res.data) {
      setProperties(res.data);
      if (res.data.length > 0 && !form.propertyId) {
        setForm(p => ({ ...p, propertyId: res.data![0].id }));
      }
    }
  };

  useEffect(() => { fetchProperties(); fetchRooms(); }, []);

  const handleFilterChange = (propId: string) => {
    setSelectedProp(propId);
    fetchRooms(propId || undefined);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await api.post("/api/rooms", { ...form, floor: parseInt(form.floor), capacity: parseInt(form.capacity), monthlyRent: parseFloat(form.monthlyRent) });
    setSaving(false);
    if (res.success) { success("Room created with beds!"); setModal(false); fetchRooms(selectedProp || undefined); }
    else error(res.error || "Failed to create room");
  };

  const handleBedStatusChange = async (bedId: string, newStatus: string) => {
    const res = await api.put(`/api/beds/${bedId}`, { status: newStatus });
    if (res.success) { success("Bed status updated!"); fetchRooms(selectedProp || undefined); }
    else error("Failed to update bed status");
    setBedModal(null);
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Rooms & Beds</h1>
          <p className="text-slate-500 text-sm mt-1">{rooms.length} room{rooms.length !== 1 ? "s" : ""}</p>
        </div>
        <button onClick={() => setModal(true)} className="btn-primary">
          <Plus className="w-4 h-4" />Add Room
        </button>
      </div>

      {/* Filter */}
      <div className="flex gap-2">
        <select className="input max-w-xs" value={selectedProp} onChange={e => handleFilterChange(e.target.value)}>
          <option value="">All Properties</option>
          {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {rooms.length === 0 ? (
        <div className="card p-8">
          <EmptyState
            icon={BedDouble}
            title="No rooms yet"
            description="Add rooms to your properties to manage beds and tenants"
            action={<button onClick={() => setModal(true)} className="btn-primary"><Plus className="w-4 h-4" />Add Room</button>}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rooms.map(room => (
            <div key={room.id} className="card p-4 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Room {room.roomNumber}</h3>
                  <p className="text-xs text-slate-500">{room.propertyName} • Floor {room.floor}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-slate-900 text-sm">{formatCurrency(room.monthlyRent)}</p>
                  <p className="text-xs text-slate-500">per month</p>
                </div>
              </div>

              <div className="flex gap-2 mb-3">
                <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full capitalize">{room.type}</span>
                <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">Capacity: {room.capacity}</span>
              </div>

              {/* Beds */}
              <div className="space-y-1.5 mb-3">
                <p className="text-xs font-medium text-slate-500">Beds</p>
                {room.beds.map(bed => (
                  <div key={bed.id} className={cn("flex items-center justify-between p-2 rounded-lg border text-xs", bedStatusColors[bed.status])}>
                    <div className="flex items-center gap-2">
                      <Bed className="w-3.5 h-3.5" />
                      <span className="font-medium">Bed {bed.bedNumber}</span>
                      {bed.tenant && <span className="text-xs opacity-75">— {bed.tenant.name}</span>}
                    </div>
                    <select
                      className="bg-transparent border-none text-xs font-medium cursor-pointer focus:outline-none"
                      value={bed.status}
                      onChange={e => handleBedStatusChange(bed.id, e.target.value)}
                    >
                      <option value="available">Available</option>
                      <option value="occupied">Occupied</option>
                      <option value="maintenance">Maintenance</option>
                    </select>
                  </div>
                ))}
              </div>

              {/* Summary */}
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <span className="flex items-center gap-1 text-xs text-green-700"><span className="w-2 h-2 bg-green-500 rounded-full" />{room.availableCount} avail.</span>
                <span className="flex items-center gap-1 text-xs text-brand-600"><span className="w-2 h-2 bg-brand-400 rounded-full" />{room.occupiedCount} occ.</span>
                {room.maintenanceCount > 0 && <span className="flex items-center gap-1 text-xs text-amber-700"><span className="w-2 h-2 bg-amber-400 rounded-full" />{room.maintenanceCount} maint.</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Room Modal */}
      <Modal isOpen={modal} onClose={() => setModal(false)} title="Add Room">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Property *</label>
            <select className="input" value={form.propertyId} onChange={e => setForm(p => ({ ...p, propertyId: e.target.value }))} required>
              <option value="">Select property</option>
              {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Room Number *</label>
              <input className="input" value={form.roomNumber} onChange={e => setForm(p => ({ ...p, roomNumber: e.target.value }))} required placeholder="A-101" />
            </div>
            <div>
              <label className="label">Floor</label>
              <input className="input" type="number" min="1" value={form.floor} onChange={e => setForm(p => ({ ...p, floor: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Room Type</label>
              <select className="input" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                <option value="single">Single</option>
                <option value="double">Double</option>
                <option value="triple">Triple</option>
                <option value="dormitory">Dormitory</option>
              </select>
            </div>
            <div>
              <label className="label">Capacity (Beds)</label>
              <input className="input" type="number" min="1" max="10" value={form.capacity} onChange={e => setForm(p => ({ ...p, capacity: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">Monthly Rent (₹) *</label>
            <input className="input" type="number" value={form.monthlyRent} onChange={e => setForm(p => ({ ...p, monthlyRent: e.target.value }))} required placeholder="12000" />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input" rows={2} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Room amenities, notes..." />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
              {saving ? "Creating..." : "Create Room"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
