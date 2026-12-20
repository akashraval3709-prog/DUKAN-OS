import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Receipt, RotateCcw, Sparkles, Store } from 'lucide-react';
import { api } from '../api';
import { downloadCsv } from '../utils/exportCsv';

export default function ProfileView({ shop, health, products = [], customers = [], onRefresh, onOpenExpenses }) {
  const [form, setForm] = useState(
    shop || {
      shop_name_gu: '',
      shop_name_en: '',
      owner_name: '',
      phone: '',
      address: '',
      upi_id: '',
      monthly_fixed_expense: 0,
    }
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (shop) setForm(shop);
  }, [shop]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setErrMsg('');
    try {
      await api.updateShop({
        ...form,
        monthly_fixed_expense: Number(form.monthly_fixed_expense || 0),
      });
      await onRefresh();
      setSavedMsg('Shop profile updated!');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err) {
      setErrMsg(err.message || 'Could not update shop profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    if (
      !window.confirm(
        'Reset all sales, customers, orders & expenses back to ₹0 (keeping the 36 grocery items)?'
      )
    ) {
      return;
    }
    setSaving(true);
    setErrMsg('');
    setSavedMsg('');
    try {
      await api.resetDemo();
      await onRefresh();
      setSavedMsg('All accounts & sales reset to 0 with 36 grocery items!');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setErrMsg(err.message || 'Reset failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportInventory = () => {
    downloadCsv(
      'DukaanOS-Inventory.csv',
      ['ID', 'Barcode', 'Gujarati Name', 'English Name', 'Category', 'Unit', 'Buy Price', 'Sell Price', 'Stock Qty', 'Min Alert', 'Active Batches'],
      products.map((p) => [
        p.id,
        p.barcode || '',
        p.name_gu,
        p.name_en,
        p.category,
        p.base_unit,
        p.purchase_price,
        p.selling_price,
        p.stock_qty,
        p.min_stock_alert,
        (p.batches || []).map((b) => `${b.batch_label}: Rs.${b.selling_price} (${b.stock_qty})${b.expiry_date ? ` Exp ${b.expiry_date}` : ''}`).join(' | '),
      ])
    );
  };

  const handleExportSales = async () => {
    const sales = await api.getSales();
    downloadCsv(
      'DukaanOS-Sales-Bills.csv',
      ['Bill No', 'Customer', 'Phone', 'Payment Method', 'Total Amount', 'Goods Cost', 'Date'],
      sales.map((s) => [
        s.bill_number,
        s.customer_name,
        s.customer_phone || '',
        s.payment_method,
        s.total_amount,
        s.cost_total,
        new Date(s.created_at).toLocaleString('en-IN'),
      ])
    );
  };

  const handleExportCustomers = () => {
    downloadCsv(
      'DukaanOS-Customers-Udhar.csv',
      ['Name', 'Phone', 'Type', 'Udhar Balance', 'Total Spent', 'Visits'],
      customers.map((c) => [c.name, c.phone, c.customer_type, c.udhar_balance, c.total_spent, c.visit_count])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Shop Profile & Exports <span className="text-sm font-medium text-[#647880]">· દુકાન પ્રોફાઇલ</span>
          </h1>
          <p className="text-xs text-[#647880]">
            Update Kirana store info, UPI ID, manage daily expenses, or export Excel/CSV backups anytime.
          </p>
        </div>

        <button
          onClick={handleResetDemo}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E2E6E8] hover:border-[#E9631A] text-xs font-bold text-[#315762]"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#E9631A]" />
          <span>Reset Store Data (Keep 36 Items)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleSave} className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-3.5 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#EFEFEF]">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-[#E9631A]" />
              <span className="text-sm font-bold text-[#1B3138]">Store Details</span>
            </div>
            {health && (
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D]">
                DB:{' '}
                {health.database_engine === 'hostinger_mysql'
                  ? 'Hostinger MySQL'
                  : health.database_engine === 'tidb_mysql'
                    ? 'TiDB Cloud'
                    : 'Local SQLite'}
              </span>
            )}
          </div>

          {savedMsg && (
            <div className="p-2.5 rounded-xl bg-[#ECFDF5] text-[#15803D] font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> {savedMsg}
            </div>
          )}

          {errMsg && (
            <div className="p-2.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] font-bold">
              {errMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-[#647880]">Shop Name (Gujarati)</label>
              <input
                required
                value={form.shop_name_gu}
                onChange={(e) => setForm({ ...form, shop_name_gu: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-[#647880]">Shop Name (English)</label>
              <input
                required
                value={form.shop_name_en}
                onChange={(e) => setForm({ ...form, shop_name_en: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-[#647880]">Owner Name</label>
              <input
                required
                value={form.owner_name}
                onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-[#647880]">Phone Number</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-[#647880]">Shop UPI ID (for Live QR)</label>
              <input
                required
                value={form.upi_id}
                onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-[#647880]">Monthly Rent / Fixed Expense (₹)</label>
              <input
                type="number"
                value={form.monthly_fixed_expense}
                onChange={(e) => setForm({ ...form, monthly_fixed_expense: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-[#647880]">Shop Address</label>
            <input
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white font-bold transition"
          >
            {saving ? 'Saving...' : 'Save Shop Settings'}
          </button>
        </form>

        {/* Active Full-Suite Backup & Expense Controls */}
        <div className="lg:col-span-5 bg-[#315762] text-white rounded-2xl p-5 space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#15803D] text-white">
            <Sparkles className="w-3 h-3" /> All Features Active
          </div>
          <h2 className="text-base font-extrabold">Backup, Excel/CSV Exports & Expenses</h2>
          <p className="text-xs text-white/80 leading-relaxed">
            બધા features હવે ચાલુ છે — નીચેથી એક જ click માં દુકાનનો બધો ડેટા Excel/CSV માં ડાઉનલોડ કરી શકો છો:
          </p>
          <div className="space-y-2 text-xs">
            <button
              onClick={onOpenExpenses}
              className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] flex items-center justify-between font-bold transition"
            >
              <span className="flex items-center gap-2">
                <Receipt className="w-4 h-4" /> Manage Daily Shop Expenses
              </span>
              <span>Open →</span>
            </button>
            <button
              onClick={handleExportSales}
              className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#24424B] hover:bg-white/10 flex items-center justify-between transition"
            >
              <span>Download Sales & Bills (CSV)</span>
              <Download className="w-4 h-4 text-[#FDBA74]" />
            </button>
            <button
              onClick={handleExportInventory}
              className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#24424B] hover:bg-white/10 flex items-center justify-between transition"
            >
              <span>Download Inventory & Rates (CSV)</span>
              <Download className="w-4 h-4 text-[#FDBA74]" />
            </button>
            <button
              onClick={handleExportCustomers}
              className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#24424B] hover:bg-white/10 flex items-center justify-between transition"
            >
              <span>Download Customers & Udhar (CSV)</span>
              <Download className="w-4 h-4 text-[#FDBA74]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
