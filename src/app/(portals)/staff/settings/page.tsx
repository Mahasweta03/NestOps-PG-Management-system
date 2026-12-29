import { PasswordForm, ProfileForm } from "@/components/settings/AccountForms";

export default function StaffSettingsPage() {
  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="text-slate-500 text-sm mt-1">Manage your account settings</p>
      </div>
      <ProfileForm />
      <PasswordForm />
    </div>
  );
}
