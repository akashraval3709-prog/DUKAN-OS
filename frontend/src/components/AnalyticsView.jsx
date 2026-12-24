import React, { useState } from 'react';
import { Download, Flame, ListChecks, TrendingDown, TrendingUp } from 'lucide-react';
import { useLang } from '../i18n/LanguageContext';
import { downloadCsv } from '../utils/exportCsv';
import { formatINR, formatStock } from '../utils/units';

export default function AnalyticsView({ analytics }) {
  const { lang } = useLang();
  const isGu = lang === 'gu';
  const [showPlanner, setShowPlanner] = useState(false);

  if (!analytics) {
    return (
      <div className="surface-card p-10 text-center space-y-2.5">
        <div className="w-32 h-1 mx-auto rounded-full bg-[#E3E6E4] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[#C2410C] dukan-loading-bar" />
        </div>
        <div className="text-xs text-[#4F5856]">
          {isGu ? 'રિપોર્ટ અને વિશ્લેષણ લોડ થઈ રહ્યા છે...' : 'Loading sales & demand analytics...'}
        </div>
      </div>
    );
  }

  const topSelling = Array.isArray(analytics.top_selling) ? analytics.top_selling : [];
  const highDemand = Array.isArray(analytics.high_demand) ? analytics.high_demand : [];
  const leastSelling = Array.isArray(analytics.least_selling) ? analytics.least_selling : [];
  const paymentSplit = Array.isArray(analytics.payment_split) ? analytics.payment_split : [];
  const margins = Array.isArray(analytics.all_margins) ? analytics.all_margins : [];
  const reorderList = Array.isArray(analytics.reorder_plan) ? analytics.reorder_plan : [];

  const maxRev = Math.max(...topSelling.map((x) => Number(x.revenue || 0)), 1);
  const totalPayAmt = paymentSplit.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const avgMarginPct =
    margins.length > 0
      ? Math.round((margins.reduce((sum, m) => sum + Number(m.margin_pct || 0), 0) / margins.length) * 10) / 10
      : 0;
  const totalReorderCost = reorderList.reduce((sum, item) => sum + Number(item.reorder_cost || 0), 0);

  const handleExportPurchasePlan = () => {
    const rows = (reorderList.length > 0 ? reorderList : margins.slice(0, 12)).map((item) => [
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
      [
        'Gujarati Name',
        'English Name',
        'Category',
        'Current Stock',
        'Unit',
        'Buy Rate',
        'Sell Rate',
        'Margin %',
        'Suggested Reorder',
        'Est. Purchase Cost',
      ],
      rows
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] sm:text-[22px] font-semibold text-[#161B1A] tracking-tight leading-tight">
            {isGu ? 'વેચાણ અને માંગ રિપોર્ટ' : 'Sales & Demand Reports'}
          </h1>
          <p className="text-xs text-[#4F5856] mt-0.5">
            {isGu
              ? 'સૌથી વધુ વેચાતી વસ્તુઓ, નફાનું માર્જિન (%) અને ખરીદીનું આયોજન.'
              : 'Track fastest-moving goods, unit margins, and smart reorder quantities.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPurchasePlan}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#D8DDDA] hover:border-[#1B3A3D] text-xs font-semibold text-[#161B1A] transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#1B3A3D]" />
            <span>{isGu ? 'CSV ડાઉનલોડ' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPlanner(!showPlanner)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              showPlanner
                ? 'bg-[#142326] hover:bg-[#1B3A3D] text-white'
                : 'bg-[#C2410C] hover:bg-[#9A3412] text-white'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>
              {showPlanner
                ? isGu
                  ? 'પ્લાનર બંધ કરો'
                  : 'Hide Planner'
                : isGu
                ? 'રિઓર્ડર અને માર્જિન પ્લાનર'
                : 'Reorder & Margins'}
            </span>
          </button>
        </div>
      </header>

      {/* Unified Summary Strip */}
      <section className="surface-card overflow-hidden grid grid-cols-2 lg:grid-cols-4">
        <div className="p-4 border-b border-r lg:border-b-0 border-[#ECEFED]">
          <div className="text-[11px] font-medium text-[#4F5856]">
            {isGu ? 'સરેરાશ માર્જિન' : 'Avg. Profit Margin'}
          </div>
          <div className="text-[22px] font-semibold text-[#15803D] tabular-nums mt-1 leading-none">
            {avgMarginPct}%
          </div>
          <div className="text-[11px] text-[#6C7573] mt-1 tabular-nums">
            {margins.length} {isGu ? 'વસ્તુઓ' : 'tracked SKUs'}
          </div>
        </div>
        <div className="p-4 border-b lg:border-b-0 lg:border-r border-[#ECEFED]">
          <div className="text-[11px] font-medium text-[#4F5856]">
            {isGu ? 'રિઓર્ડર જરૂરી' : 'Items to Reorder'}
          </div>
          <div className="text-[22px] font-semibold text-[#C2410C] tabular-nums mt-1 leading-none">
            {reorderList.length}
          </div>
          <div className="text-[11px] text-[#6C7573] mt-1">
            {isGu ? 'ઓછા સ્ટોકવાળી' : 'at or below min stock'}
          </div>
        </div>
        <div className="p-4 border-r border-[#ECEFED]">
          <div className="text-[11px] font-medium text-[#4F5856]">
            {isGu ? 'અંદાજિત ખરીદ ખર્ચ' : 'Est. Reorder Cost'}
          </div>
          <div className="text-[22px] font-semibold text-[#161B1A] tabular-nums mt-1 leading-none">
            {formatINR(totalReorderCost)}
          </div>
          <div className="text-[11px] text-[#6C7573] mt-1">
            {isGu ? 'ખરીદ ભાવ મુજબ' : 'at current buy rate'}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-[#4F5856]">
            {isGu ? 'કુલ પેમેન્ટ આવક' : 'Recorded Collections'}
          </div>
          <div className="text-[22px] font-semibold text-[#161B1A] tabular-nums mt-1 leading-none">
            {formatINR(totalPayAmt)}
          </div>
          <div className="text-[11px] text-[#6C7573] mt-1 tabular-nums">
            {paymentSplit.reduce((s, p) => s + Number(p.count || 0), 0)} {isGu ? 'બિલ' : 'bills'}
          </div>
        </div>
      </section>

      {/* Expandable Reorder & Margin Ledger Table */}
      {showPlanner && (
        <section className="surface-card overflow-hidden border-[#C2410C]/35">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[#161B1A]">
                {isGu ? 'સ્માર્ટ ખરીદી અને નફાનું માર્જિન' : 'Purchase Reorder & Profit Margins'}
              </h2>
              <p className="text-[11px] text-[#4F5856] mt-0.5">
                {isGu
                  ? 'કઈ વસ્તુમાં કેટલો નફો (%) મળે છે અને કયો સામાન કેટલો મંગાવવો'
                  : 'Compare buy vs sell rate, margin %, and recommended purchase order'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportPurchasePlan}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#142326] hover:bg-[#1B3A3D] text-white text-[11px] font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isGu ? 'ખરીદી લિસ્ટ (CSV)' : 'Purchase Plan (CSV)'}</span>
            </button>
          </div>

          {/* Mobile rows */}
          <div className="md:hidden divide-y divide-[#ECEFED]">
            {margins.slice(0, 15).map((m) => (
              <div key={m.id} className="px-4 py-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#161B1A] truncate">
                    {m.name_gu} <span className="font-normal text-[#6C7573]">({m.name_en})</span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] font-semibold text-[10px] tabular-nums shrink-0">
                    {m.margin_pct}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] tabular-nums text-[#4F5856]">
                  <span>
                    {formatINR(m.purchase_price)} →{' '}
                    <strong className="text-[#161B1A] font-semibold">{formatINR(m.selling_price)}</strong>
                  </span>
                  <span>
                    {isGu ? 'સ્ટોક:' : 'Stock:'} {formatStock(m.stock_qty, m.base_unit)}
                  </span>
                </div>
                <div className="text-[11px]">
                  {m.suggested_reorder > 0 ? (
                    <span className="text-[#C2410C] font-semibold tabular-nums">
                      Reorder +{formatStock(m.suggested_reorder, m.base_unit)} ({formatINR(m.reorder_cost)})
                    </span>
                  ) : (
                    <span className="text-[#15803D] font-medium">
                      {isGu ? 'સ્ટોક પૂરતો છે' : 'Stock sufficient'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop ledger table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F9FAFA] border-b border-[#E3E6E4] text-[11px] font-medium text-[#4F5856]">
                  <th className="py-2.5 px-5">{isGu ? 'વસ્તુ' : 'Item'}</th>
                  <th className="py-2.5 px-3 text-right">{isGu ? 'ખરીદ → વેચાણ' : 'Buy → Sell'}</th>
                  <th className="py-2.5 px-3 text-right">{isGu ? 'માર્જિન' : 'Margin %'}</th>
                  <th className="py-2.5 px-3 text-right">{isGu ? 'હાલનો સ્ટોક' : 'Current Stock'}</th>
                  <th className="py-2.5 px-5 text-right">{isGu ? 'ભલામણ ઓર્ડર' : 'Suggested Order'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFED]">
                {margins.slice(0, 15).map((m) => (
                  <tr key={m.id} className="hover:bg-[#F9FAFA] transition-colors">
                    <td className="py-2.5 px-5">
                      <div className="font-semibold text-[#161B1A]">{m.name_gu}</div>
                      <div className="text-[11px] text-[#6C7573]">{m.name_en}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#4F5856]">
                      {formatINR(m.purchase_price)} →{' '}
                      <strong className="font-semibold text-[#161B1A]">{formatINR(m.selling_price)}</strong>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="px-2 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] font-semibold tabular-nums">
                        {m.margin_pct}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#161B1A]">
                      {formatStock(m.stock_qty, m.base_unit)}
                    </td>
                    <td className="py-2.5 px-5 text-right tabular-nums">
                      {m.suggested_reorder > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-[#FFF3ED] text-[#9A3412] font-semibold">
                          +{formatStock(m.suggested_reorder, m.base_unit)} ({formatINR(m.reorder_cost)})
                        </span>
                      ) : (
                        <span className="text-[#15803D] font-medium">
                          {isGu ? 'પૂરતો છે' : 'Sufficient'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Row 1: Top Selling + High Demand */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <section className="lg:col-span-7 surface-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED]">
            <h2 className="text-[14px] font-semibold text-[#161B1A] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#15803D]" />
              <span>{isGu ? 'સૌથી વધુ વેચાતી વસ્તુઓ' : 'Top Selling Items'}</span>
            </h2>
          </div>
          <div className="p-4 sm:p-5 space-y-3.5">
            {topSelling.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#4F5856]">
                {isGu ? 'હજુ કોઈ વેચાણ નોંધાયું નથી.' : 'No sales recorded yet.'}
              </div>
            ) : (
              topSelling.map((item) => {
                const pct = Math.max(6, Math.round((Number(item.revenue || 0) / maxRev) * 100));
                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#161B1A] truncate">
                        {item.name_gu}{' '}
                        <span className="font-normal text-[#6C7573]">({item.name_en})</span>
                      </span>
                      <span className="font-semibold text-[#161B1A] tabular-nums shrink-0">
                        {formatINR(item.revenue)}{' '}
                        <span className="font-normal text-[#6C7573]">
                          · {formatStock(item.sold_qty, item.base_unit)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-[#F1F3F2] overflow-hidden">
                      <div className="h-full rounded bg-[#C2410C]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="lg:col-span-5 surface-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED]">
            <h2 className="text-[14px] font-semibold text-[#161B1A] flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#C2410C]" />
              <span>{isGu ? 'વધુ ડિમાન્ડવાળી વસ્તુઓ' : 'High Demand & Fast Moving'}</span>
            </h2>
          </div>
          <div className="divide-y divide-[#ECEFED]">
            {highDemand.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-[#4F5856]">
                {isGu ? 'ડેટા ઉપલબ્ધ નથી.' : 'No demand data yet.'}
              </div>
            ) : (
              highDemand.map((item) => {
                const low = Number(item.stock_qty) <= Number(item.min_stock_alert);
                return (
                  <div
                    key={item.id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#161B1A] truncate">
                        {item.name_gu} <span className="font-normal text-[#6C7573]">({item.name_en})</span>
                      </div>
                      <div className="text-[11px] text-[#4F5856] tabular-nums mt-0.5">
                        {item.order_hits} {isGu ? 'વખત વેચાઈ' : 'orders'} ·{' '}
                        {isGu ? 'બાકી:' : 'Left:'} {formatStock(item.stock_qty, item.base_unit)}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
                        low
                          ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                          : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                      }`}
                    >
                      {low ? (isGu ? 'મંગાવો' : 'Reorder') : isGu ? 'પૂરતો' : 'Healthy'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Row 2: Slow Moving + Payment Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <section className="lg:col-span-7 surface-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED]">
            <h2 className="text-[14px] font-semibold text-[#161B1A] flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-[#A16207]" />
              <span>{isGu ? 'ઓછી વેચાતી વસ્તુઓ' : 'Slow / Least Selling Items'}</span>
            </h2>
          </div>
          <div className="divide-y divide-[#ECEFED]">
            {leastSelling.map((item) => (
              <div
                key={item.id}
                className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[#161B1A]">{item.name_gu}</span>
                  <span className="text-[11px] text-[#6C7573] ml-2">{item.name_en}</span>
                </div>
                <div className="flex items-center gap-4 shrink-0 text-[11px] tabular-nums">
                  <span className="text-[#4F5856]">
                    {isGu ? 'વેચાણ:' : 'Sold:'} {formatStock(item.sold_qty, item.base_unit)}
                  </span>
                  <span className="font-semibold text-[#161B1A] min-w-[68px] text-right">
                    {formatStock(item.stock_qty, item.base_unit)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 surface-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED]">
            <h2 className="text-[14px] font-semibold text-[#161B1A]">
              {isGu ? 'પેમેન્ટ પ્રકાર મુજબ આવક' : 'Payment Methods Split'}
            </h2>
          </div>
          <div className="p-4 sm:p-5 space-y-3">
            {paymentSplit.length === 0 ? (
              <div className="py-5 text-center text-xs text-[#4F5856]">
                {isGu
                  ? 'હજુ કોઈ બિલ નથી. POS માં બિલ બનાવતા જ વિગત દેખાશે.'
                  : 'No bills recorded yet. Create a bill in POS to see payment split.'}
              </div>
            ) : (
              paymentSplit.map((p) => {
                const amt = Number(p.amount || 0);
                const pct = totalPayAmt > 0 ? Math.round((amt / totalPayAmt) * 100) : 0;
                return (
                  <div key={p.method} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#161B1A] capitalize">
                        {p.method}{' '}
                        <span className="text-[#6C7573] font-normal tabular-nums">
                          ({p.count} {isGu ? 'બિલ' : 'bills'})
                        </span>
                      </span>
                      <span className="font-semibold text-[#161B1A] tabular-nums">
                        {formatINR(amt)}{' '}
                        <span className="text-[11px] font-normal text-[#6C7573]">· {pct}%</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[#F1F3F2] overflow-hidden">
                      <div
                        className="h-full rounded bg-[#1B3A3D]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
