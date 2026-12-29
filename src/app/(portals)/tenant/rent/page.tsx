"use client";
import { useCallback, useEffect, useState } from "react";
import { CreditCard, CheckCircle, Clock, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { payRent } from "@/lib/razorpay-checkout";

interface Payment { id: string; amount: string; dueDate: string; paidDate: string | null; paymentMethod: string | null; status: string; month: number; year: number; notes: string | null; gatewayOrderId: string | null; gatewayPaymentId: string | null; }

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function TenantRentPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  const [payingId, setPayingId] = useState<string | null>(null);
  const { user } = useAuth();
  const { success, error } = useToast();

  const fetchPayments = useCallback(async () => {
    const res = await api.get<Payment[]>("/api/rent");
    if (res.success && res.data) setPayments(res.data);
    setLoading(false);
    return res.data ?? [];
  }, []);

  useEffect(() => {
    (async () => {
      // A payment can succeed after the page was closed, so check any that were started.
      const started = (await fetchPayments()).filter(p => p.status !== "paid" && p.gatewayOrderId);
      const checks = await Promise.all(started.map(p => api.post<{ paid: boolean }>(`/api/rent/${p.id}/confirm`, {})));
      if (checks.some(c => c.data?.paid)) await fetchPayments();
    })();
  }, [fetchPayments]);

  const handlePay = async (p: Payment) => {
    setPayingId(p.id);
    try {
      if (await payRent(p.id, `Rent for ${months[p.month - 1]} ${p.year}`, user)) success("Rent paid!");
    } catch (err) {
      error(err instanceof Error ? err.message : "Payment failed");
    }
    await fetchPayments();
    setPayingId(null);
  };

  // Oldest unpaid month first; the list is sorted newest first.
  const pendingPayment = payments.findLast(p => p.status === "pending" || p.status === "overdue");
  const paidPayments = payments.filter(p => p.status === "paid");
  const totalPaid = paidPayments.reduce((s, p) => s + parseFloat(p.amount), 0);

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <h1 className="page-title">Rent</h1>

      {/* Current rent card */}
      {pendingPayment ? (
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-amber-700 mb-1">Current Rent Due</p>
              <p className="text-4xl font-bold text-slate-900">{formatCurrency(pendingPayment.amount)}</p>
              <p className="text-sm text-slate-600 mt-2">Due Date: <strong>{formatDate(pendingPayment.dueDate)}</strong></p>
              <div className="mt-3">
                <StatusBadge status={pendingPayment.status} />
              </div>
            </div>
            <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center">
              <CreditCard className="w-8 h-8 text-amber-600" />
            </div>
          </div>
          <div className="mt-4 p-3 bg-amber-50 rounded-lg text-sm text-amber-900">
            <strong>Note:</strong> Please pay your rent by the due date to avoid penalties.
          </div>
          <button onClick={() => handlePay(pendingPayment)} disabled={payingId !== null} className="btn-primary w-full justify-center mt-4 py-3">
            <CreditCard className="w-4 h-4" />
            {payingId === pendingPayment.id ? "Processing..." : `Pay ${formatCurrency(pendingPayment.amount)}`}
          </button>
          <p className="text-xs text-slate-500 text-center mt-2">GPay, PhonePe, Paytm and other UPI apps, cards or net banking</p>
        </div>
      ) : payments.length > 0 ? (
        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center">
              <CheckCircle className="w-8 h-8 text-green-600" />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-900">All rent is up to date</p>
              <p className="text-sm text-slate-600">No pending payments</p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-green-700">{paidPayments.length}</p>
          <p className="text-xs text-slate-500 mt-1">Paid Months</p>
        </div>
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(totalPaid)}</p>
          <p className="text-xs text-slate-500 mt-1">Total Paid</p>
        </div>
        <div className="stat-card text-center">
          <p className="text-2xl font-bold text-amber-700">{payments.filter(p => p.status !== "paid").length}</p>
          <p className="text-xs text-slate-500 mt-1">Due</p>
        </div>
      </div>

      {/* Payment history */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">Payment History</h2>
        </div>
        {payments.length === 0 ? (
          <EmptyState icon={CreditCard} title="No rent records" description="Your rent records will appear here" />
        ) : (
          <div className="divide-y divide-slate-100">
            {payments.map(p => (
              <div key={p.id} className="flex items-center justify-between p-4 hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-4">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    p.status === "paid" ? "bg-green-100" : p.status === "overdue" ? "bg-red-100" : "bg-amber-100"
                  }`}>
                    {p.status === "paid" ? <CheckCircle className="w-5 h-5 text-green-600" /> :
                     p.status === "overdue" ? <AlertCircle className="w-5 h-5 text-red-600" /> :
                     <Clock className="w-5 h-5 text-amber-600" />}
                  </div>
                  <div>
                    <p className="font-medium text-slate-900">{months[p.month - 1]} {p.year}</p>
                    <p className="text-xs text-slate-500">
                      {p.status === "paid" ? `Paid on ${formatDate(p.paidDate)}` : `Due: ${formatDate(p.dueDate)}`}
                    </p>
                    {p.paymentMethod && <p className="text-xs text-slate-500 capitalize">{p.paymentMethod.replace("_", " ")}</p>}
                    {p.gatewayPaymentId && <p className="text-xs text-slate-500">Payment ID: {p.gatewayPaymentId}</p>}
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-slate-900">{formatCurrency(p.amount)}</p>
                  <StatusBadge status={p.status} />
                  {p.status !== "paid" && p.id !== pendingPayment?.id && (
                    <button onClick={() => handlePay(p)} disabled={payingId !== null} className="block ml-auto mt-1 text-xs font-medium text-brand-600 hover:text-brand-700">
                      {payingId === p.id ? "Processing..." : "Pay now"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
