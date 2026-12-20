import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Download,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { encodeCartOrderQr } from '../utils/orderQr';
import { readStorage, writeStorage } from '../utils/storage';
import { UNIT_OPTIONS, calcLineTotal, formatINR, formatStock } from '../utils/units';

const CUSTOMER_PROFILE_KEY = 'dukanos_customer_profile_v1';
const CUSTOMER_CART_KEY = 'dukanos_storefront_cart_v1';
const ACTIVE_ORDER_KEY = 'dukanos_storefront_active_qr_v2';

const STATUS_META = {
  qr_ready: { label: 'QR Ready · Show at Shop Counter to Confirm', color: 'bg-[#FFF8F4] text-[#9A3412] border-[#FED7AA]' },
  new: { label: 'Received at Counter', color: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]' },
  accepted: { label: 'Accepted by Store', color: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]' },
  packing: { label: 'Being Packed & Tallied', color: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]' },
  ready: { label: 'Ready for Pickup', color: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]' },
  completed: { label: 'Completed & Billed', color: 'bg-[#F4F6F8] text-[#315762] border-[#DCE2E7]' },
  cancelled: { label: 'Cancelled', color: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
};

export default function CustomerStorefront() {
  const savedProfile = useRef(readStorage(CUSTOMER_PROFILE_KEY, {})).current || {};
  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState(() => readStorage(CUSTOMER_CART_KEY, []) || []);
  const [cartOpen, setCartOpen] = useState(false);

  const [custName, setCustName] = useState(savedProfile.name || '');
  const [custPhone, setCustPhone] = useState(savedProfile.phone || '');
  const [pickupNote, setPickupNote] = useState('');
  const [placing, setPlacing] = useState(false);
  const [formError, setFormError] = useState('');

  const [activeOrder, setActiveOrder] = useState(() => readStorage(ACTIVE_ORDER_KEY, null));
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [refreshingOrder, setRefreshingOrder] = useState(false);

  const loadStore = useCallback(async () => {
    try {
      setLoadError('');
      const data = await api.getStorefront();
      setShop(data.shop);
      setProducts(data.products || []);
    } catch (err) {
      setLoadError(err.message || 'Could not load store catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  useEffect(() => {
    writeStorage(CUSTOMER_CART_KEY, cart);
  }, [cart]);

  useEffect(() => {
    writeStorage(CUSTOMER_PROFILE_KEY, { name: custName, phone: custPhone });
  }, [custName, custPhone]);

  useEffect(() => {
    writeStorage(ACTIVE_ORDER_KEY, activeOrder);
  }, [activeOrder]);

  // Generate crisp self-contained QR encoding the full cart (zero DB entry until shopkeeper scans!)
  useEffect(() => {
    if (!activeOrder?.qr_payload) {
      setQrDataUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(activeOrder.qr_payload, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F1F24', light: '#FFFFFF' },
    })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeOrder?.qr_payload]);

  const refreshOrderStatus = useCallback(async () => {
    if (!activeOrder?.order_number || activeOrder?.status === 'qr_ready') return;
    setRefreshingOrder(true);
    try {
      const fresh = await api.getOrderByNumber(activeOrder.order_number);
      setActiveOrder((prev) => ({ ...prev, ...fresh, qr_payload: prev?.qr_payload }));
    } catch {
      // keep existing snapshot
    } finally {
      setRefreshingOrder(false);
    }
  }, [activeOrder?.order_number, activeOrder?.status]);

  const categories = useMemo(() => {
    return ['All', ...Array.from(new Set(products.map((p) => p.category)))];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (Number(p.stock_qty) <= 0) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return p.name_en.toLowerCase().includes(q) || p.name_gu.toLowerCase().includes(q);
    });
  }, [products, category, search]);

  const cartMap = useMemo(() => {
    const map = {};
    cart.forEach((c, idx) => {
      map[c.product.id] = { item: c, idx };
    });
    return map;
  }, [cart]);

  const addToCart = (prod) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty_input: Math.round((Number(copy[idx].qty_input) + 1) * 1000) / 1000 };
        return copy;
      }
      return [...prev, { product: prod, qty_input: 1, unit_input: prod.base_unit }];
    });
  };

  const stepItem = (prodId, delta) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prodId);
      if (idx < 0) return prev;
      const step = prev[idx].unit_input === 'gram' || prev[idx].unit_input === 'ml' ? 250 : 1;
      const next = Math.round((Number(prev[idx].qty_input) + delta * step) * 1000) / 1000;
      if (next <= 0) return prev.filter((_, i) => i !== idx);
      const copy = [...prev];
      copy[idx] = { ...copy[idx], qty_input: next };
      return copy;
    });
  };

  const updateCartRow = (idx, patch) => {
    setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeCartRow = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const cartTotal = useMemo(() => {
    return Math.round(cart.reduce((sum, c) => sum + calcLineTotal(c.qty_input, c.unit_input, c.product), 0) * 100) / 100;
  }, [cart]);

  const handleBuyNow = async (e) => {
    e.preventDefault();
    if (!cart.length) return;
    if (!custName.trim() || custPhone.replace(/\D/g, '').length < 8) {
      setFormError('Enter your name and valid mobile number to generate your pickup QR.');
      return;
    }
    setFormError('');
    setPlacing(true);
    try {
      const refCode = `QR-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const qrPayload = encodeCartOrderQr({
        refCode,
        customer_name: custName.trim(),
        customer_phone: custPhone.trim(),
        pickup_note: pickupNote.trim() || 'Counter QR Pickup',
        items: cart,
      });

      // Strictly NO database entry is created here!
      // Order is created ONLY when the shopkeeper scans this QR code at the counter.
      setActiveOrder({
        order_number: refCode,
        qr_payload: qrPayload,
        status: 'qr_ready',
        customer_name: custName.trim(),
        customer_phone: custPhone.trim(),
        pickup_note: pickupNote.trim() || 'Counter QR Pickup',
        total_amount: cartTotal,
        items: cart.map((c) => ({
          product_id: c.product.id,
          name_gu: c.product.name_gu,
          name_en: c.product.name_en,
          qty_input: Number(c.qty_input),
          unit_input: c.unit_input,
          line_total: calcLineTotal(c.qty_input, c.unit_input, c.product),
        })),
      });
      setCart([]);
      setCartOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setFormError(err.message || 'Could not generate QR.');
    } finally {
      setPlacing(false);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !activeOrder) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `Order-QR-${activeOrder.order_number}.png`;
    a.click();
  };

  const themeColor = shop?.bill_theme_color || '#1E3940';

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex flex-col items-center justify-center gap-3 text-xs text-[#5B6B73]">
        <div className="w-8 h-8 border-2 border-[#E9631A] border-t-transparent rounded-full animate-spin" />
        <span>Loading store...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-[#0F1F24] pb-24">
      {/* Branded Standalone Store Header */}
      <header className="text-white sticky top-0 z-30 shadow-sm" style={{ backgroundColor: themeColor }}>
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0">
              {shop?.logo_url ? (
                <img src={shop.logo_url} alt={shop.shop_name_en} className="w-full h-full object-contain p-0.5" />
              ) : (
                <span className="font-extrabold text-sm" style={{ color: themeColor }}>
                  {(shop?.shop_name_en || 'S').slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold leading-tight truncate">{shop?.shop_name_gu || 'Online Store'}</h1>
              <p className="text-[11px] text-white/75 truncate">
                {shop?.tagline || shop?.shop_name_en}
              </p>
            </div>
          </div>

          {activeOrder && (
            <button
              type="button"
              onClick={refreshOrderStatus}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{activeOrder.order_number}</span>
            </button>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {loadError && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium">
            {loadError}
          </div>
        )}

        {/* Active Pickup QR Pass */}
        {activeOrder && (
          <section className="surface-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                <div>
                  <div className="text-xs font-bold text-[#0F1F24]">Pickup QR Pass · {activeOrder.order_number}</div>
                  <div className="text-[10px] text-[#5B6B73]">Show this QR code at the billing counter</div>
                </div>
              </div>
              <button
                type="button"
                onClick={refreshOrderStatus}
                disabled={refreshingOrder}
                className="p-1.5 rounded-md border border-[#E4E8EC] bg-white text-[#5B6B73] hover:text-[#0F1F24]"
                title="Refresh order status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingOrder ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row items-center gap-5">
              <div className="p-3 bg-white border-2 border-[#0F1F24]/10 rounded-xl shadow-xs shrink-0">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`Pickup QR ${activeOrder.order_number}`} className="w-44 h-44" />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-xs text-[#5B6B73]">Generating QR...</div>
                )}
                <div className="text-center font-mono text-xs font-extrabold tracking-wider text-[#0F1F24] mt-1">
                  {activeOrder.order_number}
                </div>
              </div>

              <div className="flex-1 w-full space-y-3 text-xs">
                <div
                  className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                    (STATUS_META[activeOrder.status] || STATUS_META.qr_ready).color
                  }`}
                >
                  {(STATUS_META[activeOrder.status] || STATUS_META.qr_ready).label}
                </div>
                {activeOrder.status === 'qr_ready' && (
                  <p className="text-[11px] text-[#5B6B73]">
                    Your order will be confirmed &amp; billed only after the shopkeeper scans this QR code at the counter.
                  </p>
                )}

                <div className="space-y-1">
                  <div className="text-[11px] text-[#5B6B73]">
                    Customer: <strong className="text-[#0F1F24]">{activeOrder.customer_name}</strong> ({activeOrder.customer_phone})
                  </div>
                  <div className="text-[11px] text-[#5B6B73]">
                    Items: <strong className="text-[#0F1F24]">{(activeOrder.items || []).length} products</strong> · Total:{' '}
                    <strong className="text-[#0F1F24] tabular-nums">{formatINR(activeOrder.total_amount)}</strong>
                  </div>
                </div>

                <div className="max-h-28 overflow-y-auto divide-y divide-[#EDF0F2] border border-[#E4E8EC] rounded-lg bg-[#FAFBFC]">
                  {(activeOrder.items || []).map((it, i) => (
                    <div key={i} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="truncate font-medium">
                        {it.name_gu} ({it.qty_input} {String(it.unit_input).toUpperCase()})
                      </span>
                      <span className="font-semibold tabular-nums shrink-0">{formatINR(it.line_total)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="px-3 py-1.5 rounded-lg bg-[#1E3940] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Save QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveOrder(null)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#E4E8EC] text-[#5B6B73] text-[11px] font-semibold"
                  >
                    Order More Items
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Store Search & Category Bar */}
        <div className="surface-card p-3 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5B6B73] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search grocery items (Gujarati or English)..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F4F6F8] border border-[#E4E8EC] focus:bg-white focus:border-[#315762] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition ${
                  category === cat ? 'bg-[#1E3940] text-white' : 'bg-[#F4F6F8] text-[#5B6B73]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredProducts.map((p) => {
            const entry = cartMap[p.id];
            const qtyInCart = entry?.item?.qty_input || 0;
            return (
              <div
                key={p.id}
                className={`surface-card p-3 flex flex-col justify-between gap-2.5 transition ${
                  qtyInCart > 0 ? 'border-[#E9631A] bg-[#FFF8F4]' : ''
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between">
                    <span className="text-2xl leading-none">{p.emoji}</span>
                    {p.has_multiple_mrp ? (
                      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[#FDF0E8] text-[#9A3412]">
                        MRP at counter
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] tabular-nums">
                        {formatStock(p.stock_qty, p.base_unit)}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#0F1F24] leading-snug">{p.name_gu}</div>
                    <div className="text-[11px] text-[#5B6B73] truncate">{p.name_en}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-[#EDF0F2]">
                  <div>
                    <span className="text-xs font-bold text-[#0F1F24] tabular-nums">{formatINR(p.selling_price)}</span>
                    <span className="text-[10px] text-[#5B6B73]">/{p.base_unit}</span>
                  </div>

                  {qtyInCart > 0 ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => stepItem(p.id, -1)}
                        className="w-6 h-6 rounded bg-white border border-[#E9631A]/40 text-[#E9631A] flex items-center justify-center"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-bold tabular-nums min-w-[18px] text-center">{qtyInCart}</span>
                      <button
                        type="button"
                        onClick={() => stepItem(p.id, 1)}
                        className="w-6 h-6 rounded bg-[#E9631A] text-white flex items-center justify-center"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart(p)}
                      className="px-2.5 py-1 rounded-md bg-[#1E3940] hover:bg-[#162C31] text-white text-[11px] font-semibold"
                    >
                      Add
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {shop?.address && (
          <footer className="pt-4 text-center text-[11px] text-[#5B6B73] space-y-0.5">
            <div>{shop.address}</div>
            {shop.phone && <div>Ph: {shop.phone}</div>}
          </footer>
        )}
      </main>

      {/* Sticky Bottom Cart Bar */}
      {cart.length > 0 && !cartOpen && (
        <div className="fixed bottom-3 inset-x-3 z-40 max-w-3xl mx-auto">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full px-4 py-3 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white shadow-lg flex items-center justify-between text-xs font-bold transition"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              <span>
                {cart.length} item{cart.length > 1 ? 's' : ''} · {formatINR(cartTotal)}
              </span>
            </span>
            <span>Review &amp; Buy Now →</span>
          </button>
        </div>
      )}

      {/* Checkout Sheet / Modal */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleBuyNow}
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[#E4E8EC] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <div className="text-sm font-bold text-[#0F1F24]">Your Cart ({cart.length})</div>
              <button type="button" onClick={() => setCartOpen(false)}>
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs flex-1">
              {formError && (
                <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{formError}</div>
              )}

              <div className="space-y-2">
                {cart.map((c, idx) => {
                  const units = UNIT_OPTIONS[c.product.base_unit] || [{ value: c.product.base_unit, label: c.product.base_unit }];
                  return (
                    <div key={c.product.id} className="p-2.5 rounded-lg bg-[#F4F6F8] border border-[#E4E8EC] space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-[#0F1F24]">
                          {c.product.emoji} {c.product.name_gu} ({c.product.name_en})
                        </div>
                        <button type="button" onClick={() => removeCartRow(idx)} className="text-[#5B6B73] hover:text-[#B91C1C]">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={c.qty_input}
                            onChange={(e) => updateCartRow(idx, { qty_input: e.target.value })}
                            className="w-16 rounded border border-[#E4E8EC] bg-white px-2 py-1 text-xs font-semibold tabular-nums"
                          />
                          <select
                            value={c.unit_input}
                            onChange={(e) => updateCartRow(idx, { unit_input: e.target.value })}
                            className="rounded border border-[#E4E8EC] bg-white px-2 py-1 text-[11px] font-medium"
                          >
                            {units.map((u) => (
                              <option key={u.value} value={u.value}>
                                {u.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <span className="font-bold tabular-nums">{formatINR(calcLineTotal(c.qty_input, c.unit_input, c.product))}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[#E4E8EC] space-y-2.5">
                <div className="font-semibold text-[#0F1F24]">Your Details (for Pickup QR)</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="Full name *"
                    className="rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                  <input
                    required
                    type="tel"
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    placeholder="Mobile number *"
                    className="rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                  />
                </div>
                <input
                  value={pickupNote}
                  onChange={(e) => setPickupNote(e.target.value)}
                  placeholder="Note (e.g. Pickup in 10 mins)"
                  className="w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                />
              </div>
            </div>

            <div className="p-4 border-t border-[#E4E8EC] bg-[#FAFBFC] space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[#5B6B73] font-medium">Estimated Total</span>
                <span className="text-xl font-extrabold tabular-nums text-[#0F1F24]">{formatINR(cartTotal)}</span>
              </div>
              <button
                type="submit"
                disabled={placing}
                className="w-full py-3 rounded-lg bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <QrCode className="w-4 h-4" />
                <span>{placing ? 'Generating QR...' : 'Buy Now · Generate Order QR'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
