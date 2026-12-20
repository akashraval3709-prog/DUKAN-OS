import React from 'react';
import { CalendarDays, Layers, X } from 'lucide-react';
import { formatINR, formatStock } from '../utils/units';

/**
 * Returns true only when a product has 2+ active batches with DIFFERENT selling prices.
 * Single batch or same-selling-price batches bypass the popup for maximum billing speed.
 */
export function needsBatchPicker(product) {
  const active = (product?.batches || []).filter((b) => Number(b.stock_qty) > 0);
  if (active.length < 2) return false;
  const distinctPrices = new Set(active.map((b) => Number(b.selling_price).toFixed(2)));
  return distinctPrices.size > 1;
}

export function getDefaultBatch(product) {
  const active = (product?.batches || []).filter((b) => Number(b.stock_qty) > 0);
  return active[0] || null;
}

export default function BatchPickerModal({ product, onSelectBatch, onClose }) {
  if (!product) return null;
  const activeBatches = (product.batches || []).filter((b) => Number(b.stock_qty) > 0);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl max-w-sm w-full border border-[#E2E6E8] shadow-2xl overflow-hidden">
        <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#FDBA74] flex items-center gap-1">
              <Layers className="w-3 h-3" /> Select MRP Batch · બેચ પસંદ કરો
            </div>
            <div className="text-sm font-extrabold truncate mt-0.5">
              {product.emoji} {product.name_gu} ({product.name_en})
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-white/75 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <p className="text-[11px] text-[#647880] font-medium">
            Multiple MRP batches available! Packet par lakheli <strong>MRP</strong> joine batch tap karo:
          </p>

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {activeBatches.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBatch(b)}
                className="w-full text-left p-3.5 rounded-xl border-2 border-[#E2E6E8] hover:border-[#E9631A] hover:bg-[#FDF0E8]/70 active:scale-[0.99] flex items-center justify-between gap-3 transition"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-[#315762] text-white text-[10px] font-extrabold">
                      {b.batch_label || `B${b.id}`}
                    </span>
                    <span className="text-[11px] font-bold text-[#647880]">
                      {idx === 0 ? 'Old Batch' : idx === activeBatches.length - 1 ? 'New Batch' : `Batch ${idx + 1}`}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-[#15803D] tabular-nums">
                    {formatStock(b.stock_qty, product.base_unit)} left
                  </div>
                  {b.expiry_date && (
                    <div className="text-[10px] text-[#647880] inline-flex items-center gap-1">
                      <CalendarDays className="w-3 h-3" /> Exp: {b.expiry_date}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[10px] font-semibold text-[#647880]">MRP / Sell</div>
                  <div className="text-xl font-extrabold text-[#E9631A] tabular-nums">
                    {formatINR(b.selling_price)}
                  </div>
                  <div className="text-[10px] text-[#647880]">per {product.base_unit}</div>
                </div>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-xl bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#315762] text-xs font-bold transition"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
