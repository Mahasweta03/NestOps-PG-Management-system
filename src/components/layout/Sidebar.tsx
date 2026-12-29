"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, X, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useAuth } from "@/contexts/AuthContext";
import { cn, getInitials } from "@/lib/utils";

export interface NavGroup {
  title?: string;
  items: Array<{ href: string; icon: LucideIcon; label: string }>;
}

export interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

/** The navigation shared by the owner, staff and tenant portals. */
export function Sidebar({ open, onClose, groups, portal, roleLabel }: SidebarProps & { groups: NavGroup[]; portal: string; roleLabel: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-brand-950/50 lg:hidden" onClick={onClose} />}
      <aside className={cn(
        "fixed top-0 left-0 h-full w-64 shrink-0 bg-brand-950 text-white z-50 flex flex-col transition-[translate,visibility] duration-300",
        "lg:visible lg:translate-x-0 lg:static lg:z-auto",
        open ? "translate-x-0" : "invisible -translate-x-full"
      )}>
        <div className="flex items-center justify-between h-16 px-4 shrink-0">
          <Logo light caption={portal} />
          <button onClick={onClose} aria-label="Close menu" className="lg:hidden p-1 text-white/60 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          {groups.map((group, i) => (
            <div key={group.title ?? i} className="space-y-0.5">
              {group.title && <p className="px-3 pb-1.5 text-xs font-medium text-brand-300/80">{group.title}</p>}
              {group.items.map(({ href, icon: Icon, label }) => {
                const isActive = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link key={href} href={href} onClick={onClose} aria-current={isActive ? "page" : undefined}
                    className={cn("sidebar-link", isActive && "active")}>
                    <Icon className={cn("w-4 h-4 shrink-0", isActive && "text-brand-300")} />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="flex items-center gap-3 p-4 border-t border-white/10">
          <div className="w-9 h-9 bg-brand-700 rounded-full flex items-center justify-center text-xs font-bold shrink-0">
            {getInitials(user?.name || roleLabel)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{user?.name}</p>
            <p className="text-xs text-brand-200/70 truncate">{roleLabel}</p>
          </div>
          <button onClick={() => { logout(); router.push("/login"); }} aria-label="Log out" title="Log out"
            className="p-2 rounded-lg text-white/60 hover:bg-white/10 hover:text-white transition-colors">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </>
  );
}
