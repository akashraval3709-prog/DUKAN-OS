import React, { useState } from 'react';
import { Download, Flame, ListChecks, TrendingDown, TrendingUp } from 'lucide-react';
import { downloadCsv } from '../utils/exportCsv';
import { formatINR, formatStock } from '../utils/units';

export default function AnalyticsView({ analytics }) {
  const [showPlanner, setShowPlanner] = useState(false);

  if (!analytics) {
    return <div className="bg-white rounded-2xl p-8 text-center text-xs text-[#4F5856]">Loading analytics...</div>;
  }

  const maxRev = Math.max(...(analytics.top_selling || []).map((x) => x.revenue), 1);
  const margins = analytics.all_margins || [];
  const reorderList = analytics.reorder_plan || [];

  const handleExportPurchasePlan = () => {
    const rows = (reorderList.length > 0 ? reorderList : margins.slice(0, 10)).map((item) => [
      item.name_gu,
      item.name_en,
      item.category,
      item.stock_qty,
      item.base_unit,
      item.purchase_price,
      item.selling_price,
      `${item.margin_pct}%`,
      item.suggested_reorder || 0,
      item.reorder_cost || 0,
    ]);
    downloadCsv(
      'DukaanOS-Purchase-Reorder-Margins.csv',
      ['Gujarati Name', 'English Name', 'Category', 'Current Stock', 'Unit', 'Buy Rate', 'Sell Rate', 'Margin %', 'Suggested Reorder', 'Est. Purchase Cost'],
      rows
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#161B1A]">
            Sales & Demand Analytics <span className="text-sm font-medium text-[#4F5856]">· વેચાણ અને માંગ</span>
          </h1>
          <p className="text-xs text-[#4F5856]">
            Know which items sell the fastest, profit margins, and smart purchase reorder suggestions.
          </p>
        </div>

        <button
          onClick={() => setShowPlanner(!showPlanner)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-xs font-medium text-white transition-colors"
        >
          <ListChecks className="w-3.5 h-3.5 stroke-[1.5]" />
          <span>{showPlanner ? 'Hide Reorder & Margins' : 'Reorder & Margin Planner'}</span>
        </button>
      </div>

      {/* Live Reorder & Margin Planner */}
      {showPlanner && (
        <div className="bg-white rounded-xl border border-[#C2410C]/35 p-5 space-y-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#161B1A]">Smart Purchase Reorder & Profit Margins</h2>
              <p className="text-[11px] text-[#4F5856]">
                કઈ વસ્તુમાં કેટલો નફો (%) મળે છે અને કયો સામાન કેટલો મંગાવવો તેનો હિસાબ
              </p>
            </div>
            <button
              onClick={handleExportPurchasePlan}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B3A3D] text-white text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" /> Export Purchase Plan (CSV)
            </button>
          </div>

          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-2">
            {margins.slice(0, 12).map((m) => (
              <div key={m.id} className="p-3 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#161B1A] truncate">
                    {m.name_gu} <span className="font-normal text-[#4F5856]">({m.name_en})</span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] font-bold text-[10px] shrink-0">
                    {m.margin_pct}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] tabular-nums text-[#4F5856]">
                  <span>
                    {formatINR(m.purchase_price)} → <strong className="text-[#161B1A]">{formatINR(m.selling_price)}</strong>
                  </span>
                  <span>Stock: {formatStock(m.stock_qty, m.base_unit)}</span>
                </div>
                <div className="text-[11px]">
                  {m.suggested_reorder > 0 ? (
                    <span className="px-2 py-0.5 rounded bg-[#FFF3ED] text-[#C2410C] font-semibold">
                      Reorder +{formatStock(m.suggested_reorder, m.base_unit)} ({formatINR(m.reorder_cost)})
                    </span>
                  ) : (
                    <span className="text-[#15803D] font-semibold">Stock Sufficient</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Laptop / Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6F7F6] border-b border-[#E3E6E4] text-xs font-medium text-[#4F5856]">
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3">Buy → Sell</th>
                  <th className="py-2.5 px-3">Margin %</th>
                  <th className="py-2.5 px-3">Current Stock</th>
                  <th className="py-2.5 px-3">Suggested Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F2]">
                {margins.slice(0, 12).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 font-semibold text-[#161B1A]">
                      {m.name_gu} <span className="font-normal text-[#4F5856]">({m.name_en})</span>
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-[#4F5856]">
                      {formatINR(m.purchase_price)} → <strong className="text-[#161B1A]">{formatINR(m.selling_price)}</strong>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] font-bold">
                        {m.margin_pct}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">{formatStock(m.stock_qty, m.base_unit)}</td>
                    <td className="py-2.5 px-3">
                      {m.suggested_reorder > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF3ED] text-[#C2410C] font-bold">
                          +{formatStock(m.suggested_reorder, m.base_unit)} ({formatINR(m.reorder_cost)})
                        </span>
                      ) : (
                        <span className="text-[#15803D] font-semibold">Stock Sufficient</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Top Selling */}
        <div className="bg-white rounded-xl border border-[#E3E6E4] p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#161B1A] flex items-center gap-2">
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
                    <span className="font-semibold text-[#161B1A]">
                      {item.name_gu} <span className="font-normal text-[#4F5856]">({item.name_en})</span>
                    </span>
                    <span className="font-semibold text-[#1B3A3D] tabular-nums">
                      {formatINR(item.revenue)} · {formatStock(item.sold_qty, item.base_unit)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F1F3F2] overflow-hidden">
                    <div className="h-full rounded-full bg-[#C2410C]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* High Demand & Reorder */}
        <div className="bg-white rounded-xl border border-[#E3E6E4] p-5 space-y-3.5">
          <h2 className="text-sm font-semibold text-[#161B1A] flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#C2410C]" />
            <span>High Demand & Fast Moving (વધુ ડિમાન્ડવાળી વસ્તુઓ)</span>
          </h2>
          <div className="space-y-2.5">
            {analytics.high_demand.map((item) => {
              const low = item.stock_qty <= item.min_stock_alert;
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[#F1F3F2]/60 border border-[#E3E6E4] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#161B1A]">
                      {item.name_gu} ({item.name_en})
                    </div>
                    <div className="text-[11px] text-[#4F5856]">
                      Ordered {item.order_hits} times · Stock left: {formatStock(item.stock_qty, item.base_unit)}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                      low ? 'bg-[#FEF2F2] text-[#B91C1C]' : 'bg-[#ECFDF5] text-[#15803D]'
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
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#E3E6E4] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#161B1A] flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-[#A16207]" />
            <span>Slow / Least Selling Items (ઓછી વેચાતી વસ્તુઓ)</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {analytics.least_selling.map((item) => (
              <div key={item.id} className="p-3 rounded-xl border border-[#E3E6E4] bg-[#F1F3F2]/40 text-xs">
                <div className="font-semibold text-[#161B1A]">
                  {item.name_gu}
                </div>
                <div className="text-[11px] text-[#4F5856]">{item.name_en}</div>
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <span className="text-[#4F5856]">Sold: {formatStock(item.sold_qty, item.base_unit)}</span>
                  <span className="font-bold text-[#1B3A3D]">Stock: {formatStock(item.stock_qty, item.base_unit)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-[#E3E6E4] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#161B1A]">Payment Methods Split</h2>
          <div className="space-y-2.5">
            {analytics.payment_split.length === 0 ? (
              <div className="p-5 rounded-lg bg-[#F6F7F6] text-center text-xs text-[#4F5856]">
                No bills recorded yet. Create a bill in POS to see payment split
              </div>
            ) : (
              analytics.payment_split.map((p) => (
                <div key={p.method} className="p-3 rounded-xl bg-[#F1F3F2]/60 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-[#1B3A3D] capitalize">{p.method}</span>
                    <span className="text-[#4F5856] ml-2">({p.count} bills)</span>
                  </div>
                  <span className="font-semibold text-[#161B1A] tabular-nums">{formatINR(p.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
