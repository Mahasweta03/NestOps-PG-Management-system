"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { MIN_PASSWORD_LENGTH } from "@/lib/utils";

/** Runs a save request and shows its real outcome. Returns the saved data, or undefined if it failed. */
export function useSave() {
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);

  const save = async <T,>(url: string, body: unknown, message: string) => {
    setSaving(true);
    try {
      const res = await api.put<T>(url, body);
      if (res.success) { success(message); return res.data; }
      error(res.error || "Failed to save");
    } catch {
      error("Network error");
    } finally {
      setSaving(false);
    }
  };

  return { saving, save };
}

export function ProfileForm() {
  const { user, updateUser } = useAuth();
  const { saving, save } = useSave();
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await save<{ name: string; phone: string | null }>("/api/auth/me", { name, phone }, "Profile updated!");
    if (saved) updateUser(saved);
  };

  return (
    <div className="card p-6">
      <h2 className="font-semibold text-slate-900 mb-4">Profile Information</h2>
      <div className="flex items-center gap-4 mb-6">
        <div className="w-16 h-16 bg-brand-600 rounded-full flex items-center justify-center text-white text-2xl font-bold">
          {user?.name?.charAt(0)}
        </div>
        <div>
          <p className="font-semibold text-slate-900">{user?.name}</p>
          <p className="text-sm text-slate-500">{user?.email}</p>
          <span className="badge bg-brand-100 text-brand-700 mt-1">{user?.role === "owner" ? "PG Owner" : "Staff"}</span>
        </div>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        <div>
          <label className="label" htmlFor="name">Full Name</label>
          <input id="name" className="input" value={name} onChange={e => setName(e.target.value)} maxLength={255} required />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input bg-slate-50" value={user?.email || ""} disabled />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone</label>
          <input id="phone" className="input" value={phone} onChange={e => setPhone(e.target.value)} maxLength={50} placeholder="+91 98765 43210" />
        </div>
        <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Save Changes"}</button>
      </form>
    </div>
  );
}

export function PasswordForm() {
  const { replaceToken } = useAuth();
  const { error } = useToast();
  const { saving, save } = useSave();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) { error("Passwords do not match"); return; }
    const saved = await save<{ token: string }>("/api/auth/password", { currentPassword, newPassword }, "Password changed. Other devices have been signed out.");
    if (saved) { replaceToken(saved.token); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); }
  };

  return (
    <div className="card p-6">
      <h2 className="font-semibold text-slate-900 mb-4">Change Password</h2>
      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        <div>
          <label className="label" htmlFor="current-password">Current Password</label>
          <input id="current-password" className="input" type="password" autoComplete="current-password" placeholder="••••••••"
            value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="new-password">New Password</label>
          <input id="new-password" className="input" type="password" autoComplete="new-password" placeholder="••••••••"
            value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required />
        </div>
        <div>
          <label className="label" htmlFor="confirm-password">Confirm New Password</label>
          <input id="confirm-password" className="input" type="password" autoComplete="new-password" placeholder="••••••••"
            value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required />
        </div>
        <button type="submit" disabled={saving} className="btn-primary">{saving ? "Updating..." : "Update Password"}</button>
      </form>
    </div>
  );
}
