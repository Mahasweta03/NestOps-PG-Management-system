"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PasswordForm, ProfileForm, useSave } from "@/components/settings/AccountForms";
import { User, Lock, Bell, CreditCard } from "lucide-react";

const tabs = [
  { key: "profile", label: "Profile", icon: User },
  { key: "password", label: "Change Password", icon: Lock },
  { key: "rent", label: "Monthly Rent", icon: CreditCard },
  { key: "notifications", label: "Notifications", icon: Bell },
];

export default function OwnerSettingsPage() {
  const [activeTab, setActiveTab] = useState("profile");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="text-slate-500 text-sm mt-1">Manage your account settings</p>
      </div>

      <div className="flex gap-6">
        {/* Sidebar */}
        <div className="w-48 shrink-0">
          <div className="card p-2 space-y-0.5">
            {tabs.map(tab => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                    activeTab === tab.key ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1">
          {activeTab === "profile" && <ProfileForm />}
          {activeTab === "password" && <PasswordForm />}
          {activeTab === "rent" && <RentForm />}
          {activeTab === "notifications" && <NotificationsForm />}
        </div>
      </div>
    </div>
  );
}

function RentForm() {
  const { saving, save } = useSave();
  const [settings, setSettings] = useState<{ autoRent: boolean; dueDay: number } | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    api.get<{ autoRent: boolean; dueDay: number }>("/api/rent/settings").then(
      res => res.success && res.data ? setSettings(res.data) : setLoadError(res.error || "Failed to load rent settings"),
      () => setLoadError("Network error"),
    );
  }, []);

  return (
    <div className="card p-6">
      <h2 className="font-semibold text-slate-900 mb-4">Monthly Rent</h2>
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}
      {!settings && !loadError && <p className="text-sm text-slate-500">Loading...</p>}
      {settings && (
        <form onSubmit={e => { e.preventDefault(); save("/api/rent/settings", settings, "Rent settings saved!"); }} className="space-y-4 max-w-md">
          <label className="flex items-start justify-between gap-4">
            <span>
              <span className="block text-sm font-medium text-slate-900">Create rent automatically</span>
              <span className="block text-xs text-slate-500">Every month, for each active tenant with a room and a rent amount</span>
            </span>
            <input type="checkbox" className="w-4 h-4 mt-0.5" checked={settings.autoRent} onChange={e => setSettings({ ...settings, autoRent: e.target.checked })} />
          </label>
          <div>
            <label className="label" htmlFor="due-day">Due on day of the month</label>
            <input id="due-day" type="number" className="input" min={1} max={28} required value={settings.dueDay || ""}
              onChange={e => setSettings({ ...settings, dueDay: Number(e.target.value) })} />
            <p className="text-xs text-slate-500 mt-1">Applies to rent created from now on. Unpaid rent becomes overdue the day after.</p>
          </div>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Save Rent Settings"}</button>
        </form>
      )}
    </div>
  );
}

type Preferences = { complaints: boolean; rent: boolean; kyc: boolean; visitors: boolean };

const preferenceItems: { key: keyof Preferences; label: string; desc: string }[] = [
  { key: "complaints", label: "New complaint submitted", desc: "Get notified when a tenant raises a complaint" },
  { key: "rent", label: "Rent payment received", desc: "Notification when rent is recorded" },
  { key: "kyc", label: "KYC document uploaded", desc: "Alert when tenant uploads documents" },
  { key: "visitors", label: "Visitor approval request", desc: "When a visitor needs approval" },
];

function NotificationsForm() {
  const { saving, save } = useSave();
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    api.get<Preferences>("/api/auth/notifications").then(
      res => res.success && res.data ? setPreferences(res.data) : setLoadError(res.error || "Failed to load preferences"),
      () => setLoadError("Network error"),
    );
  }, []);

  return (
    <div className="card p-6">
      <h2 className="font-semibold text-slate-900 mb-4">Notification Preferences</h2>
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}
      {!preferences && !loadError && <p className="text-sm text-slate-500">Loading...</p>}
      {preferences && (
        <form
          onSubmit={e => { e.preventDefault(); save("/api/auth/notifications", preferences, "Preferences saved!"); }}
          className="space-y-4 max-w-md"
        >
          {preferenceItems.map(item => (
            <label key={item.key} className="flex items-start justify-between gap-4 py-3 border-b border-slate-100 last:border-0">
              <span>
                <span className="block text-sm font-medium text-slate-900">{item.label}</span>
                <span className="block text-xs text-slate-500">{item.desc}</span>
              </span>
              <input type="checkbox" className="w-4 h-4 mt-0.5" checked={preferences[item.key]}
                onChange={e => setPreferences({ ...preferences, [item.key]: e.target.checked })} />
            </label>
          ))}
          <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Save Preferences"}</button>
        </form>
      )}
    </div>
  );
}
