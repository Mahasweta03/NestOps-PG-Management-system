"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { StatusBadge } from "@/components/ui/Badge";
import { Edit, Save, X } from "lucide-react";

interface TenantProfile {
  id: string; tenantNumber: number; status: string; dateOfBirth: string | null; moveInDate: string | null; rentAmount: string | null;
  emergencyContactName: string | null; emergencyContactPhone: string | null; emergencyContactRelation: string | null;
  user: { name: string; email: string; phone: string | null } | null;
  property: { name: string; address: string; city: string } | null;
  room: { roomNumber: string; floor: number; type: string; monthlyRent: string } | null;
  bed: { bedNumber: number } | null;
}

export default function TenantProfile() {
  const [profile, setProfile] = useState<TenantProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ dateOfBirth: "", emergencyContactName: "", emergencyContactPhone: "", emergencyContactRelation: "" });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchProfile = async () => {
    const res = await api.get<TenantProfile>("/api/tenants/me");
    if (res.success && res.data) {
      setProfile(res.data);
      setForm({
        dateOfBirth: res.data.dateOfBirth || "",
        emergencyContactName: res.data.emergencyContactName || "",
        emergencyContactPhone: res.data.emergencyContactPhone || "",
        emergencyContactRelation: res.data.emergencyContactRelation || "",
      });
    }
    setLoading(false);
  };

  useEffect(() => { fetchProfile(); }, []);

  const handleSave = async () => {
    if (!profile) return;
    setSaving(true);
    const res = await api.put(`/api/tenants/${profile.id}`, form);
    setSaving(false);
    if (res.success) { success("Profile updated!"); setEditing(false); fetchProfile(); }
    else error(res.error || "Failed to update");
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="page-title">My Profile</h1>
        {!editing && (
          <button onClick={() => setEditing(true)} className="btn-secondary">
            <Edit className="w-4 h-4" />Edit Profile
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Profile Card */}
        <div className="card p-6 text-center">
          <div className="w-20 h-20 bg-brand-600 rounded-full flex items-center justify-center text-white text-3xl font-bold mx-auto mb-4">
            {profile?.user?.name?.charAt(0) || "T"}
          </div>
          <h2 className="font-bold text-slate-900 text-lg">{profile?.user?.name}</h2>
          <p className="text-slate-500 text-sm">{profile?.user?.email}</p>
          {profile?.user?.phone && <p className="text-slate-500 text-sm">{profile.user.phone}</p>}
          {profile && <p className="text-slate-500 text-sm">Tenant ID: <span className="font-medium text-slate-900 tabular-nums">{profile.tenantNumber}</span></p>}
          <div className="mt-3">
            <StatusBadge status={profile?.status || "pending"} />
          </div>
          {profile?.moveInDate && (
            <p className="text-xs text-slate-500 mt-3">Member since {formatDate(profile.moveInDate)}</p>
          )}
        </div>

        {/* Room Info */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Room Information</h3>
          {profile?.room ? (
            <div className="space-y-3">
              <InfoRow label="Property" value={profile.property?.name || "—"} />
              <InfoRow label="Room Number" value={`Room ${profile.room.roomNumber}`} />
              <InfoRow label="Floor" value={`Floor ${profile.room.floor}`} />
              <InfoRow label="Room Type" value={profile.room.type} />
              <InfoRow label="Bed Number" value={profile.bed ? `Bed ${profile.bed.bedNumber}` : "—"} />
              <InfoRow label="Move-in Date" value={formatDate(profile.moveInDate)} />
            </div>
          ) : (
            <div className="text-center py-6 text-slate-400">
              <p className="text-sm">No room assigned yet.</p>
              <p className="text-xs mt-1">Contact your PG owner.</p>
            </div>
          )}
        </div>

        {/* Personal Info */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Personal Information</h3>
          {editing ? (
            <div className="space-y-3">
              <div>
                <label className="label">Date of Birth</label>
                <input className="input" type="date" value={form.dateOfBirth} onChange={e => setForm(p => ({ ...p, dateOfBirth: e.target.value }))} />
              </div>
              <div>
                <label className="label">Emergency Contact Name</label>
                <input className="input" value={form.emergencyContactName} onChange={e => setForm(p => ({ ...p, emergencyContactName: e.target.value }))} placeholder="Full name" />
              </div>
              <div>
                <label className="label">Emergency Contact Phone</label>
                <input className="input" value={form.emergencyContactPhone} onChange={e => setForm(p => ({ ...p, emergencyContactPhone: e.target.value }))} placeholder="+91 98765 43210" />
              </div>
              <div>
                <label className="label">Relation</label>
                <select className="input" value={form.emergencyContactRelation} onChange={e => setForm(p => ({ ...p, emergencyContactRelation: e.target.value }))}>
                  <option value="">Select relation</option>
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Sibling">Sibling</option>
                  <option value="Spouse">Spouse</option>
                  <option value="Friend">Friend</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setEditing(false)} className="btn-secondary flex-1 justify-center"><X className="w-3.5 h-3.5" />Cancel</button>
                <button onClick={handleSave} disabled={saving} className="btn-primary flex-1 justify-center"><Save className="w-3.5 h-3.5" />{saving ? "Saving..." : "Save"}</button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <InfoRow label="Date of Birth" value={profile?.dateOfBirth ? formatDate(profile.dateOfBirth) : "—"} />
              <InfoRow label="Emergency Contact" value={profile?.emergencyContactName || "—"} />
              <InfoRow label="Phone" value={profile?.emergencyContactPhone || "—"} />
              <InfoRow label="Relation" value={profile?.emergencyContactRelation || "—"} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-start gap-4 py-2 border-b border-slate-50 last:border-0">
      <span className="text-xs text-slate-500 font-medium shrink-0">{label}</span>
      <span className="text-sm text-slate-900 text-right capitalize">{value}</span>
    </div>
  );
}
