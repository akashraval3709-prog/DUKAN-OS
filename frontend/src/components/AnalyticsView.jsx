import React from 'react';
import { Flame, Lock, TrendingDown, TrendingUp } from 'lucide-react';
import { formatINR, formatStock } from '../utils/units';

export default function AnalyticsView({ analytics, onOpenPro }) {
  if (!analytics) {
    return <div className="bg-white rounded-2xl p-8 text-center text-xs text-[#647880]">Loading analytics...</div>;
  }

  const maxRev = Math.max(...(analytics.top_selling || []).map((x) => x.revenue), 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            Sales & Demand Analytics <span className="text-sm font-medium text-[#647880]">· વેચાણ અને માંગ</span>
          </h1>
          <p className="text-xs text-[#647880]">
            Know which items sell the fastest, which sit on shelves, and what needs reordering.
          </p>
        </div>

        <button
          onClick={() =>
            onOpenPro({
              title: 'AI Reorder Forecasting & Margin Optimizer',
              description:
                'Full Version માં તહેવાર, સિઝન અને છેલ્લા 90 દિવસના વેચાણ મુજબ કયો સામાન કેટલા KG મંગાવવો તેનું automatic suggestion મળશે.',
            })
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FDF0E8] border border-[#E9631A]/30 text-xs font-bold text-[#E9631A]"
        >
          <Lock className="w-3.5 h-3.5" /> AI Purchase Forecasting (Pro)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Top Selling */}
        <div className="bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1B3138] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#15803D]" />
              <span>Top Selling Items (સૌથી વધુ વેચાતી વસ્તુઓ)</span>
            </h2>
          </div>

          <div className="space-y-3">
            {analytics.top_selling.map((item) => {
              const pct = Math.max(8, Math.round((item.revenue / maxRev) * 100));
              return (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#1B3138]">
                      {item.emoji} {item.name_gu} <span className="font-normal text-[#647880]">({item.name_en})</span>
                    </span>
                    <span className="font-extrabold text-[#315762] tabular-nums">
                      {formatINR(item.revenue)} · {formatStock(item.sold_qty, item.base_unit)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFEFEF] overflow-hidden">
                    <div className="h-full rounded-full bg-[#E9631A]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* High Demand & Reorder */}
        <div className="bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-3.5">
          <h2 className="text-sm font-bold text-[#1B3138] flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#E9631A]" />
            <span>High Demand & Fast Moving (વધુ ડિમાન્ડવાળી વસ્તુઓ)</span>
          </h2>
          <div className="space-y-2.5">
            {analytics.high_demand.map((item) => {
              const low = item.stock_qty <= item.min_stock_alert;
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[#EFEFEF]/60 border border-[#E2E6E8] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#1B3138]">
                      {item.emoji} {item.name_gu} ({item.name_en})
                    </div>
                    <div className="text-[11px] text-[#647880]">
                      Ordered {item.order_hits} times · Stock left: {formatStock(item.stock_qty, item.base_unit)}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                      low ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#ECFDF5] text-[#15803D]'
                    }`}
                  >
                    {low ? 'Reorder Now' : 'Healthy'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Least Selling + Payment Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#1B3138] flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-[#D97706]" />
            <span>Slow / Least Selling Items (ઓછી વેચાતી વસ્તુઓ)</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {analytics.least_selling.map((item) => (
              <div key={item.id} className="p-3 rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/40 text-xs">
                <div className="font-bold text-[#1B3138]">
                  {item.emoji} {item.name_gu}
                </div>
                <div className="text-[11px] text-[#647880]">{item.name_en}</div>
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <span className="text-[#647880]">Sold: {formatStock(item.sold_qty, item.base_unit)}</span>
                  <span className="font-bold text-[#315762]">Stock: {formatStock(item.stock_qty, item.base_unit)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#1B3138]">Payment Methods Split</h2>
          <div className="space-y-2.5">
            {analytics.payment_split.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#EFEFEF]/60 text-center text-xs text-[#647880]">
                No bills recorded yet. Create a bill in POS to see payment split!
              </div>
            ) : (
              analytics.payment_split.map((p) => (
                <div key={p.method} className="p-3 rounded-xl bg-[#EFEFEF]/60 flex items-center justify-between text-xs">
                  <div>
                    <span className="uppercase font-extrabold text-[#315762]">{p.method}</span>
                    <span className="text-[#647880] ml-2">({p.count} bills)</span>
                  </div>
                  <span className="font-extrabold text-[#1B3138] tabular-nums">{formatINR(p.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
