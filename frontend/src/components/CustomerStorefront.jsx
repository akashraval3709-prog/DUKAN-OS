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
import { QUICK_WEIGHTS, UNIT_OPTIONS, calcLineTotal, formatINR, formatStock } from '../utils/units';
import ProductVisual from './ProductVisual';

const CUSTOMER_PROFILE_KEY = 'dukanos_customer_profile_v1';
const CUSTOMER_CART_KEY = 'dukanos_storefront_cart_v1';
const ACTIVE_ORDER_KEY = 'dukanos_storefront_active_qr_v2';

const STATUS_META = {
  qr_ready: {
    label: 'Ready for Counter Scan',
    sub: 'Not submitted yet — confirmed only when the shopkeeper scans this QR.',
    badge: 'bg-[#FFF8F4] text-[#C2410C] border-[#FDBA74]',
    dot: 'bg-[#E9631A]',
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
    badge: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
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
    sub: 'Thank you for shopping with us!',
    badge: 'bg-[#F4F6F8] text-[#315762] border-[#DCE2E7]',
    dot: 'bg-[#315762]',
  },
  cancelled: {
    label: 'Cancelled',
    sub: 'This order was cancelled at the counter.',
    badge: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    dot: 'bg-[#DC2626]',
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

  const themeColor = shop?.bill_theme_color || '#1E3940';
  const shopInitials = (shop?.shop_name_en || 'ST')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  // Reusable Cart & Checkout content (renders inline on PC xl+, inside drawer on Phone & Tablet)
  const renderBagForm = (isDrawer = false) => (
    <form onSubmit={handleBuyNow} className="flex flex-col h-full">
      <div className="px-4 py-3.5 border-b border-[#E4E8EC] bg-white flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-[#0F1F24]">{t('sfOrderBag')} ({cart.length})</h2>
          <p className="text-[11px] text-[#5B6B73]">{t('sfPayAfterPack')}</p>
        </div>
        {isDrawer && (
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            className="w-8 h-8 rounded-lg bg-[#F4F6F8] hover:bg-[#E8ECEF] flex items-center justify-center text-[#5B6B73]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className={`p-4 overflow-y-auto space-y-3 text-xs flex-1 ${isDrawer ? 'bg-[#F5F7F9]' : 'bg-[#FAFBFC] max-h-[520px]'}`}>
        {formError && (
          <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
            {formError}
          </div>
        )}

        {cart.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2 border border-dashed border-[#DCE2E7] rounded-xl bg-white">
            <ShoppingBag className="w-7 h-7 text-[#9AA6AE] mx-auto" />
            <div className="text-xs font-bold text-[#0F1F24]">{t('sfEmptyBag')}</div>
            <p className="text-[11px] text-[#5B6B73]">{t('sfEmptyBagSub')}</p>
          </div>
        ) : (
          <>
            <div className="bg-white rounded-xl border border-[#E4E8EC] divide-y divide-[#EDF0F2] overflow-hidden">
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
                          <div className="font-semibold text-[#0F1F24] truncate">{c.product.name_gu}</div>
                          <div className="text-[11px] text-[#5B6B73] truncate">
                            {c.product.name_en} · {formatINR(c.product.selling_price)}/{c.product.base_unit}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCartRow(idx)}
                        className="p-1 text-[#9AA6AE] hover:text-[#B91C1C]"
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
                          className="w-16 rounded-md border border-[#E4E8EC] bg-[#F4F6F8] px-2 py-1 text-xs font-semibold tabular-nums text-center focus:bg-white"
                        />
                        <select
                          value={c.unit_input}
                          onChange={(e) => updateCartRow(idx, { unit_input: e.target.value })}
                          className="rounded-md border border-[#E4E8EC] bg-white px-2 py-1 text-[11px] font-medium"
                        >
                          {units.map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-[#0F1F24]">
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
                            className="px-2 py-0.5 rounded bg-[#F4F6F8] border border-[#E4E8EC] hover:border-[#315762] text-[10px] font-medium text-[#315762]"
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

            <div className="bg-white rounded-xl border border-[#E4E8EC] p-3.5 space-y-2.5">
              <div className="font-semibold text-[#0F1F24]">{t('sfPickupDetails')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                <input
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder={t('sfYourName')}
                  className="rounded-lg border border-[#E4E8EC] bg-[#FAFBFC] px-3 py-2 focus:bg-white focus:border-[#315762] focus:outline-none"
                />
                <input
                  required
                  type="tel"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder={t('sfMobileNumber')}
                  className="rounded-lg border border-[#E4E8EC] bg-[#FAFBFC] px-3 py-2 focus:bg-white focus:border-[#315762] focus:outline-none"
                />
              </div>
              <input
                value={pickupNote}
                onChange={(e) => setPickupNote(e.target.value)}
                placeholder={t('sfNotePlaceholder')}
                className="w-full rounded-lg border border-[#E4E8EC] bg-[#FAFBFC] px-3 py-2 focus:bg-white focus:border-[#315762] focus:outline-none"
              />
            </div>
          </>
        )}
      </div>

      {cart.length > 0 && (
        <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-[#E4E8EC] bg-white space-y-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-[#5B6B73]">{t('sfEstTotal')}</span>
            <span className="text-xl font-extrabold tabular-nums text-[#0F1F24]">{formatINR(cartTotal)}</span>
          </div>
          <button
            type="submit"
            disabled={placing}
            className="w-full py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition"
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
      <div className="min-h-screen bg-[#F5F7F9] flex flex-col items-center justify-center gap-3 text-xs text-[#5B6B73]">
        <div className="w-9 h-9 rounded-xl bg-white border border-[#E4E8EC] shadow-xs flex items-center justify-center">
          <div className="w-5 h-5 border-2 border-[#E9631A] border-t-transparent rounded-full animate-spin" />
        </div>
        <span className="font-medium">Opening store catalog...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7F9] text-[#0F1F24] pb-24 xl:pb-10">
      {/* Frosted Responsive Header (2-row crisp layout on Phone, 1-row on Tablet/PC) */}
      <header className="bg-white/95 backdrop-blur-md border-b border-[#E4E8EC] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white border border-[#E4E8EC] flex items-center justify-center overflow-hidden shrink-0"
              style={{ boxShadow: `0 0 0 2px ${themeColor}18` }}
            >
              {shop?.logo_url ? (
                <img src={shop.logo_url} alt={shop.shop_name_en} className="w-full h-full object-contain p-0.5" />
              ) : (
                <span className="font-extrabold text-xs sm:text-sm" style={{ color: themeColor }}>
                  {shopInitials || 'S'}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-[13px] sm:text-sm font-bold text-[#0F1F24] truncate leading-tight">
                  {shop?.shop_name_gu || 'Online Store'}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F0FDF4] text-[#15803D] text-[10px] font-semibold shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" /> {t('sfOpen')}
                </span>
              </div>
              <p className="text-[11px] text-[#5B6B73] truncate">{shop?.shop_name_en}</p>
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
                className="hidden sm:inline-flex px-3 py-1.5 rounded-lg border border-[#E4E8EC] bg-[#FAFBFC] hover:border-[#315762] text-[#0F1F24] text-[11px] font-semibold items-center gap-1.5 transition"
              >
                <QrCode className="w-3.5 h-3.5 text-[#E9631A]" />
                <span>{activeOrder.order_number}</span>
              </button>
            )}
            {shop?.phone && (
              <a
                href={`tel:${shop.phone.replace(/\s+/g, '')}`}
                className="h-9 px-2.5 rounded-lg border border-[#E4E8EC] bg-white hover:bg-[#F4F6F8] inline-flex items-center gap-1.5 text-xs font-medium text-[#315762] transition"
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
        <div className="sm:hidden border-t border-[#F0F2F4] bg-[#FAFBFC] px-3 py-1.5 flex items-center justify-between gap-2">
          <LanguageToggle variant="light" compact={true} />
          <div className="flex items-center gap-2">
            {activeOrder ? (
              <button
                type="button"
                onClick={() => setShowTicket(true)}
                className="px-2.5 py-1 rounded-full bg-[#FFF8F4] border border-[#FDBA74] text-[#C2410C] text-[11px] font-bold inline-flex items-center gap-1"
              >
                <QrCode className="w-3.5 h-3.5 text-[#E9631A]" />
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
          <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium">
            {loadError}
          </div>
        )}

        {/* Brand Hero Strip (Clean & Architectural) */}
        <section
          className="rounded-2xl text-white p-4 sm:p-6 relative overflow-hidden shadow-sm"
          style={{
            background: `linear-gradient(125deg, ${themeColor} 0%, ${themeColor}EB 68%, #0F1F24 100%)`,
          }}
        >
          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-3.5 sm:gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-medium text-white/95">
                <Clock className="w-3 h-3 text-[#FDBA74]" />
                <span>{t('sfQuickPickup')}</span>
              </div>
              <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight">
                {shop?.shop_name_gu || 'Grocery Store'}
              </h2>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                {shop?.tagline || t('sfDefaultTagline')}
              </p>
              {shop?.address && (
                <div className="pt-0.5 flex items-center gap-1.5 text-[11px] text-white/70">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-[#FDBA74]" />
                  <span className="truncate">{shop.address}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap md:flex-col items-start md:items-end gap-2 text-[11px] text-white/85 shrink-0">
              <div className="inline-flex items-center gap-1.5 bg-white/10 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/10">
                <ShieldCheck className="w-3.5 h-3.5 text-[#86EFAC]" />
                <span>{t('sfPayCounter')}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 bg-white/10 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/10">
                <Tag className="w-3.5 h-3.5 text-[#FDBA74]" />
                <span>{inStockProducts.length} {t('sfAvailable')}</span>
              </div>
            </div>
          </div>
          <div className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-white/5" />
          <div className="pointer-events-none absolute -right-4 -bottom-16 w-40 h-40 rounded-full bg-[#E9631A]/15" />
        </section>

        {/* Responsive PC/Tablet/Phone Workspace Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* MAIN CATALOG (full width on Phone & Tablet, 8 cols on PC xl+) */}
          <div className="xl:col-span-8 space-y-4">
            {/* Search & Categories */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#5B6B73] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('sfSearch')}
                  className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-xl bg-white border border-[#E4E8EC] shadow-2xs focus:border-[#315762] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5B6B73] hover:text-[#0F1F24]"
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
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                        active
                          ? 'text-white border-transparent shadow-2xs'
                          : 'bg-white border-[#E4E8EC] text-[#5B6B73] hover:text-[#0F1F24]'
                      }`}
                      style={active ? { backgroundColor: themeColor } : undefined}
                    >
                      {cat}{' '}
                      <span className={active ? 'text-white/75 ml-0.5' : 'text-[#9AA6AE] ml-0.5'}>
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
                    className={`group bg-white rounded-2xl border overflow-hidden flex flex-col justify-between transition ${
                      qtyInCart > 0
                        ? 'border-[#E9631A] shadow-sm ring-1 ring-[#E9631A]/15'
                        : 'border-[#E4E8EC] hover:border-[#CBD5E1] hover:shadow-sm'
                    }`}
                  >
                    <div className="relative h-24 sm:h-32 overflow-hidden border-b border-[#EDF0F2]">
                      <ProductVisual product={p} size="card" />

                      {p.has_multiple_mrp ? (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-white/95 border border-[#FED7AA] text-[#C2410C] text-[9px] font-bold shadow-2xs">
                          MRP at counter
                        </span>
                      ) : low ? (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-[9px] font-bold">
                          Few left
                        </span>
                      ) : null}

                      <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-white/90 text-[#5B6B73] text-[9px] font-semibold uppercase tracking-wide border border-[#E4E8EC]/60">
                        {p.base_unit}
                      </span>
                    </div>

                    <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-[13px] font-bold text-[#0F1F24] leading-snug line-clamp-1">
                          {p.name_gu}
                        </h3>
                        <p className="text-[11px] text-[#5B6B73] truncate mt-0.5">{p.name_en}</p>
                        {!p.has_multiple_mrp && (
                          <div className={`text-[10px] font-medium mt-1 ${low ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                            {low ? (lang === 'gu' ? 'થોડો જ સ્ટોક બાકી' : 'Low stock') : (lang === 'gu' ? 'ઉપલબ્ધ' : 'In stock')}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[#F0F2F4]">
                        <div className="min-w-0 truncate">
                          <span className="text-[13px] sm:text-sm font-extrabold text-[#0F1F24] tabular-nums">
                            {formatINR(p.selling_price)}
                          </span>
                          <span className="text-[10px] text-[#5B6B73]">/{p.base_unit}</span>
                        </div>

                        {qtyInCart > 0 ? (
                          <div className="inline-flex items-center rounded-lg bg-[#E9631A] text-white shadow-2xs overflow-hidden shrink-0">
                            <button
                              type="button"
                              onClick={() => stepItem(p.id, -1)}
                              className="w-6 sm:w-7 h-7 flex items-center justify-center hover:bg-[#D35412] transition"
                            >
                              <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
                            </button>
                            <span className="min-w-[18px] sm:min-w-[22px] text-center text-[11px] sm:text-xs font-bold tabular-nums">{qtyInCart}</span>
                            <button
                              type="button"
                              onClick={() => stepItem(p.id, 1)}
                              className="w-6 sm:w-7 h-7 flex items-center justify-center hover:bg-[#D35412] transition"
                            >
                              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(p)}
                            className="h-7 px-2.5 sm:px-3 rounded-lg bg-white border border-[#E9631A] text-[#E9631A] hover:bg-[#E9631A] hover:text-white text-[11px] font-bold tracking-wide transition shrink-0"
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
              <div className="bg-white rounded-2xl border border-[#E4E8EC] p-10 text-center space-y-1">
                <div className="text-sm font-bold text-[#0F1F24]">{t('sfNoItems')}</div>
                <p className="text-xs text-[#5B6B73]">{t('sfNoItemsSub')}</p>
              </div>
            )}
          </div>

          {/* STICKY PC ORDER BAG PANEL (Desktop xl+ only) */}
          <aside className="hidden xl:block xl:col-span-4 sticky top-20 surface-card overflow-hidden">
            {renderBagForm(false)}
          </aside>
        </div>

        <footer className="pt-6 pb-2 text-center text-[11px] text-[#5B6B73] space-y-1">
          <div className="font-semibold text-[#0F1F24]">{shop?.shop_name_en}</div>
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
            className="w-full px-4 py-3 rounded-2xl text-white shadow-xl flex items-center justify-between gap-3 transition active:scale-[0.99]"
            style={{ backgroundColor: themeColor }}
          >
            <div className="flex items-center gap-3 min-w-0 text-left">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4 text-[#FDBA74]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold tabular-nums">
                  {cart.length} item{cart.length > 1 ? 's' : ''} · {formatINR(cartTotal)}
                </div>
                <div className="text-[11px] text-white/75 truncate">{cartPreviewNames}</div>
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-[#E9631A] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0">
              {t('sfViewBag')} <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* Checkout Drawer (Phone bottom sheet / Tablet side sheet) */}
      {cartOpen && (
        <div
          className="xl:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-stretch sm:justify-end"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-none shadow-2xl max-h-[88dvh] sm:max-h-full sm:h-full overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {renderBagForm(true)}
          </div>
        </div>
      )}

      {/* Focused, Mobile-Fit Digital Pickup QR Pass Modal (fits cleanly on phone screens without cutting buttons) */}
      {activeOrder && showTicket && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-5 flex items-start sm:items-center justify-center"
          onClick={() => setShowTicket(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full my-auto border border-[#DCE2E7] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 text-white flex items-center justify-between gap-2.5" style={{ backgroundColor: themeColor }}>
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {shop?.logo_url ? (
                    <img src={shop.logo_url} alt="" className="w-full h-full object-contain p-0.5" />
                  ) : (
                    <span className="font-extrabold text-xs" style={{ color: themeColor }}>
                      {shopInitials}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">{t('sfPassTitle')}</div>
                  <div className="text-xs sm:text-sm font-bold truncate">{shop?.shop_name_gu || shop?.shop_name_en}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="text-[9px] text-white/70 leading-none">Ref</div>
                  <div className="font-mono text-xs font-extrabold tracking-wide">{activeOrder.order_number}</div>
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
                    <p className="text-[11px] text-[#5B6B73] max-w-xs mx-auto leading-snug">{meta.sub}</p>
                  </div>
                );
              })()}

              <div className="relative inline-block p-2.5 sm:p-3 bg-white rounded-2xl border border-[#E4E8EC] shadow-sm">
                <span className="absolute top-1.5 left-1.5 w-3.5 h-3.5 border-t-2 border-l-2 border-[#E9631A] rounded-tl" />
                <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 border-t-2 border-r-2 border-[#E9631A] rounded-tr" />
                <span className="absolute bottom-1.5 left-1.5 w-3.5 h-3.5 border-b-2 border-l-2 border-[#E9631A] rounded-bl" />
                <span className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 border-b-2 border-r-2 border-[#E9631A] rounded-br" />
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`Order QR ${activeOrder.order_number}`} className="w-40 h-40 sm:w-48 sm:h-48 mx-auto" />
                ) : (
                  <div className="w-40 h-40 sm:w-48 sm:h-48 flex items-center justify-center text-xs text-[#5B6B73]">Generating QR...</div>
                )}
              </div>
            </div>

            <div className="relative flex items-center">
              <span className="w-3.5 h-6 rounded-r-full bg-[#E5E7EB] border-y border-r border-[#DCE2E7] -ml-px" />
              <div className="flex-1 border-t-2 border-dashed border-[#DCE2E7] mx-2" />
              <span className="w-3.5 h-6 rounded-l-full bg-[#E5E7EB] border-y border-l border-[#DCE2E7] -mr-px" />
            </div>

            <div className="px-4 pt-2.5 pb-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#5B6B73]">
                <span className="truncate">
                  <strong className="text-[#0F1F24]">{activeOrder.customer_name}</strong> · {activeOrder.customer_phone}
                </span>
                <span className="font-semibold shrink-0">{(activeOrder.items || []).length} items</span>
              </div>

              <div className="max-h-24 sm:max-h-32 overflow-y-auto divide-y divide-[#EDF0F2] rounded-xl border border-[#E4E8EC] bg-[#FAFBFC]">
                {(activeOrder.items || []).map((it, idx) => (
                  <div key={idx} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium text-[#0F1F24]">
                      {it.name_gu} <span className="text-[#5B6B73]">× {it.qty_input} {String(it.unit_input).toUpperCase()}</span>
                    </span>
                    <span className="font-semibold tabular-nums shrink-0">{formatINR(it.line_total)}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-baseline justify-between pt-0.5">
                <span className="text-xs font-medium text-[#5B6B73]">Estimated Payable</span>
                <span className="text-lg sm:text-xl font-extrabold tabular-nums text-[#0F1F24]">
                  {formatINR(activeOrder.total_amount)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="py-2.5 rounded-xl bg-[#1E3940] hover:bg-[#162C31] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> {t('sfSaveQr')}
                </button>
                {activeOrder.status !== 'qr_ready' ? (
                  <button
                    type="button"
                    onClick={refreshOrderStatus}
                    disabled={refreshingOrder}
                    className="py-2.5 rounded-xl bg-white border border-[#DCE2E7] text-[#0F1F24] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingOrder ? 'animate-spin' : ''}`} /> Status
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTicket(false)}
                    className="py-2.5 rounded-xl bg-white border border-[#DCE2E7] hover:border-[#315762] text-[#0F1F24] text-xs font-semibold"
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
                className="w-full py-1 text-[11px] font-medium text-[#5B6B73] hover:text-[#0F1F24]"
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
