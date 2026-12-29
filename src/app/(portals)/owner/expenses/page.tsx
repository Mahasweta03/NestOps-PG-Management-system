"use client";
import { useEffect, useState } from "react";
import { Plus, Receipt } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { StatCard } from "@/components/ui/StatCard";
import { CategoryChart } from "@/components/ui/Charts";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency, formatDate } from "@/lib/utils";

interface Expense { id: string; propertyId: string; category: string; amount: string; description: string; date: string; propertyName: string; }
interface Property { id: string; name: string; }

const categories = ["electricity", "water", "maintenance", "cleaning", "internet", "staff", "other"];
const catLabels: Record<string, string> = {
  electricity: "Electricity", water: "Water", maintenance: "Maintenance",
  cleaning: "Cleaning", internet: "Internet", staff: "Staff", other: "Other",
};

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ propertyId: "", category: "electricity", amount: "", description: "", date: new Date().toISOString().split("T")[0] });
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const fetchData = async () => {
    setLoading(true);
    const [expRes, propRes] = await Promise.all([
      api.get<Expense[]>("/api/expenses"),
      api.get<Property[]>("/api/properties"),
    ]);
    if (expRes.success && expRes.data) setExpenses(expRes.data);
    if (propRes.success && propRes.data) {
      setProperties(propRes.data);
      if (propRes.data.length > 0) setForm(p => ({ ...p, propertyId: propRes.data![0].id }));
    }
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const totalThisMonth = expenses.filter(e => {
    const d = new Date(e.date);
    const now = new Date();
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).reduce((s, e) => s + parseFloat(e.amount), 0);

  const totalAll = expenses.reduce((s, e) => s + parseFloat(e.amount), 0);

  const byCategory = categories.map(cat => ({
    name: catLabels[cat],
    amount: expenses.filter(e => e.category === cat).reduce((s, e) => s + parseFloat(e.amount), 0),
  })).filter(c => c.amount > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await api.post("/api/expenses", form);
    setSaving(false);
    if (res.success) { success("Expense recorded!"); setModal(false); fetchData(); }
    else error(res.error || "Failed to save");
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Expenses</h1>
          <p className="text-slate-500 text-sm mt-1">Track property expenses</p>
        </div>
        <button onClick={() => setModal(true)} className="btn-primary">
          <Plus className="w-4 h-4" />Add Expense
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <StatCard label="This month" value={formatCurrency(totalThisMonth)} />
        <StatCard label="All time" value={formatCurrency(totalAll)} />
      </div>

      {byCategory.length > 0 && (
        <div className="card p-5">
          <h2 className="text-slate-900 mb-4">Expenses by category</h2>
          <CategoryChart data={byCategory} />
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">Recent Expenses</h2>
        </div>
        {expenses.length === 0 ? (
          <EmptyState icon={Receipt} title="No expenses recorded" description="Start tracking your property expenses" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-th">Category</th>
                  <th className="table-th">Description</th>
                  <th className="table-th">Property</th>
                  <th className="table-th">Date</th>
                  <th className="table-th">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map(e => (
                  <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-td">
                      <span className="capitalize font-medium text-slate-900">{catLabels[e.category] || e.category}</span>
                    </td>
                    <td className="table-td text-slate-600">{e.description}</td>
                    <td className="table-td text-slate-500">{e.propertyName}</td>
                    <td className="table-td text-slate-500">{formatDate(e.date)}</td>
                    <td className="table-td font-semibold text-slate-900">{formatCurrency(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Modal */}
      <Modal isOpen={modal} onClose={() => setModal(false)} title="Add Expense">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Property *</label>
            <select className="input" value={form.propertyId} onChange={e => setForm(p => ({ ...p, propertyId: e.target.value }))} required>
              <option value="">Select property</option>
              {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category *</label>
              <select className="input" value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
                {categories.map(c => <option key={c} value={c}>{catLabels[c]}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Amount (₹) *</label>
              <input className="input" type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} required placeholder="5000" />
            </div>
          </div>
          <div>
            <label className="label">Description *</label>
            <input className="input" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} required placeholder="e.g., Monthly electricity bill" />
          </div>
          <div>
            <label className="label">Date *</label>
            <input className="input" type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} required />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">{saving ? "Saving..." : "Add Expense"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
