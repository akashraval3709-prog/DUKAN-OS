import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, ClipboardList, Minus, Plus, ShoppingBag, Smartphone, Trash2 } from 'lucide-react';
import { api } from '../api';
import { readStorage, writeStorage } from '../utils/storage';
import { UNIT_OPTIONS, calcLineTotal, formatINR } from '../utils/units';

const CUSTOMER_DRAFT_KEY = 'dukanos_customer_draft_v1';

export default function CustomerAppDemo({ shop, products, customers, orders = [], onOrderPlaced, onBackToOwner }) {
  const initialDraft = useRef(readStorage(CUSTOMER_DRAFT_KEY, null)).current;
  const [phoneTab, setPhoneTab] = useState(initialDraft?.phoneTab || 'shop'); // shop | my-orders
  const [selectedCustId, setSelectedCustId] = useState(
    initialDraft?.selectedCustId !== undefined
      ? initialDraft.selectedCustId
      : customers[0]?.id
      ? String(customers[0].id)
      : ''
  );
  const [customName, setCustomName] = useState(initialDraft?.customName || '');
  const [customPhone, setCustomPhone] = useState(initialDraft?.customPhone || '');
  const [pickupNote, setPickupNote] = useState(
    initialDraft?.pickupNote || 'સાંજે 6 વાગ્યે આવીને લઈ જઈશ (Pickup at 6 PM)'
  );
  const [cart, setCart] = useState(Array.isArray(initialDraft?.cart) ? initialDraft.cart : []);
  const [search, setSearch] = useState(initialDraft?.search || '');

  useEffect(() => {
    writeStorage(CUSTOMER_DRAFT_KEY, {
      phoneTab,
      selectedCustId,
      customName,
      customPhone,
      pickupNote,
      cart,
      search,
    });
  }, [phoneTab, selectedCustId, customName, customPhone, pickupNote, cart, search]);

  useEffect(() => {
    if (!products || products.length === 0) return;
    setCart((prev) =>
      prev.map((item) => {
        const fresh = products.find((p) => p.id === item.product?.id);
        return fresh ? { ...item, product: fresh } : item;
      })
    );
  }, [products]);
  const [placing, setPlacing] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);
  const [error, setError] = useState('');
  const cartBoxRef = useRef(null);

  const selectedCustomer = customers.find((c) => String(c.id) === selectedCustId);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (Number(p.stock_qty) <= 0) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return p.name_en.toLowerCase().includes(q) || p.name_gu.toLowerCase().includes(q);
    });
  }, [products, search]);

  const customerOrders = useMemo(() => {
    const phone = (selectedCustomer?.phone || customPhone || '').trim();
    if (!phone) return orders;
    const matched = orders.filter((o) => o.customer_phone === phone);
    return matched.length > 0 ? matched : orders;
  }, [orders, selectedCustomer, customPhone]);

  const addToCart = (prod, qty = 1) => {
    setPlacedOrder(null);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty_input: Number(copy[idx].qty_input) + Number(qty) };
        return copy;
      }
      return [...prev, { product: prod, qty_input: Number(qty), unit_input: prod.base_unit }];
    });
  };

  const decrementFromCart = (prodId) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prodId);
      if (idx < 0) return prev;
      const item = prev[idx];
      const step = item.unit_input === 'gram' || item.unit_input === 'ml' ? 250 : 1;
      const nextQty = Number(item.qty_input) - step;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      return prev.map((row, i) => (i === idx ? { ...row, qty_input: nextQty } : row));
    });
  };

  const cartByProductId = useMemo(() => {
    const map = {};
    cart.forEach((item, index) => {
      map[item.product.id] = { item, index };
    });
    return map;
  }, [cart]);

  const total = useMemo(
    () => cart.reduce((s, it) => s + calcLineTotal(it.qty_input, it.unit_input, it.product), 0),
    [cart]
  );

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;
    const invalidItem = cart.find((c) => !Number.isFinite(Number(c.qty_input)) || Number(c.qty_input) <= 0);
    if (invalidItem) {
      setError(`Enter a valid quantity > 0 for ${invalidItem.product.name_en}`);
      return;
    }
    const cName = selectedCustomer ? selectedCustomer.name : customName.trim();
    const cPhone = selectedCustomer ? selectedCustomer.phone : customPhone.trim();
    if (!cName || !cPhone) {
      setError('Please select a customer or enter name & mobile number');
      return;
    }
    if (cPhone.replace(/[^0-9]/g, '').length < 8) {
      setError('Enter a valid mobile number (at least 8 digits)');
      return;
    }

    setError('');
    setPlacing(true);
    try {
      const ord = await api.createOrder({
        customer_id: selectedCustomer ? selectedCustomer.id : null,
        customer_name: cName,
        customer_phone: cPhone,
        customer_photo: selectedCustomer?.avatar_url || null,
        pickup_note: pickupNote,
        items: cart.map((c) => ({
          product_id: c.product.id,
          qty_input: Number(c.qty_input),
          unit_input: c.unit_input,
        })),
      });
      setCart([]);
      setPlacedOrder(ord);
      onOrderPlaced();
    } catch (err) {
      setError(err.message);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#161B1A] flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#C2410C]" />
            <span>Customer Mobile App (Active)</span>
          </h1>
          <p className="text-xs text-[#4F5856]">
            ઘરે બેઠા ગ્રાહક ઓર્ડર આપી શકે અને "My Orders" માં પોતાનો live status (New → Packing → Ready) જોઈ શકે!
          </p>
        </div>

        <button
          onClick={onBackToOwner}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B3A3D] text-white text-xs font-bold"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Owner Panel
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Phone Mockup Storefront + Live My Orders Tracking */}
        <div className="lg:col-span-7 flex justify-center">
          <div className="w-full max-w-md bg-white rounded-[2rem] border-[6px] border-[#1B3A3D] shadow-md overflow-hidden">
            {/* Phone Header */}
            <div className="bg-[#1B3A3D] text-white px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">{shop?.shop_name_gu || 'પટેલ કિરાણા સ્ટોર'}</div>
                  <div className="text-[11px] text-white/75">{shop?.shop_name_en || 'Patel Kirana Store'} · Home Order</div>
                </div>
                {selectedCustomer && (
                  <img
                    src={selectedCustomer.avatar_url}
                    alt={selectedCustomer.name}
                    className="w-9 h-9 rounded-full ring-2 ring-[#C2410C] bg-white"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 bg-[#1B3A3D] p-1 rounded-xl text-[11px] font-bold">
                <button
                  onClick={() => setPhoneTab('shop')}
                  className={`py-1.5 rounded-lg transition ${
                    phoneTab === 'shop' ? 'bg-[#C2410C] text-white' : 'text-white/75'
                  }`}
                >
                  🛒 Shop Items
                </button>
                <button
                  onClick={() => setPhoneTab('my-orders')}
                  className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
                    phoneTab === 'my-orders' ? 'bg-[#C2410C] text-white' : 'text-white/75'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>My Orders ({customerOrders.length})</span>
                </button>
              </div>

              {phoneTab === 'shop' && (
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search groceries (ચોખા, દાળ, તેલ, કાજુ)..."
                  className="w-full text-xs text-[#161B1A] rounded-xl px-3 py-2 bg-white focus:outline-none"
                />
              )}
            </div>

            {phoneTab === 'shop' ? (
              <>
                <div className="p-3.5 bg-[#F1F3F2]/65 max-h-[450px] overflow-y-auto grid grid-cols-2 gap-2.5">
                  {filteredProducts.map((p) => {
                    const inCart = cartByProductId[p.id];
                    const isSelected = Boolean(inCart);
                    const cartEntry = inCart?.item;
                    const cartIdx = inCart?.index;
                    const unitOpts = UNIT_OPTIONS[p.base_unit] || [];

                    return (
                      <div
                        key={p.id}
                        onClick={() => addToCart(p, cartEntry && (cartEntry.unit_input === 'gram' || cartEntry.unit_input === 'ml') ? 250 : 1)}
                        className={`rounded-2xl p-3 border transition flex flex-col justify-between gap-2 cursor-pointer select-none ${
                          isSelected
                            ? 'bg-[#FFF3ED] border-2 border-[#C2410C] shadow-sm'
                            : 'bg-white border-[#E3E6E4] hover:border-[#C2410C]'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-1">
                            <span className="w-8 h-8 rounded-lg bg-[#F1F3F2] border border-[#E3E6E4] flex items-center justify-center text-[11px] font-semibold text-[#1B3A3D] shrink-0">
                              {(p.name_en || p.name_gu || 'IT').slice(0, 2).toUpperCase()}
                            </span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#C2410C] text-white tabular-nums">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                                {cartEntry.qty_input} {String(cartEntry.unit_input).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-[#161B1A] mt-1">{p.name_gu}</div>
                          <div className="text-[11px] text-[#4F5856] truncate">{p.name_en}</div>
                        </div>

                        {isSelected ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="pt-1.5 border-t border-[#C2410C]/25 flex items-center justify-between gap-1"
                          >
                            <button
                              type="button"
                              onClick={() => decrementFromCart(p.id)}
                              className="w-7 h-7 rounded-lg bg-white border border-[#C2410C]/40 text-[#C2410C] flex items-center justify-center font-bold"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-xs font-semibold text-[#161B1A] tabular-nums">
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
                                    setCart((prev) =>
                                      prev.map((row, i) =>
                                        i === cartIdx ? { ...row, unit_input: nextUnit, qty_input: nextQty } : row
                                      )
                                    );
                                  }}
                                  className="text-[10px] font-bold bg-white border border-[#C2410C]/40 rounded-md px-1 py-0.5 text-[#1B3A3D]"
                                >
                                  {unitOpts.map((u) => (
                                    <option key={u.value} value={u.value}>
                                      {u.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-[10px] font-bold text-[#1B3A3D] uppercase">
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
                              className="w-7 h-7 rounded-lg bg-[#C2410C] text-white flex items-center justify-center font-bold"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between pt-1.5 border-t border-[#F1F3F2]">
                            <span className="text-xs font-semibold text-[#1B3A3D]">
                              {formatINR(p.selling_price)}/{p.base_unit}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                addToCart(p);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#C2410C] text-white text-[11px] font-bold inline-flex items-center gap-0.5"
                            >
                              <Plus className="w-3 h-3" /> Add
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {cart.length > 0 && (
                  <div className="bg-[#1B3A3D] text-white px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="text-xs font-bold tabular-nums">
                      🛒 {cart.length} {cart.length === 1 ? 'Item' : 'Items'} · {formatINR(total)}
                    </div>
                    <button
                      type="button"
                      onClick={() => cartBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="px-3 py-1.5 rounded-lg bg-[#C2410C] text-white text-[11px] font-bold"
                    >
                      Go to Cart →
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="p-3.5 bg-[#F1F3F2]/65 max-h-[510px] overflow-y-auto space-y-2.5">
                {customerOrders.length === 0 ? (
                  <div className="bg-white rounded-xl p-6 text-center text-xs text-[#4F5856]">
                    No orders yet. Add items from "Shop Items" and place your order!
                  </div>
                ) : (
                  customerOrders.map((ord) => (
                    <div key={ord.id} className="bg-white rounded-2xl p-3.5 border border-[#E3E6E4] space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-bold text-[#161B1A]">{ord.order_number}</div>
                          <div className="text-[10px] text-[#4F5856]">{ord.customer_name}</div>
                        </div>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2.5 py-0.5 rounded-full ${
                            ord.status === 'ready'
                              ? 'bg-[#ECFDF5] text-[#15803D]'
                              : ord.status === 'packing'
                              ? 'bg-[#FEFCE8] text-[#A16207]'
                              : ord.status === 'completed'
                              ? 'bg-[#F1F3F2] text-[#1B3A3D]'
                              : 'bg-[#FFF3ED] text-[#C2410C]'
                          }`}
                        >
                          {ord.status === 'ready' ? 'Ready for Pickup!' : ord.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#4F5856]">
                        {(ord.items || []).map((it) => `${it.name_gu} (${it.qty_input} ${it.unit_input})`).join(' · ')}
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-[#F1F3F2] font-bold">
                        <span className="text-[11px] text-[#4F5856]">{ord.pickup_note}</span>
                        <span className="text-[#161B1A] tabular-nums">{formatINR(ord.total_amount)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Customer Profile & Order Checkout */}
        <div ref={cartBoxRef} className="lg:col-span-5 bg-white rounded-2xl border border-[#E3E6E4] p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#F1F3F2] pb-3">
            <ShoppingBag className="w-4 h-4 text-[#C2410C]" />
            <h2 className="text-sm font-bold text-[#161B1A]">Your Home Order Cart ({cart.length} items)</h2>
          </div>

          {placedOrder && (
            <div className="bg-[#ECFDF5] border border-[#15803D]/30 rounded-xl p-3.5 text-xs text-[#15803D] space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Order {placedOrder.order_number} Sent to Shop Owner!
              </div>
              <p className="text-[#161B1A]">
                Owner ને તારો Profile Photo અને આખો સામાન Order List માં દેખાઈ ગયો હશે.
              </p>
              <div className="flex items-center gap-3">
                <button onClick={() => setPhoneTab('my-orders')} className="font-bold text-[#1B3A3D] underline">
                  Track in My Orders
                </button>
                <button onClick={onBackToOwner} className="font-bold text-[#C2410C] underline">
                  Open Owner Order List →
                </button>
              </div>
            </div>
          )}

          {error && <div className="p-2.5 rounded-xl bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold">{error}</div>}

          <form onSubmit={handlePlaceOrder} className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-[#4F5856]">Customer Profile (with Photo)</label>
              <select
                value={selectedCustId}
                onChange={(e) => setSelectedCustId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E3E6E4] px-3 py-2 bg-white"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
                <option value="">+ New Customer</option>
              </select>
            </div>

            {!selectedCustId && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Your Name"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="rounded-xl border border-[#E3E6E4] px-3 py-2"
                />
                <input
                  required
                  placeholder="Mobile Number"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  className="rounded-xl border border-[#E3E6E4] px-3 py-2"
                />
              </div>
            )}

            {cart.length === 0 ? (
              <div className="py-6 text-center text-[#4F5856] border border-dashed border-[#E3E6E4] rounded-xl">
                Phone screen પરથી items "+ Add" કરો.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {cart.map((it, idx) => (
                  <div key={it.product.id} className="p-2.5 rounded-xl bg-[#F1F3F2]/60 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold truncate">{it.product.name_gu}</div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <input
                          type="number"
                          min="0.1"
                          step="any"
                          value={it.qty_input}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, qty_input: e.target.value } : row))
                            )
                          }
                          className="w-16 rounded-lg border border-[#E3E6E4] bg-white px-2 py-1 text-xs font-bold"
                        />
                        <select
                          value={it.unit_input}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, unit_input: e.target.value } : row))
                            )
                          }
                          className="rounded-lg border border-[#E3E6E4] bg-white px-2 py-1 text-xs"
                        >
                          {(UNIT_OPTIONS[it.product.base_unit] || []).map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold tabular-nums">
                        {formatINR(calcLineTotal(it.qty_input, it.unit_input, it.product))}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#4F5856] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="font-semibold text-[#4F5856]">Pickup / Delivery Note</label>
              <input
                value={pickupNote}
                onChange={(e) => setPickupNote(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E3E6E4] px-3 py-2"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#F1F3F2]">
              <span className="font-semibold text-[#4F5856]">Estimated Total</span>
              <span className="text-lg font-semibold text-[#161B1A] tabular-nums">{formatINR(total)}</span>
            </div>

            <button
              type="submit"
              disabled={cart.length === 0 || placing}
              className="w-full py-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:bg-[#E3E6E4] disabled:text-[#4F5856] text-white font-bold transition"
            >
              {placing ? 'Sending Order...' : 'Place Home Order'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
