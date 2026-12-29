"use client";
import { useEffect, useState } from "react";
import { Bell, Globe, Building } from "lucide-react";
import { api } from "@/lib/api";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { formatDate } from "@/lib/utils";

interface Notice { id: string; title: string; description: string; publishDate: string; expiryDate: string | null; isGlobal: boolean; }

export function NoticeList() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<Notice[]>("/api/notices").then(res => {
      if (res.success && res.data) setNotices(res.data);
      setLoading(false);
    });
  }, []);

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Notices</h1>
        <p className="text-slate-500 text-sm mt-1">Important announcements from your PG</p>
      </div>

      {notices.length === 0 ? (
        <div className="card p-8">
          <EmptyState icon={Bell} title="No notices" description="Important announcements will appear here" />
        </div>
      ) : (
        <div className="space-y-4">
          {notices.map(n => {
            const isExpired = n.expiryDate && new Date(n.expiryDate) < new Date();
            return (
              <div key={n.id} className={`card p-5 ${isExpired ? "opacity-60" : ""} hover:shadow-md transition-shadow`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center">
                        <Bell className="w-4 h-4 text-amber-600" />
                      </div>
                      <h3 className="font-semibold text-slate-900">{n.title}</h3>
                      {n.isGlobal
                        ? <span className="badge bg-brand-100 text-brand-700 text-xs"><Globe className="w-3 h-3 mr-1" />All</span>
                        : <span className="badge bg-green-100 text-green-700 text-xs"><Building className="w-3 h-3 mr-1" />Property</span>
                      }
                      {isExpired && <span className="badge bg-slate-100 text-slate-500 text-xs">Expired</span>}
                    </div>
                    <p className="text-slate-600 text-sm leading-relaxed">{n.description}</p>
                  </div>
                  <div className="text-right text-xs text-slate-500 shrink-0">
                    <p>{formatDate(n.publishDate)}</p>
                    {n.expiryDate && <p className="mt-1 text-slate-400">Expires: {formatDate(n.expiryDate)}</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
