"use client";
import { Menu } from "lucide-react";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { useAuth } from "@/contexts/AuthContext";
import { getInitials } from "@/lib/utils";

export function TopBar({ onMenuClick }: { onMenuClick: () => void }) {
  const { user } = useAuth();

  return (
    <header className="h-16 shrink-0 bg-white border-b border-slate-200/80 flex items-center justify-between px-4 lg:px-8 sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <button onClick={onMenuClick} aria-label="Open menu" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 transition-colors lg:hidden">
          <Menu className="w-5 h-5 text-slate-600" />
        </button>
        <p className="text-sm text-slate-500">
          {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        </p>
      </div>

      <div className="flex items-center gap-3">
        <NotificationBell />
        <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200">
          <div className="w-8 h-8 bg-brand-100 rounded-full flex items-center justify-center text-brand-800 text-xs font-bold">
            {getInitials(user?.name || "U")}
          </div>
          <p className="hidden sm:block text-sm font-medium text-slate-900">{user?.name}</p>
        </div>
      </div>
    </header>
  );
}
