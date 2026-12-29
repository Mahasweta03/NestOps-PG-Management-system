"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { StaffSidebar } from "@/components/layout/StaffSidebar";
import { TopBar } from "@/components/layout/TopBar";
import { useAuth } from "@/contexts/AuthContext";
import { PageLoader } from "@/components/ui/LoadingSpinner";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (!user) router.replace("/login");
      else if (user.role !== "staff") {
        if (user.role === "owner") router.replace("/owner/dashboard");
        else router.replace("/tenant/dashboard");
      }
    }
  }, [user, loading, router]);

  if (loading || !user || user.role !== "staff") return <PageLoader />;

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <StaffSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto p-4 lg:p-8">
          {user.propertyName === null && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              You&apos;re not linked to a property yet, so there are no visitors to show. Ask the PG owner to add <strong>{user.email}</strong> on their Staff page.
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
