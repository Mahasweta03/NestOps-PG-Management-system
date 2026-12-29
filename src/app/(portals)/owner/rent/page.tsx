"use client";
import { useEffect, useState } from "react";
import { Plus, CreditCard, TrendingDown, AlertCircle, CheckCircle } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency, formatDate } from "@/lib/utils";

interface Payment { id: string; tenantId: string; amount: string; dueDate: string; paidDate: string | null; paymentMethod: string | null; status: string; month: number; year: number; notes: string | null; tenantName: string; roomNumber: string; propertyName: string; gatewayPaymentId: string | null; }
interface Tenant { id: string; user: { name: string } | null; propertyId: string | null; roomId: string | null; status: string; }

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function RentPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [addModal, setAddModal] = useState(false);
  const [updateModal, setUpdateModal] = useState<Payment | null>(null);
  const [form, setForm] = useState({ tenantId: "", amount: "", dueDate: "", month: new Date().getMonth() + 1, year: new Date().getFullYear(), notes: "" });
  const [updateForm, setUpdateForm] = useState({ status: "paid", paidDate: "", paymentMethod: "upi", notes: "" });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchData = async () => {
    setLoading(true);
    const [payRes, tenRes] = await Promise.all([
      api.get<Payment[]>("/api/rent"),
      api.get<Tenant[]>("/api/tenants"),
    ]);
    if (payRes.success && payRes.data) setPayments(payRes.data);
    if (tenRes.success && tenRes.data) setTenants(tenRes.data.filter(t => t.status === "active"));
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  // Show online payments as they arrive, without reloading the page.
  useEffect(() => {
    const refresh = async () => {
      if (document.hidden) return;
      const res = await api.get<Payment[]>("/api/rent").catch(() => null);
      if (res?.success && res.data) setPayments(res.data);
    };
    const timer = setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);

  const summary = {
    expected: payments.reduce((s, p) => s + parseFloat(p.amount), 0),
    collected: payments.filter(p => p.status === "paid").reduce((s, p) => s + parseFloat(p.amount), 0),
    pending: payments.filter(p => p.status === "pending").reduce((s, p) => s + parseFloat(p.amount), 0),
    overdue: payments.filter(p => p.status === "overdue").reduce((s, p) => s + parseFloat(p.amount), 0),
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await api.post("/api/rent", form);
    setSaving(false);
    if (res.success) { success("Rent record created!"); setAddModal(false); fetchData(); }
    else error(res.error || "Failed to create");
  };

  const handleUpdate = async () => {
    if (!updateModal) return;
    setSaving(true);
    const res = await api.put(`/api/rent/${updateModal.id}`, updateForm);
    setSaving(false);
    if (res.success) { success("Payment updated!"); setUpdateModal(null); fetchData(); }
    else error(res.error || "Failed to update");
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Rent Management</h1>
          <p className="text-slate-500 text-sm mt-1">Rent is created automatically each month. Change this in Settings → Monthly Rent.</p>
        </div>
        <button onClick={() => setAddModal(true)} className="btn-primary">
          <Plus className="w-4 h-4" />Generate Rent
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Expected Rent" value={formatCurrency(summary.expected)} />
        <StatCard label="Collected" value={formatCurrency(summary.collected)} icon={CheckCircle} tone="success" />
        <StatCard label="Pending" value={formatCurrency(summary.pending)} icon={CreditCard} tone="warning" />
        <StatCard label="Overdue" value={formatCurrency(summary.overdue)} icon={AlertCircle} tone="danger" />
      </div>

      {/* Payments Table */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">Payment Records</h2>
        </div>
        {payments.length === 0 ? (
          <EmptyState icon={CreditCard} title="No rent records" description="Generate rent records for your tenants" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-th">Tenant</th>
                  <th className="table-th">Property / Room</th>
                  <th className="table-th">Amount</th>
                  <th className="table-th">Month</th>
                  <th className="table-th">Due Date</th>
                  <th className="table-th">Paid Date</th>
                  <th className="table-th">Method</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-td font-medium text-slate-900">{p.tenantName}</td>
                    <td className="table-td">
                      <p className="text-sm">{p.propertyName}</p>
                      <p className="text-xs text-slate-500">Room {p.roomNumber}</p>
                    </td>
                    <td className="table-td font-semibold">{formatCurrency(p.amount)}</td>
                    <td className="table-td text-slate-600">{months[p.month - 1]} {p.year}</td>
                    <td className="table-td text-slate-500">{formatDate(p.dueDate)}</td>
                    <td className="table-td text-slate-500">{p.paidDate ? formatDate(p.paidDate) : "—"}</td>
                    <td className="table-td text-slate-500">
                      <p className="capitalize">{p.paymentMethod?.replace("_", " ") || "—"}</p>
                      {p.gatewayPaymentId && <p className="text-xs text-slate-500">Paid online: {p.gatewayPaymentId}</p>}
                    </td>
                    <td className="table-td"><StatusBadge status={p.status} /></td>
                    <td className="table-td">
                      {p.status !== "paid" && (
                        <button onClick={() => { setUpdateModal(p); setUpdateForm({ status: "paid", paidDate: new Date().toISOString().split("T")[0], paymentMethod: "upi", notes: "" }); }} className="btn-secondary text-xs py-1.5">
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Rent Modal */}
      <Modal isOpen={addModal} onClose={() => setAddModal(false)} title="Generate Rent Record">
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="label">Tenant *</label>
            <select className="input" value={form.tenantId} onChange={e => setForm(p => ({ ...p, tenantId: e.target.value }))} required>
              <option value="">Select tenant</option>
              {tenants.map(t => <option key={t.id} value={t.id}>{t.user?.name || "Unknown"}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Month *</label>
              <select className="input" value={form.month} onChange={e => setForm(p => ({ ...p, month: parseInt(e.target.value) }))}>
                {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Year *</label>
              <input className="input" type="number" value={form.year} onChange={e => setForm(p => ({ ...p, year: parseInt(e.target.value) }))} />
            </div>
          </div>
          <div>
            <label className="label">Amount (₹) *</label>
            <input className="input" type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} required placeholder="12000" />
          </div>
          <div>
            <label className="label">Due Date *</label>
            <input className="input" type="date" value={form.dueDate} onChange={e => setForm(p => ({ ...p, dueDate: e.target.value }))} required />
          </div>
          <div>
            <label className="label">Notes</label>
            <input className="input" value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Optional notes..." />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setAddModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Creating..." : "Create Record"}</button>
          </div>
        </form>
      </Modal>

      {/* Update Modal */}
      <Modal isOpen={!!updateModal} onClose={() => setUpdateModal(null)} title="Update Payment" size="sm">
        <div className="space-y-4">
          {updateModal && (
            <div className="bg-green-50 border border-green-200 rounded-xl p-4">
              <p className="font-medium text-green-900">{updateModal.tenantName}</p>
              <p className="text-sm text-green-700">{formatCurrency(updateModal.amount)} — {months[updateModal.month - 1]} {updateModal.year}</p>
            </div>
          )}
          <div>
            <label className="label">Status</label>
            <select className="input" value={updateForm.status} onChange={e => setUpdateForm(p => ({ ...p, status: e.target.value }))}>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="overdue">Overdue</option>
            </select>
          </div>
          <div>
            <label className="label">Payment Date</label>
            <input className="input" type="date" value={updateForm.paidDate} onChange={e => setUpdateForm(p => ({ ...p, paidDate: e.target.value }))} />
          </div>
          <div>
            <label className="label">Payment Method</label>
            <select className="input" value={updateForm.paymentMethod} onChange={e => setUpdateForm(p => ({ ...p, paymentMethod: e.target.value }))}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setUpdateModal(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={handleUpdate} disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Saving..." : "Update"}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
