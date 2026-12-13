import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, Store } from 'lucide-react';
import { api } from '../api';

export default function ProfileView({ shop, health, onRefresh, onOpenPro }) {
  const [form, setForm] = useState(
    shop || {
      shop_name_gu: '',
      shop_name_en: '',
      owner_name: '',
      phone: '',
      address: '',
      upi_id: '',
      monthly_fixed_expense: 8500,
    }
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (shop) setForm(shop);
  }, [shop]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await api.updateShop({
        ...form,
        monthly_fixed_expense: Number(form.monthly_fixed_expense || 0),
      });
      await onRefresh();
      setSavedMsg('Shop profile updated!');
      setTimeout(() => setSavedMsg(''), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setSaving(true);
    try {
      await api.resetDemo();
      await onRefresh();
      setSavedMsg('Demo data reset to fresh sample state!');
      setTimeout(() => setSavedMsg(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Shop Profile & Demo Controls <span className="text-sm font-medium text-[#647880]">· દુકાન પ્રોફાઇલ</span>
          </h1>
          <p className="text-xs text-[#647880]">
            Update your Kirana store info, UPI ID, or reset sample data before showing a new demo.
          </p>
        </div>

        <button
          onClick={handleResetDemo}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E2E6E8] hover:border-[#E9631A] text-xs font-bold text-[#315762]"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#E9631A]" />
          <span>Reset Demo Data</span>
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
                DB: {health.database_engine === 'tidb_mysql' ? 'TiDB Cloud' : 'Local SQLite'}
              </span>
            )}
          </div>

          {savedMsg && (
            <div className="p-2.5 rounded-xl bg-[#ECFDF5] text-[#15803D] font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> {savedMsg}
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
              <label className="font-semibold text-[#647880]">Shop UPI ID (for QR)</label>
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

        {/* Full Version Roadmap Teaser Panel */}
        <div className="lg:col-span-5 bg-[#315762] text-white rounded-2xl p-5 space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#E9631A] text-white">
            <Lock className="w-3 h-3" /> Full Version Upgrade Roadmap
          </div>
          <h2 className="text-base font-extrabold">દુકાનદારને Demo માં બતાવવાના Pro Features</h2>
          <p className="text-xs text-white/80 leading-relaxed">
            આ બધી સુવિધાઓ Demo માં "Locked" રાખી છે જેથી દુકાનદારને app ની તાકાત દેખાય અને full product માટે interest જાગે:
          </p>
          <div className="space-y-2 text-xs">
            {[
              'Auto WhatsApp Receipt Image API',
              'Voice Billing (બોલીને બિલ બનાવો)',
              'Live UPI Soundbox & Card Machine Sync',
              'Customer Android App (Play Store)',
              'Barcode Scanner + Offline Billing Sync',
              'Multi-Staff Access & Supplier Khata',
            ].map((feat) => (
              <button
                key={feat}
                onClick={() =>
                  onOpenPro({
                    title: feat,
                    description: `${feat} is part of the DukaanOS Full Production Suite.`,
                  })
                }
                className="w-full text-left px-3 py-2 rounded-xl bg-[#24424B] hover:bg-white/10 flex items-center justify-between transition"
              >
                <span>{feat}</span>
                <Lock className="w-3.5 h-3.5 text-[#FDBA74]" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
