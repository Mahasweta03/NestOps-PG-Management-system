"use client";
import { useCallback, useEffect, useState } from "react";
import { Shield, UserPlus } from "lucide-react";
import { api } from "@/lib/api";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface StaffMember { id: string; name: string; phone: string | null; email: string; propertyId: string; propertyName: string }
interface Invite { id: string; name: string; email: string; propertyId: string; propertyName: string; expired: boolean }
interface Property { id: string; name: string }

export default function OwnerStaffPage() {
  const { success, error } = useToast();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: "", email: "", propertyId: "" });
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<StaffMember | null>(null);

  const load = useCallback(async () => {
    const [staffRes, inviteRes, propertyRes] = await Promise.all([api.get<StaffMember[]>("/api/staff"), api.get<Invite[]>("/api/staff/invites"), api.get<Property[]>("/api/properties")]);
    if (staffRes.data) setStaff(staffRes.data);
    if (inviteRes.data) setInvites(inviteRes.data);
    if (propertyRes.data) setProperties(propertyRes.data);
    setLoading(false);
  }, []);
  useEffect(() => { const first = setTimeout(load, 0); return () => clearTimeout(first); }, [load]);

  const invite = async (details: { name: string; email: string; propertyId: string }) => {
    setSaving(true);
    const res = await api.post<{ invited: boolean }>("/api/staff", details).catch(() => null);
    setSaving(false);
    if (!res?.success) { error(res?.error || "Failed to send the invite"); return false; }
    success(res.data?.invited ? `Invite sent to ${details.email}` : "They already have a staff account, so they were added straight away");
    load();
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await invite(form)) setForm({ name: "", email: "", propertyId: "" });
  };

  const cancelInvite = async (id: string) => {
    const res = await api.delete(`/api/staff/invites?id=${id}`);
    if (res.success) success("Invite cancelled");
    else error(res.error || "Failed to cancel the invite");
    load();
  };

  const move = async (id: string, propertyId: string | null) => {
    const res = await api.put("/api/staff", { id, propertyId });
    if (res.success) success(propertyId ? "Property changed" : "Staff member removed");
    else error(res.error || "Failed to update staff");
    setRemoving(null);
    load();
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Staff</h1>
        <p className="text-slate-500 text-sm mt-1">Staff only see visitors and notices for their own property</p>
      </div>

      <form onSubmit={handleSubmit} className="card p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="staff-name">Name</label>
          <input id="staff-name" className="input" maxLength={255} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="staff-email">Email</label>
          <input id="staff-email" type="email" className="input" placeholder="The invite is sent here"
            value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="staff-property">Property</label>
          <select id="staff-property" className="input" value={form.propertyId} onChange={e => setForm({ ...form, propertyId: e.target.value })} required>
            <option value="">Select property</option>
            {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <button type="submit" disabled={saving} className="btn-primary"><UserPlus className="w-4 h-4" />{saving ? "Sending..." : "Send Invite"}</button>
      </form>

      <div className="card overflow-hidden">
        {staff.length === 0 ? (
          <EmptyState icon={Shield} title="No staff yet" description="Send an invite. They appear here once they accept it." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr><th className="table-th">Name</th><th className="table-th">Phone</th><th className="table-th">Property</th><th className="table-th">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map(s => (
                  <tr key={s.id}>
                    <td className="table-td"><p className="font-medium text-slate-900">{s.name}</p><p className="text-xs text-slate-500">{s.email}</p></td>
                    <td className="table-td text-slate-600">{s.phone || "—"}</td>
                    <td className="table-td">
                      <select className="input" aria-label={`Property for ${s.name}`} value={s.propertyId} onChange={e => move(s.id, e.target.value)}>
                        {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </td>
                    <td className="table-td"><button onClick={() => setRemoving(s)} className="text-xs font-medium text-red-600 hover:text-red-700">Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {invites.length > 0 && (
        <div className="card divide-y divide-slate-100">
          <h2 className="p-4 font-semibold text-slate-900">Pending invites</h2>
          {invites.map(i => (
            <div key={i.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">{i.name}{i.expired && <span className="ml-2 text-xs text-red-600">Expired</span>}</p>
                <p className="text-xs text-slate-500">{i.email} • {i.propertyName}</p>
              </div>
              <div className="flex gap-4 text-xs font-medium">
                <button disabled={saving} onClick={() => invite(i)} className="text-brand-600 hover:text-brand-700">Resend</button>
                <button onClick={() => cancelInvite(i.id)} className="text-red-600 hover:text-red-700">Cancel invite</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog isOpen={!!removing} onClose={() => setRemoving(null)} onConfirm={() => removing && move(removing.id, null)}
        title="Remove staff member" message={`${removing?.name} will no longer see visitors for ${removing?.propertyName}. Their account is kept.`}
        confirmText="Remove" confirmVariant="danger" />
    </div>
  );
}
