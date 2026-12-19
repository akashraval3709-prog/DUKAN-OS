import React, { useState } from 'react';
import { Download, Plus, Receipt, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { downloadCsv } from '../utils/exportCsv';
import { formatINR } from '../utils/units';

const EXPENSE_CATS = ['Electricity', 'Staff Salary', 'Rent', 'Transport / Delivery', 'Packaging', 'Other'];

export default function ExpensesModal({ isOpen, expenses, dashboard, onClose, onRefresh }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Electricity');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.createExpense({
        title: title.trim(),
        category,
        amount: Number(amount),
        note: note.trim() || null,
      });
      setTitle('');
      setAmount('');
      setNote('');
      onRefresh?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.deleteExpense(id);
      onRefresh?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportCaCsv = () => {
    const rows = [
      ['Month Sales Revenue', dashboard?.month_sales || 0, 'INR', 'Total billed sales this month'],
      ['Cost of Goods Sold (COGS)', dashboard?.month_cogs || 0, 'INR', 'Purchase cost of sold goods'],
      ['Gross Profit', dashboard?.gross_profit || 0, 'INR', 'Sales - COGS'],
      ['Monthly Fixed Rent', dashboard?.fixed_expense || 0, 'INR', 'From Shop Profile'],
      ['Daily Logged Expenses', dashboard?.daily_expenses || 0, 'INR', `${expenses.length} entries`],
      ['Net Profit / Loss', dashboard?.net_profit || 0, 'INR', `${dashboard?.profit_margin_pct || 0}% margin`],
      ['Pending Market Udhar', dashboard?.udhar?.total_pending || 0, 'INR', `${dashboard?.udhar?.pending_customers || 0} customers`],
    ];
    for (const e of expenses) {
      rows.push([`Expense: ${e.title}`, e.amount, e.category, new Date(e.created_at).toLocaleDateString('en-IN')]);
    }
    downloadCsv('DukaanOS-CA-Profit-Expense-Report.csv', ['Particulars', 'Amount', 'Category/Unit', 'Notes'], rows);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E2E6E8] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#FDBA74]" />
            <div>
              <h3 className="text-sm font-bold">Daily Shop Expenses & CA Report</h3>
              <p className="text-[11px] text-white/75">દુકાનના રોજિંદા ખર્ચ (લાઇટ બિલ, પગાર, ભાડું)</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Summary Bar */}
          <div className="grid grid-cols-3 gap-2.5 bg-[#EFEFEF]/75 rounded-xl p-3 text-center">
            <div>
              <div className="text-[10px] text-[#647880]">Fixed Rent</div>
              <div className="font-extrabold text-[#1B3138] tabular-nums">{formatINR(dashboard?.fixed_expense || 0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#647880]">Daily Expenses</div>
              <div className="font-extrabold text-[#E9631A] tabular-nums">{formatINR(dashboard?.daily_expenses || 0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#647880]">Net Profit</div>
              <div className={`font-extrabold tabular-nums ${(dashboard?.net_profit || 0) >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>
                {formatINR(dashboard?.net_profit || 0)}
              </div>
            </div>
          </div>

          {error && <div className="p-2.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] font-semibold">{error}</div>}

          {/* Add Expense Form */}
          <form onSubmit={handleAdd} className="bg-[#EFEFEF]/45 border border-[#E2E6E8] rounded-xl p-3.5 space-y-2.5">
            <div className="font-bold text-[#1B3138]">+ Add New Expense</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Expense Title (e.g. Light Bill)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-2"
              />
              <input
                required
                type="number"
                step="0.01"
                min="1"
                placeholder="Amount ₹"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-2 font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-2"
              >
                {EXPENSE_CATS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <input
                placeholder="Optional note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-2"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> {saving ? 'Adding...' : 'Add Expense'}
            </button>
          </form>

          {/* List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#1B3138]">This Month's Expenses ({expenses.length})</span>
              <button
                onClick={handleExportCaCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#315762] text-white font-semibold text-[11px]"
              >
                <Download className="w-3.5 h-3.5" /> Export CA Report (CSV)
              </button>
            </div>
            {expenses.length === 0 ? (
              <div className="p-4 text-center text-[#647880] bg-[#EFEFEF]/50 rounded-xl">
                No daily expenses logged this month yet.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-2.5 rounded-xl bg-[#EFEFEF]/55 border border-[#E2E6E8] flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-[#1B3138]">{exp.title}</div>
                      <div className="text-[10px] text-[#647880]">
                        {exp.category} · {new Date(exp.created_at).toLocaleDateString('en-IN')}
                        {exp.note ? ` · ${exp.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-[#DC2626] tabular-nums">-{formatINR(exp.amount)}</span>
                      <button
                        onClick={() => handleDelete(exp.id)}
                        className="text-[#647880] hover:text-[#DC2626] p-1"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
