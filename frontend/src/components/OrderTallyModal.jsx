import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  PackageCheck,
  Phone,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { translateErrorMessage } from '../utils/friendlyError';
import { calcLineTotal, formatINR, formatStock } from '../utils/units';
import PaymentModal from './PaymentModal';

export default function OrderTallyModal({
  order,
  products = [],
  shop,
  onClose,
  onOrderSynced,
  onSaleCompleted,
}) {
  const { lang } = useLang();
  const isGu = lang === 'gu';
  const [rows, setRows] = useState([]);
  const [payOpen, setPayOpen] = useState(false);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!order) {
      setRows([]);
      setPayOpen(false);
      setError('');
      return;
    }
    const initialized = (order.items || []).map((line) => {
      const prod = products.find((p) => p.id === line.product_id) || null;
      const activeBatches = (prod?.batches || []).filter((b) => Number(b.stock_qty) > 0);
      const distinctPrices = new Set(activeBatches.map((b) => Number(b.selling_price).toFixed(2)));
      const needsChoice = distinctPrices.size > 1;
      const defaultBatch = line.batch_id
        ? activeBatches.find((b) => b.id === line.batch_id) || activeBatches[0] || null
        : activeBatches[0] || null;

      return {
        product_id: line.product_id,
        product: prod,
        name_gu: line.name_gu || prod?.name_gu || 'Item',
        name_en: line.name_en || prod?.name_en || '',
        qty_input: Number(line.qty_input),
        unit_input: line.unit_input,
        base_unit: prod?.base_unit || line.unit_input,
        fallback_rate: Number(line.rate_per_base || prod?.selling_price || 0),
        activeBatches,
        needsChoice,
        batch_id: defaultBatch?.id ?? null,
        packed: false,
      };
    });
    setRows(initialized);
    setPayOpen(false);
    setIdentityConfirmed(false);
    setError('');
  }, [order, products]);

  const packedCount = useMemo(() => rows.filter((r) => r.packed).length, [rows]);
  const allPacked = rows.length > 0 && packedCount === rows.length;
  const progressPct = rows.length > 0 ? Math.round((packedCount / rows.length) * 100) : 0;

  const getRowRate = (r) => {
    const b = r.activeBatches.find((x) => x.id === r.batch_id);
    if (b) return Number(b.selling_price);
    return r.fallback_rate;
  };

  const getRowTotal = (r) => {
    return calcLineTotal(r.qty_input, r.unit_input, {
      base_unit: r.base_unit,
      selling_price: getRowRate(r),
    });
  };

  const verifiedTotal = useMemo(() => {
    return Math.round(rows.reduce((sum, r) => sum + getRowTotal(r), 0) * 100) / 100;
  }, [rows]);

  if (!order) return null;

  const togglePacked = (idx) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, packed: !r.packed } : r)));
  };

  const selectBatch = (idx, batchId) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, batch_id: batchId } : r)));
  };

  const updateRowQty = (idx, val) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, qty_input: val } : r)));
  };

  const packAll = () => {
    setRows((prev) => prev.map((r) => ({ ...r, packed: true })));
  };

  const handleMarkReady = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.updateOrderStatus(order.id, 'ready');
      onOrderSynced?.(updated);
      onClose?.();
    } catch (err) {
      setError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayment = async ({ payment_method, payment_details }) => {
    const invalid = rows.find((r) => !Number.isFinite(Number(r.qty_input)) || Number(r.qty_input) <= 0);
    if (invalid) {
      setError(
        isGu
          ? `${invalid.name_gu || invalid.name_en} માટે સાચો જથ્થો (0 થી વધારે) લખો.`
          : `Enter a valid quantity for ${invalid.name_en || invalid.name_gu}.`
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.completeOrder(order.id, {
        payment_method,
        payment_details,
        items_override: rows.map((r) => ({
          product_id: r.product_id,
          batch_id: r.batch_id || null,
          qty_input: Number(r.qty_input),
          unit_input: r.unit_input,
        })),
      });
      setPayOpen(false);
      if (res.order) onOrderSynced?.(res.order);
      if (res.sale) onSaleCompleted?.(res.sale);
      onClose?.();
    } catch (err) {
      setError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4">
        <div className="bg-white rounded-xl max-w-lg w-full border border-[#E4E8EC] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#E9631A] shrink-0" />
                <h3 className="text-sm font-bold text-[#0F1F24] truncate">
                  Tally &amp; Pack · {order.order_number}
                </h3>
              </div>
              <div className="text-[11px] text-[#5B6B73] flex items-center gap-2 mt-0.5 truncate">
                <span className="font-semibold text-[#0F1F24]">{order.customer_name}</span>
                <span className="inline-flex items-center gap-0.5">
                  <Phone className="w-3 h-3" /> {order.customer_phone}
                </span>
              </div>
            </div>
            <button type="button" onClick={onClose} className="p-1 text-[#5B6B73] hover:text-[#0F1F24]">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Progress Bar */}
          <div className="px-4 py-2.5 border-b border-[#EDF0F2] bg-white space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#0F1F24]">
                {packedCount} / {rows.length} items packed &amp; tallied
              </span>
              {!allPacked ? (
                <button
                  type="button"
                  onClick={packAll}
                  className="font-semibold text-[#315762] hover:text-[#E9631A] underline"
                >
                  Mark All Packed
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 font-bold text-[#15803D]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready to Bill
                </span>
              )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#E8ECEF] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: allPacked ? '#15803D' : '#E9631A',
                }}
              />
            </div>
          </div>

          {/* Item-by-Item Tally Checklist */}
          <div className="p-3.5 overflow-y-auto space-y-2.5 flex-1 text-xs">
            {error && (
              <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
                {error}
              </div>
            )}

            {rows.map((r, idx) => (
              <div
                key={`${r.product_id}-${idx}`}
                className={`rounded-xl border p-3 space-y-2 transition ${
                  r.packed ? 'bg-[#F0FDF4]/65 border-[#86EFAC]' : 'bg-white border-[#E4E8EC]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => togglePacked(idx)}
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                      r.packed
                        ? 'bg-[#15803D] border-[#15803D] text-white'
                        : 'bg-white border-[#CBD5E1] hover:border-[#315762]'
                    }`}
                  >
                    {r.packed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div
                      onClick={() => togglePacked(idx)}
                      className="flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className={`font-semibold ${r.packed ? 'text-[#166534]' : 'text-[#0F1F24]'}`}>
                          {r.product?.emoji || '🛒'} {r.name_gu}
                        </div>
                        <div className="text-[11px] text-[#5B6B73]">
                          {r.name_en} · {formatINR(getRowRate(r))}/{r.base_unit}
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-bold tabular-nums text-[#0F1F24]">
                        {formatINR(getRowTotal(r))}
                      </div>
                    </div>

                    {/* Quantity confirm row */}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-[10px] font-semibold text-[#5B6B73]">Qty:</span>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={r.qty_input}
                          onChange={(e) => updateRowQty(idx, e.target.value)}
                          className="w-16 text-center rounded border border-[#E4E8EC] bg-white py-0.5 text-xs font-semibold tabular-nums"
                        />
                        <span className="text-[10px] font-semibold uppercase text-[#5B6B73]">{r.unit_input}</span>
                      </div>
                      <span className="text-[10px] font-medium text-[#5B6B73]">
                        {r.packed ? 'Packed ✓' : 'Tap checkbox once packed'}
                      </span>
                    </div>

                    {/* Batch MRP Selector when multiple selling prices exist */}
                    {r.needsChoice && (
                      <div className="mt-2 p-2 rounded-lg bg-[#FFF8F4] border border-[#FED7AA] space-y-1.5">
                        <div className="text-[10px] font-bold text-[#9A3412] flex items-center gap-1">
                          <Layers className="w-3 h-3" /> Confirm packet MRP batch:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {r.activeBatches.map((b) => {
                            const selected = r.batch_id === b.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => selectBatch(idx, b.id)}
                                className={`px-2 py-1 rounded-md border text-[10px] font-bold tabular-nums transition ${
                                  selected
                                    ? 'bg-[#E9631A] border-[#E9631A] text-white'
                                    : 'bg-white border-[#FDBA74] text-[#9A3412] hover:bg-[#FDF0E8]'
                                }`}
                              >
                                {b.batch_label}: {formatINR(b.selling_price)} ({formatStock(b.stock_qty, r.base_unit)})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Sticky Footer */}
          <div className="p-4 border-t border-[#E4E8EC] bg-[#FAFBFC] space-y-2.5">
            {order.customer_phone && order.status !== 'completed' && order.status !== 'cancelled' && (
              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FFF8F4] border border-[#FED7AA] text-[11px] text-[#9A3412] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={identityConfirmed}
                  onChange={(e) => setIdentityConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-[#D97706] text-[#E9631A] focus:ring-[#E9631A]"
                />
                <span>
                  {isGu
                    ? `ગ્રાહક ઓળખ કન્ફર્મ: ${order.customer_name} (${order.customer_phone}) — ખાસ કરીને ઉધાર બિલ પહેલાં ચકાસો.`
                    : `Verified customer identity: ${order.customer_name} (${order.customer_phone}) before billing / Udhar.`}
                </span>
              </label>
            )}

            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-[#5B6B73]">Verified Bill Total</span>
              <span className="text-xl font-extrabold text-[#0F1F24] tabular-nums">{formatINR(verifiedTotal)}</span>
            </div>

            <div className="flex items-center gap-2">
              {order.status !== 'ready' && order.status !== 'completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleMarkReady}
                  className="px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#315762] text-xs font-semibold text-[#0F1F24] inline-flex items-center gap-1.5 shrink-0"
                >
                  <PackageCheck className="w-4 h-4 text-[#15803D]" />
                  <span>Mark Ready</span>
                </button>
              )}
              <button
                type="button"
                disabled={
                  busy ||
                  !allPacked ||
                  (Boolean(order.customer_phone) && !identityConfirmed) ||
                  order.status === 'completed' ||
                  order.status === 'cancelled'
                }
                onClick={() => {
                  setError('');
                  setPayOpen(true);
                }}
                className="flex-1 py-2.5 rounded-lg bg-[#E9631A] hover:bg-[#D35412] disabled:bg-[#E4E8EC] disabled:text-[#5B6B73] text-white text-xs sm:text-sm font-bold transition"
              >
                {!allPacked
                  ? `Tally ${rows.length - packedCount} more item${rows.length - packedCount > 1 ? 's' : ''}`
                  : order.customer_phone && !identityConfirmed
                  ? isGu
                    ? 'પહેલા ગ્રાહક ઓળખ ટીક કરો'
                    : 'Confirm Customer Identity Above'
                  : `Collect Payment · ${formatINR(verifiedTotal)}`}
              </button>
            </div>
          </div>
        </div>
      </div>

      <PaymentModal
        isOpen={payOpen}
        title={`Order ${order.order_number} · Select Payment`}
        totalAmount={verifiedTotal}
        shop={shop}
        hasSelectedCustomer={Boolean(order.customer_id || order.customer_phone)}
        newCustName={order.customer_name}
        newCustPhone={order.customer_phone}
        submitting={busy}
        error={error}
        onClearError={() => setError('')}
        onClose={() => setPayOpen(false)}
        onConfirm={handleConfirmPayment}
      />
    </>
  );
}
