import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileBadge2,
  ImageUp,
  Lock,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { LanguageToggle, useLang } from '../i18n/LanguageContext';
import { generateBillImage } from '../utils/billImage';
import { downloadCsv } from '../utils/exportCsv';
import { translateErrorMessage } from '../utils/friendlyError';

const THEME_SWATCHES = [
  { color: '#142326', label: 'Slate' },
  { color: '#1E3A8A', label: 'Navy' },
  { color: '#14532D', label: 'Forest' },
  { color: '#1F2937', label: 'Charcoal' },
  { color: '#7F1D1D', label: 'Maroon' },
];

const EMPTY_FORM = {
  shop_name_gu: '',
  shop_name_en: '',
  owner_name: '',
  phone: '',
  address: '',
  upi_id: '',
  monthly_fixed_expense: 0,
  logo_url: null,
  tagline: '',
  gst_number: '',
  bill_prefix: 'BILL',
  bill_theme_color: '#142326',
  bill_footer_note: 'આભાર, ફરી પધારજો.',
  bill_terms: '',
  signature_label: '',
  show_watermark: true,
  show_powered_by: false,
};

function compressLogoToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > 130000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (dataUrl.length > 145000) {
          reject(new Error('Logo is still too large. Please use a simpler PNG/JPG logo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfileView({ shop, health, products = [], customers = [], onRefresh, onOpenExpenses }) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const [form, setForm] = useState(shop ? { ...EMPTY_FORM, ...shop } : EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [mobilePane, setMobilePane] = useState('form'); // 'form' | 'preview' (mobile < xl only)
  const [secForm, setSecForm] = useState({ current_password: '', new_username: '', new_password: '' });
  const [secMsg, setSecMsg] = useState('');
  const [secErr, setSecErr] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [resetErr, setResetErr] = useState('');
  const logoInputRef = useRef(null);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSecMsg('');
    setSecErr('');
    const cleanNew = secForm.new_password.trim();
    const isDigits = /^\d+$/.test(cleanNew);
    if ((isDigits && cleanNew.length < 6) || (!isDigits && cleanNew.length < 8)) {
      setSecErr(
        isGu
          ? 'નવો PIN ઓછામાં ઓછા 6 અંકનો અથવા પાસવર્ડ 8+ અક્ષરનો હોવો જોઈએ.'
          : 'New PIN must be 6+ digits (or password 8+ characters).'
      );
      return;
    }
    setSecBusy(true);
    try {
      await api.changePassword({
        current_password: secForm.current_password,
        new_username: secForm.new_username.trim() || null,
        new_password: secForm.new_password,
      });
      setSecForm({ current_password: '', new_username: '', new_password: '' });
      setSecMsg(
        isGu
          ? 'લોગઇન વિગત બદલાઈ ગઈ છે! બીજા ડિવાઇસ સાઇન આઉટ થઈ ગયા છે.'
          : 'Login credentials updated! Other devices signed out.'
      );
      setTimeout(() => setSecMsg(''), 3500);
    } catch (err) {
      setSecErr(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setSecBusy(false);
    }
  };

  useEffect(() => {
    if (shop) {
      setForm({
        ...EMPTY_FORM,
        ...shop,
        tagline: shop.tagline || '',
        gst_number: shop.gst_number || '',
        bill_prefix: shop.bill_prefix || 'BILL',
        bill_theme_color: shop.bill_theme_color || '#142326',
        bill_footer_note: shop.bill_footer_note || '',
        bill_terms: shop.bill_terms || '',
        signature_label: shop.signature_label || '',
        show_watermark: shop.show_watermark !== undefined ? Boolean(shop.show_watermark) : true,
        show_powered_by: Boolean(shop.show_powered_by),
      });
    }
  }, [shop]);

  // Live Branded Bill Preview (debounced for smooth typing)
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const sampleSale = {
        bill_number: `${(form.bill_prefix || 'BILL').trim().toUpperCase()}-1001`,
        customer_name: 'Ramesh Patel',
        total_amount: 215,
        payment_method: 'upi',
        created_at: new Date().toISOString(),
        items: [
          {
            product_name_gu: 'બાસમતી ચોખા',
            product_name_en: 'Basmati Rice',
            qty_input: 1,
            unit_input: 'kg',
            rate_per_base: 95,
            line_total: 95,
          },
          {
            product_name_gu: 'અમૂલ બટર',
            product_name_en: 'Amul Butter',
            qty_input: 2,
            unit_input: 'packet',
            rate_per_base: 60,
            line_total: 120,
          },
        ],
      };
      generateBillImage(sampleSale, form)
        .then((res) => {
          if (active && res?.dataUrl) setPreviewUrl(res.dataUrl);
        })
        .catch(() => {});
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form]);

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrMsg('');
    try {
      const dataUrl = await compressLogoToDataUrl(file);
      setForm((prev) => ({ ...prev, logo_url: dataUrl }));
    } catch (err) {
      setErrMsg(translateErrorMessage(err?.message, err?.status, lang));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setErrMsg('');
    try {
      await api.updateShop({
        ...form,
        monthly_fixed_expense: Number(form.monthly_fixed_expense || 0),
        bill_prefix: (form.bill_prefix || 'BILL').trim().toUpperCase(),
        gst_number: (form.gst_number || '').trim().toUpperCase() || null,
        tagline: (form.tagline || '').trim() || null,
        bill_footer_note: (form.bill_footer_note || '').trim() || null,
        bill_terms: (form.bill_terms || '').trim() || null,
        signature_label: (form.signature_label || '').trim() || null,
        show_watermark: Boolean(form.show_watermark),
        show_powered_by: Boolean(form.show_powered_by),
      });
      onRefresh();
      setSavedMsg(
        isGu
          ? 'દુકાનની વિગતો અને બિલ બ્રાન્ડિંગ સાચવી લેવાયું છે!'
          : 'Shop settings & custom bill branding saved!'
      );
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setErrMsg(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setSaving(false);
    }
  };

  const confirmResetAccounts = async (e) => {
    e?.preventDefault?.();
    if (!resetPin.trim()) {
      setResetErr(
        isGu
          ? 'કન્ફર્મ કરવા માટે તમારો હાલનો Owner Password / PIN લખો.'
          : 'Enter your current Owner Password / PIN to confirm.'
      );
      return;
    }
    setSaving(true);
    setResetErr('');
    setErrMsg('');
    setSavedMsg('');
    try {
      await api.resetDemo({ current_password: resetPin });
      onRefresh();
      setResetPin('');
      setShowResetConfirm(false);
      setSavedMsg(
        isGu
          ? 'વેચાણ અને ખાતા ₹0 પર રીસેટ થઈ ગયા છે — તમારી બધી વસ્તુઓ સુરક્ષિત છે!'
          : 'Sales & accounts reset to ₹0 — all your products & settings were preserved!'
      );
      setTimeout(() => setSavedMsg(''), 4000);
    } catch (err) {
      setResetErr(translateErrorMessage(err?.message, err?.status, lang));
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
        (p.batches || [])
          .map((b) => `${b.batch_label}: Rs.${b.selling_price} (${b.stock_qty})${b.expiry_date ? ` Exp ${b.expiry_date}` : ''}`)
          .join(' | '),
      ])
    );
  };

  const handleExportSales = async () => {
    const sales = await api.getSales(200, 0);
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

  const dbLabel =
    health?.database_engine === 'hostinger_mysql'
      ? 'Hostinger MySQL'
      : health?.database_engine === 'tidb_mysql'
      ? 'TiDB Cloud'
      : 'Local SQLite';

  return (
    <div className="space-y-4">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-tight leading-tight text-[#161B1A]">
            {t('settingsTitle')}
          </h1>
          <p className="text-xs text-[#4F5856] mt-0.5">
            {t('settingsSub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LanguageToggle variant="light" />
          {health && (
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-white border border-[#E3E6E4] text-[#15803D] inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
              {dbLabel}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setResetPin('');
              setResetErr('');
              setShowResetConfirm(true);
            }}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E3E6E4] hover:border-[#C2410C] text-xs font-semibold text-[#4F5856] hover:text-[#161B1A] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#C2410C]" />
            <span>{t('resetData')}</span>
          </button>
        </div>
      </header>

      {savedMsg && (
        <div className="p-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-xs font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" /> {savedMsg}
        </div>
      )}
      {errMsg && (
        <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold">
          {errMsg}
        </div>
      )}

      {/* Mobile Pane Toggle (< xl): Edit Settings vs Live Bill Preview */}
      <div className="xl:hidden grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#ECEFED] border border-[#D8DDDA] text-xs font-semibold">
        <button
          type="button"
          onClick={() => setMobilePane('form')}
          className={`py-2 rounded-md transition ${
            mobilePane === 'form' ? 'bg-white text-[#161B1A] shadow-2xs' : 'text-[#4F5856]'
          }`}
        >
          Shop &amp; Brand Settings
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`py-2 rounded-md transition ${
            mobilePane === 'preview' ? 'bg-[#142326] text-white shadow-2xs' : 'text-[#4F5856]'
          }`}
        >
          Live Bill Preview
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT: Store Details + Custom Trademark Bill Form */}
        <form onSubmit={handleSave} className={`xl:col-span-7 space-y-4 text-xs ${mobilePane === 'preview' ? 'hidden xl:block' : 'block'}`}>
          {/* Card 1: Store Details */}
          <div className="surface-card p-4 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-[#ECEFED]">
              <Store className="w-4 h-4 text-[#1B3A3D]" />
              <span className="text-sm font-bold text-[#161B1A]">Store Details</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-[#4F5856]">Shop Name (Gujarati) *</label>
                <input
                  required
                  value={form.shop_name_gu}
                  onChange={(e) => setForm({ ...form, shop_name_gu: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">Shop Name (English) *</label>
                <input
                  required
                  value={form.shop_name_en}
                  onChange={(e) => setForm({ ...form, shop_name_en: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-[#4F5856]">Owner Name *</label>
                <input
                  required
                  value={form.owner_name}
                  onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">Phone Number *</label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-[#4F5856]">Shop UPI ID (for Live QR) *</label>
                <input
                  required
                  value={form.upi_id}
                  onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">Monthly Fixed Expense (₹)</label>
                <input
                  type="number"
                  value={form.monthly_fixed_expense}
                  onChange={(e) => setForm({ ...form, monthly_fixed_expense: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="font-medium text-[#4F5856]">Shop Address *</label>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
              />
            </div>
          </div>

          {/* Card 2: Custom Trademark & Branded Bill Settings */}
          <div className="surface-card p-4 space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-[#ECEFED]">
              <FileBadge2 className="w-4 h-4 text-[#C2410C]" />
              <div>
                <div className="text-sm font-bold text-[#161B1A]">Custom Bill &amp; Trademark Branding</div>
                <div className="text-[11px] text-[#4F5856]">
                  Applies to PNG Bills, WhatsApp sharing, and Thermal Prints.
                </div>
              </div>
            </div>

            {/* Logo / Trademark Upload */}
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4]">
              <div className="w-16 h-16 rounded-xl bg-white border border-[#D8DDDA] flex items-center justify-center overflow-hidden shrink-0">
                {form.logo_url ? (
                  <img src={form.logo_url} alt="Shop Logo" className="w-full h-full object-contain p-1" />
                ) : (
                  <span className="text-lg font-semibold text-[#1B3A3D]">
                    {(form.shop_name_en || 'S')
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase() || '')
                      .join('')}
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-[180px] space-y-1.5">
                <div className="font-semibold text-[#161B1A]">Shop Logo / Trademark</div>
                <div className="text-[11px] text-[#4F5856]">PNG, JPG, or WebP (auto-optimized for crisp bills)</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-md bg-[#142326] hover:bg-[#142326] text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <ImageUp className="w-3.5 h-3.5" />
                    <span>{form.logo_url ? 'Change Logo' : 'Upload Logo'}</span>
                  </button>
                  {form.logo_url && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, logo_url: null }))}
                      className="px-2.5 py-1.5 rounded-md bg-white border border-[#E3E6E4] hover:border-[#B91C1C] text-[#B91C1C] text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  )}
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-[#4F5856]">Shop Tagline / Slogan</label>
                <input
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  placeholder="e.g. Quality Grocery Since 1998"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">GSTIN (Optional — enables Tax Invoice)</label>
                <input
                  value={form.gst_number}
                  onChange={(e) => setForm({ ...form, gst_number: e.target.value.toUpperCase() })}
                  placeholder="e.g. 24AABCU9603R1ZM"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-[#4F5856]">Bill Number Prefix</label>
                <input
                  maxLength={12}
                  value={form.bill_prefix}
                  onChange={(e) => setForm({ ...form, bill_prefix: e.target.value.toUpperCase() })}
                  placeholder="e.g. PK"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2 font-mono font-bold"
                />
                <div className="text-[10px] text-[#4F5856] mt-0.5">
                  Example: <strong>{(form.bill_prefix || 'BILL').toUpperCase()}-1001</strong>
                </div>
              </div>

              <div>
                <label className="font-medium text-[#4F5856]">Bill Header Color</label>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  {THEME_SWATCHES.map((sw) => (
                    <button
                      key={sw.color}
                      type="button"
                      onClick={() => setForm({ ...form, bill_theme_color: sw.color })}
                      className={`px-2 py-1.5 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1.5 transition ${
                        form.bill_theme_color === sw.color
                          ? 'border-[#161B1A] bg-[#F6F7F6] text-[#161B1A]'
                          : 'border-[#E3E6E4] bg-white text-[#4F5856]'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: sw.color }} />
                      <span>{sw.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-[#4F5856]">Footer Greeting</label>
                <input
                  value={form.bill_footer_note}
                  onChange={(e) => setForm({ ...form, bill_footer_note: e.target.value })}
                  placeholder="આભાર! ફરી પધારજો 🙏"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">Authorized Signatory Label</label>
                <input
                  value={form.signature_label}
                  onChange={(e) => setForm({ ...form, signature_label: e.target.value })}
                  placeholder="e.g. For Patel Kirana Store"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="font-medium text-[#4F5856]">Terms &amp; Conditions (Optional)</label>
              <textarea
                rows={2}
                value={form.bill_terms}
                onChange={(e) => setForm({ ...form, bill_terms: e.target.value })}
                placeholder="e.g. Goods once sold can be exchanged within 3 days with original bill."
                className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[#E3E6E4] bg-[#F9FAFA] cursor-pointer">
                <div>
                  <div className="font-semibold text-[#161B1A]">Shop Watermark</div>
                  <div className="text-[10px] text-[#4F5856]">Faint shop name behind bill items</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.show_watermark)}
                  onChange={(e) => setForm({ ...form, show_watermark: e.target.checked })}
                  className="w-4 h-4 accent-[#C2410C]"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[#E3E6E4] bg-[#F9FAFA] cursor-pointer">
                <div>
                  <div className="font-semibold text-[#161B1A]">Show "Powered by DukaanOS"</div>
                  <div className="text-[10px] text-[#4F5856]">Keep off for 100% own brand bill</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.show_powered_by)}
                  onChange={(e) => setForm({ ...form, show_powered_by: e.target.checked })}
                  className="w-4 h-4 accent-[#C2410C]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold transition"
            >
              {saving ? 'Saving Settings...' : 'Save Settings & Branding'}
            </button>
          </div>
        </form>

        {/* RIGHT: Live Bill Preview + Backups */}
        <div className={`xl:col-span-5 space-y-4 xl:sticky xl:top-4 ${mobilePane === 'form' ? 'hidden xl:block' : 'block'}`}>
          <div className="surface-card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#E3E6E4] bg-[#F9FAFA] flex items-center justify-between">
              <span className="text-xs font-bold text-[#161B1A]">Live Bill Preview</span>
              <span className="text-[10px] font-medium text-[#4F5856]">Updates as you edit</span>
            </div>
            <div className="p-3 bg-[#F6F7F6]">
              {previewUrl ? (
                <img src={previewUrl} alt="Live Branded Bill Preview" className="w-full rounded-lg border border-[#E3E6E4] shadow-xs" />
              ) : (
                <div className="py-14 text-center text-xs text-[#4F5856]">Rendering preview...</div>
              )}
            </div>
          </div>

          <div className="surface-card p-4 space-y-2.5 text-xs">
            <div className="font-bold text-[#161B1A] text-sm">Backups &amp; Exports</div>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onOpenExpenses}
                className="w-full text-left px-3 py-2 rounded-lg bg-[#F6F7F6] hover:bg-[#ECEFED] border border-[#E3E6E4] flex items-center justify-between font-semibold text-[#161B1A]"
              >
                <span className="inline-flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#C2410C]" /> Daily Shop Expenses
                </span>
                <span className="text-[#4F5856]">→</span>
              </button>
              <button
                type="button"
                onClick={handleExportSales}
                className="w-full text-left px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F6] border border-[#E3E6E4] flex items-center justify-between font-medium text-[#161B1A]"
              >
                <span>Export Sales &amp; Bills (CSV)</span>
                <Download className="w-3.5 h-3.5 text-[#4F5856]" />
              </button>
              <button
                type="button"
                onClick={handleExportInventory}
                className="w-full text-left px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F6] border border-[#E3E6E4] flex items-center justify-between font-medium text-[#161B1A]"
              >
                <span>Export Inventory &amp; Batches (CSV)</span>
                <Download className="w-3.5 h-3.5 text-[#4F5856]" />
              </button>
              <button
                type="button"
                onClick={handleExportCustomers}
                className="w-full text-left px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F6] border border-[#E3E6E4] flex items-center justify-between font-medium text-[#161B1A]"
              >
                <span>Export Customers &amp; Udhar (CSV)</span>
                <Download className="w-3.5 h-3.5 text-[#4F5856]" />
              </button>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="surface-card p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#161B1A] text-sm">
              <Lock className="w-4 h-4 text-[#1B3A3D]" />
              <span>{t('adminSecurity')}</span>
            </div>
            {secMsg && (
              <div className="p-2 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] font-medium">
                {secMsg}
              </div>
            )}
            {secErr && (
              <div className="p-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
                {secErr}
              </div>
            )}
            <input
              type="password"
              required
              value={secForm.current_password}
              onChange={(e) => setSecForm({ ...secForm, current_password: e.target.value })}
              placeholder="Current Password / PIN *"
              className="w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
            />
            <input
              type="text"
              value={secForm.new_username}
              onChange={(e) => setSecForm({ ...secForm, new_username: e.target.value })}
              placeholder="New Username (optional)"
              className="w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
            />
            <input
              type="password"
              required
              value={secForm.new_password}
              onChange={(e) => setSecForm({ ...secForm, new_password: e.target.value })}
              placeholder="New PIN (6+ digits) or Password (8+ chars) *"
              className="w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
            />
            <button
              type="submit"
              disabled={secBusy}
              className="w-full py-2 rounded-lg bg-[#142326] hover:bg-[#142326] text-white font-semibold transition"
            >
              {secBusy ? t('loading') : t('updatePassword')}
            </button>
          </form>
        </div>
      </div>

      {/* Safe Yes / No Reset Confirmation Popup (Web & Android App) */}
      {showResetConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55  p-4"
          onClick={() => {
            if (!saving) setShowResetConfirm(false);
          }}
        >
          <div
            className="bg-white rounded-xl max-w-md w-full border border-[#E3E6E4] shadow-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-[#FFF3ED] border-b border-[#F6CEBA] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#C2410C] text-white flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#161B1A]">
                    {isGu ? 'શું તમે ખાતા ₹0 રીસેટ કરવા માંગો છો?' : 'Reset Store Accounts to ₹0?'}
                  </h3>
                  <p className="text-[11px] text-[#9A3412]">
                    {isGu ? 'ભૂલથી દબાઈ ન જાય તે માટે ખાતરી કરો' : 'Please confirm Yes or No before proceeding'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowResetConfirm(false)}
                className="p-1 rounded-lg text-[#4F5856] hover:bg-white/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={confirmResetAccounts} className="p-4 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] space-y-1">
                <div className="font-bold">
                  {isGu ? '₹0 / ખાલી થઈ જશે:' : 'Will Reset to ₹0:'}
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isGu
                    ? 'બધા બિલ (Sales), ગ્રાહકો (Customers), ઉધાર ખાતા (Udhar), ઓર્ડર (Orders), રોજિંદા ખર્ચ (Expenses) અને સ્ટોક આવક-જાવક હિસ્ટ્રી.'
                    : 'All Sales/Bills, Customers, Udhar balances, Customer Orders, Daily Expenses & Stock movement history.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] space-y-1">
                <div className="font-bold inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {isGu
                      ? `સુરક્ષિત રહેશે (${products.length} વસ્તુઓ):`
                      : `Preserved Safely (${products.length} Products):`}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isGu
                    ? 'તમે ઉમેરેલી બધી વસ્તુઓ, બારકોડ, ફોટા, ભાવ, હાલનો સ્ટોક, દુકાનની વિગતો અને Login PIN એમનેમ રહેશે.'
                    : 'All your products, scanned barcodes, photos, prices, current stock, Shop Profile & Login PIN remain untouched.'}
                </p>
              </div>

              <div>
                <label className="font-semibold text-[#4F5856]">
                  {isGu ? 'કન્ફર્મ કરવા Owner Password / PIN દાખલ કરો *' : 'Confirm Owner Password / PIN *'}
                </label>
                <input
                  type="password"
                  required
                  value={resetPin}
                  onChange={(e) => {
                    setResetPin(e.target.value);
                    if (resetErr) setResetErr('');
                  }}
                  placeholder={isGu ? 'તમારો PIN / પાસવર્ડ લખો' : 'Enter current PIN / password'}
                  className="mt-1 w-full rounded-xl border border-[#E3E6E4] bg-[#F9FAFA] px-3 py-2 text-xs font-semibold focus:bg-white focus:border-[#C2410C] focus:outline-none"
                />
                {resetErr && (
                  <p className="mt-1 text-[11px] font-semibold text-[#B91C1C]">{resetErr}</p>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowResetConfirm(false)}
                  className="flex-1 py-2.5 px-3 rounded-xl border-2 border-[#142326] bg-[#142326] hover:bg-[#142326] text-white font-bold text-xs transition"
                >
                  {isGu ? 'No, રદ કરો (ના)' : 'No, Keep Data'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-[#B91C1C] bg-[#FEF2F2] hover:bg-[#B91C1C] text-[#B91C1C] hover:text-white font-bold text-xs transition disabled:opacity-60"
                >
                  {saving
                    ? isGu ? 'રીસેટ થાય છે...' : 'Resetting...'
                    : isGu ? 'Yes, ₹0 કરો (હા)' : 'Yes, Reset to ₹0'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
