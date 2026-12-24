import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRight,
  Clock,
  Download,
  MapPin,
  Minus,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { LanguageToggle, useLang } from '../i18n/LanguageContext';
import { translateErrorMessage } from '../utils/friendlyError';
import { encodeCartOrderQr } from '../utils/orderQr';
import { readStorage, writeStorage } from '../utils/storage';
import { QUICK_WEIGHTS, UNIT_OPTIONS, calcLineTotal, formatINR } from '../utils/units';
import ProductVisual from './ProductVisual';

const CUSTOMER_PROFILE_KEY = 'dukanos_customer_profile_v1';
const CUSTOMER_CART_KEY = 'dukanos_storefront_cart_v1';
const ACTIVE_ORDER_KEY = 'dukanos_storefront_active_qr_v2';

const STATUS_META = {
  qr_ready: {
    label: 'Ready for Counter Scan',
    sub: 'Not submitted yet — confirmed only when the shopkeeper scans this QR.',
    badge: 'bg-[#FFF3ED] text-[#C2410C] border-[#F6CEBA]',
    dot: 'bg-[#C2410C]',
  },
  new: {
    label: 'Received at Counter',
    sub: 'The store has scanned your order and will begin packing shortly.',
    badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    dot: 'bg-[#3B82F6]',
  },
  accepted: {
    label: 'Accepted by Store',
    sub: 'Your items are confirmed and queued for packing.',
    badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    dot: 'bg-[#3B82F6]',
  },
  packing: {
    label: 'Packing in Progress',
    sub: 'Items are being tallied and checked for MRP at the counter.',
    badge: 'bg-[#FEFCE8] text-[#A16207] border-[#FEF08A]',
    dot: 'bg-[#F59E0B]',
  },
  ready: {
    label: 'Ready for Pickup',
    sub: 'Your bag is packed and waiting at the counter.',
    badge: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    dot: 'bg-[#22C55E]',
  },
  completed: {
    label: 'Completed & Billed',
    sub: 'Order complete',
    badge: 'bg-[#F6F7F6] text-[#1B3A3D] border-[#E3E6E4]',
    dot: 'bg-[#1B3A3D]',
  },
  cancelled: {
    label: 'Cancelled',
    sub: 'This order was cancelled at the counter.',
    badge: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    dot: 'bg-[#B91C1C]',
  },
};

