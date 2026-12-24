import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  CalendarDays,
  Check,
  Copy,
  Layers,
  PackagePlus,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { playScanFeedback } from '../utils/barcodeSound';
import { lookupBarcodeWaterfall } from '../utils/openFoodFacts';
import { detectProductMetaFromName } from '../utils/productBadge';
import { readStorage, writeStorage } from '../utils/storage';
import { UNIT_OPTIONS, formatINR, formatStock } from '../utils/units';
import ProductPhotoField from './ProductPhotoField';
import ProductVisual from './ProductVisual';

const BarcodeCameraScanner = lazy(() => import('./BarcodeCameraScanner'));

const EMOJIS = [
  '🍚',
  '🌾',
  '🧂',
  '🫗',
  '🥣',
  '🟡',
  '🥖',
  '🧡',
  '🌶️',
  '🍵',
  '🧈',
  '🥛',
  '🍪',
  '🧼',
  '🧴',
  '🧹',
  '🪥',
  '🖊️',
  '📓',
  '🔋',
  '💡',
  '🪔',
  '🛒',
];
const CATEGORIES = [
  'Grains & Dal',
  'Oil & Ghee',
  'Spices & Staples',
  'Dry Fruits',
  'Sweets & Snacks',
  'Dairy & Daily',
  'Personal Care & Soap',
  'Household & Cleaning',
  'Stationery & General',
  'Electrical & Home',
  'Pooja & Festive',
];
const PRODUCTS_STATE_KEY = 'dukanos_products_state_v1';

function isBatchExpiringSoon(batch) {
  if (!batch?.expiry_date) return false;
  const exp = new Date(`${batch.expiry_date}T00:00:00`);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() + 30);
  return exp <= cutoff;
}

