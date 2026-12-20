import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Download,
  PackagePlus,
  Receipt,
  ScanBarcode,
  ShoppingBag,
  Smartphone,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { formatINR, formatStock } from '../utils/units';

export default function DashboardView({ data, onNavigate, onOpenExpenses }) {
  if (!data) {
    return (
      <div className="bg-white rounded-2xl border border-[#E2E6E8] p-8 sm:p-12 text-center shadow-2xs space-y-3">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E9631A] text-white flex items-center justify-center font-extrabold text-xl shadow-md animate-pulse">
          D
        </div>
        <div className="text-sm font-extrabold text-[#1B3138]">DukaanOS તૈયાર થઈ રહ્યું છે...</div>
        <p className="text-xs text-[#647880] max-w-xs mx-auto">
          Loading shop dashboard, live stock & udhar khata. Please wait a moment.
        </p>
        <div className="w-40 h-1.5 mx-auto rounded-full bg-[#EFEFEF] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[#E9631A] animate-pulse" />
        </div>
      </div>
    );
  }

  const mSales = Math.max(data.month_sales || 0, 1);
  const netProfit = data.net_profit || 0;
  const totalOperatingExp = data.total_expenses ?? (data.fixed_expense || 0) + (data.daily_expenses || 0);
  const totalCost = (data.month_cogs || 0) + totalOperatingExp;
  const circumference = 2 * Math.PI * 52;
  const profitRatio = netProfit > 0 ? Math.min(netProfit / mSales, 1) : 0;
  const costRatio = Math.min(totalCost / mSales, 1);
  const profitArc = circumference * profitRatio;
  const costArc = circumference * costRatio;

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0F1F24] tracking-tight">
            Dashboard <span className="text-sm font-medium text-[#5B6B73]">· દુકાન હિસાબ</span>
          </h1>
          <p className="text-xs text-[#5B6B73] mt-0.5">
            Sales, profit &amp; loss, expenses, pending udhar, and inventory health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigate('pos-scan')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1E3940] hover:bg-[#162C31] text-white text-xs font-semibold transition"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-[#FDBA74]" />
            <span>Scan Bill</span>
          </button>
          <button
            onClick={() => onNavigate('pos')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white text-xs font-semibold transition"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>New Bill</span>
          </button>
        </div>
      </div>

      {/* Expiring Soon Batches Banner (only shown when batches expire within 30 days) */}
      {Array.isArray(data.expiring_batches) && data.expiring_batches.length > 0 && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            <div className="text-xs min-w-0">
              <div className="font-bold text-[#92400E]">
                {data.expiring_batches.length} batch{data.expiring_batches.length > 1 ? 'es' : ''} expiring within 30 days
              </div>
              <div className="text-[11px] text-[#B45309] truncate mt-0.5">
                {data.expiring_batches
                  .slice(0, 3)
                  .map(
                    (b) =>
                      `${b.name_en} (${b.batch_label}: ${b.stock_qty} ${b.base_unit}, ${
                        b.is_expired ? 'Expired ' : 'Exp '
                      }${b.expiry_date})`
                  )
                  .join(' · ')}
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('products')}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#FCD34D] text-[#92400E] text-[11px] font-semibold shrink-0 hover:bg-[#FEF3C7] transition"
          >
            Review Inventory →
          </button>
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Today's Sales */}
        <div className="bg-white rounded-2xl p-4 border border-[#E2E6E8] shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#647880]">Today's Sales (આજનું વેચાણ)</span>
            <span className="w-8 h-8 rounded-xl bg-[#ECFDF5] text-[#15803D] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-[#1B3138] tabular-nums mt-2">
            {formatINR(data.today_sales)}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] font-semibold">
              {data.month_bills_count} bills this month
            </span>
            <button onClick={() => onNavigate('analytics')} className="text-[#315762] font-semibold hover:underline">
              Reports →
            </button>
          </div>
        </div>

        {/* Card 2: Customers Breakdown */}
        <div className="bg-white rounded-2xl p-4 border border-[#E2E6E8] shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#647880]">Customers (ગ્રાહકો)</span>
            <span className="w-8 h-8 rounded-xl bg-[#EFEFEF] text-[#315762] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-[#1B3138] tabular-nums mt-2">{data.customers.total}</div>
          <div className="mt-2 flex items-center gap-1.5 flex-wrap text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-[#EFEFEF] text-[#315762] font-semibold">
              Old: {data.customers.old}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] font-semibold">
              Regular: {data.customers.regular}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#FDF0E8] text-[#E9631A] font-semibold">
              New: {data.customers.new}
            </span>
          </div>
        </div>

        {/* Card 3: Clickable Total Udhar Card */}
        <button
          onClick={() => onNavigate('udhar')}
          className="text-left bg-white hover:border-[#E9631A] rounded-2xl p-4 border border-[#E2E6E8] shadow-2xs transition group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#647880]">Total Udhar (બાકી ઉધાર)</span>
            <span className="w-8 h-8 rounded-xl bg-[#FFFBEB] text-[#D97706] flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-[#D97706] tabular-nums mt-2">
            {formatINR(data.udhar.total_pending)}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#D97706] font-semibold">
              {data.udhar.pending_customers} customers pending
            </span>
            <span className="inline-flex items-center gap-1 font-bold text-[#E9631A] group-hover:translate-x-0.5 transition">
              Open List <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </button>

        {/* Card 4: Stock Alerts */}
        <button
          onClick={() => onNavigate('products')}
          className="text-left bg-white hover:border-[#315762] rounded-2xl p-4 border border-[#E2E6E8] shadow-2xs transition group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#647880]">Stock Alerts (સ્ટોક એલર્ટ)</span>
            <span className="w-8 h-8 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-[#DC2626] tabular-nums mt-2">
            {data.stock_alerts.total_alerts} Items
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span className="text-[#647880]">
              Out: <strong className="text-[#DC2626]">{data.stock_alerts.out_of_stock.length}</strong> · Low:{' '}
              <strong className="text-[#D97706]">{data.stock_alerts.low_stock.length}</strong>
            </span>
            <span className="font-bold text-[#315762] group-hover:underline">Manage →</span>
          </div>
        </button>
      </div>

      {/* Middle Bento Grid: Circular Profit & Loss Ring + Home Orders with Photos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Round Profit & Loss Ring */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#E2E6E8] shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#1B3138]">Monthly Profit & Loss</h2>
              <p className="text-[11px] text-[#647880]">માસિક નફો અને ખર્ચ (Round View)</p>
            </div>
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                netProfit >= 0 ? 'bg-[#ECFDF5] text-[#15803D]' : 'bg-[#FEF2F2] text-[#DC2626]'
              }`}
            >
              {netProfit >= 0 ? `Profit ${data.profit_margin_pct}%` : 'Loss'}
            </span>
          </div>

          <div className="my-4 flex flex-col sm:flex-row items-center gap-6 justify-center">
            <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
              <svg className="w-40 h-40 -rotate-90" viewBox="0 0 132 132">
                <circle cx="66" cy="66" r="52" fill="none" stroke="#EFEFEF" strokeWidth="14" />
                <circle
                  cx="66"
                  cy="66"
                  r="52"
                  fill="none"
                  stroke="#315762"
                  strokeWidth="14"
                  strokeDasharray={`${costArc} ${circumference}`}
                  strokeLinecap="round"
                />
                {netProfit > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r="52"
                    fill="none"
                    stroke="#E9631A"
                    strokeWidth="14"
                    strokeDasharray={`${profitArc} ${circumference}`}
                    strokeDashoffset={-costArc}
                    strokeLinecap="round"
                  />
                )}
              </svg>
              <div className="absolute text-center px-2">
                <div className="text-[11px] text-[#647880] font-medium">
                  {netProfit >= 0 ? 'Net Profit' : 'Net Loss'}
                </div>
                <div
                  className={`text-lg font-extrabold tabular-nums ${
                    netProfit >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                  }`}
                >
                  {formatINR(Math.abs(netProfit))}
                </div>
              </div>
            </div>

            <div className="w-full space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFEFEF]/65">
                <span className="text-[#647880]">Total Month Sales</span>
                <span className="font-bold tabular-nums text-[#1B3138]">{formatINR(data.month_sales)}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFEFEF]/65">
                <span className="flex items-center gap-1.5 text-[#647880]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#315762]" /> Goods Cost (COGS)
                </span>
                <span className="font-bold tabular-nums text-[#1B3138]">{formatINR(data.month_cogs)}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFEFEF]/65">
                <span className="flex items-center gap-1.5 text-[#647880]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E9631A]" /> Rent + Daily Exp.
                </span>
                <span className="font-bold tabular-nums text-[#1B3138]">{formatINR(totalOperatingExp)}</span>
              </div>
            </div>
          </div>

          <button
            onClick={onOpenExpenses}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FDF0E8] border border-[#E9631A]/30 text-xs font-bold text-[#E9631A] hover:bg-[#fbe4d6] transition"
          >
            <span className="flex items-center gap-2">
              <Receipt className="w-4 h-4" />
              <span>Daily Expenses & Export CA Report</span>
            </span>
            <span>Open →</span>
          </button>
        </div>

        {/* Right: Incoming Home Orders with Customer Photos */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-[#E2E6E8] shadow-2xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#1B3138]">Home Orders (ઘરેથી આવેલા ઓર્ડર)</h2>
              <p className="text-[11px] text-[#647880]">
                Customer photo સાથે order જુઓ અને વજન-પેક કરીને તૈયાર રાખો
              </p>
            </div>
            <button
              onClick={() => onNavigate('orders')}
              className="text-xs font-bold text-[#E9631A] hover:underline inline-flex items-center gap-1"
            >
              All Orders ({data.pending_orders_count} pending) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {data.recent_orders.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#647880] bg-[#EFEFEF]/50 rounded-xl">
                No home orders yet. Open "Customer App" to place a live test order!
              </div>
            ) : (
              data.recent_orders.map((ord) => (
                <div
                  key={ord.id}
                  onClick={() => onNavigate('orders')}
                  className="cursor-pointer p-3 rounded-xl bg-[#EFEFEF]/55 hover:bg-[#EFEFEF] border border-[#E2E6E8] flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={ord.customer_photo}
                      alt={ord.customer_name}
                      className="w-11 h-11 rounded-full object-cover ring-2 ring-[#E9631A]/60 shrink-0 bg-white"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#1B3138] truncate">{ord.customer_name}</span>
                        <span className="text-[10px] font-mono text-[#647880]">{ord.order_number}</span>
                      </div>
                      <div className="text-[11px] text-[#647880] truncate">
                        {ord.items_count} items · {ord.pickup_note}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-extrabold text-[#1B3138] tabular-nums">
                      {formatINR(ord.total_amount)}
                    </div>
                    <span
                      className={`inline-block mt-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        ord.status === 'new'
                          ? 'bg-[#FDF0E8] text-[#E9631A]'
                          : ord.status === 'ready'
                          ? 'bg-[#ECFDF5] text-[#15803D]'
                          : 'bg-[#315762]/10 text-[#315762]'
                      }`}
                    >
                      {ord.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {data.stock_alerts.total_alerts > 0 && (
            <div className="pt-2 border-t border-[#EFEFEF]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-[#1B3138] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Finishing / Out of Stock Items</span>
                </span>
                <button
                  onClick={() => onNavigate('products')}
                  className="text-[11px] font-semibold text-[#315762] hover:underline inline-flex items-center gap-1"
                >
                  <PackagePlus className="w-3.5 h-3.5" /> Add Stock
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {[...data.stock_alerts.out_of_stock, ...data.stock_alerts.low_stock].slice(0, 4).map((item) => (
                  <span
                    key={item.id}
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
                      item.stock_qty <= 0
                        ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20'
                        : 'bg-[#FFFBEB] text-[#D97706] border border-[#D97706]/20'
                    }`}
                  >
                    <span>{item.emoji}</span>
                    <span>{item.name_gu}</span>
                    <span className="opacity-80">({formatStock(item.stock_qty, item.base_unit)})</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