export default function CustomerStorefront() {
  const { lang, t } = useLang();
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
  const [showTicket, setShowTicket] = useState(() => Boolean(readStorage(ACTIVE_ORDER_KEY, null)));
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [refreshingOrder, setRefreshingOrder] = useState(false);

  const loadStore = useCallback(async () => {
    try {
      setLoadError('');
      const data = await api.getStorefront();
      setShop(data.shop);
      setProducts(data.products || []);
    } catch (err) {
      setLoadError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setLoading(false);
    }
  }, [lang]);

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

  useEffect(() => {
    if (!activeOrder?.qr_payload) {
      setQrDataUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(activeOrder.qr_payload, {
      width: 340,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#161B1A', light: '#FFFFFF' },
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
      // keep snapshot
    } finally {
      setRefreshingOrder(false);
    }
  }, [activeOrder?.order_number, activeOrder?.status]);

  const inStockProducts = useMemo(
    () =>
      products.filter((p) =>
        p.in_stock !== undefined ? Boolean(p.in_stock) : Number(p.stock_qty) > 0
      ),
    [products]
  );

  const categoryCounts = useMemo(() => {
    const map = { All: inStockProducts.length };
    inStockProducts.forEach((p) => {
      map[p.category] = (map[p.category] || 0) + 1;
    });
    return map;
  }, [inStockProducts]);

  const categories = useMemo(() => Object.keys(categoryCounts), [categoryCounts]);

  const filteredProducts = useMemo(() => {
    return inStockProducts.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [inStockProducts, category, search]);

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
    return (
      Math.round(cart.reduce((sum, c) => sum + calcLineTotal(c.qty_input, c.unit_input, c.product), 0) * 100) / 100
    );
  }, [cart]);

  const cartPreviewNames = useMemo(() => {
    const names = cart.slice(0, 2).map((c) => c.product.name_en);
    if (cart.length > 2) return `${names.join(', ')} +${cart.length - 2} more`;
    return names.join(', ');
  }, [cart]);

  const handleBuyNow = (e) => {
    e.preventDefault();
    if (!cart.length) return;
    if (!custName.trim() || custPhone.replace(/\D/g, '').length < 8) {
      setFormError('Please enter your name and valid mobile number.');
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

      // Zero DB entry until shopkeeper scans this QR at the counter
      setActiveOrder({
        order_number: refCode,
        qr_payload: qrPayload,
        status: 'qr_ready',
        customer_name: custName.trim(),
        customer_phone: custPhone.trim(),
        pickup_note: pickupNote.trim() || 'Counter QR Pickup',
        total_amount: cartTotal,
        created_at: new Date().toISOString(),
        items: cart.map((c) => ({
          product_id: c.product.id,
          name_gu: c.product.name_gu,
          name_en: c.product.name_en,
          category: c.product.category,
          qty_input: Number(c.qty_input),
          unit_input: c.unit_input,
          line_total: calcLineTotal(c.qty_input, c.unit_input, c.product),
        })),
      });
      setShowTicket(true);
      setCart([]);
      setCartOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setFormError(translateErrorMessage(err?.message, err?.status, lang));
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

  const themeColor = shop?.bill_theme_color || '#142326';
  const shopInitials = (shop?.shop_name_en || 'ST')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  // Reusable Cart & Checkout content (renders inline on PC xl+, inside drawer on Phone & Tablet)
  const renderBagForm = (isDrawer = false) => (
    <form onSubmit={handleBuyNow} className="flex flex-col h-full">
      <div className="px-4 py-3.5 border-b border-[#E3E6E4] bg-white flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#161B1A]">{t('sfOrderBag')} ({cart.length})</h2>
          <p className="text-[11px] text-[#4F5856]">{t('sfPayAfterPack')}</p>
        </div>
        {isDrawer && (
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            className="w-8 h-8 rounded-lg bg-[#F6F7F6] hover:bg-[#ECEFED] flex items-center justify-center text-[#4F5856] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className={`p-4 overflow-y-auto space-y-3 text-xs flex-1 ${isDrawer ? 'bg-[#F6F7F6]' : 'bg-[#F9FAFA] max-h-[520px]'}`}>
        {formError && (
          <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
            {formError}
          </div>
        )}

        {cart.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2 border border-dashed border-[#D8DDDA] rounded-lg bg-white">
            <ShoppingBag className="w-6 h-6 text-[#9AA3A0] mx-auto" />
            <div className="text-xs font-semibold text-[#161B1A]">{t('sfEmptyBag')}</div>
            <p className="text-[11px] text-[#4F5856]">{t('sfEmptyBagSub')}</p>
          </div>
        ) : (
          <>
            <div className="bg-white rounded-lg border border-[#E3E6E4] divide-y divide-[#ECEFED] overflow-hidden">
              {cart.map((c, idx) => {
                const units = UNIT_OPTIONS[c.product.base_unit] || [
                  { value: c.product.base_unit, label: c.product.base_unit },
                ];
                const quickChips = QUICK_WEIGHTS[c.product.base_unit] || [];
                return (
                  <div key={c.product.id} className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <ProductVisual product={c.product} size="thumb" />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#161B1A] truncate">{c.product.name_gu}</div>
                          <div className="text-[11px] text-[#4F5856] truncate">
                            {c.product.name_en} · {formatINR(c.product.selling_price)}/{c.product.base_unit}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCartRow(idx)}
                        className="p-1 text-[#6C7573] hover:text-[#B91C1C]"
                      >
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
                          className="w-16 rounded-md border border-[#E3E6E4] bg-[#F6F7F6] px-2 py-1 text-xs font-semibold tabular-nums text-center focus:bg-white"
                        />
                        <select
                          value={c.unit_input}
                          onChange={(e) => updateCartRow(idx, { unit_input: e.target.value })}
                          className="rounded-md border border-[#E3E6E4] bg-white px-2 py-1 text-[11px] font-medium"
                        >
                          {units.map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-[#161B1A]">
                        {formatINR(calcLineTotal(c.qty_input, c.unit_input, c.product))}
                      </span>
                    </div>

                    {quickChips.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {quickChips.map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => updateCartRow(idx, { qty_input: chip.qty, unit_input: chip.unit })}
                            className="px-2 py-0.5 rounded bg-[#F6F7F6] border border-[#E3E6E4] hover:border-[#1B3A3D] text-[10px] font-medium text-[#1B3A3D]"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-lg border border-[#E3E6E4] p-3.5 space-y-2.5">
              <div className="font-semibold text-[#161B1A]">{t('sfPickupDetails')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                <input
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder={t('sfYourName')}
                  className="rounded-lg border border-[#E3E6E4] bg-[#F9FAFA] px-3 py-2 focus:bg-white focus:border-[#1B3A3D] focus:outline-none"
                />
                <input
                  required
                  type="tel"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder={t('sfMobileNumber')}
                  className="rounded-lg border border-[#E3E6E4] bg-[#F9FAFA] px-3 py-2 focus:bg-white focus:border-[#1B3A3D] focus:outline-none"
                />
              </div>
              <input
                value={pickupNote}
                onChange={(e) => setPickupNote(e.target.value)}
                placeholder={t('sfNotePlaceholder')}
                className="w-full rounded-lg border border-[#E3E6E4] bg-[#F9FAFA] px-3 py-2 focus:bg-white focus:border-[#1B3A3D] focus:outline-none"
              />
            </div>
          </>
        )}
      </div>

      {cart.length > 0 && (
        <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-[#E3E6E4] bg-white space-y-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-[#4F5856]">{t('sfEstTotal')}</span>
            <span className="text-xl font-semibold tabular-nums text-[#161B1A]">{formatINR(cartTotal)}</span>
          </div>
          <button
            type="submit"
            disabled={placing}
            className="w-full py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <QrCode className="w-4 h-4" />
            <span>{placing ? t('loading') : t('sfGenerateQr')}</span>
          </button>
        </div>
      )}
    </form>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F7F6] flex flex-col items-center justify-center gap-3 text-xs text-[#4F5856] px-6">
        <div className="w-32 h-1 rounded-full bg-[#E3E6E4] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[#C2410C] dukan-loading-bar" />
        </div>
        <span className="font-medium">
          {lang === 'gu' ? 'દુકાનનો કેટલોગ લોડ થઈ રહ્યો છે...' : 'Opening store catalog...'}
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F6] text-[#161B1A] pb-24 xl:pb-10">
      {/* Solid Header (no frosted blur slop) */}
      <header className="bg-white border-b border-[#E3E6E4] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white border border-[#E3E6E4] flex items-center justify-center overflow-hidden shrink-0"
              style={{ boxShadow: `0 0 0 2px ${themeColor}18` }}
            >
              {shop?.logo_url ? (
                <img src={shop.logo_url} alt={shop.shop_name_en} className="w-full h-full object-contain p-0.5" />
              ) : (
                <span className="font-semibold text-xs sm:text-sm" style={{ color: themeColor }}>
                  {shopInitials || 'S'}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-[13px] sm:text-sm font-semibold text-[#161B1A] truncate leading-tight">
                  {shop?.shop_name_gu || 'Online Store'}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-[10px] font-semibold shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" /> {t('sfOpen')}
                </span>
              </div>
              <p className="text-[11px] text-[#4F5856] truncate">{shop?.shop_name_en}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:block">
              <LanguageToggle variant="light" compact={true} />
            </div>
            {activeOrder && (
              <button
                type="button"
                onClick={() => setShowTicket(true)}
                className="hidden sm:inline-flex px-3 py-1.5 rounded-lg border border-[#E3E6E4] bg-[#F9FAFA] hover:border-[#1B3A3D] text-[#161B1A] text-[11px] font-semibold items-center gap-1.5 transition"
              >
                <QrCode className="w-3.5 h-3.5 text-[#C2410C]" />
                <span>{activeOrder.order_number}</span>
              </button>
            )}
            {shop?.phone && (
              <a
                href={`tel:${shop.phone.replace(/\s+/g, '')}`}
                className="h-9 px-2.5 rounded-lg border border-[#E3E6E4] bg-white hover:bg-[#F6F7F6] inline-flex items-center gap-1.5 text-xs font-medium text-[#1B3A3D] transition"
                title="Call store"
              >
                <Phone className="w-4 h-4" />
                <span className="hidden md:inline">{shop.phone}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="xl:hidden relative h-9 px-2.5 sm:px-3 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              style={{ backgroundColor: themeColor }}
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="tabular-nums">{cart.length}</span>
            </button>
          </div>
        </div>

        {/* Mobile Secondary Control Strip so Shop Name never gets crushed */}
        <div className="sm:hidden border-t border-[#ECEFED] bg-[#F9FAFA] px-3 py-1.5 flex items-center justify-between gap-2">
          <LanguageToggle variant="light" compact={true} />
          <div className="flex items-center gap-2">
            {activeOrder ? (
              <button
                type="button"
                onClick={() => setShowTicket(true)}
                className="px-2.5 py-1 rounded-full bg-[#FFF3ED] border border-[#F6CEBA] text-[#C2410C] text-[11px] font-bold inline-flex items-center gap-1"
              >
                <QrCode className="w-3.5 h-3.5 text-[#C2410C]" />
                <span>{activeOrder.order_number}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-[10px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" /> {t('sfOpen')}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {loadError && (
          <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium flex flex-wrap items-center justify-between gap-2">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={loadStore}
              className="px-3 py-1 rounded-md bg-[#B91C1C] text-white font-semibold"
            >
              {lang === 'gu' ? 'ફરી પ્રયાસ કરો' : 'Retry'}
            </button>
          </div>
        )}

        {/* Architectural Storefront Identity Strip */}
        <section
          className="rounded-xl text-white p-4 sm:p-6 border border-black/10"
          style={{ backgroundColor: themeColor }}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
                <Clock className="w-3.5 h-3.5 text-white/70 stroke-[1.5]" />
                <span>{t('sfQuickPickup')}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight leading-tight">
                {shop?.shop_name_gu || 'Grocery Store'}
              </h2>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                {shop?.tagline || t('sfDefaultTagline')}
              </p>
              {shop?.address && (
                <div className="pt-0.5 flex items-center gap-1.5 text-xs text-white/70">
                  <MapPin className="w-3.5 h-3.5 shrink-0 stroke-[1.5]" />
                  <span className="truncate">{shop.address}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 md:gap-5 pt-3 md:pt-0 border-t md:border-t-0 md:border-l border-white/15 md:pl-5 text-xs text-white/85 shrink-0">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#86EFAC] stroke-[1.75]" />
                <span className="font-medium">{t('sfPayCounter')}</span>
              </div>
              <div className="flex items-center gap-1.5 tabular-nums">
                <Tag className="w-3.5 h-3.5 text-[#F6CEBA] stroke-[1.75]" />
                <span className="font-medium">{inStockProducts.length} {t('sfAvailable')}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Responsive PC/Tablet/Phone Workspace Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* MAIN CATALOG (full width on Phone & Tablet, 8 cols on PC xl+) */}
          <div className="xl:col-span-8 space-y-4">
            {/* Search & Categories */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#4F5856] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('sfSearch')}
                  className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-lg bg-white border border-[#E3E6E4] focus:border-[#1B3A3D] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4F5856] hover:text-[#161B1A]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {categories.map((cat) => {
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                        active
                          ? 'text-white border-transparent font-semibold'
                          : 'bg-white border-[#E3E6E4] text-[#4F5856] hover:text-[#161B1A] hover:border-[#CFD6D3]'
                      }`}
                      style={active ? { backgroundColor: themeColor } : undefined}
                    >
                      {cat}{' '}
                      <span className={`tabular-nums ml-0.5 ${active ? 'text-white/75' : 'text-[#6C7573]'}`}>
                        {categoryCounts[cat]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Product Grid: 2-col Phone, 3-col Tablet Portrait, 4-col Tablet Landscape, 3-col PC (with right bag panel) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-3 gap-2.5 sm:gap-4">
              {filteredProducts.map((p) => {
                const entry = cartMap[p.id];
                const qtyInCart = entry?.item?.qty_input || 0;
                const low =
                  p.low_stock !== undefined
                    ? Boolean(p.low_stock)
                    : Number(p.stock_qty) <= Number(p.min_stock_alert);

                return (
                  <article
                    key={p.id}
                    className={`group bg-white rounded-xl border overflow-hidden flex flex-col justify-between transition-colors ${
                      qtyInCart > 0
                        ? 'border-[#C2410C]'
                        : 'border-[#E3E6E4] hover:border-[#CFD6D3]'
                    }`}
                  >
                    <div className="relative h-24 sm:h-32 overflow-hidden bg-[#F9FAFA] border-b border-[#ECEFED]">
                      <ProductVisual product={p} size="card" />

                      {p.has_multiple_mrp ? (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-white border border-[#F6CEBA] text-[#9A3412] text-[9px] font-semibold">
                          MRP at counter
                        </span>
                      ) : low ? (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#FEFCE8] border border-[#FEF08A] text-[#854D0E] text-[9px] font-semibold">
                          Few left
                        </span>
                      ) : null}

                      <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-white border border-[#E3E6E4] text-[#4F5856] text-[10px] font-medium">
                        {p.base_unit}
                      </span>
                    </div>

                    <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-[13px] font-semibold text-[#161B1A] leading-snug line-clamp-1">
                          {p.name_gu}
                        </h3>
                        <p className="text-[11px] text-[#6C7573] truncate mt-0.5">{p.name_en}</p>
                        {!p.has_multiple_mrp && (
                          <div className={`text-[10px] font-medium mt-1 ${low ? 'text-[#A16207]' : 'text-[#15803D]'}`}>
                            {low ? (lang === 'gu' ? 'થોડો જ સ્ટોક બાકી' : 'Low stock') : (lang === 'gu' ? 'ઉપલબ્ધ' : 'In stock')}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#ECEFED]">
                        <div className="min-w-0 truncate">
                          <span className="text-[13px] sm:text-sm font-semibold text-[#161B1A] tabular-nums">
                            {formatINR(p.selling_price)}
                          </span>
                          <span className="text-[10px] text-[#6C7573]">/{p.base_unit}</span>
                        </div>

                        {qtyInCart > 0 ? (
                          <div className="inline-flex items-center rounded-md bg-[#C2410C] text-white overflow-hidden shrink-0">
                            <button
                              type="button"
                              onClick={() => stepItem(p.id, -1)}
                              className="w-6 sm:w-7 h-7 flex items-center justify-center hover:bg-[#9A3412] transition-colors"
                            >
                              <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
                            </button>
                            <span className="min-w-[18px] sm:min-w-[22px] text-center text-[11px] sm:text-xs font-semibold tabular-nums">{qtyInCart}</span>
                            <button
                              type="button"
                              onClick={() => stepItem(p.id, 1)}
                              className="w-6 sm:w-7 h-7 flex items-center justify-center hover:bg-[#9A3412] transition-colors"
                            >
                              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(p)}
                            className="h-7 px-2.5 sm:px-3 rounded-md bg-white border border-[#C2410C] text-[#C2410C] hover:bg-[#C2410C] hover:text-white text-[11px] font-semibold transition-colors shrink-0"
                          >
                            {t('sfAdd')}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {filteredProducts.length === 0 && (
              <div className="bg-white rounded-xl border border-[#E3E6E4] p-10 text-center space-y-1">
                <div className="text-sm font-semibold text-[#161B1A]">{t('sfNoItems')}</div>
                <p className="text-xs text-[#4F5856]">{t('sfNoItemsSub')}</p>
              </div>
            )}
          </div>

          {/* STICKY PC ORDER BAG PANEL (Desktop xl+ only) */}
          <aside className="hidden xl:block xl:col-span-4 sticky top-20 surface-card overflow-hidden">
            {renderBagForm(false)}
          </aside>
        </div>

        <footer className="pt-6 pb-2 text-center text-[11px] text-[#4F5856] space-y-1">
          <div className="font-semibold text-[#161B1A]">{shop?.shop_name_en}</div>
          {shop?.address && <div>{shop.address}</div>}
          {shop?.phone && <div>Store Phone: {shop.phone}</div>}
        </footer>
      </main>

      {/* Floating Bottom Cart Bar (Phone & Tablet only — PC has sticky right bag!) */}
      {cart.length > 0 && !cartOpen && !showTicket && (
        <div className="xl:hidden fixed bottom-3 inset-x-3 z-40 max-w-lg mx-auto pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full px-4 py-3 rounded-xl text-white shadow-md flex items-center justify-between gap-3 transition-colors"
            style={{ backgroundColor: themeColor }}
          >
            <div className="flex items-center gap-3 min-w-0 text-left">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4 text-[#F6CEBA]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold tabular-nums">
                  {cart.length} item{cart.length > 1 ? 's' : ''} · {formatINR(cartTotal)}
                </div>
                <div className="text-[11px] text-white/75 truncate">{cartPreviewNames}</div>
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-[#C2410C] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0">
              {t('sfViewBag')} <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* Checkout Drawer (Phone bottom sheet / Tablet side sheet) */}
      {cartOpen && (
        <div
          className="xl:hidden fixed inset-0 z-50 bg-black/50  flex items-end sm:items-stretch sm:justify-end"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-none shadow-lg max-h-[88dvh] sm:max-h-full sm:h-full overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {renderBagForm(true)}
          </div>
        </div>
      )}

      {/* Focused, Mobile-Fit Digital Pickup QR Pass Modal (fits cleanly on phone screens without cutting buttons) */}
      {activeOrder && showTicket && (
        <div
          className="fixed inset-0 z-50 bg-black/60  overflow-y-auto p-3 sm:p-5 flex items-start sm:items-center justify-center"
          onClick={() => setShowTicket(false)}
        >
          <div
            className="bg-white rounded-xl max-w-sm w-full my-auto border border-[#D8DDDA] shadow-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 text-white flex items-center justify-between gap-2.5" style={{ backgroundColor: themeColor }}>
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {shop?.logo_url ? (
                    <img src={shop.logo_url} alt="" className="w-full h-full object-contain p-0.5" />
                  ) : (
                    <span className="font-semibold text-xs" style={{ color: themeColor }}>
                      {shopInitials}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-white/75 font-medium">{t('sfPassTitle')}</div>
                  <div className="text-xs sm:text-sm font-bold truncate">{shop?.shop_name_gu || shop?.shop_name_en}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="text-[9px] text-white/70 leading-none">Ref</div>
                  <div className="font-mono text-xs font-semibold tracking-wide">{activeOrder.order_number}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTicket(false)}
                  className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
                  aria-label="Close QR Pass"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-4 pt-3.5 pb-3 text-center space-y-2.5">
              {(() => {
                const meta = STATUS_META[activeOrder.status] || STATUS_META.qr_ready;
                return (
                  <div className="space-y-1">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${meta.badge}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                      {meta.label}
                    </span>
                    <p className="text-[11px] text-[#4F5856] max-w-xs mx-auto leading-snug">{meta.sub}</p>
                  </div>
                );
              })()}

              <div className="relative inline-block p-2.5 sm:p-3 bg-white rounded-xl border border-[#E3E6E4]">
                <span className="absolute top-1.5 left-1.5 w-3.5 h-3.5 border-t-2 border-l-2 border-[#C2410C] rounded-tl" />
                <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 border-t-2 border-r-2 border-[#C2410C] rounded-tr" />
                <span className="absolute bottom-1.5 left-1.5 w-3.5 h-3.5 border-b-2 border-l-2 border-[#C2410C] rounded-bl" />
                <span className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 border-b-2 border-r-2 border-[#C2410C] rounded-br" />
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`Order QR ${activeOrder.order_number}`} className="w-40 h-40 sm:w-48 sm:h-48 mx-auto" />
                ) : (
                  <div className="w-40 h-40 sm:w-48 sm:h-48 flex items-center justify-center text-xs text-[#4F5856]">Generating QR...</div>
                )}
              </div>
            </div>

            <div className="relative flex items-center">
              <span className="w-3.5 h-6 rounded-r-full bg-[#E5E7EB] border-y border-r border-[#D8DDDA] -ml-px" />
              <div className="flex-1 border-t-2 border-dashed border-[#D8DDDA] mx-2" />
              <span className="w-3.5 h-6 rounded-l-full bg-[#E5E7EB] border-y border-l border-[#D8DDDA] -mr-px" />
            </div>

            <div className="px-4 pt-2.5 pb-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#4F5856]">
                <span className="truncate">
                  <strong className="text-[#161B1A]">{activeOrder.customer_name}</strong> · {activeOrder.customer_phone}
                </span>
                <span className="font-semibold shrink-0">{(activeOrder.items || []).length} items</span>
              </div>

              <div className="max-h-24 sm:max-h-32 overflow-y-auto divide-y divide-[#ECEFED] rounded-xl border border-[#E3E6E4] bg-[#F9FAFA]">
                {(activeOrder.items || []).map((it, idx) => (
                  <div key={idx} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium text-[#161B1A]">
                      {it.name_gu} <span className="text-[#4F5856]">× {it.qty_input} {String(it.unit_input).toUpperCase()}</span>
                    </span>
                    <span className="font-semibold tabular-nums shrink-0">{formatINR(it.line_total)}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-baseline justify-between pt-0.5">
                <span className="text-xs font-medium text-[#4F5856]">Estimated Payable</span>
                <span className="text-lg sm:text-xl font-semibold tabular-nums text-[#161B1A]">
                  {formatINR(activeOrder.total_amount)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="py-2.5 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> {t('sfSaveQr')}
                </button>
                {activeOrder.status !== 'qr_ready' ? (
                  <button
                    type="button"
                    onClick={refreshOrderStatus}
                    disabled={refreshingOrder}
                    className="py-2.5 rounded-xl bg-white border border-[#D8DDDA] text-[#161B1A] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingOrder ? 'animate-spin' : ''}`} /> Status
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTicket(false)}
                    className="py-2.5 rounded-xl bg-white border border-[#D8DDDA] hover:border-[#1B3A3D] text-[#161B1A] text-xs font-semibold"
                  >
                    {t('sfBrowseMore')}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveOrder(null);
                  setShowTicket(false);
                }}
                className="w-full py-1 text-[11px] font-medium text-[#4F5856] hover:text-[#161B1A]"
              >
                {t('sfNewOrder')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
