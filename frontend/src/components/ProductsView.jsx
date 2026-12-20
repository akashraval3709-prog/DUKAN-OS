import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Barcode, Layers, PackagePlus, Plus, ScanBarcode, Search, X } from 'lucide-react';
import { api } from '../api';
import { playScanFeedback } from '../utils/barcodeSound';
import { readStorage, writeStorage } from '../utils/storage';
import { UNIT_OPTIONS, formatINR, formatStock } from '../utils/units';
import BarcodeCameraScanner from './BarcodeCameraScanner';

const EMOJIS = ['🍚', '🌾', '🧂', '🫗', '🥣', '🟡', '🥖', '🧡', '🌶️', '🍵', '🧈', '🥛', '🍪', '🧼', '🪥', '🛒'];
const PRODUCTS_STATE_KEY = 'dukanos_products_state_v1';

export default function ProductsView({ products, onRefresh }) {
  const savedState = useRef(readStorage(PRODUCTS_STATE_KEY, null)).current;
  const [search, setSearch] = useState(savedState?.search || '');
  const [stockFilter, setStockFilter] = useState(savedState?.stockFilter || 'all'); // all, low, out

  useEffect(() => {
    writeStorage(PRODUCTS_STATE_KEY, { search, stockFilter });
  }, [search, stockFilter]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addScanActive, setAddScanActive] = useState(false);
  const [stockInTarget, setStockInTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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
  });

  const [stockInForm, setStockInForm] = useState({
    qty: '',
    unit: 'kg',
    price_mode: 'same', // 'same' | 'new_batch'
    purchase_price: '',
    selling_price: '',
    expiry_date: '',
    batch_label: '',
    note: 'New supplier stock arrival',
  });

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (stockFilter === 'low' && !(Number(p.stock_qty) > 0 && Number(p.stock_qty) <= Number(p.min_stock_alert))) {
        return false;
      }
      if (stockFilter === 'out' && Number(p.stock_qty) > 0) return false;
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

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.createProduct({
        ...form,
        barcode: form.barcode.trim() || null,
        selling_price: Number(form.selling_price),
        purchase_price: Number(form.purchase_price || 0),
        stock_qty: Number(form.stock_qty || 0),
        min_stock_alert: Number(form.min_stock_alert || 5),
      });
      setAddScanActive(false);
      setShowAddModal(false);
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
      });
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
      await api.stockIn(stockInTarget.id, body);
      setStockInTarget(null);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Products & Stock <span className="text-sm font-medium text-[#647880]">· વસ્તુઓ અને સ્ટોક</span>
          </h1>
          <p className="text-xs text-[#647880]">
            Add items with KG / Gram / Litre / Piece rates. Stock auto-deducts when you bill!
          </p>
        </div>

        <button
          onClick={() => {
            setError('');
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white text-xs font-bold shadow-sm transition"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Item</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#647880] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#EFEFEF]/70 border border-[#E2E6E8] focus:outline-none focus:border-[#E9631A]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'all', label: `All (${products.length})` },
            {
              id: 'low',
              label: `Low Stock (${products.filter((p) => Number(p.stock_qty) > 0 && Number(p.stock_qty) <= Number(p.min_stock_alert)).length})`,
            },
            {
              id: 'out',
              label: `Out of Stock (${products.filter((p) => Number(p.stock_qty) <= 0).length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setStockFilter(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                stockFilter === t.id ? 'bg-[#315762] text-white' : 'bg-[#EFEFEF] text-[#647880] hover:text-[#1B3138]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-2xl border border-[#E2E6E8] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#EFEFEF]/70 border-b border-[#E2E6E8] text-[#647880] uppercase text-[11px]">
                <th className="py-3 px-4 font-bold">Item (Bilingual)</th>
                <th className="py-3 px-4 font-bold">Category</th>
                <th className="py-3 px-4 font-bold">Buy / Sell Rate</th>
                <th className="py-3 px-4 font-bold">Available Stock</th>
                <th className="py-3 px-4 font-bold text-right">Stock Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEF]">
              {filtered.map((p) => {
                const qty = Number(p.stock_qty);
                const minA = Number(p.min_stock_alert);
                const isOut = qty <= 0;
                const isLow = !isOut && qty <= minA;

                return (
                  <tr key={p.id} className="hover:bg-[#EFEFEF]/35 transition">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl">{p.emoji}</span>
                        <div>
                          <div className="font-bold text-[#1B3138]">{p.name_gu}</div>
                          <div className="text-[11px] text-[#647880] flex flex-wrap items-center gap-1.5">
                            <span>{p.name_en}</span>
                            {p.barcode && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] font-mono text-[10px] font-bold">
                                <Barcode className="w-2.5 h-2.5" />
                                {p.barcode}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#647880]">{p.category}</td>
                    <td className="py-3 px-4 tabular-nums">
                      <div>
                        <span className="text-[#647880]">{formatINR(p.purchase_price)}</span>
                        <span className="mx-1 text-[#647880]">→</span>
                        <span className="font-bold text-[#1B3138]">
                          {formatINR(p.selling_price)} / {p.base_unit.toUpperCase()}
                        </span>
                      </div>
                      {Array.isArray(p.batches) && p.batches.length > 1 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {p.batches.map((b) => (
                            <span
                              key={b.id}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FDF0E8] border border-[#E9631A]/20 text-[#9A3412] text-[10px] font-bold"
                              title={`Buy: ${formatINR(b.purchase_price)}${b.expiry_date ? ` · Exp: ${b.expiry_date}` : ''}`}
                            >
                              <Layers className="w-2.5 h-2.5" />
                              {b.batch_label}: {formatINR(b.selling_price)} ({b.stock_qty})
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums ${
                          isOut
                            ? 'bg-[#FEF2F2] text-[#DC2626]'
                            : isLow
                            ? 'bg-[#FFFBEB] text-[#D97706]'
                            : 'bg-[#ECFDF5] text-[#15803D]'
                        }`}
                      >
                        {formatStock(p.stock_qty, p.base_unit)}
                        {isOut ? ' · Out' : isLow ? ' · Low' : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => openStockIn(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#315762] hover:bg-[#24424B] text-white text-[11px] font-semibold transition"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        <span>+ Stock In</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Add New Item */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddProduct}
            className="bg-white rounded-2xl max-w-md w-full border border-[#E2E6E8] shadow-2xl overflow-hidden"
          >
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold">Add New Grocery Item</h3>
              <button
                type="button"
                onClick={() => {
                  setAddScanActive(false);
                  setShowAddModal(false);
                }}
                className="text-white/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              {error && <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] font-semibold">{error}</div>}
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#647880]">Barcode (Optional · for Scan Billing)</label>
                  <button
                    type="button"
                    onClick={() => setAddScanActive((v) => !v)}
                    className="text-[11px] font-bold text-[#E9631A] inline-flex items-center gap-1 hover:underline"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>{addScanActive ? 'Hide Camera' : 'Scan Barcode'}</span>
                  </button>
                </div>
                <input
                  value={form.barcode}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  placeholder="Scan or type e.g. 8901030895210"
                  className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 font-mono font-semibold"
                />
                {addScanActive && (
                  <div className="mt-2">
                    <BarcodeCameraScanner
                      active={addScanActive}
                      singleShot={true}
                      compact={true}
                      onActiveChange={setAddScanActive}
                      onScan={(code) => {
                        setForm((prev) => ({ ...prev, barcode: code }));
                        playScanFeedback('success', true);
                      }}
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#647880]">Gujarati Name *</label>
                  <input
                    required
                    value={form.name_gu}
                    onChange={(e) => setForm({ ...form, name_gu: e.target.value })}
                    placeholder="દા.ત. સિંગદાણા"
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#647880]">English Name *</label>
                  <input
                    required
                    value={form.name_en}
                    onChange={(e) => setForm({ ...form, name_en: e.target.value })}
                    placeholder="e.g. Peanuts"
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#647880]">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 bg-white"
                  >
                    <option>Grains & Dal</option>
                    <option>Oil & Ghee</option>
                    <option>Spices & Staples</option>
                    <option>Dry Fruits</option>
                    <option>Sweets & Snacks</option>
                    <option>Dairy & Daily</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#647880]">Base Unit</label>
                  <select
                    value={form.base_unit}
                    onChange={(e) => setForm({ ...form, base_unit: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 bg-white"
                  >
                    <option value="kg">KG (supports Gram)</option>
                    <option value="litre">Litre (supports ML)</option>
                    <option value="piece">Piece</option>
                    <option value="packet">Packet</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#647880]">Purchase Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.purchase_price}
                    onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#647880]">Selling Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#647880]">Opening Stock ({form.base_unit})</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.stock_qty}
                    onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#647880]">Low Stock Alert</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.min_stock_alert}
                    onChange={(e) => setForm({ ...form, min_stock_alert: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-[#647880]">Icon</label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {EMOJIS.map((em) => (
                    <button
                      type="button"
                      key={em}
                      onClick={() => setForm({ ...form, emoji: em })}
                      className={`w-8 h-8 rounded-lg border text-base ${
                        form.emoji === em ? 'border-[#E9631A] bg-[#FDF0E8]' : 'border-[#E2E6E8]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white font-bold shadow-sm transition"
              >
                {saving ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Stock In */}
      {stockInTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleStockIn}
            className="bg-white rounded-2xl max-w-sm w-full border border-[#E2E6E8] shadow-2xl overflow-hidden"
          >
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-white/75">Add New Stock (Stock In)</div>
                <div className="text-sm font-bold">
                  {stockInTarget.emoji} {stockInTarget.name_gu} ({stockInTarget.name_en})
                </div>
              </div>
              <button type="button" onClick={() => setStockInTarget(null)} className="text-white/75 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {error && <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] font-semibold">{error}</div>}
              <div className="p-2.5 rounded-xl bg-[#EFEFEF] text-[#315762] flex items-center justify-between gap-2">
                <span>
                  Current Stock: <strong>{formatStock(stockInTarget.stock_qty, stockInTarget.base_unit)}</strong>
                </span>
                <span className="font-bold">MRP: {formatINR(stockInTarget.selling_price)}</span>
              </div>

              {/* Price Mode Toggle: Same Price vs New Price / New Batch */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[#647880]">Price for this new stock?</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFEFEF] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setStockInForm((prev) => ({ ...prev, price_mode: 'same' }))}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold transition ${
                      stockInForm.price_mode === 'same'
                        ? 'bg-white text-[#315762] shadow-2xs'
                        : 'text-[#647880]'
                    }`}
                  >
                    Same Price ({formatINR(stockInTarget.selling_price)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockInForm((prev) => ({ ...prev, price_mode: 'new_batch' }))}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold transition inline-flex items-center justify-center gap-1 ${
                      stockInForm.price_mode === 'new_batch'
                        ? 'bg-[#E9631A] text-white shadow-2xs'
                        : 'text-[#647880]'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>New Price / Batch</span>
                  </button>
                </div>
                {stockInForm.price_mode === 'new_batch' && (
                  <div className="p-2 rounded-lg bg-[#FDF0E8] border border-[#E9631A]/20 text-[10px] text-[#9A3412] font-semibold">
                    Old stock ({formatINR(stockInTarget.selling_price)}) stays safe! Scan/POS will ask which MRP batch to pick until old batch finishes.
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-[#647880]">Quantity Added *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={stockInForm.qty}
                    onChange={(e) => setStockInForm({ ...stockInForm, qty: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#647880]">Unit</label>
                  <select
                    value={stockInForm.unit}
                    onChange={(e) => setStockInForm({ ...stockInForm, unit: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 bg-white"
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
                    <label className="font-semibold text-[#647880]">New Purchase (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={stockInForm.purchase_price}
                      onChange={(e) => setStockInForm({ ...stockInForm, purchase_price: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#E9631A]">New MRP / Sell (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={stockInForm.selling_price}
                      onChange={(e) => setStockInForm({ ...stockInForm, selling_price: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-[#E9631A]/50 px-3 py-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#647880]">Expiry Date (Optional)</label>
                    <input
                      type="date"
                      value={stockInForm.expiry_date}
                      onChange={(e) => setStockInForm({ ...stockInForm, expiry_date: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#647880]">Batch Label (Optional)</label>
                    <input
                      value={stockInForm.batch_label}
                      onChange={(e) => setStockInForm({ ...stockInForm, batch_label: e.target.value })}
                      placeholder="Auto (e.g. B2)"
                      className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="font-semibold text-[#647880]">Purchase Rate (₹ / {stockInTarget.base_unit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={stockInForm.purchase_price}
                    onChange={(e) => setStockInForm({ ...stockInForm, purchase_price: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                  />
                </div>
              )}

              <div>
                <label className="font-semibold text-[#647880]">Note</label>
                <input
                  value={stockInForm.note}
                  onChange={(e) => setStockInForm({ ...stockInForm, note: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white font-bold transition"
              >
                {saving
                  ? 'Updating...'
                  : stockInForm.price_mode === 'new_batch'
                  ? 'Save New Batch Stock'
                  : 'Confirm Stock In'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
