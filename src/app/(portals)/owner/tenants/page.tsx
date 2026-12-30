"use client";
import { useEffect, useState } from "react";
import { Search, Eye, Users, Building, UserPlus } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { TenantInvites } from "@/components/tenants/TenantInvites";
import { formatDate } from "@/lib/utils";

interface TenantRow {
  id: string; tenantNumber: number; userId: string; propertyId: string | null; roomId: string | null; bedId: string | null;
  status: string; rentAmount: string | null; moveInDate: string | null;
  user: { id: string; name: string; email: string; phone: string | null } | null;
  propertyName: string; roomNumber: string; bedNumber: number | null;
  kycStatus: string; kycVerified: number; kycTotal: number; rentStatus: string;
}

interface Property { id: string; name: string; }
interface Room { id: string; roomNumber: string; propertyId: string; beds: Array<{ id: string; bedNumber: number; status: string }>; }
interface TenantAccount {
  id: string; tenantNumber: number; status: string; rentAmount: string | null; moveInDate: string | null; moveOutDate: string | null;
  user: { name: string; email: string; phone: string | null } | null;
  property: { name: string } | null; room: { roomNumber: string } | null; bed: { bedNumber: number } | null;
  kycDocuments: Array<{ status: string }>;
}

export default function TenantsPage() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterProp, setFilterProp] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [allocModal, setAllocModal] = useState<TenantRow | null>(null);
  const [account, setAccount] = useState<TenantAccount | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [allocForm, setAllocForm] = useState({ propertyId: "", roomId: "", bedId: "", status: "active", rentAmount: "", moveInDate: "" });
  const [saving, setSaving] = useState(false);
  const [inviting, setInviting] = useState(false);
  const { success, error } = useToast();

  // Refreshes in place: showing the loader again would close open forms and lose what was typed.
  const fetchData = async () => {
    const [tenRes, propRes] = await Promise.all([
      api.get<TenantRow[]>("/api/tenants"),
      api.get<Property[]>("/api/properties"),
    ]);
    if (tenRes.success && tenRes.data) setTenants(tenRes.data);
    if (propRes.success && propRes.data) setProperties(propRes.data);
    setLoading(false);
  };

  const fetchRooms = async (propId: string) => {
    if (!propId) { setRooms([]); return; }
    const res = await api.get<Room[]>(`/api/rooms?propertyId=${propId}`);
    if (res.success && res.data) setRooms(res.data);
  };

  useEffect(() => {
    fetchData();
    const refreshOnTenantCreation = () => fetchData();
    window.addEventListener("focus", refreshOnTenantCreation);
    window.addEventListener("storage", refreshOnTenantCreation);
    return () => {
      window.removeEventListener("focus", refreshOnTenantCreation);
      window.removeEventListener("storage", refreshOnTenantCreation);
    };
  }, []);

  const filtered = tenants.filter(t => {
    const q = search.toLowerCase();
    const matchSearch = !q
      || t.user?.name?.toLowerCase().includes(q)
      || t.user?.email?.toLowerCase().includes(q)
      || t.user?.phone?.toLowerCase().includes(q)
      || String(t.tenantNumber).includes(q);
    const matchProp = !filterProp || t.propertyId === filterProp;
    const matchStatus = !filterStatus || t.status === filterStatus;
    return matchSearch && matchProp && matchStatus;
  });

  const openAlloc = (t: TenantRow) => {
    setAllocModal(t);
    setAllocForm({ propertyId: t.propertyId || "", roomId: t.roomId || "", bedId: t.bedId || "", status: t.status, rentAmount: t.rentAmount || "", moveInDate: t.moveInDate?.slice(0, 10) || "" });
    if (t.propertyId) fetchRooms(t.propertyId);
  };

  const handleAllocSave = async () => {
    if (!allocModal) return;
    setSaving(true);
    const res = await api.put(`/api/tenants/${allocModal.id}`, { ...allocForm, moveInDate: allocForm.moveInDate || null });
    setSaving(false);
    if (res.success) { success("Tenant updated!"); setAllocModal(null); fetchData(); }
    else error(res.error || "Failed to update");
  };

  const openAccount = async (tenantId: string) => {
    setAccountLoading(true);
    const res = await api.get<TenantAccount>(`/api/tenants/${tenantId}`);
    setAccountLoading(false);
    if (res.success && res.data) setAccount(res.data);
    else error(res.error || "Failed to load tenant account");
  };

  const availableBeds = rooms.find(r => r.id === allocForm.roomId)?.beds.filter(b => b.status === "available" || b.id === allocModal?.bedId) || [];

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Tenants</h1>
          <p className="text-slate-500 text-sm mt-1">{tenants.length} tenant{tenants.length !== 1 ? "s" : ""}</p>
        </div>
        <button onClick={() => setInviting(true)} className="btn-primary"><UserPlus className="w-4 h-4" />Invite Tenant</button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input className="input pl-9 w-60" placeholder="Search tenants..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="input w-48" value={filterProp} onChange={e => setFilterProp(e.target.value)}>
          <option value="">All Properties</option>
          {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="input w-40" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="active">Active</option>
          <option value="notice_period">Notice Period</option>
          <option value="moved_out">Moved Out</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={Users} title="No tenants found" description="No tenants match your filters" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-th">Tenant ID</th>
                  <th className="table-th">Name</th>
                  <th className="table-th">Property / Bed</th>
                  <th className="table-th">KYC</th>
                  <th className="table-th">Rent</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Move-in</th>
                  <th className="table-th">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(t => (
                  <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-td text-slate-600 tabular-nums">{t.tenantNumber}</td>
                    <td className="table-td">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-brand-100 rounded-full flex items-center justify-center text-brand-700 font-semibold text-sm shrink-0">
                          {t.user?.name?.charAt(0) || "?"}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">{t.user?.name || "Unknown"}</p>
                          <p className="text-xs text-slate-500">{t.user?.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="table-td">
                      <p className="text-sm text-slate-900">{t.propertyName || <span className="text-slate-400 italic">Not assigned</span>}</p>
                      {t.roomNumber && <p className="text-xs text-slate-500">Room {t.roomNumber}{t.bedNumber ? `, Bed ${t.bedNumber}` : ""}</p>}
                    </td>
                    <td className="table-td">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={t.kycStatus} />
                        <span className="text-xs text-slate-500">{t.kycVerified}/{t.kycTotal} docs</span>
                      </div>
                    </td>
                    <td className="table-td"><StatusBadge status={t.rentStatus} /></td>
                    <td className="table-td"><StatusBadge status={t.status} /></td>
                    <td className="table-td text-slate-500 whitespace-nowrap">{formatDate(t.moveInDate)}</td>
                    <td className="table-td">
                      <div className="flex gap-2">
                        <button onClick={() => openAccount(t.id)} disabled={accountLoading} className="btn-secondary text-xs py-1.5">
                          <Eye className="w-3.5 h-3.5" />View
                        </button>
                        <button onClick={() => openAlloc(t)} className="btn-secondary text-xs py-1.5">
                          <Building className="w-3.5 h-3.5" />Manage
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <TenantInvites properties={properties} open={inviting} onClose={() => setInviting(false)} />

      <Modal isOpen={!!account} onClose={() => setAccount(null)} title="Tenant Account">
        {account && (
          <div className="space-y-4">
            <div className="bg-brand-50 rounded-xl p-4">
              <p className="font-semibold text-brand-900">{account.user?.name || "Unknown tenant"}</p>
              <p className="text-sm text-brand-700">{account.user?.email}</p>
              {account.user?.phone && <p className="text-sm text-brand-700">{account.user.phone}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <AccountField label="Status" value={account.status} />
              <AccountField label="Rent" value={account.rentAmount ? `₹${account.rentAmount}` : "Not set"} />
              <AccountField label="Property" value={account.property?.name || "Not assigned"} />
              <AccountField label="Room / Bed" value={`${account.room?.roomNumber || "-"} / ${account.bed?.bedNumber || "-"}`} />
              <AccountField label="KYC documents" value={String(account.kycDocuments?.length || 0)} />
              <AccountField label="Tenant ID" value={String(account.tenantNumber)} />
              <AccountField label="Move-in date" value={formatDate(account.moveInDate)} />
            </div>
          </div>
        )}
      </Modal>

      {/* Allocation Modal */}
      <Modal isOpen={!!allocModal} onClose={() => setAllocModal(null)} title={`Manage Tenant: ${allocModal?.user?.name}`}>
        <div className="space-y-4">
          <div className="bg-brand-50 rounded-xl p-4 text-sm">
            <p className="font-medium text-brand-900">{allocModal?.user?.name}</p>
            <p className="text-brand-700">{allocModal?.user?.email} • {allocModal?.user?.phone}</p>
          </div>

          <div>
            <label className="label">Property</label>
            <select className="input" value={allocForm.propertyId} onChange={e => {
              setAllocForm(p => ({ ...p, propertyId: e.target.value, roomId: "", bedId: "" }));
              fetchRooms(e.target.value);
            }}>
              <option value="">Select property</option>
              {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Room</label>
            <select className="input" value={allocForm.roomId} onChange={e => setAllocForm(p => ({ ...p, roomId: e.target.value, bedId: "" }))}>
              <option value="">Select room</option>
              {rooms.map(r => <option key={r.id} value={r.id}>{r.roomNumber}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Bed</label>
            <select className="input" value={allocForm.bedId} onChange={e => setAllocForm(p => ({ ...p, bedId: e.target.value }))}>
              <option value="">Select bed</option>
              {availableBeds.map(b => <option key={b.id} value={b.id}>Bed {b.bedNumber} ({b.status})</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tenant Status</label>
            <select className="input" value={allocForm.status} onChange={e => setAllocForm(p => ({ ...p, status: e.target.value }))}>
              <option value="pending">Pending</option>
              <option value="active">Active</option>
              <option value="notice_period">Notice Period</option>
              <option value="moved_out">Moved Out</option>
            </select>
            {allocForm.status === "moved_out" && <p className="mt-1 text-xs text-slate-500">Their bed is freed. They can still sign in for 30 days after moving out, to see their rent receipts.</p>}
          </div>
          <div>
            <label className="label">Monthly Rent Amount (₹)</label>
            <input className="input" type="number" value={allocForm.rentAmount} onChange={e => setAllocForm(p => ({ ...p, rentAmount: e.target.value }))} placeholder="12000" />
          </div>
          <div>
            <label className="label" htmlFor="move-in-date">Move-in Date</label>
            <input id="move-in-date" className="input" type="date" value={allocForm.moveInDate} onChange={e => setAllocForm(p => ({ ...p, moveInDate: e.target.value }))} />
          </div>

          <div className="flex gap-3 pt-2">
            <button onClick={() => setAllocModal(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={handleAllocSave} disabled={saving} className="btn-primary flex-1 justify-center">
              {saving ? "Saving..." : "Update Tenant"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function AccountField({ label, value }: { label: string; value: string }) {
  return <div className="bg-slate-50 rounded-lg p-3"><p className="text-xs text-slate-500">{label}</p><p className="font-medium text-slate-900 break-words">{value}</p></div>;
}
