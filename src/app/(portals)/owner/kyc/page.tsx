"use client";
import { useEffect, useState } from "react";
import { ShieldCheck, Eye, CheckCircle, XCircle, Clock, FileText } from "lucide-react";
import { api, openFile } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface KycDoc {
  id: string; tenantId: string; docType: string; fileName: string; fileSize: number; mimeType: string;
  storagePath: string; status: string; rejectionReason: string | null; verifiedAt: string | null; createdAt: string;
  tenantUser: { name: string; email: string } | null;
  tenantInfo: { propertyId: string | null; roomId: string | null } | null;
}

const docTypeLabels: Record<string, string> = {
  government_id: "Government ID",
  pan: "PAN Card",
  address_proof: "Address Proof",
  photograph: "Photograph",
};

export default function KycPage() {
  const [docs, setDocs] = useState<KycDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [rejectModal, setRejectModal] = useState<KycDoc | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [processing, setProcessing] = useState("");
  const { success, error } = useToast();

  const fetchDocs = async () => {
    setLoading(true);
    const res = await api.get<KycDoc[]>("/api/kyc");
    if (res.success && res.data) setDocs(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchDocs(); }, []);

  const filtered = docs.filter(d => filter === "all" || d.status === filter);

  const handleView = async (id: string) => {
    const message = await openFile(`/api/kyc/${id}/file`);
    if (message) error(message);
  };

  const handleVerify = async (doc: KycDoc) => {
    setProcessing(doc.id);
    const res = await api.put(`/api/kyc/${doc.id}/verify`, {});
    setProcessing("");
    if (res.success) { success("Document verified!"); fetchDocs(); }
    else error(res.error || "Failed to verify");
  };

  const handleReject = async () => {
    if (!rejectModal || !rejectReason.trim()) return;
    setProcessing(rejectModal.id);
    const res = await api.put(`/api/kyc/${rejectModal.id}/reject`, { reason: rejectReason });
    setProcessing("");
    if (res.success) { success("Document rejected"); setRejectModal(null); setRejectReason(""); fetchDocs(); }
    else error(res.error || "Failed to reject");
  };

  const statusCounts = {
    all: docs.length,
    uploaded: docs.filter(d => d.status === "uploaded").length,
    under_review: docs.filter(d => d.status === "under_review").length,
    verified: docs.filter(d => d.status === "verified").length,
    rejected: docs.filter(d => d.status === "rejected").length,
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">KYC Verification</h1>
        <p className="text-slate-500 text-sm mt-1">Review and verify tenant documents</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Pending Review" value={statusCounts.uploaded + statusCounts.under_review} icon={Clock} tone="warning" />
        <StatCard label="Verified" value={statusCounts.verified} icon={CheckCircle} tone="success" />
        <StatCard label="Rejected" value={statusCounts.rejected} icon={XCircle} tone="danger" />
        <StatCard label="Total Documents" value={statusCounts.all} icon={FileText} tone="brand" />
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 flex-wrap">
        {[
          { key: "all", label: "All" },
          { key: "uploaded", label: "Uploaded" },
          { key: "under_review", label: "Under Review" },
          { key: "verified", label: "Verified" },
          { key: "rejected", label: "Rejected" },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={cn("px-4 py-2 rounded-lg text-sm font-medium transition-colors",
              filter === tab.key ? "bg-brand-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            )}
          >
            {tab.label} ({statusCounts[tab.key as keyof typeof statusCounts] ?? 0})
          </button>
        ))}
      </div>

      {/* Documents Table */}
      <div className="card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No documents found" description="No KYC documents match the selected filter" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-th">Tenant</th>
                  <th className="table-th">Document Type</th>
                  <th className="table-th">File</th>
                  <th className="table-th">Uploaded</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(doc => (
                  <tr key={doc.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-td">
                      <div>
                        <p className="font-medium text-slate-900">{doc.tenantUser?.name || "Unknown"}</p>
                        <p className="text-xs text-slate-500">{doc.tenantUser?.email}</p>
                      </div>
                    </td>
                    <td className="table-td">
                      <span className="font-medium text-slate-900">{docTypeLabels[doc.docType] || doc.docType}</span>
                    </td>
                    <td className="table-td">
                      <div>
                        <p className="text-sm text-slate-700 truncate max-w-[150px]">{doc.fileName}</p>
                        <p className="text-xs text-slate-500">{(doc.fileSize / 1024).toFixed(1)} KB</p>
                      </div>
                    </td>
                    <td className="table-td text-slate-500">{formatDate(doc.createdAt)}</td>
                    <td className="table-td">
                      <StatusBadge status={doc.status} />
                      {doc.rejectionReason && (
                        <p className="text-xs text-red-600 mt-1 max-w-[150px] truncate" title={doc.rejectionReason}>{doc.rejectionReason}</p>
                      )}
                    </td>
                    <td className="table-td">
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleView(doc.id)}
                          className="inline-flex items-center gap-1 text-xs bg-white text-slate-700 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        {doc.status !== "verified" && (
                          <button
                            onClick={() => handleVerify(doc)}
                            disabled={processing === doc.id}
                            className="text-xs bg-green-50 text-green-700 border border-green-200 px-3 py-1.5 rounded-lg hover:bg-green-100 transition-colors font-medium"
                          >
                            Verify
                          </button>
                        )}
                        {doc.status !== "rejected" && (
                          <button
                            onClick={() => { setRejectModal(doc); setRejectReason(""); }}
                            disabled={processing === doc.id}
                            className="text-xs bg-red-50 text-red-700 border border-red-200 px-3 py-1.5 rounded-lg hover:bg-red-100 transition-colors font-medium"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reject Modal */}
      <Modal isOpen={!!rejectModal} onClose={() => setRejectModal(null)} title="Reject Document" size="sm">
        <div className="space-y-4">
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="font-medium text-red-900">{rejectModal?.tenantUser?.name}</p>
            <p className="text-sm text-red-700">{docTypeLabels[rejectModal?.docType || ""] || rejectModal?.docType}</p>
          </div>
          <div>
            <label className="label">Rejection Reason *</label>
            <textarea className="input" rows={3} value={rejectReason} onChange={e => setRejectReason(e.target.value)}
              placeholder="e.g., Document is blurry, invalid format, expired ID..." />
          </div>
          <div className="flex gap-3">
            <button onClick={() => setRejectModal(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={handleReject} disabled={!rejectReason.trim() || processing === rejectModal?.id} className="btn-danger flex-1 justify-center">
              {processing === rejectModal?.id ? "Rejecting..." : "Reject Document"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
