"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { api } from "@/lib/api";

interface Notification { id: string; title: string; body: string; link: string; createdAt: string; isRead: boolean }

export function NotificationBell() {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notification[]>([]);

  const load = useCallback(async () => {
    if (document.hidden) return;
    const res = await api.get<{ unread: number; items: Notification[] }>("/api/notifications").catch(() => null);
    if (res?.success && res.data) { setUnread(res.data.unread); setItems(res.data.items); }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 30_000);
    window.addEventListener("focus", load);
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const toggle = async () => {
    setOpen(!open);
    if (open) return;
    await load(); // shows which ones are new before they are marked as read
    if ((await api.put("/api/notifications", {}).catch(() => null))?.success) setUnread(0);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} aria-label={`Notifications (${unread} unread)`} className="p-2 rounded-lg hover:bg-slate-100 transition-colors relative">
        <Bell className="w-5 h-5 text-slate-600" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 bg-red-500 rounded-full text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <p className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-900 text-sm">Notifications</p>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 && <p className="p-6 text-center text-sm text-slate-500">Nothing yet</p>}
            {items.map(n => (
              <button key={n.id} onClick={() => { setOpen(false); router.push(n.link); }}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 ${n.isRead ? "" : "bg-brand-50"}`}>
                <span className="block text-sm font-medium text-slate-900">{n.title}</span>
                <span className="block text-xs text-slate-600">{n.body}</span>
                <span className="block text-xs text-slate-500 mt-1">
                  {new Date(n.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
