import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Lock,
  Mic,
  Plus,
  QrCode,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api';
import { QUICK_WEIGHTS, UNIT_OPTIONS, calcLineTotal, formatINR, formatStock } from '../utils/units';

const NOTES = [500, 200, 100, 50, 20, 10];

export default function PosView({ products, customers, shop, onSaleCompleted, onOpenPro }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [showQuickCust, setShowQuickCust] = useState(false);

  // Payment Modal State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('cash');
  const [noteCounts, setNoteCounts] = useState({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 });
  const [cardLast4, setCardLast4] = useState('4821');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const categories = useMemo(() => {
    const cats = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...cats];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return p.name_en.toLowerCase().includes(q) || p.name_gu.toLowerCase().includes(q);
    });
  }, [products, category, search]);

  const addToCart = (prod) => {
    if (Number(prod.stock_qty) <= 0) {
      setError(`${prod.name_en} is out of stock!`);
      return;
    }
    setError('');
    setCart((prev) => {
      const existingIdx = prev.findIndex((c) => c.product.id === prod.id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          qty_input: Number(updated[existingIdx].qty_input) + 1,
        };
        return updated;
      }
      return [
        ...prev,
        {
          product: prod,
          qty_input: 1,
          unit_input: prod.base_unit,
        },
      ];
    });
  };

  const updateCartItem = (idx, patch) => {
    setCart((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeCartItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const grandTotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + calcLineTotal(item.qty_input, item.unit_input, item.product), 0);
  }, [cart]);

  const cashReceived = useMemo(() => {
    return Object.entries(noteCounts).reduce((sum, [val, cnt]) => sum + Number(val) * Number(cnt), 0);
  }, [noteCounts]);

  const changeToReturn = Math.round((cashReceived - grandTotal) * 100) / 100;

  const adjustNote = (val, delta) => {
    setNoteCounts((prev) => ({
      ...prev,
      [val]: Math.max(0, (prev[val] || 0) + delta),
    }));
  };

  const openCheckout = () => {
    if (cart.length === 0) return;
    setError('');
    setNoteCounts({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 });
    setPayModalOpen(true);
  };

  const handleCompleteSale = async () => {
    setError('');
    if (payMethod === 'cash' && cashReceived > 0 && cashReceived < grandTotal) {
      setError(`Cash received (${formatINR(cashReceived)}) is less than bill total (${formatINR(grandTotal)})`);
      return;
    }
    if (payMethod === 'udhar' && !selectedCustomerId && !newCustPhone.trim()) {
      setError('Udhar માટે customer select કરો અથવા નવો mobile number નાખો.');
      return;
    }

    let paymentDetails = {};
    if (payMethod === 'cash') {
      const effectiveCash = cashReceived > 0 ? cashReceived : grandTotal;
      paymentDetails = {
        notes: noteCounts,
        cash_received: effectiveCash,
        change_returned: Math.max(0, Math.round((effectiveCash - grandTotal) * 100) / 100),
      };
    } else if (payMethod === 'upi') {
      paymentDetails = { upi_id: shop?.upi_id || 'patelkirana@okaxis', verified_demo: true };
    } else if (payMethod === 'card') {
      paymentDetails = { card_last4: cardLast4 || '0000', pos_status: 'approved' };
    } else if (payMethod === 'udhar') {
      paymentDetails = { khata_added: true };
    }

    setSubmitting(true);
    try {
      const payload = {
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
        customer_name: !selectedCustomerId && newCustName.trim() ? newCustName.trim() : null,
        customer_phone: !selectedCustomerId && newCustPhone.trim() ? newCustPhone.trim() : null,
        payment_method: payMethod,
        payment_details: paymentDetails,
        items: cart.map((c) => ({
          product_id: c.product.id,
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
      {/* Header + Teaser Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Smart Billing / POS <span className="text-sm font-medium text-[#647880]">· ઝડપી બિલિંગ</span>
          </h1>
          <p className="text-xs text-[#647880]">
            Click items, pick KG / Gram / Litre from dropdown, and collect via Cash Notes, UPI QR, Card, or Udhar.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              onOpenPro({
                title: 'Voice Billing (બોલીને બિલ બનાવો)',
                description:
                  'દુકાનદાર માઈક પર બોલે "2 કિલો ચોખા, 500 ગ્રામ ખાંડ અને 1 લીટર તેલ" — એટલે system આપમેળે cart માં બધું add કરી દે!',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E2E6E8] hover:border-[#E9631A] text-xs font-semibold text-[#315762] transition"
          >
            <Mic className="w-3.5 h-3.5 text-[#E9631A]" />
            <span>Voice Bill</span>
            <Lock className="w-3 h-3 text-[#E9631A]" />
          </button>
          <button
            onClick={() =>
              onOpenPro({
                title: 'Barcode Scanner POS',
                description:
                  'Packet વાળી items (બિસ્કિટ, સાબુ, તેલ) પર camera/USB scanner ફેરવો એટલે 1 second માં bill માં add થઈ જાય.',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E2E6E8] hover:border-[#E9631A] text-xs font-semibold text-[#315762] transition"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-[#E9631A]" />
            <span>Barcode</span>
            <Lock className="w-3 h-3 text-[#E9631A]" />
          </button>
        </div>
      </div>

      {error && (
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
                placeholder="Search item in English or Gujarati (e.g. ચોખા, Rice, Oil, Sugar)..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#EFEFEF]/70 border border-[#E2E6E8] focus:outline-none focus:border-[#E9631A]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                    category === cat
                      ? 'bg-[#315762] text-white'
                      : 'bg-[#EFEFEF] text-[#647880] hover:text-[#1B3138]'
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
              return (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  disabled={out}
                  className={`text-left bg-white rounded-2xl p-3.5 border transition flex flex-col justify-between gap-2 ${
                    out
                      ? 'opacity-55 border-[#E2E6E8] cursor-not-allowed'
                      : 'border-[#E2E6E8] hover:border-[#E9631A] hover:shadow-sm active:scale-[0.99]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-2xl">{p.emoji}</span>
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
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#1B3138] leading-snug">{p.name_gu}</div>
                    <div className="text-[11px] text-[#647880] truncate">{p.name_en}</div>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-[#EFEFEF]">
                    <span className="text-xs font-extrabold text-[#315762] tabular-nums">
                      {formatINR(p.selling_price)} / {p.base_unit.toUpperCase()}
                    </span>
                    <span className="w-6 h-6 rounded-lg bg-[#FDF0E8] text-[#E9631A] flex items-center justify-center">
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active Bill Cart */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E6E8] shadow-sm overflow-hidden sticky top-4">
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
            {/* Customer Selector */}
            <div className="bg-[#EFEFEF]/65 rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#315762]">Customer (Optional for Cash, Required for Udhar)</span>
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
                      {c.name} ({c.phone}) {Number(c.udhar_balance) > 0 ? `— Udhar ${formatINR(c.udhar_balance)}` : ''}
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

            {/* Cart Lines */}
            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#647880] border border-dashed border-[#E2E6E8] rounded-xl">
                ડાબી બાજુથી વસ્તુઓ પર click કરો — પછી અહીં KG / Gram select કરો.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {cart.map((item, idx) => {
                  const unitOpts = UNIT_OPTIONS[item.product.base_unit] || [];
                  const quickChips = QUICK_WEIGHTS[item.product.base_unit] || [];
                  const lineTotal = calcLineTotal(item.qty_input, item.unit_input, item.product);

                  return (
                    <div key={item.product.id} className="p-3 rounded-xl bg-[#EFEFEF]/55 border border-[#E2E6E8] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#1B3138]">
                            {item.product.emoji} {item.product.name_gu}
                          </div>
                          <div className="text-[11px] text-[#647880]">
                            {item.product.name_en} · {formatINR(item.product.selling_price)}/{item.product.base_unit}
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

            {/* Total & Pay CTA */}
            <div className="pt-3 border-t border-[#E2E6E8] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#647880]">Grand Total (કુલ રકમ)</span>
                <span className="text-2xl font-extrabold text-[#1B3138] tabular-nums">{formatINR(grandTotal)}</span>
              </div>

              <button
                onClick={openCheckout}
                disabled={cart.length === 0}
                className="w-full py-3 rounded-xl bg-[#E9631A] hover:bg-[#D35412] disabled:bg-[#E2E6E8] disabled:text-[#647880] text-white text-sm font-bold shadow-sm transition"
              >
                Proceed to Payment ({formatINR(grandTotal)})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Payment Modal (Cash Note Counter / UPI QR / Card / Udhar) */}
      {payModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E2E6E8] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <div className="text-xs text-white/75">Select Payment Mode</div>
                <div className="text-base font-extrabold tabular-nums">Bill Total: {formatINR(grandTotal)}</div>
              </div>
              <button onClick={() => setPayModalOpen(false)} className="text-white/75 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* 4 Payment Tabs */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { id: 'cash', label: 'Cash', icon: Banknote },
                  { id: 'upi', label: 'Online QR', icon: QrCode },
                  { id: 'card', label: 'Card', icon: CreditCard },
                  { id: 'udhar', label: 'Udhar', icon: Wallet },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = payMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        setPayMethod(m.id);
                        setError('');
                      }}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                        active
                          ? 'bg-[#E9631A] border-[#E9631A] text-white shadow-sm'
                          : 'bg-[#EFEFEF]/60 border-[#E2E6E8] text-[#315762] hover:border-[#315762]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {error && (
                <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] text-xs font-semibold px-3 py-2 rounded-xl">
                  {error}
                </div>
              )}

              {/* Tab 1: Interactive Cash Note Counter */}
              {payMethod === 'cash' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1B3138]">
                      Customer કઈ નોટ આપે છે? (Tap notes to auto-calculate return)
                    </span>
                    <button
                      onClick={() => setNoteCounts({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 })}
                      className="text-[11px] font-semibold text-[#E9631A] underline"
                    >
                      Reset
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {NOTES.map((val) => {
                      const cnt = noteCounts[val] || 0;
                      return (
                        <div
                          key={val}
                          className={`rounded-xl border-2 p-2.5 transition ${
                            cnt > 0 ? 'border-[#E9631A] bg-[#FDF0E8]/60' : 'border-[#E2E6E8] bg-[#EFEFEF]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-extrabold text-[#315762]">₹{val}</span>
                            <span className="text-xs font-bold text-[#E9631A]">× {cnt}</span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-2">
                            <button
                              onClick={() => adjustNote(val, -1)}
                              className="flex-1 py-1 rounded-lg bg-white border border-[#E2E6E8] text-xs font-bold hover:bg-[#EFEFEF]"
                            >
                              -
                            </button>
                            <button
                              onClick={() => adjustNote(val, 1)}
                              className="flex-1 py-1 rounded-lg bg-[#315762] text-white text-xs font-bold hover:bg-[#24424B]"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="bg-[#315762] text-white rounded-xl p-3.5 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="text-[10px] text-white/70">Bill Total</div>
                      <div className="text-sm font-bold tabular-nums">{formatINR(grandTotal)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-white/70">Cash Given</div>
                      <div className="text-sm font-bold tabular-nums text-[#FDBA74]">
                        {cashReceived > 0 ? formatINR(cashReceived) : 'Exact'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-white/70">Return Change</div>
                      <div
                        className={`text-sm font-extrabold tabular-nums ${
                          cashReceived === 0 || changeToReturn >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                        }`}
                      >
                        {cashReceived === 0
                          ? '₹0'
                          : changeToReturn >= 0
                          ? formatINR(changeToReturn)
                          : `Short ${formatINR(Math.abs(changeToReturn))}`}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Online UPI QR */}
              {payMethod === 'upi' && (
                <div className="bg-[#EFEFEF]/60 rounded-xl p-4 text-center space-y-3 border border-[#E2E6E8]">
                  <div className="text-xs font-bold text-[#1B3138]">
                    Scan UPI QR to Pay <span className="text-[#E9631A]">{formatINR(grandTotal)}</span>
                  </div>
                  {/* Crisp SVG QR visual */}
                  <div className="w-36 h-36 mx-auto bg-white p-2.5 rounded-xl border border-[#E2E6E8] shadow-xs flex items-center justify-center">
                    <svg viewBox="0 0 100 100" className="w-full h-full">
                      <rect x="6" y="6" width="26" height="26" rx="3" fill="none" stroke="#315762" strokeWidth="5" />
                      <rect x="14" y="14" width="10" height="10" fill="#E9631A" />
                      <rect x="68" y="6" width="26" height="26" rx="3" fill="none" stroke="#315762" strokeWidth="5" />
                      <rect x="76" y="14" width="10" height="10" fill="#315762" />
                      <rect x="6" y="68" width="26" height="26" rx="3" fill="none" stroke="#315762" strokeWidth="5" />
                      <rect x="14" y="76" width="10" height="10" fill="#315762" />
                      <path
                        d="M42 10h8v8h-8zM54 14h6v12h-6zM40 30h16v6H40zM10 42h12v8H10zM30 42h10v16H30zM46 44h16v8H46zM68 42h24v10H68zM44 60h12v14H44zM64 60h10v10H64zM80 62h12v12H80zM44 82h20v10H44zM72 80h18v12H72z"
                        fill="#1B3138"
                      />
                    </svg>
                  </div>
                  <div className="text-[11px] font-mono text-[#315762] bg-white inline-block px-3 py-1 rounded-full border border-[#E2E6E8]">
                    UPI: {shop?.upi_id || 'patelkirana@okaxis'}
                  </div>
                  <button
                    onClick={() =>
                      onOpenPro({
                        title: 'Live UPI Soundbox & Auto Bank Verification',
                        description:
                          'Demo માં owner "Confirm Payment" button દબાવીને bill પૂરું કરશે. Full Version માં bank webhook થી payment આવતાં જ bill auto-verify થઈ જશે!',
                      })
                    }
                    className="w-full text-[11px] font-semibold text-[#E9631A] flex items-center justify-center gap-1 hover:underline"
                  >
                    <Lock className="w-3 h-3" /> Auto Bank Payment Verification (Full Version)
                  </button>
                </div>
              )}

              {/* Tab 3: Card POS */}
              {payMethod === 'card' && (
                <div className="bg-[#EFEFEF]/60 rounded-xl p-4 space-y-3 border border-[#E2E6E8]">
                  <div className="text-xs font-bold text-[#1B3138]">Card Machine (POS) Payment</div>
                  <p className="text-[11px] text-[#647880]">
                    Swipe/Tap card on shop POS machine for <strong>{formatINR(grandTotal)}</strong> and confirm below.
                  </p>
                  <div>
                    <label className="text-[11px] font-semibold text-[#647880]">Card Last 4 Digits (Optional)</label>
                    <input
                      type="text"
                      maxLength={4}
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value)}
                      className="mt-1 w-full text-xs font-mono rounded-lg border border-[#E2E6E8] bg-white px-3 py-2"
                    />
                  </div>
                </div>
              )}

              {/* Tab 4: Udhar */}
              {payMethod === 'udhar' && (
                <div className="bg-[#FFFBEB] rounded-xl p-4 space-y-2.5 border border-[#D97706]/30">
                  <div className="text-xs font-bold text-[#92400E]">Udhar Khata Entry + Soft Reminder</div>
                  <p className="text-[11px] text-[#92400E]">
                    Customer ના ખાતામાં <strong>{formatINR(grandTotal)}</strong> ઉધાર લખાશે અને એક નમ્ર WhatsApp reminder message તૈયાર થઈ જશે.
                  </p>
                  {!selectedCustomerId && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Customer Name *"
                        value={newCustName}
                        onChange={(e) => setNewCustName(e.target.value)}
                        className="text-xs rounded-lg border border-[#D97706]/40 bg-white px-2.5 py-2"
                      />
                      <input
                        type="tel"
                        placeholder="Mobile Number *"
                        value={newCustPhone}
                        onChange={(e) => setNewCustPhone(e.target.value)}
                        className="text-xs rounded-lg border border-[#D97706]/40 bg-white px-2.5 py-2"
                      />
                    </div>
                  )}
                </div>
              )}

              <button
                onClick={handleCompleteSale}
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white text-sm font-bold shadow-sm transition disabled:opacity-60"
              >
                {submitting
                  ? 'Saving Bill...'
                  : payMethod === 'udhar'
                  ? `Add ${formatINR(grandTotal)} to Udhar & Save`
                  : `Confirm ${payMethod.toUpperCase()} & Generate Bill`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
