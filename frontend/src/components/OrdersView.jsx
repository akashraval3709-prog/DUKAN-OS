import React, { useState } from 'react';
import { Check, CheckCircle2, Image as ImageIcon, Package, Phone, Smartphone, XCircle } from 'lucide-react';
import { api } from '../api';
import { formatINR } from '../utils/units';

const STATUS_BADGE = {
  new: 'bg-[#FDF0E8] text-[#E9631A] border-[#E9631A]/30',
  accepted: 'bg-[#315762]/10 text-[#315762] border-[#315762]/20',
  packing: 'bg-[#FFFBEB] text-[#D97706] border-[#D97706]/30',
  ready: 'bg-[#ECFDF5] text-[#15803D] border-[#15803D]/30',
  completed: 'bg-[#EFEFEF] text-[#647880] border-[#E2E6E8]',
  cancelled: 'bg-[#FEF2F2] text-[#DC2626] border-[#DC2626]/25',
};

export default function OrdersView({ orders, onOrderUpdated, onOpenCustomerDemo, onOpenOrderBill }) {
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState('');

  const handleStatusChange = async (orderId, nextStatus) => {
    setError('');
    setUpdatingId(orderId);
    try {
      const updated = await api.updateOrderStatus(orderId, nextStatus);
      if (onOrderUpdated) onOrderUpdated(updated);
      if (nextStatus === 'completed' && onOpenOrderBill) {
        onOpenOrderBill(updated);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Home Orders List <span className="text-sm font-medium text-[#647880]">· ઘરેથી આવેલા ઓર્ડર</span>
          </h1>
          <p className="text-xs text-[#647880]">
            See customer profile photo, pack KG/Gram items in advance, and mark Ready for Pickup.
          </p>
        </div>

        <button
          onClick={onOpenCustomerDemo}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#315762] hover:bg-[#24424B] text-white text-xs font-bold shadow-sm transition"
        >
          <Smartphone className="w-4 h-4 text-[#FDBA74]" />
          <span>Place Test Customer Order</span>
        </button>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] text-xs font-semibold px-4 py-2.5 rounded-xl">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {orders.map((ord) => (
          <div key={ord.id} className="bg-white rounded-2xl border border-[#E2E6E8] p-4 shadow-2xs space-y-3">
            {/* Customer Photo + Identity Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={ord.customer_photo}
                  alt={ord.customer_name}
                  className="w-14 h-14 rounded-2xl object-cover ring-2 ring-[#E9631A]/40 bg-[#EFEFEF]"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-[#1B3138]">{ord.customer_name}</span>
                    <span className="text-[11px] font-mono text-[#647880]">{ord.order_number}</span>
                  </div>
                  <div className="text-xs text-[#647880] flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3" /> {ord.customer_phone}
                  </div>
                  {ord.pickup_note && (
                    <div className="text-[11px] text-[#315762] font-medium mt-1 bg-[#EFEFEF] inline-block px-2 py-0.5 rounded-md">
                      📝 {ord.pickup_note}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right">
                <span
                  className={`inline-block text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full border ${
                    STATUS_BADGE[ord.status] || STATUS_BADGE.new
                  }`}
                >
                  {ord.status}
                </span>
                <div className="text-base font-extrabold text-[#1B3138] tabular-nums mt-1.5">
                  {formatINR(ord.total_amount)}
                </div>
              </div>
            </div>

            {/* Ordered Items */}
            <div className="bg-[#EFEFEF]/60 rounded-xl p-3 space-y-1.5 text-xs">
              {(ord.items || []).map((it, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span>
                    <strong className="text-[#1B3138]">{it.name_gu}</strong>{' '}
                    <span className="text-[#647880]">({it.name_en})</span>
                  </span>
                  <span className="font-bold text-[#315762] tabular-nums">
                    {it.qty_input} {String(it.unit_input).toUpperCase()} · {formatINR(it.line_total)}
                  </span>
                </div>
              ))}
            </div>

            {/* Workflow Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#647880]">
                {ord.stock_deducted ? '✅ Stock deducted from inventory' : '⏳ Stock not deducted yet'}
              </span>

              <div className="flex items-center gap-2">
                {ord.status === 'new' && (
                  <>
                    <button
                      disabled={updatingId === ord.id}
                      onClick={() => handleStatusChange(ord.id, 'cancelled')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] text-xs font-bold"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                    <button
                      disabled={updatingId === ord.id}
                      onClick={() => handleStatusChange(ord.id, 'packing')}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-60 text-white text-xs font-bold"
                    >
                      <Package className="w-3.5 h-3.5" /> {updatingId === ord.id ? 'Packing...' : 'Accept & Pack'}
                    </button>
                  </>
                )}

                {(ord.status === 'accepted' || ord.status === 'packing') && (
                  <button
                    disabled={updatingId === ord.id}
                    onClick={() => handleStatusChange(ord.id, 'ready')}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#15803D] disabled:opacity-60 text-white text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" /> {updatingId === ord.id ? 'Updating...' : 'Mark Ready for Pickup'}
                  </button>
                )}

                {ord.status === 'ready' && (
                  <button
                    disabled={updatingId === ord.id}
                    onClick={() => handleStatusChange(ord.id, 'completed')}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#315762] disabled:opacity-60 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {updatingId === ord.id ? 'Completing...' : 'Complete & Bill Image'}
                  </button>
                )}

                {(ord.status === 'ready' || ord.status === 'completed') && onOpenOrderBill && (
                  <button
                    onClick={() => onOpenOrderBill(ord)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FDF0E8] text-[#E9631A] border border-[#E9631A]/30 text-xs font-bold"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Bill Image
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
