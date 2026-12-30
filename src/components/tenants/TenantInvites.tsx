"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";

interface Details { name: string; email: string; propertyId: string; roomId: string | null; bedId: string | null; rentAmount: string | number | null; moveInDate: string | null }
interface Invite extends Details { id: string; propertyName: string; roomNumber: string | null; bedNumber: number | null; expired: boolean }
interface Room { id: string; roomNumber: string; beds: { id: string; bedNumber: number; status: string }[] }

const EMPTY = { name: "", email: "", propertyId: "", roomId: "", bedId: "", rentAmount: "", moveInDate: "" };

/** The owner's unanswered tenant invites, and the form that sends a new one. */
export function TenantInvites({ properties, open, onClose }: { properties: { id: string; name: string }[]; open: boolean; onClose: () => void }) {
  const { success, error } = useToast();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await api.get<Invite[]>("/api/tenants/invites").catch(() => null);
    if (res?.data) setInvites(res.data);
  }, []);
  useEffect(() => { const first = setTimeout(load, 0); return () => clearTimeout(first); }, [load]);

  const chooseProperty = async (propertyId: string) => {
    setForm(f => ({ ...f, propertyId, roomId: "", bedId: "" }));
    setRooms([]);
    if (!propertyId) return;
    const res = await api.get<Room[]>(`/api/rooms?propertyId=${propertyId}`).catch(() => null);
    if (res?.data) setRooms(res.data);
  };

  const send = async (details: Details) => {
    setSaving(true);
    const res = await api.post("/api/tenants/invites", details).catch(() => null);
    setSaving(false);
    if (!res?.success) { error(res?.error || "Failed to send the invite"); return false; }
    success(`Invite sent to ${details.email}`);
    load();
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await send(form)) { setForm(EMPTY); setRooms([]); onClose(); }
  };

  const cancel = async (id: string) => {
    const res = await api.delete(`/api/tenants/invites?id=${id}`).catch(() => null);
    if (res?.success) success("Invite cancelled");
    else error(res?.error || "Failed to cancel the invite");
    load();
  };

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });
  const beds = rooms.find(r => r.id === form.roomId)?.beds.filter(b => b.status === "available") ?? [];

  return (
    <>
      {invites.length > 0 && (
        <div className="card divide-y divide-slate-100">
          <h2 className="p-4 font-semibold text-slate-900">Pending invites</h2>
          {invites.map(i => (
            <div key={i.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">{i.name}{i.expired && <span className="ml-2 text-xs text-red-600">Expired</span>}</p>
                <p className="text-xs text-slate-500">
                  {[i.email, i.propertyName, i.roomNumber && `Room ${i.roomNumber}`, i.bedNumber && `Bed ${i.bedNumber}`, i.moveInDate && `Move-in ${formatDate(i.moveInDate)}`].filter(Boolean).join(" • ")}
                </p>
              </div>
              <div className="flex gap-4 text-xs font-medium">
                <button disabled={saving} onClick={() => send(i)} className="text-brand-600 hover:text-brand-700">Resend</button>
                <button onClick={() => cancel(i.id)} className="text-red-600 hover:text-red-700">Cancel invite</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={open} onClose={onClose} title="Invite Tenant">
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-sm text-slate-500">They get an email with a link to create their account and choose their own password.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="invite-name">Name</label>
              <input id="invite-name" className="input" maxLength={255} value={form.name} onChange={set("name")} required />
            </div>
            <div>
              <label className="label" htmlFor="invite-email">Email</label>
              <input id="invite-email" type="email" className="input" placeholder="The invite is sent here" value={form.email} onChange={set("email")} required />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="invite-property">Property</label>
            <select id="invite-property" className="input" value={form.propertyId} onChange={e => chooseProperty(e.target.value)} required>
              <option value="">Select property</option>
              {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <p className="text-xs text-slate-500">The rest is optional. You can also set it after they join.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="invite-room">Room</label>
              <select id="invite-room" className="input" value={form.roomId} onChange={e => setForm({ ...form, roomId: e.target.value, bedId: "" })}>
                <option value="">Decide later</option>
                {rooms.map(r => <option key={r.id} value={r.id}>{r.roomNumber}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="invite-bed">Bed</label>
              <select id="invite-bed" className="input" value={form.bedId} onChange={set("bedId")}>
                <option value="">Decide later</option>
                {beds.map(b => <option key={b.id} value={b.id}>Bed {b.bedNumber}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="invite-rent">Monthly Rent (₹)</label>
              <input id="invite-rent" type="number" min={0} className="input" value={form.rentAmount} onChange={set("rentAmount")} />
            </div>
            <div>
              <label className="label" htmlFor="invite-move-in">Move-in Date</label>
              <input id="invite-move-in" type="date" className="input" value={form.moveInDate} onChange={set("moveInDate")} />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Sending..." : "Send Invite"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