export default function ProductsView({ products = [], onProductUpsert, onRefresh }) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const savedState = useRef(readStorage(PRODUCTS_STATE_KEY, null)).current;
  const [search, setSearch] = useState(savedState?.search || '');
  const [stockFilter, setStockFilter] = useState(savedState?.stockFilter || 'all'); // all | low | out | no_barcode | expiring

  useEffect(() => {
    writeStorage(PRODUCTS_STATE_KEY, { search, stockFilter });
  }, [search, stockFilter]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [addScanActive, setAddScanActive] = useState(false);
  const [addOffNote, setAddOffNote] = useState('');
  const [addOffData, setAddOffData] = useState(null);
  const [addOffLoading, setAddOffLoading] = useState(false);

  const [addExistingMatch, setAddExistingMatch] = useState(null);
  const addCategoryTouchedRef = useRef(false);
  const addUnitTouchedRef = useRef(false);
  const addScannedImgRef = useRef('');
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editScanActive, setEditScanActive] = useState(false);
  const [editOffNote, setEditOffNote] = useState('');
  const [editOffLoading, setEditOffLoading] = useState(false);

  const [stockInTarget, setStockInTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState('');

  const [form, setForm] = useState({
    barcode: '',
    name_gu: '',
    name_en: '',
    category: 'Grains & Dal',
    base_unit: 'kg',
    selling_price: '',
    purchase_price: '',
    stock_qty: '',
    min_stock_alert: '5',
    emoji: '🛒',
    image_url: '',
  });

  const [stockInForm, setStockInForm] = useState({
    qty: '',
    unit: 'kg',
    price_mode: 'same',
    purchase_price: '',
    selling_price: '',
    expiry_date: '',
    batch_label: '',
    note: 'New supplier stock arrival',
  });

  const counts = useMemo(() => {
    let low = 0;
    let out = 0;
    let noBc = 0;
    let exp = 0;
    products.forEach((p) => {
      const q = Number(p.stock_qty);
      if (q <= 0) out += 1;
      else if (q <= Number(p.min_stock_alert)) low += 1;
      if (!p.barcode || !String(p.barcode).trim()) noBc += 1;
      if ((p.batches || []).some((b) => Number(b.stock_qty) > 0 && isBatchExpiringSoon(b))) exp += 1;
    });
    return { all: products.length, low, out, noBc, exp };
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const qty = Number(p.stock_qty);
      if (stockFilter === 'low' && !(qty > 0 && qty <= Number(p.min_stock_alert))) return false;
      if (stockFilter === 'out' && qty > 0) return false;
      if (stockFilter === 'no_barcode' && p.barcode && String(p.barcode).trim()) return false;
      if (stockFilter === 'expiring' && !(p.batches || []).some((b) => Number(b.stock_qty) > 0 && isBatchExpiringSoon(b))) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, stockFilter, search]);

  const handleBarcodeLookupForAdd = async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code) return;
    const prevScannedImg = addScannedImgRef.current;
    addScannedImgRef.current = '';
    setForm((prev) => ({
      ...prev,
      barcode: code,
      image_url: prevScannedImg && prev.image_url === prevScannedImg ? '' : prev.image_url,
    }));
    setAddOffLoading(true);
    setAddOffNote('');
    setAddOffData(null);
    setAddExistingMatch(null);

    const localMatch = products.find((p) => p.barcode && String(p.barcode).trim() === code);
    if (localMatch) {
      setAddOffLoading(false);
      setAddExistingMatch(localMatch);
      setAddOffNote(
        isGu
          ? `આ બારકોડ પહેલેથી "${localMatch.name_gu} (${localMatch.name_en})" સાથે જોડાયેલ છે!`
          : `Already in your shop: ${localMatch.name_en} (${formatINR(localMatch.selling_price)}).`
      );
      return;
    }

    const res = await lookupBarcodeWaterfall(code);
    setAddOffLoading(false);

    if (res.foundInDb && res.product) {
      setAddExistingMatch(res.product);
      setAddOffNote(
        isGu
          ? `આ બારકોડ પહેલેથી "${res.product.name_gu} (${res.product.name_en})" સાથે જોડાયેલ છે!`
          : `Already in your shop: ${res.product.name_en} (${formatINR(res.product.selling_price)}).`
      );
      return;
    }

    const suggestion = res.suggestion;
    if (!suggestion) {
      setAddOffNote(
        isGu
          ? 'લોકલ ભારતીય વસ્તુ — નામ અને MRP લખીને Save કરો, આગળના સ્કેન માં તરત મળી જશે!'
          : 'Local item — enter Name & MRP below to save. Future scans will load from your DB!'
      );
      return;
    }

    playScanFeedback('success', true);
    setAddOffData(suggestion);
    setAddOffNote(
      isGu
        ? `${suggestion.source || 'Database'} માંથી માહિતી મળી ગઈ છે — MRP / વેચાણ ભાવ લખો.`
        : `Found via ${suggestion.source || 'External DB'} — verify name & enter MRP/price.`
    );
    addScannedImgRef.current = suggestion.image_url || '';
    const inferred = detectProductMetaFromName(suggestion.name_en || '', '');
    setForm((prev) => ({
      ...prev,
      name_en: suggestion.name_en || prev.name_en,
      category: suggestion.category || inferred?.category || prev.category,
      emoji: suggestion.emoji || inferred?.emoji || prev.emoji,
      base_unit: suggestion.base_unit || inferred?.unit || prev.base_unit,
      image_url: suggestion.image_url || prev.image_url || '',
    }));
  };

  const updateAddFormNames = (nextGu, nextEn) => {
    const meta = detectProductMetaFromName(nextEn, nextGu);
    setForm((prev) => ({
      ...prev,
      name_gu: nextGu,
      name_en: nextEn,
      ...(meta && !addCategoryTouchedRef.current ? { category: meta.category, emoji: meta.emoji } : {}),
      ...(meta && !addUnitTouchedRef.current ? { base_unit: meta.unit } : {}),
    }));
  };

  const handleBarcodeLookupForEdit = async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code) return;
    setEditForm((prev) => (prev ? { ...prev, barcode: code } : prev));
    setEditOffLoading(true);
    setEditOffNote('');
    const res = await lookupBarcodeWaterfall(code);
    setEditOffLoading(false);
    const sug = res.suggestion;
    if (sug) {
      playScanFeedback('success', true);
      setEditOffNote(`${sug.source || 'Match'}: ${sug.name_en}`);
      setEditForm((prev) =>
        prev
          ? {
              ...prev,
              image_url: sug.image_url || prev.image_url || '',
              emoji: sug.emoji || prev.emoji,
            }
          : prev
      );
    } else if (res.foundInDb && res.product && res.product.id !== editTarget?.id) {
      setEditOffNote(
        isGu
          ? `આ બારકોડ બીજી વસ્તુ "${res.product.name_en}" સાથે છે.`
          : `Barcode already linked to ${res.product.name_en}.`
      );
    } else {
      setEditOffNote(isGu ? 'લોકલ બારકોડ — Save કરી શકો છો.' : 'Local barcode ready to save.');
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const created = await api.createProduct({
        ...form,
        barcode: form.barcode.trim() || null,
        name_gu: form.name_gu.trim() || form.name_en.trim(),
        selling_price: Number(form.selling_price),
        purchase_price: Number(form.purchase_price || 0),
        stock_qty: Number(form.stock_qty || 0),
        min_stock_alert: Number(form.min_stock_alert || 5),
        image_url: form.image_url ? form.image_url : null,
      });
      onProductUpsert?.(created);
      setAddScanActive(false);
      setShowAddModal(false);
      setAddOffNote('');
      setAddOffData(null);
      setAddExistingMatch(null);
      addCategoryTouchedRef.current = false;
      addUnitTouchedRef.current = false;
      addScannedImgRef.current = '';
      setForm({
        barcode: '',
        name_gu: '',
        name_en: '',
        category: 'Grains & Dal',
        base_unit: 'kg',
        selling_price: '',
        purchase_price: '',
        stock_qty: '',
        min_stock_alert: '5',
        emoji: '🛒',
        image_url: '',
      });
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (prod) => {
    setError('');
    setEditOffNote('');
    setEditScanActive(false);
    setEditTarget(prod);
    setEditForm({
      barcode: prod.barcode || '',
      name_gu: prod.name_gu || '',
      name_en: prod.name_en || '',
      category: prod.category || 'Grains & Dal',
      purchase_price: String(prod.purchase_price),
      selling_price: String(prod.selling_price),
      min_stock_alert: String(prod.min_stock_alert),
      emoji: prod.emoji || '🛒',
      image_url: prod.image_url || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget || !editForm) return;
    setError('');
    setSaving(true);
    try {
      const updated = await api.updateProduct(editTarget.id, {
        barcode: editForm.barcode.trim() || null,
        name_gu: editForm.name_gu.trim(),
        name_en: editForm.name_en.trim(),
        category: editForm.category,
        purchase_price: Number(editForm.purchase_price || 0),
        selling_price: Number(editForm.selling_price),
        min_stock_alert: Number(editForm.min_stock_alert || 0),
        emoji: editForm.emoji,
        image_url: editForm.image_url ? editForm.image_url : null,
      });
      onProductUpsert?.(updated);
      setEditScanActive(false);
      setEditTarget(null);
      setEditForm(null);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openStockIn = (prod) => {
    setStockInTarget(prod);
    setStockInForm({
      qty: '',
      unit: prod.base_unit,
      price_mode: 'same',
      purchase_price: String(prod.purchase_price),
      selling_price: String(prod.selling_price),
      expiry_date: '',
      batch_label: '',
      note: 'New stock arrival',
    });
    setError('');
  };

  const handleStockIn = async (e) => {
    e.preventDefault();
    if (!stockInTarget) return;
    setSaving(true);
    setError('');
    try {
      const body = {
        qty: Number(stockInForm.qty),
        unit: stockInForm.unit,
        price_mode: stockInForm.price_mode,
        purchase_price: stockInForm.purchase_price !== '' ? Number(stockInForm.purchase_price) : null,
        note: stockInForm.note,
      };
      if (stockInForm.price_mode === 'new_batch') {
        body.selling_price = Number(stockInForm.selling_price);
        body.expiry_date = stockInForm.expiry_date.trim() || null;
        body.batch_label = stockInForm.batch_label.trim() || null;
      }
      const updated = await api.stockIn(stockInTarget.id, body);
      onProductUpsert?.(updated);
      setStockInTarget(null);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const copyBarcode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1200);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#0F1F24]">
            {t('invTitle')}
          </h1>
          <p className="text-xs text-[#5B6B73] mt-0.5">
            {t('invSub')}
          </p>
        </div>

        <button
          onClick={() => {
            setError('');
            setAddOffNote('');
            setAddOffData(null);
            setAddExistingMatch(null);
            addCategoryTouchedRef.current = false;
            addUnitTouchedRef.current = false;
            addScannedImgRef.current = '';
            setAddScanActive(false);
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          <span>{t('addProduct')}</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="surface-card p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-0 md:min-w-[220px]">
          <Search className="w-4 h-4 text-[#5B6B73] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchInv')}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F4F6F8] border border-[#E4E8EC] focus:bg-white focus:border-[#315762] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 md:pb-0">
          {[
            { id: 'all', label: `All (${counts.all})` },
            { id: 'low', label: `Low (${counts.low})` },
            { id: 'out', label: `Out (${counts.out})` },
            { id: 'no_barcode', label: `No Barcode (${counts.noBc})` },
            ...(counts.exp > 0 ? [{ id: 'expiring', label: `Expiring (${counts.exp})` }] : []),
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setStockFilter(t.id)}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition ${
                stockFilter === t.id
                  ? t.id === 'expiring'
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#1E3940] text-white'
                  : 'bg-[#F4F6F8] text-[#5B6B73] hover:text-[#0F1F24]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Product Cards (< md) — Zero Horizontal Scroll */}
      <div className="md:hidden space-y-2.5">
        {filtered.length === 0 ? (
          <div className="surface-card p-8 text-center text-xs text-[#5B6B73]">
            No products match this filter.
          </div>
        ) : (
          filtered.map((p) => {
            const qty = Number(p.stock_qty);
            const minA = Number(p.min_stock_alert);
            const isOut = qty <= 0;
            const isLow = !isOut && qty <= minA;
            const activeBatches = (p.batches || []).filter((b) => Number(b.stock_qty) > 0);
            return (
              <div key={p.id} className="surface-card p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ProductVisual product={p} size="thumb" />
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F1F24] truncate">{p.name_gu}</div>
                      <div className="text-[11px] text-[#5B6B73] truncate">
                        {p.name_en} · {p.category}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                      isOut
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : isLow
                        ? 'bg-[#FFFBEB] text-[#B45309]'
                        : 'bg-[#F0FDF4] text-[#15803D]'
                    }`}
                  >
                    {formatStock(p.stock_qty, p.base_unit)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EDF0F2]">
                  <div className="tabular-nums">
                    <span className="text-[#5B6B73] text-[11px]">{formatINR(p.purchase_price)}</span>
                    <span className="mx-1 text-[#9AA6AE]">→</span>
                    <span className="font-bold text-[#0F1F24]">{formatINR(p.selling_price)}</span>
                    <span className="text-[10px] text-[#5B6B73]"> /{p.base_unit}</span>
                  </div>

                  {p.barcode ? (
                    <button
                      type="button"
                      onClick={() => copyBarcode(p.barcode)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F4F6F8] border border-[#E4E8EC] font-mono text-[10px] font-medium text-[#0F1F24]"
                    >
                      <Barcode className="w-3 h-3 text-[#5B6B73]" />
                      <span>{p.barcode}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="text-[10px] font-semibold text-[#5B6B73] underline underline-offset-2"
                    >
                      + Link barcode
                    </button>
                  )}
                </div>

                {activeBatches.length > 0 && (activeBatches.length > 1 || activeBatches[0].expiry_date) && (
                  <div className="flex flex-wrap gap-1">
                    {activeBatches.map((b) => {
                      const expiring = isBatchExpiringSoon(b);
                      return (
                        <span
                          key={b.id}
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            expiring
                              ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                              : 'bg-[#F4F6F8] border-[#E4E8EC] text-[#315762]'
                          }`}
                        >
                          <Layers className="w-2.5 h-2.5" />
                          {b.batch_label}: {formatINR(b.selling_price)} ({b.stock_qty})
                          {b.expiry_date ? ` · ${b.expiry_date}` : ''}
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(p)}
                    className="py-2 rounded-lg border border-[#E4E8EC] bg-white text-[#0F1F24] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#5B6B73]" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => openStockIn(p)}
                    className="py-2 rounded-lg bg-[#1E3940] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <PackagePlus className="w-3.5 h-3.5" /> Stock In
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop / Laptop Enterprise Inventory Table (md+) */}
      <div className="hidden md:block surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAFBFC] border-b border-[#E4E8EC] text-[#5B6B73] uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-4 font-semibold">Product</th>
                <th className="py-2.5 px-3 font-semibold">Barcode</th>
                <th className="py-2.5 px-3 font-semibold text-right">Buy / Sell Rate</th>
                <th className="py-2.5 px-3 font-semibold text-right">Stock</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF0F2]">
              {filtered.map((p) => {
                const qty = Number(p.stock_qty);
                const minA = Number(p.min_stock_alert);
                const isOut = qty <= 0;
                const isLow = !isOut && qty <= minA;
                const activeBatches = (p.batches || []).filter((b) => Number(b.stock_qty) > 0);

                return (
                  <tr key={p.id} className="hover:bg-[#F8FAFB] transition">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <ProductVisual product={p} size="thumb" />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0F1F24]">{p.name_gu}</div>
                          <div className="text-[11px] text-[#5B6B73]">
                            {p.name_en} <span className="opacity-50">·</span> {p.category}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      {p.barcode ? (
                        <button
                          type="button"
                          onClick={() => copyBarcode(p.barcode)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F4F6F8] border border-[#E4E8EC] font-mono text-[11px] font-medium text-[#0F1F24] hover:border-[#315762]"
                          title="Click to copy barcode"
                        >
                          <Barcode className="w-3 h-3 text-[#5B6B73]" />
                          <span>{p.barcode}</span>
                          {copiedCode === p.barcode ? (
                            <Check className="w-3 h-3 text-[#15803D]" />
                          ) : (
                            <Copy className="w-2.5 h-2.5 text-[#5B6B73]" />
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="text-[11px] text-[#5B6B73] hover:text-[#E9631A] underline underline-offset-2"
                        >
                          + Link barcode
                        </button>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <div>
                        <span className="text-[#5B6B73]">{formatINR(p.purchase_price)}</span>
                        <span className="mx-1 text-[#9AA6AE]">→</span>
                        <span className="font-bold text-[#0F1F24]">{formatINR(p.selling_price)}</span>
                        <span className="text-[10px] text-[#5B6B73]"> /{p.base_unit}</span>
                      </div>
                      {activeBatches.length > 0 && (activeBatches.length > 1 || activeBatches[0].expiry_date) && (
                        <div className="mt-1 flex flex-wrap justify-end gap-1">
                          {activeBatches.map((b) => {
                            const expiring = isBatchExpiringSoon(b);
                            return (
                              <span
                                key={b.id}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                  expiring
                                    ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                                    : 'bg-[#F4F6F8] border-[#E4E8EC] text-[#315762]'
                                }`}
                              >
                                <Layers className="w-2.5 h-2.5" />
                                {b.batch_label}: {formatINR(b.selling_price)} ({b.stock_qty})
                                {b.expiry_date && (
                                  <span className="ml-0.5 inline-flex items-center gap-0.5">
                                    <CalendarDays className="w-2.5 h-2.5" />
                                    {b.expiry_date}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          isOut
                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                            : isLow
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#F0FDF4] text-[#15803D]'
                        }`}
                      >
                        {formatStock(p.stock_qty, p.base_unit)}
                      </span>
                    </td>

                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="p-1.5 rounded-md border border-[#E4E8EC] bg-white hover:border-[#315762] text-[#5B6B73] hover:text-[#0F1F24] transition"
                          title="Edit product & barcode"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openStockIn(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1E3940] hover:bg-[#162C31] text-white text-[11px] font-semibold transition"
                        >
                          <PackagePlus className="w-3.5 h-3.5" />
                          <span>Stock In</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#5B6B73]">
                    No products match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Add New Product */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddProduct}
            className="bg-white rounded-xl max-w-md w-full border border-[#E4E8EC] shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F1F24]">Add Product</h3>
              <button
                type="button"
                onClick={() => {
                  setAddScanActive(false);
                  setShowAddModal(false);
                }}
              >
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              {error && <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{error}</div>}

              <div>
                <div className="flex items-center justify-between">
                  <label className="font-medium text-[#5B6B73]">Barcode (Optional)</label>
                  <button
                    type="button"
                    onClick={() => setAddScanActive((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-[#FFF8F4] border border-[#E9631A]/35 text-[11px] font-semibold text-[#E9631A] inline-flex items-center gap-1 active:scale-95 transition"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>{addScanActive ? 'Hide Camera' : 'Scan Barcode'}</span>
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="e.g. 8901058000290"
                    className="flex-1 rounded-lg border border-[#E4E8EC] px-3 py-2 font-mono font-semibold"
                  />
                  <button
                    type="button"
                    disabled={addOffLoading || !form.barcode.trim()}
                    onClick={() => handleBarcodeLookupForAdd(form.barcode)}
                    className="px-3 py-2 rounded-lg bg-[#315762] hover:bg-[#24424B] disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                  >
                    {addOffLoading ? (isGu ? 'શોધી રહ્યા છીએ...' : 'Fetching...') : isGu ? 'ડેટા લાવો' : 'Fetch'}
                  </button>
                </div>
                {addOffLoading && (
                  <div className="mt-1.5 text-[11px] text-[#1E40AF] font-medium">
                    {isGu
                      ? 'ફૂડ, સાબુ/શેમ્પૂ અને ઘરગથ્થુ બારકોડ ડેટાબેઝમાં શોધી રહ્યા છીએ...'
                      : 'Searching product across Food, Beauty, Household & Retail databases...'}
                  </div>
                )}
                {!addOffLoading && addExistingMatch && (
                  <div className="mt-2 p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-between gap-2 text-[11px] text-[#92400E]">
                    <div className="min-w-0 font-semibold truncate">{addOffNote}</div>
                    <button
                      type="button"
                      onClick={() => {
                        const m = addExistingMatch;
                        setAddScanActive(false);
                        setShowAddModal(false);
                        openStockIn(m);
                      }}
                      className="px-2.5 py-1 rounded bg-[#E9631A] text-white text-[10px] font-bold shrink-0"
                    >
                      + Stock In
                    </button>
                  </div>
                )}
                {!addOffLoading && addOffData && (
                  <div className="mt-2 p-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] flex items-center gap-2.5">
                    {addOffData.image_url ? (
                      <img
                        src={addOffData.image_url}
                        alt={addOffData.name_en}
                        className="w-11 h-11 rounded-md object-contain bg-white border border-[#DCE2E7] shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-md bg-white border border-[#DCE2E7] flex items-center justify-center text-lg shrink-0">
                        {addOffData.emoji}
                      </div>
                    )}
                    <div className="min-w-0 text-[11px] text-[#166534]">
                      <div className="font-bold truncate">{addOffData.name_en}</div>
                      <div className="opacity-85 truncate">
                        {[addOffData.brand, addOffData.quantity, addOffData.category].filter(Boolean).join(' · ')}
                      </div>
                      <div className="text-[10px] opacity-80">{addOffNote}</div>
                    </div>
                  </div>
                )}
                {!addOffLoading && !addOffData && !addExistingMatch && addOffNote && (
                  <div className="mt-1.5 text-[11px] text-[#9A3412] bg-[#FFF8F4] border border-[#FED7AA] px-2.5 py-1.5 rounded-lg">
                    {addOffNote}
                  </div>
                )}
                {addScanActive && (
                  <div className="mt-2">
                    <Suspense fallback={<div className="py-6 text-center text-[11px] text-[#5B6B73]">Loading scanner...</div>}>
                      <BarcodeCameraScanner
                        active={addScanActive}
                        singleShot={true}
                        compact={true}
                        onActiveChange={setAddScanActive}
                        onScan={handleBarcodeLookupForAdd}
                      />
                    </Suspense>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Gujarati Name</label>
                  <input
                    value={form.name_gu}
                    onChange={(e) => updateAddFormNames(e.target.value, form.name_en)}
                    placeholder="દા.ત. સિંગદાણા"
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">English Name *</label>
                  <input
                    required
                    value={form.name_en}
                    onChange={(e) => updateAddFormNames(form.name_gu, e.target.value)}
                    placeholder="e.g. Peanuts"
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => {
                      addCategoryTouchedRef.current = true;
                      setForm({ ...form, category: e.target.value });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">Base Unit</label>
                  <select
                    value={form.base_unit}
                    onChange={(e) => {
                      addUnitTouchedRef.current = true;
                      setForm({ ...form, base_unit: e.target.value });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white"
                  >
                    <option value="kg">KG (supports Gram)</option>
                    <option value="litre">Litre (supports ML)</option>
                    <option value="piece">Piece</option>
                    <option value="packet">Packet</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Purchase Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.purchase_price}
                    onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">Selling Price / MRP (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Opening Stock ({form.base_unit})</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.stock_qty}
                    onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">Low Stock Alert</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.min_stock_alert}
                    onChange={(e) => setForm({ ...form, min_stock_alert: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
              </div>

              <ProductPhotoField
                imageUrl={form.image_url}
                nameEn={form.name_en}
                nameGu={form.name_gu}
                category={form.category}
                emoji={form.emoji}
                emojis={EMOJIS}
                isGu={isGu}
                onImageChange={(url) => {
                  addScannedImgRef.current = '';
                  setForm((prev) => ({ ...prev, image_url: url }));
                }}
                onEmojiChange={(em) => setForm((prev) => ({ ...prev, emoji: em }))}
              />

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white font-semibold transition"
              >
                {saving ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit Product & Barcode */}
      {editTarget && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-xl max-w-md w-full border border-[#E4E8EC] shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F1F24]">Edit Product</h3>
              <button
                type="button"
                onClick={() => {
                  setEditScanActive(false);
                  setEditTarget(null);
                  setEditForm(null);
                }}
              >
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              {error && <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{error}</div>}

              <div>
                <div className="flex items-center justify-between">
                  <label className="font-medium text-[#5B6B73]">Barcode (blank to unlink)</label>
                  <button
                    type="button"
                    onClick={() => setEditScanActive((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-[#FFF8F4] border border-[#E9631A]/35 text-[11px] font-semibold text-[#E9631A] inline-flex items-center gap-1 active:scale-95 transition"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>{editScanActive ? 'Hide Camera' : 'Scan Barcode'}</span>
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    value={editForm.barcode}
                    onChange={(e) => setEditForm({ ...editForm, barcode: e.target.value })}
                    placeholder="Scan or type barcode"
                    className="flex-1 rounded-lg border border-[#E4E8EC] px-3 py-2 font-mono font-semibold"
                  />
                  <button
                    type="button"
                    disabled={editOffLoading || !editForm.barcode.trim()}
                    onClick={() => handleBarcodeLookupForEdit(editForm.barcode)}
                    className="px-3 py-2 rounded-lg bg-[#315762] hover:bg-[#24424B] disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                  >
                    {editOffLoading ? (isGu ? 'શોધી રહ્યા છીએ...' : 'Fetching...') : isGu ? 'ડેટા લાવો' : 'Fetch'}
                  </button>
                </div>
                {editOffNote && (
                  <div className="mt-1.5 text-[11px] text-[#5B6B73]">{editOffNote}</div>
                )}
                {editScanActive && (
                  <div className="mt-2">
                    <Suspense fallback={<div className="py-6 text-center text-[11px] text-[#5B6B73]">Loading scanner...</div>}>
                      <BarcodeCameraScanner
                        active={editScanActive}
                        singleShot={true}
                        compact={true}
                        onActiveChange={setEditScanActive}
                        onScan={(code) => {
                          playScanFeedback('success', true);
                          handleBarcodeLookupForEdit(code);
                        }}
                      />
                    </Suspense>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Gujarati Name *</label>
                  <input
                    required
                    value={editForm.name_gu}
                    onChange={(e) => setEditForm({ ...editForm, name_gu: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">English Name *</label>
                  <input
                    required
                    value={editForm.name_en}
                    onChange={(e) => setEditForm({ ...editForm, name_en: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Category</label>
                  <select
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">Low Stock Alert</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editForm.min_stock_alert}
                    onChange={(e) => setEditForm({ ...editForm, min_stock_alert: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Purchase Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editForm.purchase_price}
                    onChange={(e) => setEditForm({ ...editForm, purchase_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">Selling Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editForm.selling_price}
                    onChange={(e) => setEditForm({ ...editForm, selling_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 font-semibold"
                  />
                </div>
              </div>

              <ProductPhotoField
                imageUrl={editForm.image_url}
                nameEn={editForm.name_en}
                nameGu={editForm.name_gu}
                category={editForm.category}
                emoji={editForm.emoji}
                emojis={EMOJIS}
                isGu={isGu}
                onImageChange={(url) => setEditForm((prev) => ({ ...prev, image_url: url }))}
                onEmojiChange={(em) => setEditForm((prev) => ({ ...prev, emoji: em }))}
              />

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-lg bg-[#1E3940] hover:bg-[#162C31] text-white font-semibold transition"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Stock In (Same Price vs New Price / New Batch) */}
      {stockInTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleStockIn}
            className="bg-white rounded-xl max-w-sm w-full border border-[#E4E8EC] shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <div>
                <div className="text-[10px] font-semibold text-[#5B6B73] uppercase tracking-wider">Stock In</div>
                <div className="text-sm font-bold text-[#0F1F24]">
                  {stockInTarget.emoji} {stockInTarget.name_gu} ({stockInTarget.name_en})
                </div>
              </div>
              <button type="button" onClick={() => setStockInTarget(null)}>
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              {error && <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{error}</div>}
              <div className="p-2.5 rounded-lg bg-[#F4F6F8] text-[#0F1F24] flex items-center justify-between">
                <span>
                  Stock: <strong>{formatStock(stockInTarget.stock_qty, stockInTarget.base_unit)}</strong>
                </span>
                <span className="font-semibold">MRP: {formatINR(stockInTarget.selling_price)}</span>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-[#5B6B73]">Price for this new stock</label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F6F8] rounded-lg border border-[#E4E8EC]">
                  <button
                    type="button"
                    onClick={() => setStockInForm((prev) => ({ ...prev, price_mode: 'same' }))}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition ${
                      stockInForm.price_mode === 'same'
                        ? 'bg-white text-[#0F1F24] shadow-2xs'
                        : 'text-[#5B6B73]'
                    }`}
                  >
                    Same ({formatINR(stockInTarget.selling_price)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockInForm((prev) => ({ ...prev, price_mode: 'new_batch' }))}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition inline-flex items-center justify-center gap-1 ${
                      stockInForm.price_mode === 'new_batch'
                        ? 'bg-[#E9631A] text-white'
                        : 'text-[#5B6B73]'
                    }`}
                  >
                    <Layers className="w-3 h-3" /> New Batch
                  </button>
                </div>
                {stockInForm.price_mode === 'new_batch' && (
                  <div className="p-2 rounded-lg bg-[#FFF8F4] border border-[#FED7AA] text-[10px] text-[#9A3412] font-medium">
                    Existing batch ({formatINR(stockInTarget.selling_price)}) stays unchanged. Billing prompts for MRP until old batch sells out.
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[#5B6B73]">Qty Added *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={stockInForm.qty}
                    onChange={(e) => setStockInForm({ ...stockInForm, qty: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5B6B73]">Unit</label>
                  <select
                    value={stockInForm.unit}
                    onChange={(e) => setStockInForm({ ...stockInForm, unit: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white"
                  >
                    {(UNIT_OPTIONS[stockInTarget.base_unit] || []).map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {stockInForm.price_mode === 'new_batch' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-medium text-[#5B6B73]">New Buy (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={stockInForm.purchase_price}
                      onChange={(e) => setStockInForm({ ...stockInForm, purchase_price: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-[#E9631A]">New MRP / Sell (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={stockInForm.selling_price}
                      onChange={(e) => setStockInForm({ ...stockInForm, selling_price: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E9631A]/50 px-2.5 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-[#5B6B73]">Expiry (Optional)</label>
                    <input
                      type="date"
                      value={stockInForm.expiry_date}
                      onChange={(e) => setStockInForm({ ...stockInForm, expiry_date: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-[#5B6B73]">Label (Optional)</label>
                    <input
                      value={stockInForm.batch_label}
                      onChange={(e) => setStockInForm({ ...stockInForm, batch_label: e.target.value })}
                      placeholder="Auto (B2)"
                      className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="font-medium text-[#5B6B73]">Purchase Rate (₹ / {stockInTarget.base_unit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={stockInForm.purchase_price}
                    onChange={(e) => setStockInForm({ ...stockInForm, purchase_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
              )}

              <div>
                <label className="font-medium text-[#5B6B73]">Note</label>
                <input
                  value={stockInForm.note}
                  onChange={(e) => setStockInForm({ ...stockInForm, note: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white font-semibold transition"
              >
                {saving
                  ? 'Updating...'
                  : stockInForm.price_mode === 'new_batch'
                  ? 'Save New Batch'
                  : 'Confirm Stock In'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
