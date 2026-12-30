"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { OwnerSidebar } from "@/components/layout/OwnerSidebar";
import { TopBar } from "@/components/layout/TopBar";
import { useAuth } from "@/contexts/AuthContext";
import { LoaderCover, PageLoader } from "@/components/ui/LoadingSpinner";

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (!user) router.replace("/login");
      else if (user.role !== "owner") {
        if (user.role === "tenant") router.replace("/tenant/dashboard");
        else router.replace("/staff/dashboard");
      }
    }
  }, [user, loading, router]);

  if (loading || !user || user.role !== "owner") return <PageLoader fullScreen />;

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <OwnerSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar onMenuClick={() => setSidebarOpen(true)} />
        <div className="relative flex-1 min-h-0">
          <main className="h-full overflow-y-auto p-4 lg:p-8">
            {children}
          </main>
          <LoaderCover />
        </div>
      </div>
    </div>
  );
}
