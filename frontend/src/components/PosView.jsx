import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Mic,
  MicOff,
  Minus,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../api';
import { QUICK_WEIGHTS, UNIT_OPTIONS, calcLineTotal, formatINR, formatStock } from '../utils/units';
import { readStorage, writeStorage } from '../utils/storage';
import { parseVoiceOrder } from '../utils/voiceParser';
import { playScanFeedback } from '../utils/barcodeSound';
import BarcodeCameraScanner from './BarcodeCameraScanner';
import BatchPickerModal, { getDefaultBatch, needsBatchPicker } from './BatchPickerModal';
import PaymentModal from './PaymentModal';

const POS_DRAFT_KEY = 'dukanos_pos_draft_v1';

export default function PosView({ products, customers, shop, onSaleCompleted }) {
  const initialDraft = useRef(readStorage(POS_DRAFT_KEY, null)).current;
  const [search, setSearch] = useState(initialDraft?.search || '');
  const [category, setCategory] = useState(initialDraft?.category || 'All');
  const [cart, setCart] = useState(Array.isArray(initialDraft?.cart) ? initialDraft.cart : []);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialDraft?.selectedCustomerId || '');
  const [newCustName, setNewCustName] = useState(initialDraft?.newCustName || '');
  const [newCustPhone, setNewCustPhone] = useState(initialDraft?.newCustPhone || '');
  const [showQuickCust, setShowQuickCust] = useState(Boolean(initialDraft?.showQuickCust));

  // Persist in-progress POS bill across refreshes
  useEffect(() => {
    writeStorage(POS_DRAFT_KEY, {
      search,
      category,
      cart,
      selectedCustomerId,
      newCustName,
      newCustPhone,
      showQuickCust,
    });
  }, [search, category, cart, selectedCustomerId, newCustName, newCustPhone, showQuickCust]);

  // Keep product metadata in cart synced with latest backend products
  useEffect(() => {
    if (!products || products.length === 0) return;
    setCart((prev) =>
      prev.map((item) => {
        const fresh = products.find((p) => p.id === item.product?.id);
        return fresh ? { ...item, product: fresh } : item;
      })
    );
  }, [products]);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const cartSectionRef = useRef(null);

  // Voice Billing Modal State
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const recognitionRef = useRef(null);
  const listeningWantedRef = useRef(false);
  const voiceBaseRef = useRef('');
  const latestVoiceRef = useRef('');

  // Barcode / Quick Scan Modal State
  const [scanOpen, setScanOpen] = useState(false);
  const [scanCode, setScanCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [scanFeedback, setScanFeedback] = useState('');
  const [batchPickerProduct, setBatchPickerProduct] = useState(null);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...cats];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.id) === q
      );
    });
  }, [products, category, search]);

  const addToCartWithBatch = (prod, qty = 1, unit = null, batch = null) => {
    const resolvedBatch = batch || getDefaultBatch(prod);
    const batchId = resolvedBatch?.id ?? null;
    const unitPrice = resolvedBatch ? Number(resolvedBatch.selling_price) : Number(prod.selling_price);
    const batchLabel = resolvedBatch?.batch_label || null;

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (c) => c.product.id === prod.id && (c.batch_id ?? null) === batchId
      );
      if (existingIdx >= 0 && !unit) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          product: prod,
          unit_price: unitPrice,
          batch_label: batchLabel,
          qty_input: Number(updated[existingIdx].qty_input) + Number(qty),
        };
        return updated;
      }
      return [
        ...prev,
        {
          product: prod,
          batch_id: batchId,
          batch_label: batchLabel,
          unit_price: unitPrice,
          qty_input: Number(qty),
          unit_input: unit || prod.base_unit,
        },
      ];
    });
  };

  const addToCart = (prod, qty = 1, unit = null, skipPicker = false) => {
    if (Number(prod.stock_qty) <= 0) {
      setError(`${prod.name_en} is out of stock!`);
      return;
    }
    setError('');
    if (!skipPicker && !unit && needsBatchPicker(prod)) {
      setBatchPickerProduct(prod);
      return;
    }
    addToCartWithBatch(prod, qty, unit, null);
  };

  const updateCartItem = (idx, patch) => {
    setCart((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeCartItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const decrementProduct = (prodId) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prodId);
      if (idx < 0) return prev;
      const item = prev[idx];
      const step = item.unit_input === 'gram' || item.unit_input === 'ml' ? 250 : 1;
      const nextQty = Number(item.qty_input) - step;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      return prev.map((c, i) => (i === idx ? { ...c, qty_input: nextQty } : c));
    });
  };

  const cartByProductId = useMemo(() => {
    const map = {};
    cart.forEach((item, index) => {
      map[item.product.id] = { item, index };
    });
    return map;
  }, [cart]);

  const grandTotal = useMemo(() => {
    return cart.reduce(
      (sum, item) =>
        sum +
        calcLineTotal(item.qty_input, item.unit_input, {
          ...item.product,
          selling_price: item.unit_price ?? item.product.selling_price,
        }),
      0
    );
  }, [cart]);

  // Voice parsing preview
  const voiceMatches = useMemo(() => parseVoiceOrder(voiceText, products), [voiceText, products]);

  const stopVoiceSession = () => {
    listeningWantedRef.current = false;
    setListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
  };

  const startVoiceRecognition = (langOverride = voiceLang) => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Live mic speech recognition requires Chrome/Edge. You can type items below (e.g. "2 kg rice 500 gram sugar 1 litre oil").');
      return;
    }

    voiceBaseRef.current = latestVoiceRef.current ? latestVoiceRef.current.trim() : '';

    const rec = new SpeechRec();
    rec.lang = langOverride;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (event) => {
      let sessionStr = '';
      for (let i = 0; i < event.results.length; i++) {
        sessionStr += event.results[i][0].transcript + ' ';
      }
      const combined = [voiceBaseRef.current, sessionStr.trim()].filter(Boolean).join(' ');
      latestVoiceRef.current = combined;
      setVoiceText(combined);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        listeningWantedRef.current = false;
        setListening(false);
      }
    };
    rec.onend = () => {
      if (listeningWantedRef.current) {
        // Keep mic running continuously across natural pauses so 4-5 items can be spoken in one go
        setTimeout(() => {
          if (listeningWantedRef.current) {
            startVoiceRecognition(langOverride);
          }
        }, 120);
      } else {
        setListening(false);
      }
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const toggleVoiceListening = () => {
    if (listening) {
      stopVoiceSession();
      return;
    }
    latestVoiceRef.current = voiceText;
    listeningWantedRef.current = true;
    startVoiceRecognition(voiceLang);
  };

  const applyVoiceItems = () => {
    stopVoiceSession();
    if (voiceMatches.length === 0) return;
    setCart((prev) => {
      const next = [...prev];
      for (const m of voiceMatches) {
        const idx = next.findIndex((c) => c.product.id === m.product.id);
        if (idx >= 0) {
          if (next[idx].unit_input === m.unit_input) {
            next[idx] = { ...next[idx], qty_input: Number(next[idx].qty_input) + Number(m.qty_input) };
          } else {
            next[idx] = { product: m.product, qty_input: Number(m.qty_input), unit_input: m.unit_input };
          }
        } else {
          next.push({ product: m.product, qty_input: Number(m.qty_input), unit_input: m.unit_input });
        }
      }
      return next;
    });
    setVoiceOpen(false);
    setVoiceText('');
    latestVoiceRef.current = '';
    voiceBaseRef.current = '';
  };

  // Stop camera cleanly when scan modal closes
  useEffect(() => {
    if (!scanOpen) {
      setCameraActive(false);
    }
  }, [scanOpen]);

  const handlePosBarcodeScan = (rawCode) => {
    const clean = String(rawCode || '').trim();
    if (!clean) return;
    setScanCode(clean);
    const exact = products.find((p) => p.barcode && String(p.barcode).trim() === clean);
    if (exact) {
      addToCart(exact, 1);
      playScanFeedback('success', true);
      setScanFeedback(`Added: ${exact.emoji} ${exact.name_gu} (₹${exact.selling_price})`);
    } else {
      playScanFeedback('warn', true);
      setScanFeedback(`Scanned ${clean} — not linked yet. Select item below or open Barcode Billing tab.`);
    }
  };

  const scanMatches = useMemo(() => {
    const q = scanCode.trim().toLowerCase().replace(/^#/, '');
    if (!q) return products.slice(0, 6);
    return products.filter(
      (p) =>
        String(p.barcode || '').toLowerCase() === q ||
        String(p.id) === q ||
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q)
    );
  }, [scanCode, products]);

  const handleConfirmPayment = async ({ payment_method, payment_details }) => {
    if (cart.length === 0) return;
    const invalidItem = cart.find((c) => !Number.isFinite(Number(c.qty_input)) || Number(c.qty_input) <= 0);
    if (invalidItem) {
      setError(`Enter a valid quantity > 0 for ${invalidItem.product.name_en}`);
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
        customer_name: !selectedCustomerId && newCustName.trim() ? newCustName.trim() : null,
        customer_phone: !selectedCustomerId && newCustPhone.trim() ? newCustPhone.trim() : null,
        payment_method,
        payment_details,
        items: cart.map((c) => ({
          product_id: c.product.id,
          batch_id: c.batch_id || null,
          qty_input: Number(c.qty_input),
          unit_input: c.unit_input,
        })),
      };
      const sale = await api.createSale(payload);
      setCart([]);
      setPayModalOpen(false);
      setSelectedCustomerId('');
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCust(false);
      onSaleCompleted(sale);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Smart Billing / POS <span className="text-sm font-medium text-[#647880]">· ઝડપી બિલિંગ</span>
          </h1>
          <p className="text-xs text-[#647880]">
            Click items, use Voice Bill or Barcode Scan, pick KG / Gram / Litre, and collect Cash / UPI QR / Card / Udhar.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setError('');
              setVoiceOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FDF0E8] border border-[#E9631A]/40 hover:bg-[#fbe3d5] text-xs font-bold text-[#E9631A] transition"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Voice Bill</span>
          </button>
          <button
            onClick={() => {
              setScanCode('');
              setScanFeedback('');
              setScanOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#315762] hover:bg-[#24424B] text-xs font-bold text-white transition"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-[#FDBA74]" />
            <span>Barcode / Quick Scan</span>
          </button>
        </div>
      </div>

      {error && !payModalOpen && (
        <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Product Picker */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#647880] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item in English, Gujarati, or ID (e.g. ચોખા, Kaju, Oil, Sugar)..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#EFEFEF]/70 border border-[#E2E6E8] focus:outline-none focus:border-[#E9631A]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                    category === cat ? 'bg-[#315762] text-white' : 'bg-[#EFEFEF] text-[#647880] hover:text-[#1B3138]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredProducts.map((p) => {
              const out = Number(p.stock_qty) <= 0;
              const inCart = cartByProductId[p.id];
              const isSelected = Boolean(inCart);
              const cartEntry = inCart?.item;
              const cartIdx = inCart?.index;
              const unitOpts = UNIT_OPTIONS[p.base_unit] || [];

              return (
                <div
                  key={p.id}
                  onClick={() =>
                    !out &&
                    addToCart(p, cartEntry && (cartEntry.unit_input === 'gram' || cartEntry.unit_input === 'ml') ? 250 : 1)
                  }
                  role="button"
                  tabIndex={out ? -1 : 0}
                  onKeyDown={(e) => {
                    if (!out && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      addToCart(p, cartEntry && (cartEntry.unit_input === 'gram' || cartEntry.unit_input === 'ml') ? 250 : 1);
                    }
                  }}
                  className={`text-left rounded-2xl p-3.5 border transition flex flex-col justify-between gap-2 select-none ${
                    out
                      ? 'bg-white opacity-55 border-[#E2E6E8] cursor-not-allowed'
                      : isSelected
                      ? 'bg-[#FDF0E8] border-2 border-[#E9631A] shadow-sm cursor-pointer'
                      : 'bg-white border-[#E2E6E8] hover:border-[#E9631A] hover:shadow-sm active:scale-[0.98] cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-2xl">{p.emoji}</span>
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#E9631A] text-white shadow-2xs tabular-nums">
                        <Check className="w-3 h-3 stroke-[3]" />
                        {cartEntry.qty_input} {String(cartEntry.unit_input).toUpperCase()}
                      </span>
                    ) : (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          out
                            ? 'bg-[#FEF2F2] text-[#DC2626]'
                            : Number(p.stock_qty) <= Number(p.min_stock_alert)
                            ? 'bg-[#FFFBEB] text-[#D97706]'
                            : 'bg-[#ECFDF5] text-[#15803D]'
                        }`}
                      >
                        {out ? 'Out' : formatStock(p.stock_qty, p.base_unit)}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#1B3138] leading-snug">{p.name_gu}</div>
                    <div className="text-[11px] text-[#647880] truncate">{p.name_en}</div>
                  </div>
                  {isSelected ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pt-1.5 border-t border-[#E9631A]/25 flex items-center justify-between gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => decrementProduct(p.id)}
                        className="w-7 h-7 rounded-lg bg-white border border-[#E9631A]/40 text-[#E9631A] flex items-center justify-center font-bold active:scale-95"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-extrabold text-[#1B3138] tabular-nums">
                          {cartEntry.qty_input}
                        </span>
                        {unitOpts.length > 1 ? (
                          <select
                            value={cartEntry.unit_input}
                            onChange={(e) => {
                              const nextUnit = e.target.value;
                              const nextQty =
                                (nextUnit === 'gram' || nextUnit === 'ml') && Number(cartEntry.qty_input) <= 5
                                  ? 500
                                  : (nextUnit === 'kg' || nextUnit === 'litre') && Number(cartEntry.qty_input) >= 100
                                  ? Number(cartEntry.qty_input) / 1000
                                  : cartEntry.qty_input;
                              updateCartItem(cartIdx, { unit_input: nextUnit, qty_input: nextQty });
                            }}
                            className="text-[10px] font-bold bg-white border border-[#E9631A]/40 rounded-md px-1 py-0.5 text-[#315762]"
                          >
                            {unitOpts.map((u) => (
                              <option key={u.value} value={u.value}>
                                {u.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[10px] font-bold text-[#315762] uppercase">
                            {cartEntry.unit_input}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(
                            p,
                            cartEntry.unit_input === 'gram' || cartEntry.unit_input === 'ml' ? 250 : 1
                          )
                        }
                        className="w-7 h-7 rounded-lg bg-[#E9631A] text-white flex items-center justify-center font-bold active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between pt-1 border-t border-[#EFEFEF]">
                      <span className="text-xs font-extrabold text-[#315762] tabular-nums">
                        {formatINR(p.selling_price)} / {p.base_unit.toUpperCase()}
                      </span>
                      <span className="w-6 h-6 rounded-lg bg-[#FDF0E8] text-[#E9631A] flex items-center justify-center">
                        <Plus className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Active Bill Cart */}
        <div
          ref={cartSectionRef}
          className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E6E8] shadow-sm overflow-hidden sticky top-4"
        >
          <div className="bg-[#315762] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-[#FDBA74]" />
              <span className="text-sm font-bold">Current Bill ({cart.length} items)</span>
            </div>
            {cart.length > 0 && (
              <button onClick={() => setCart([])} className="text-[11px] text-white/75 hover:text-white underline">
                Clear
              </button>
            )}
          </div>

          <div className="p-4 space-y-3">
            <div className="bg-[#EFEFEF]/65 rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#315762]">
                  Customer (Optional for Cash, Required for Udhar)
                </span>
                <button
                  onClick={() => {
                    setShowQuickCust(!showQuickCust);
                    setSelectedCustomerId('');
                  }}
                  className="text-[11px] font-bold text-[#E9631A] inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3 h-3" /> {showQuickCust ? 'Select Existing' : '+ New Number'}
                </button>
              </div>

              {!showQuickCust ? (
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full text-xs rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-2 focus:outline-none focus:border-[#E9631A]"
                >
                  <option value="">Walk-in Customer (રોકડ ગ્રાહક)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}){Number(c.udhar_balance) > 0 ? ` — Udhar ${formatINR(c.udhar_balance)}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Customer Name"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="text-xs rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile Number"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="text-xs rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-1.5"
                  />
                </div>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#647880] border border-dashed border-[#E2E6E8] rounded-xl">
                ડાબી બાજુથી વસ્તુઓ પર click કરો અથવા Voice Bill વાપરો.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {cart.map((item, idx) => {
                  const unitOpts = UNIT_OPTIONS[item.product.base_unit] || [];
                  const quickChips = QUICK_WEIGHTS[item.product.base_unit] || [];
                  const effectivePrice = item.unit_price ?? item.product.selling_price;
                  const lineTotal = calcLineTotal(item.qty_input, item.unit_input, {
                    ...item.product,
                    selling_price: effectivePrice,
                  });

                  return (
                    <div key={item.product.id} className="p-3 rounded-xl bg-[#EFEFEF]/55 border border-[#E2E6E8] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#1B3138]">
                            {item.product.emoji} {item.product.name_gu}
                          </div>
                          <div className="text-[11px] text-[#647880]">
                            {item.product.name_en} · {formatINR(effectivePrice)}/{item.product.base_unit}
                            {item.batch_label ? ` · ${item.batch_label}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[#1B3138] tabular-nums">
                            {formatINR(lineTotal)}
                          </span>
                          <button
                            onClick={() => removeCartItem(idx)}
                            className="text-[#647880] hover:text-[#DC2626] p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.qty_input}
                          onChange={(e) => updateCartItem(idx, { qty_input: e.target.value })}
                          className="w-24 text-xs font-bold tabular-nums rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-1.5"
                        />
                        <select
                          value={item.unit_input}
                          onChange={(e) => updateCartItem(idx, { unit_input: e.target.value })}
                          className="text-xs font-semibold rounded-lg border border-[#E2E6E8] bg-white px-2.5 py-1.5"
                        >
                          {unitOpts.map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {quickChips.map((chip) => (
                          <button
                            key={chip.label}
                            onClick={() => updateCartItem(idx, { qty_input: chip.qty, unit_input: chip.unit })}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white border border-[#E2E6E8] hover:border-[#E9631A] text-[#315762]"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-[#E2E6E8] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#647880]">Grand Total (કુલ રકમ)</span>
                <span className="text-2xl font-extrabold text-[#1B3138] tabular-nums">{formatINR(grandTotal)}</span>
              </div>

              <button
                onClick={() => {
                  if (cart.length === 0) return;
                  setError('');
                  setPayModalOpen(true);
                }}
                disabled={cart.length === 0}
                className="w-full py-3 rounded-xl bg-[#E9631A] hover:bg-[#D35412] disabled:bg-[#E2E6E8] disabled:text-[#647880] text-white text-sm font-bold shadow-sm transition"
              >
                Proceed to Payment ({formatINR(grandTotal)})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Voice Billing Modal */}
      {voiceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#E2E6E8] shadow-2xl overflow-hidden">
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#FDBA74]" />
                <h3 className="text-sm font-bold">Voice Billing (બોલીને બિલ બનાવો)</h3>
              </div>
              <button
                onClick={() => {
                  stopVoiceSession();
                  setVoiceOpen(false);
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="rounded-xl border border-[#E2E6E8] px-3 py-2 bg-white font-semibold"
                >
                  <option value="en-IN">English / Hinglish</option>
                  <option value="gu-IN">ગુજરાતી (Gujarati)</option>
                </select>
                <button
                  onClick={toggleVoiceListening}
                  className={`flex-1 py-2 px-4 rounded-xl font-bold inline-flex items-center justify-center gap-2 text-white transition ${
                    listening ? 'bg-[#DC2626] animate-pulse' : 'bg-[#E9631A] hover:bg-[#D35412]'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{listening ? 'Stop Mic' : voiceText ? 'Add More (Mic)' : 'Start Mic'}</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#647880]">Speak 4–5 items in one go (કોમા વગર પણ ચાલશે):</label>
                  {voiceText && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceText('');
                        latestVoiceRef.current = '';
                        voiceBaseRef.current = '';
                      }}
                      className="text-[11px] font-bold text-[#DC2626] underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={voiceText}
                  onChange={(e) => {
                    setVoiceText(e.target.value);
                    latestVoiceRef.current = e.target.value;
                  }}
                  placeholder='Example: "2 kg basmati rice 500 gram sugar 1 litre groundnut oil 250 gram kaju 1 piece colgate"'
                  className="mt-1 w-full rounded-xl border border-[#E2E6E8] p-3 text-xs"
                />
              </div>

              <div className="bg-[#EFEFEF]/70 rounded-xl p-3 space-y-1.5 max-h-44 overflow-y-auto">
                <div className="font-bold text-[#315762] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#E9631A]" /> Detected Items ({voiceMatches.length})
                </div>
                {voiceMatches.length === 0 ? (
                  <div className="text-[#647880] space-y-1">
                    <div>બોલો: "2 kilo chokha 500 gram khand 1 litre tel 250 gram kaju"</div>
                    <button
                      type="button"
                      onClick={() => {
                        const sample = '2 kg basmati rice 500 gram sugar 1 litre groundnut oil 250 gram kaju 1 piece colgate';
                        setVoiceText(sample);
                        latestVoiceRef.current = sample;
                      }}
                      className="text-[11px] font-bold text-[#E9631A] underline"
                    >
                      Test 5-Item Sample →
                    </button>
                  </div>
                ) : (
                  voiceMatches.map((m, i) => (
                    <div key={i} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg">
                      <span className="font-semibold">
                        {m.product.emoji} {m.product.name_gu} ({m.product.name_en})
                      </span>
                      <span className="font-bold text-[#E9631A]">
                        {m.qty_input} {m.unit_input.toUpperCase()}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <button
                onClick={applyVoiceItems}
                disabled={voiceMatches.length === 0}
                className="w-full py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:bg-[#E2E6E8] disabled:text-[#647880] text-white font-bold"
              >
                Add {voiceMatches.length} Items to Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barcode / Quick Scan Modal */}
      {scanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#E2E6E8] shadow-2xl overflow-hidden">
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 text-[#FDBA74]" />
                <h3 className="text-sm font-bold">Barcode & Quick Item Scanner</h3>
              </div>
              <button onClick={() => setScanOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              <BarcodeCameraScanner
                active={cameraActive}
                compact={true}
                onActiveChange={setCameraActive}
                onScan={handlePosBarcodeScan}
              />
              {scanFeedback && <div className="text-[11px] font-semibold text-[#E9631A]">{scanFeedback}</div>}

              <input
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="Type Barcode, Item ID (e.g. 1, 22) or Name (e.g. Kaju, Soap)..."
                className="w-full rounded-xl border border-[#E2E6E8] px-3 py-2.5 font-semibold"
              />

              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {scanMatches.slice(0, 6).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      addToCart(p, 1);
                      setScanOpen(false);
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-[#EFEFEF]/65 hover:bg-[#FDF0E8] border border-[#E2E6E8] flex items-center justify-between"
                  >
                    <span>
                      <span className="font-mono text-[#647880] mr-1.5">#{p.id}</span>
                      <strong>
                        {p.emoji} {p.name_gu}
                      </strong>{' '}
                      <span className="text-[#647880]">({p.name_en})</span>
                    </span>
                    <span className="font-bold text-[#E9631A]">+ Add</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <BatchPickerModal
        product={batchPickerProduct}
        onClose={() => setBatchPickerProduct(null)}
        onSelectBatch={(batch) => {
          const prod = batchPickerProduct;
          setBatchPickerProduct(null);
          addToCartWithBatch(prod, 1, null, batch);
        }}
      />

      <PaymentModal
        isOpen={payModalOpen}
        title="POS Checkout · Select Payment Mode"
        totalAmount={grandTotal}
        shop={shop}
        allowQuickCustomer={true}
        hasSelectedCustomer={Boolean(selectedCustomerId)}
        newCustName={newCustName}
        newCustPhone={newCustPhone}
        onNewCustNameChange={setNewCustName}
        onNewCustPhoneChange={setNewCustPhone}
        submitting={submitting}
        error={error}
        onClearError={() => setError('')}
        onClose={() => setPayModalOpen(false)}
        onConfirm={handleConfirmPayment}
      />

      {/* Sticky Mobile Cart Summary Bar */}
      {cart.length > 0 && !payModalOpen && (
        <div className="lg:hidden fixed bottom-14 inset-x-3 z-25 bg-[#315762] text-white rounded-2xl px-4 py-2.5 shadow-xl border border-white/15 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-extrabold tabular-nums">
              {cart.length} {cart.length === 1 ? 'Item' : 'Items'} · {formatINR(grandTotal)}
            </div>
            <div className="text-[10px] text-white/80 truncate">
              {cart.map((c) => `${c.product.name_gu} (${c.qty_input} ${c.unit_input})`).join(', ')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => cartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="px-3.5 py-2 rounded-xl bg-[#E9631A] text-white text-xs font-bold shrink-0 shadow-sm"
          >
            View Bill →
          </button>
        </div>
      )}
    </div>
  );
}
