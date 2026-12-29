"use client";
import { useEffect, useState, useRef } from "react";
import { Upload, FileText, CheckCircle, Clock, XCircle, AlertCircle } from "lucide-react";
import { api, openFile } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils";

interface KycDoc { id: string; docType: string; fileName: string; fileSize: number; status: string; rejectionReason: string | null; createdAt: string; updatedAt: string; }

const docTypes = [
  { key: "government_id", label: "Government ID", desc: "Aadhaar Card, Passport, Voter ID" },
  { key: "pan", label: "PAN Card", desc: "PAN card for identity verification" },
  { key: "address_proof", label: "Address Proof", desc: "Utility bill, Bank statement" },
  { key: "photograph", label: "Photograph", desc: "Recent passport-size photo" },
];

const statusConfig: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  uploaded: { icon: <Clock className="w-5 h-5 text-amber-500" />, color: "border-amber-200 bg-amber-50", label: "Uploaded" },
  under_review: { icon: <Clock className="w-5 h-5 text-brand-500" />, color: "border-brand-200 bg-brand-50", label: "Under Review" },
  verified: { icon: <CheckCircle className="w-5 h-5 text-green-500" />, color: "border-green-200 bg-green-50", label: "Verified" },
  rejected: { icon: <XCircle className="w-5 h-5 text-red-500" />, color: "border-red-200 bg-red-50", label: "Rejected" },
};

export default function TenantKycPage() {
  const [docs, setDocs] = useState<KycDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [currentDocType, setCurrentDocType] = useState<string | null>(null);
  const { success, error } = useToast();

  const fetchDocs = async () => {
    const res = await api.get<KycDoc[]>("/api/kyc");
    if (res.success && res.data) setDocs(res.data);
    setLoading(false);
  };

  useEffect(() => { fetchDocs(); }, []);

  const getDocForType = (type: string) => docs.find(d => d.docType === type);

  const handleUpload = async (file: File, docType: string) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/jpg", "image/png", "application/pdf"];
    if (!allowed.includes(file.type)) { error("Invalid file type. Use PDF, JPG, or PNG"); return; }
    if (file.size > 5 * 1024 * 1024) { error("File too large. Max 5MB"); return; }

    setUploading(docType);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("docType", docType);

    const res = await api.upload<KycDoc>("/api/kyc", formData);
    setUploading(null);
    if (res.success) { success("Document uploaded successfully!"); fetchDocs(); }
    else error(res.error || "Upload failed");
  };

  const handleView = async (id: string) => {
    const message = await openFile(`/api/kyc/${id}/file`);
    if (message) error(message);
  };

  const triggerUpload = (docType: string) => {
    setCurrentDocType(docType);
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && currentDocType) { handleUpload(file, currentDocType); }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent, docType: string) => {
    e.preventDefault();
    setDragOver(null);
    const file = e.dataTransfer.files[0];
    if (file) handleUpload(file, docType);
  };

  const verifiedCount = docTypes.filter(dt => getDocForType(dt.key)?.status === "verified").length;

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">KYC Documents</h1>
        <p className="text-slate-500 text-sm mt-1">Upload your verification documents</p>
      </div>

      {/* Progress */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-900">Verification Progress</h2>
          <span className="text-sm font-medium text-brand-600">{verifiedCount}/{docTypes.length} verified</span>
        </div>
        <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full bg-brand-500 rounded-full transition-all duration-500" style={{ width: `${(verifiedCount / docTypes.length) * 100}%` }} />
        </div>
        <div className="flex justify-between mt-2 text-xs text-slate-500">
          <span>Not started</span>
          <span>All verified</span>
        </div>
      </div>

      {/* Document Cards */}
      <input ref={fileInputRef} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {docTypes.map(dt => {
          const doc = getDocForType(dt.key);
          const status = doc?.status || "not_uploaded";
          const config = statusConfig[status];
          const isUploading = uploading === dt.key;
          const isDragOverThis = dragOver === dt.key;

          return (
            <div key={dt.key}
              className={cn("card p-5 border-2 transition-all", config?.color || "border-slate-100", isDragOverThis && "border-brand-400 bg-brand-50")}
              onDragOver={e => { e.preventDefault(); setDragOver(dt.key); }}
              onDragLeave={() => setDragOver(null)}
              onDrop={e => handleDrop(e, dt.key)}
            >
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-slate-900">{dt.label}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{dt.desc}</p>
                </div>
                {config && config.icon}
                {!config && <AlertCircle className="w-5 h-5 text-slate-300" />}
              </div>

              {doc ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2.5">
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">{doc.fileName}</p>
                      <p className="text-xs text-slate-500">{(doc.fileSize / 1024).toFixed(1)} KB • {formatDate(doc.updatedAt)}</p>
                    </div>
                    <button onClick={() => handleView(doc.id)} className="text-xs font-medium text-brand-600 hover:text-brand-700">View</button>
                  </div>
                  {status === "verified" && (
                    <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 px-3 py-2 rounded-lg">
                      <CheckCircle className="w-3.5 h-3.5" />Verified by owner
                    </div>
                  )}
                  {status === "rejected" && doc.rejectionReason && (
                    <div className="text-xs text-red-700 bg-red-50 px-3 py-2 rounded-lg">
                      <strong>Rejected:</strong> {doc.rejectionReason}
                    </div>
                  )}
                  {status !== "verified" && (
                    <button onClick={() => triggerUpload(dt.key)} disabled={isUploading} className="w-full btn-secondary text-xs justify-center py-2">
                      {isUploading ? "Uploading..." : "Re-upload Document"}
                    </button>
                  )}
                </div>
              ) : (
                <div className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center">
                  <Upload className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs text-slate-500 mb-3">Drag & drop or click to upload<br />PDF, JPG, PNG (max 5MB)</p>
                  <button onClick={() => triggerUpload(dt.key)} disabled={isUploading} className="btn-primary text-xs py-2 mx-auto">
                    {isUploading ? "Uploading..." : "Upload Document"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="card p-4 bg-brand-50 border-brand-200">
        <p className="text-sm text-brand-800">
          <strong>Important:</strong> All documents are reviewed by your PG owner. You'll be notified of any changes. Make sure documents are clear and legible.
        </p>
      </div>
    </div>
  );
}
