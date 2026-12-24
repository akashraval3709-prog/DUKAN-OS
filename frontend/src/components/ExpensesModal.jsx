import React, { useState } from 'react';
import { Download, Plus, Receipt, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { downloadCsv } from '../utils/exportCsv';
import { formatINR } from '../utils/units';

const EXPENSE_CATS = ['Electricity', 'Staff Salary', 'Rent', 'Transport / Delivery', 'Packaging', 'Other'];

export default function ExpensesModal({ isOpen, expenses, dashboard, onClose, onRefresh }) {
  const { lang } = useLang();
  const isGu = lang === 'gu';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="bg-white rounded-xl max-w-lg w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
        <div className="bg-[#142326] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Receipt className="w-4 h-4 text-[#F6CEBA]" />
            <div>
              <h3 className="text-sm font-semibold">
                {isGu ? 'રોજિંદા ખર્ચ અને CA રિપોર્ટ' : 'Daily Shop Expenses & CA Report'}
              </h3>
              <p className="text-[11px] text-white/70">
                {isGu ? 'લાઇટ બિલ, પગાર, ભાડું અને પરચુરણ ખર્ચ' : 'Log electricity, salary, transport, and misc expenses'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hairline 3-column summary strip */}
        <div className="grid grid-cols-3 divide-x divide-[#ECEFED] border-b border-[#ECEFED] bg-[#F9FAFA] text-center">
          <div className="py-2.5 px-2">
            <div className="text-[10px] font-medium text-[#4F5856]">{isGu ? 'ફિક્સ ભાડું' : 'Fixed Rent'}</div>
            <div className="text-xs font-semibold text-[#161B1A] tabular-nums mt-0.5">
              {formatINR(dashboard?.fixed_expense || 0)}
            </div>
          </div>
          <div className="py-2.5 px-2">
            <div className="text-[10px] font-medium text-[#4F5856]">{isGu ? 'રોજનો ખર્ચ' : 'Daily Expenses'}</div>
            <div className="text-xs font-semibold text-[#C2410C] tabular-nums mt-0.5">
              {formatINR(dashboard?.daily_expenses || 0)}
            </div>
          </div>
          <div className="py-2.5 px-2">
            <div className="text-[10px] font-medium text-[#4F5856]">{isGu ? 'ચોખ્ખો નફો' : 'Net Profit'}</div>
            <div
              className={`text-xs font-semibold tabular-nums mt-0.5 ${
                (dashboard?.net_profit || 0) >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              {formatINR(dashboard?.net_profit || 0)}
            </div>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
              {error}
            </div>
          )}

          {/* Add Expense Form */}
          <form onSubmit={handleAdd} className="space-y-2.5">
            <div className="font-semibold text-[#161B1A]">{isGu ? 'નવો ખર્ચ ઉમેરો' : 'Add New Expense'}</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Expense Title (e.g. Light Bill)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-lg border border-[#E3E6E4] bg-white px-2.5 py-2"
              />
              <input
                required
                type="number"
                step="0.01"
                min="1"
                placeholder="Amount ₹"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="rounded-lg border border-[#E3E6E4] bg-white px-2.5 py-2 font-semibold tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-[#E3E6E4] bg-white px-2.5 py-2"
              >
                {EXPENSE_CATS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <input
                placeholder="Optional note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="rounded-lg border border-[#E3E6E4] bg-white px-2.5 py-2"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {saving ? 'Adding...' : isGu ? 'ખર્ચ ઉમેરો' : 'Add Expense'}
            </button>
          </form>

          {/* Expense Ledger List */}
          <div className="space-y-2 border-t border-[#ECEFED] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#161B1A] tabular-nums">
                {isGu ? 'આ મહિનાના ખર્ચ' : "This Month's Expenses"} ({expenses.length})
              </span>
              <button
                type="button"
                onClick={handleExportCaCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#142326] hover:bg-[#1B3A3D] text-white font-semibold text-[11px] transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> CA Report (CSV)
              </button>
            </div>
            {expenses.length === 0 ? (
              <div className="py-6 text-center text-[#4F5856]">
                {isGu ? 'આ મહિને હજુ કોઈ ખર્ચ નોંધાયેલ નથી.' : 'No daily expenses logged this month yet.'}
              </div>
            ) : (
              <div className="divide-y divide-[#ECEFED] border border-[#E3E6E4] rounded-lg overflow-hidden max-h-52 overflow-y-auto">
                {expenses.map((exp) => (
                  <div key={exp.id} className="px-3 py-2.5 bg-white flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#161B1A] truncate">{exp.title}</div>
                      <div className="text-[10px] text-[#6C7573] tabular-nums">
                        {exp.category} · {new Date(exp.created_at).toLocaleDateString('en-IN')}
                        {exp.note ? ` · ${exp.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#B91C1C] tabular-nums">−{formatINR(exp.amount)}</span>
                      <button
                        type="button"
                        onClick={() => handleDelete(exp.id)}
                        className="text-[#6C7573] hover:text-[#B91C1C] p-1 transition-colors"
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
