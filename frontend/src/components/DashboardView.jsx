import React, { Suspense, lazy, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  PackagePlus,
  QrCode,
  Receipt,
  ScanBarcode,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { translateErrorMessage } from '../utils/friendlyError';
import { confirmAndCreateOrderFromQr, resolveOrCreateOrderFromQr } from '../utils/orderQr';
import { formatINR, formatStock } from '../utils/units';
import OrderTallyModal from './OrderTallyModal';
import QrCustomerConfirmModal from './QrCustomerConfirmModal';

const BarcodeCameraScanner = lazy(() => import('./BarcodeCameraScanner'));

export default function DashboardView({
  data,
  products = [],
  shop,
  onNavigate,
  onOpenExpenses,
  onOrderSynced,
  onSaleCompleted,
}) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const [qrOpen, setQrOpen] = useState(false);
  const [qrActive, setQrActive] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrError, setQrError] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [tallyOrder, setTallyOrder] = useState(null);
  const [pendingQrConfirm, setPendingQrConfirm] = useState(null);

  const handleOrderQr = async (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || qrBusy) return;
    setQrError('');
    setQrBusy(true);
    try {
      const res = await resolveOrCreateOrderFromQr(api, clean);
      if (!res) {
        setQrError(
          isGu
            ? 'આ માન્ય ગ્રાહક ઓર્ડર QR નથી. ગ્રાહકને તેમનો ઓર્ડર QR બતાવવા કહો.'
            : 'Not a valid Customer Order QR. Ask the customer to show their Order QR.'
        );
        return;
      }
      if (res.needsConfirm) {
        setQrActive(false);
        setQrOpen(false);
        setQrInput('');
        setPendingQrConfirm(res);
        return;
      }
      const ord = res.order;
      setQrActive(false);
      setQrOpen(false);
      setQrInput('');
      setTallyOrder(ord);
      onOrderSynced?.(ord);
    } catch (err) {
      setQrError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setQrBusy(false);
    }
  };

  const handleConfirmQrCustomer = async () => {
    if (!pendingQrConfirm || qrBusy) return;
    setQrBusy(true);
    try {
      const ord = await confirmAndCreateOrderFromQr(
        api,
        pendingQrConfirm.parsed,
        pendingQrConfirm.existingCustomer
      );
      setPendingQrConfirm(null);
      setTallyOrder(ord);
      onOrderSynced?.(ord);
    } catch (err) {
      setQrError(translateErrorMessage(err?.message, err?.status, lang));
      setPendingQrConfirm(null);
    } finally {
      setQrBusy(false);
    }
  };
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
            {t('dashTitle')}
          </h1>
          <p className="text-xs text-[#5B6B73] mt-0.5">
            {t('dashSub')}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setQrError('');
              setQrInput('');
              setQrOpen(true);
              setQrActive(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white text-[11px] sm:text-xs font-semibold transition"
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>{t('orderQrBtn')}</span>
          </button>
          <button
            onClick={() => onNavigate('pos-scan')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#1E3940] hover:bg-[#162C31] text-white text-[11px] sm:text-xs font-semibold transition"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-[#FDBA74] shrink-0" />
            <span>{t('scanBillBtn')}</span>
          </button>
          <button
            onClick={() => onNavigate('pos')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#315762] text-[#0F1F24] text-[11px] sm:text-xs font-semibold transition"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#315762] shrink-0" />
            <span>{t('newBillBtn')}</span>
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

      {/* Top KPI Grid: 2×2 compact on Phone, 4-col row on Laptop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Today's Sales */}
        <div className="surface-card p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] sm:text-xs font-semibold text-[#5B6B73] truncate">{t('todaySales')}</span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#F0FDF4] text-[#15803D] flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0F1F24] tabular-nums mt-1.5 sm:mt-2 truncate">
            {formatINR(data.today_sales)}
          </div>
          <div className="mt-1.5 sm:mt-2 flex items-center justify-between text-[10px] sm:text-[11px]">
            <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] font-semibold">
              {data.month_bills_count} bills
            </span>
            <button onClick={() => onNavigate('analytics')} className="hidden sm:inline text-[#315762] font-semibold hover:underline">
              Reports →
            </button>
          </div>
        </div>

        {/* Card 2: Customers Breakdown */}
        <div className="surface-card p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] sm:text-xs font-semibold text-[#5B6B73] truncate">{t('customers')}</span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#F4F6F8] text-[#315762] flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0F1F24] tabular-nums mt-1.5 sm:mt-2">
            {data.customers.total}
          </div>
          <div className="mt-1.5 sm:mt-2 flex items-center gap-1 flex-wrap text-[10px] sm:text-[11px]">
            <span className="px-1.5 py-0.5 rounded bg-[#F4F6F8] text-[#315762] font-semibold">
              Old: {data.customers.old}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] font-semibold">
              Reg: {data.customers.regular}
            </span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-[#FFF8F4] text-[#E9631A] font-semibold">
              New: {data.customers.new}
            </span>
          </div>
        </div>

        {/* Card 3: Clickable Total Udhar Card */}
        <button
          onClick={() => onNavigate('udhar')}
          className="text-left surface-card hover:border-[#E9631A] p-3.5 sm:p-4 transition group"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] sm:text-xs font-semibold text-[#5B6B73] truncate">{t('totalUdhar')}</span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#FFFBEB] text-[#B45309] flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#B45309] tabular-nums mt-1.5 sm:mt-2 truncate">
            {formatINR(data.udhar.total_pending)}
          </div>
          <div className="mt-1.5 sm:mt-2 flex items-center justify-between text-[10px] sm:text-[11px]">
            <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] font-semibold">
              {data.udhar.pending_customers} due
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 font-semibold text-[#E9631A] group-hover:translate-x-0.5 transition">
              Open <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </button>

        {/* Card 4: Stock Alerts */}
        <button
          onClick={() => onNavigate('products')}
          className="text-left surface-card hover:border-[#315762] p-3.5 sm:p-4 transition group"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] sm:text-xs font-semibold text-[#5B6B73] truncate">{t('stockAlerts')}</span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#B91C1C] tabular-nums mt-1.5 sm:mt-2">
            {data.stock_alerts.total_alerts}
          </div>
          <div className="mt-1.5 sm:mt-2 flex items-center justify-between text-[10px] sm:text-[11px]">
            <span className="text-[#5B6B73]">
              Out: <strong className="text-[#B91C1C]">{data.stock_alerts.out_of_stock.length}</strong> · Low:{' '}
              <strong className="text-[#B45309]">{data.stock_alerts.low_stock.length}</strong>
            </span>
            <span className="hidden sm:inline font-semibold text-[#315762] group-hover:underline">Manage →</span>
          </div>
        </button>
      </div>

      {/* Middle Bento Grid: Circular Profit & Loss Ring + Home Orders with Photos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Round Profit & Loss Ring */}
        <div className="lg:col-span-5 surface-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#0F1F24]">{t('monthlyPnl')}</h2>
              <p className="text-[11px] text-[#5B6B73]">માસિક નફો અને ખર્ચ</p>
            </div>
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                netProfit >= 0 ? 'bg-[#ECFDF5] text-[#15803D]' : 'bg-[#FEF2F2] text-[#DC2626]'
              }`}
            >
              {netProfit >= 0 ? `Profit ${data.profit_margin_pct}%` : 'Loss'}
            </span>
          </div>

          <div className="my-4 flex flex-col sm:flex-row items-center gap-4 sm:gap-6 justify-center">
            <div className="relative w-36 h-36 sm:w-40 sm:h-40 shrink-0 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 132 132">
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
              <span>{t('dailyExpBtn')}</span>
            </span>
            <span>Open →</span>
          </button>
        </div>

        {/* Right: Incoming Home Orders with Customer Photos */}
        <div className="lg:col-span-7 surface-card p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#1B3138]">{t('homeOrders')}</h2>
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

      {/* Dashboard Order QR Scanner Modal (creates real order ONLY when scanned!) */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-[#E4E8EC] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#E9631A]" />
                <h3 className="text-sm font-bold text-[#0F1F24]">Scan Customer Order QR</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQrActive(false);
                  setQrOpen(false);
                }}
              >
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-[11px] text-[#5B6B73]">
                Scan the QR code from the customer's phone. The order is added to your system only after scanning.
              </p>
              <Suspense fallback={<div className="py-8 text-center text-[#5B6B73]">Loading scanner...</div>}>
                <BarcodeCameraScanner
                  active={qrActive}
                  compact={true}
                  onActiveChange={setQrActive}
                  onScan={handleOrderQr}
                />
              </Suspense>
              {qrError && (
                <div className="p-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{qrError}</div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleOrderQr(qrInput);
                }}
                className="flex gap-2"
              >
                <input
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Or enter Order No (e.g. ORD-501)"
                  className="flex-1 rounded-lg border border-[#E4E8EC] px-3 py-2 font-mono font-semibold"
                />
                <button
                  type="submit"
                  disabled={qrBusy || !qrInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#1E3940] text-white font-semibold disabled:opacity-50"
                >
                  {qrBusy ? 'Loading...' : 'Open'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* One-by-One Tally, Pack & Batch MRP Billing Modal */}
      <OrderTallyModal
        order={tallyOrder}
        products={products}
        shop={shop}
        onClose={() => setTallyOrder(null)}
        onOrderSynced={onOrderSynced}
        onSaleCompleted={(sale) => {
          setTallyOrder(null);
          onSaleCompleted?.(sale);
        }}
      />

      <QrCustomerConfirmModal
        pending={pendingQrConfirm}
        busy={qrBusy}
        onConfirm={handleConfirmQrCustomer}
        onCancel={() => setPendingQrConfirm(null)}
      />
    </div>
  );
}
