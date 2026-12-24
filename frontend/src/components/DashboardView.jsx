import React, { Suspense, lazy, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  PackagePlus,
  QrCode,
  Receipt,
  ScanBarcode,
  ShoppingBag,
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
import QuickStockInModal from './QuickStockInModal';

const BarcodeCameraScanner = lazy(() => import('./BarcodeCameraScanner'));

function formatOrderStatus(status, isGu) {
  switch (status) {
    case 'new':
      return {
        label: isGu ? 'નવો ઓર્ડર' : 'New',
        className: 'bg-[#FFF3ED] text-[#9A3412] border-[#F6CEBA]',
      };
    case 'accepted':
      return {
        label: isGu ? 'સ્વીકારેલ' : 'Accepted',
        className: 'bg-[#F1F3F2] text-[#1B3A3D] border-[#D8DDDA]',
      };
    case 'packing':
      return {
        label: isGu ? 'પેકિંગ' : 'Packing',
        className: 'bg-[#FEFCE8] text-[#854D0E] border-[#FEF08A]',
      };
    case 'ready':
      return {
        label: isGu ? 'તૈયાર' : 'Ready',
        className: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
      };
    case 'completed':
      return {
        label: isGu ? 'પૂર્ણ' : 'Completed',
        className: 'bg-[#F1F3F2] text-[#4F5856] border-[#E3E6E4]',
      };
    default:
      return {
        label: status || (isGu ? 'બાકી' : 'Pending'),
        className: 'bg-[#F1F3F2] text-[#4F5856] border-[#E3E6E4]',
      };
  }
}

export default function DashboardView({
  data,
  products = [],
  analytics = null,
  shop,
  onNavigate,
  onOpenExpenses,
  onOrderSynced,
  onSaleCompleted,
  onProductUpsert,
  onRefresh,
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
  const [quickStockProduct, setQuickStockProduct] = useState(null);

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

  const openQuickStock = (alertItem) => {
    const fullProduct = products.find((p) => p.id === alertItem.id);
    setQuickStockProduct(fullProduct || alertItem);
  };

  if (!data) {
    return (
      <div className="surface-card p-10 text-center space-y-3">
        <div className="w-10 h-10 mx-auto rounded-lg bg-[#C2410C] text-white flex items-center justify-center font-semibold text-base">
          D
        </div>
        <div className="text-sm font-semibold text-[#161B1A]">
          {isGu ? 'DukaanOS તૈયાર થઈ રહ્યું છે' : 'Preparing DukaanOS'}
        </div>
        <p className="text-xs text-[#4F5856] max-w-xs mx-auto">
          {isGu
            ? 'દુકાનનો હિસાબ, સ્ટોક અને ઉધાર ખાતા લોડ થઈ રહ્યા છે'
            : 'Loading shop ledger, live stock and udhar khata'}
        </p>
        <div className="w-36 h-1 mx-auto rounded-full bg-[#E3E6E4] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[#C2410C] dukan-loading-bar" />
        </div>
      </div>
    );
  }

  const todayDateLabel = new Intl.DateTimeFormat(isGu ? 'gu-IN' : 'en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date());

  const monthSales = Number(data.month_sales || 0);
  const monthCogs = Number(data.month_cogs || 0);
  const fixedExpense = Number(data.fixed_expense || 0);
  const dailyExpenses = Number(data.daily_expenses || 0);
  const totalOperatingExp = Number(data.total_expenses ?? fixedExpense + dailyExpenses);
  const netProfit = Number(data.net_profit || 0);
  const profitMarginPct = Number(data.profit_margin_pct || 0);
  const isProfitable = netProfit >= 0;

  // Stacked P&L proportion bar scaled against max(monthSales, totalOutflow)
  const totalOutflow = monthCogs + totalOperatingExp;
  const barBasis = Math.max(monthSales, totalOutflow, 1);
  const cogsPct = Math.round((monthCogs / barBasis) * 1000) / 10;
  const expPct = Math.round((totalOperatingExp / barBasis) * 1000) / 10;
  const profitPct = isProfitable ? Math.max(0, Math.round((netProfit / barBasis) * 1000) / 10) : 0;

  const outOfStockItems = data.stock_alerts?.out_of_stock || [];
  const lowStockItems = data.stock_alerts?.low_stock || [];
  const totalStockAlerts = Number(data.stock_alerts?.total_alerts || 0);
  const combinedAlerts = [...outOfStockItems, ...lowStockItems].slice(0, 6);
  const expiringBatches = Array.isArray(data.expiring_batches) ? data.expiring_batches : [];
  const recentOrders = Array.isArray(data.recent_orders) ? data.recent_orders : [];

  const paymentSplit = Array.isArray(analytics?.payment_split) ? analytics.payment_split : [];
  const totalPaymentAmt = paymentSplit.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Store Desk Header — Context anchored + single clear action hierarchy */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-medium text-[#4F5856]">
            <span>{todayDateLabel}</span>
            <span className="text-[#C9CECC]">·</span>
            <span className="truncate">{shop?.shop_name_gu || shop?.shop_name_en || 'DukaanOS'}</span>
          </div>
          <h1 className="text-[20px] sm:text-[22px] font-semibold text-[#161B1A] tracking-tight leading-tight mt-0.5">
            {t('dashTitle')}
          </h1>
          <p className="text-xs text-[#4F5856] mt-0.5">{t('dashSub')}</p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setQrError('');
              setQrInput('');
              setQrOpen(true);
              setQrActive(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('orderQrBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos-scan')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-[#F6CEBA] shrink-0" />
            <span className="truncate">{t('scanBillBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-white border border-[#D8DDDA] hover:border-[#1B3A3D] text-[#161B1A] text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#1B3A3D] shrink-0" />
            <span className="truncate">{t('newBillBtn')}</span>
          </button>
        </div>
      </header>

      {/* 2. Exception Strip — Expiring batches only when real action is required */}
      {expiringBatches.length > 0 && (
        <div className="bg-[#FEFCE8] border border-[#FEF08A] border-l-[3px] border-l-[#A16207] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#A16207] shrink-0 mt-0.5" />
            <div className="text-xs min-w-0">
              <div className="font-semibold text-[#854D0E]">
                {expiringBatches.length} batch{expiringBatches.length > 1 ? 'es' : ''}{' '}
                {isGu ? '30 દિવસમાં એક્સપાયર થાય છે' : 'expiring within 30 days'}
              </div>
              <div className="text-[11px] text-[#A16207] truncate mt-0.5 tabular-nums">
                {expiringBatches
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
            type="button"
            onClick={() => onNavigate('products')}
            className="px-3 py-1.5 rounded-md bg-white border border-[#FDE047] hover:bg-[#FEF3C7] text-[#854D0E] text-[11px] font-semibold shrink-0 transition-colors"
          >
            {isGu ? 'સ્ટોક જુઓ →' : 'Review Stock →'}
          </button>
        </div>
      )}

      {/* 3. Unified Ledger Readout Strip — Hairline-ruled 4-column desk summary (no floating card confetti) */}
      <section
        aria-label={isGu ? 'મુખ્ય હિસાબ સારાંશ' : 'Key shop metrics'}
        className="surface-card overflow-hidden grid grid-cols-2 lg:grid-cols-4"
      >
        {/* Metric 1: Today's Sales (Primary anchor) */}
        <button
          type="button"
          onClick={() => onNavigate('analytics')}
          className="text-left p-4 sm:p-5 border-b border-r lg:border-b-0 border-[#ECEFED] hover:bg-[#F9FAFA] transition-colors flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#4F5856]">{t('todaySales')}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#9AA3A0] group-hover:text-[#161B1A] transition-colors shrink-0" />
          </div>
          <div className="text-[22px] sm:text-[28px] font-semibold text-[#161B1A] tabular-nums tracking-tight leading-none">
            {formatINR(data.today_sales)}
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4F5856] tabular-nums">
            <span>
              {data.month_bills_count} {isGu ? 'બિલ આ મહિને' : 'bills this month'}
            </span>
          </div>
        </button>

        {/* Metric 2: Monthly Net Profit */}
        <button
          type="button"
          onClick={() => onNavigate('analytics')}
          className="text-left p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-[#ECEFED] hover:bg-[#F9FAFA] transition-colors flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#4F5856]">
              {isProfitable
                ? isGu
                  ? 'માસિક ચોખ્ખો નફો'
                  : 'Monthly Net Profit'
                : isGu
                ? 'માસિક નુકસાન'
                : 'Monthly Net Loss'}
            </span>
            <span
              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
                isProfitable ? 'bg-[#F0FDF4] text-[#15803D]' : 'bg-[#FEF2F2] text-[#B91C1C]'
              }`}
            >
              {isProfitable ? `${profitMarginPct}%` : 'Loss'}
            </span>
          </div>
          <div
            className={`text-[22px] sm:text-[28px] font-semibold tabular-nums tracking-tight leading-none ${
              isProfitable ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {isProfitable ? '' : '−'}
            {formatINR(Math.abs(netProfit))}
          </div>
          <div className="text-[11px] text-[#4F5856] tabular-nums truncate">
            {isGu ? 'વેચાણ' : 'Sales'}: {formatINR(monthSales)}
          </div>
        </button>

        {/* Metric 3: Pending Udhar */}
        <button
          type="button"
          onClick={() => onNavigate('udhar')}
          className="text-left p-4 sm:p-5 border-r border-[#ECEFED] hover:bg-[#F9FAFA] transition-colors flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#4F5856]">{t('totalUdhar')}</span>
            <Wallet className="w-3.5 h-3.5 text-[#A16207] shrink-0" />
          </div>
          <div className="text-[22px] sm:text-[28px] font-semibold text-[#A16207] tabular-nums tracking-tight leading-none">
            {formatINR(data.udhar?.total_pending || 0)}
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4F5856]">
            <span className="tabular-nums">
              {data.udhar?.pending_customers || 0} {isGu ? 'ગ્રાહક બાકી' : 'customers due'}
            </span>
            <span className="hidden sm:inline font-medium text-[#C2410C] group-hover:underline">
              {isGu ? 'ખોલો' : 'Open'}
            </span>
          </div>
        </button>

        {/* Metric 4: Stock Alerts */}
        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="text-left p-4 sm:p-5 hover:bg-[#F9FAFA] transition-colors flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#4F5856]">{t('stockAlerts')}</span>
            <AlertTriangle
              className={`w-3.5 h-3.5 shrink-0 ${
                totalStockAlerts > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
              }`}
            />
          </div>
          <div
            className={`text-[22px] sm:text-[28px] font-semibold tabular-nums tracking-tight leading-none ${
              totalStockAlerts > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {totalStockAlerts}
          </div>
          <div className="text-[11px] text-[#4F5856] tabular-nums">
            {isGu ? 'ખલાસ' : 'Out'}:{' '}
            <strong className="font-semibold text-[#B91C1C]">{outOfStockItems.length}</strong> ·{' '}
            {isGu ? 'ઓછો' : 'Low'}:{' '}
            <strong className="font-semibold text-[#A16207]">{lowStockItems.length}</strong>
          </div>
        </button>
      </section>

      {/* 4. Asymmetric Operations Workspace — 7/5 Swiss Ledger Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* LEFT COLUMN (7/12): Action Queues — Orders + Stock Reconciliation */}
        <div className="lg:col-span-7 space-y-4 sm:space-y-5">
          {/* Panel A: Incoming Home Orders Ledger */}
          <section className="surface-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] font-semibold text-[#161B1A]">{t('homeOrders')}</h2>
                  {data.pending_orders_count > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF3ED] text-[#9A3412] tabular-nums">
                      {data.pending_orders_count} {isGu ? 'બાકી' : 'pending'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#4F5856] mt-0.5">
                  {isGu
                    ? 'ગ્રાહકના ફોટો અને ઓર્ડર નંબર સાથે વજન-પેક કરીને બિલ બનાવો'
                    : 'Review customer orders, pack items, and complete billing'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] inline-flex items-center gap-1 shrink-0 transition-colors"
              >
                <span>{isGu ? 'બધા' : 'View all'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentOrders.length === 0 ? (
              <div className="px-5 py-9 text-center space-y-1.5">
                <ClipboardList className="w-5 h-5 text-[#9AA3A0] mx-auto" />
                <div className="text-xs font-semibold text-[#161B1A]">
                  {isGu ? 'હજુ કોઈ ઓર્ડર નથી' : 'No home orders yet'}
                </div>
                <p className="text-[11px] text-[#4F5856] max-w-xs mx-auto">
                  {isGu
                    ? 'ગ્રાહકનો Order QR સ્કેન કરો અથવા Customer Store માંથી ટેસ્ટ ઓર્ડર મૂકો.'
                    : 'Scan a customer Order QR above or place a test order from the Customer Store.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#ECEFED]">
                {recentOrders.map((ord) => {
                  const st = formatOrderStatus(ord.status, isGu);
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="w-full text-left px-4 sm:px-5 py-3 hover:bg-[#F9FAFA] transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={ord.customer_photo}
                          alt={ord.customer_name}
                          className="w-10 h-10 rounded-full object-cover border border-[#E3E6E4] shrink-0 bg-[#F1F3F2]"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-[#161B1A] truncate">
                              {ord.customer_name}
                            </span>
                            <span className="text-[11px] font-mono text-[#6C7573]">
                              {ord.order_number}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#4F5856] truncate mt-0.5">
                            {ord.items_count} {isGu ? 'વસ્તુ' : 'items'}
                            {ord.pickup_note ? ` · ${ord.pickup_note}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-3">
                        <div>
                          <div className="text-xs font-semibold text-[#161B1A] tabular-nums">
                            {formatINR(ord.total_amount)}
                          </div>
                          <span
                            className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${st.className}`}
                          >
                            {st.label}
                          </span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#C9CECC] hidden sm:block" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Panel B: Stock Attention & Direct Restock Ledger */}
          <section className="surface-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold text-[#161B1A]">
                  {isGu ? 'સ્ટોક ધ્યાન અને રિસ્ટોક' : 'Stock Reconciliation Queue'}
                </h2>
                <p className="text-[11px] text-[#4F5856] mt-0.5">
                  {isGu
                    ? 'ખલાસ અથવા ઓછા સ્ટોકવાળી વસ્તુમાં સીધો માલ ઉમેરો'
                    : 'Items at or below alert level — restock directly from here'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="text-xs font-semibold text-[#1B3A3D] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>{isGu ? 'ઇન્વેન્ટરી' : 'Inventory'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {combinedAlerts.length === 0 ? (
              <div className="px-5 py-7 flex items-center justify-center gap-2 text-xs text-[#15803D] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {isGu
                    ? 'બધી વસ્તુઓનો સ્ટોક પૂરતો છે.'
                    : 'All items are above minimum alert levels.'}
                </span>
              </div>
            ) : (
              <div className="divide-y divide-[#ECEFED]">
                {combinedAlerts.map((item) => {
                  const isOut = Number(item.stock_qty) <= 0;
                  return (
                    <div
                      key={item.id}
                      className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#F9FAFA] transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[#161B1A] truncate">
                            {item.name_gu}
                          </span>
                          <span className="text-[11px] text-[#6C7573] truncate">{item.name_en}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] tabular-nums">
                          <span
                            className={`font-semibold ${
                              isOut ? 'text-[#B91C1C]' : 'text-[#A16207]'
                            }`}
                          >
                            {isOut
                              ? isGu
                                ? 'ખલાસ (0)'
                                : 'Out of Stock'
                              : isGu
                              ? 'ઓછો સ્ટોક'
                              : 'Low Stock'}
                          </span>
                          <span className="text-[#C9CECC]">·</span>
                          <span className="text-[#4F5856]">
                            {isGu ? 'હાલ:' : 'On hand:'}{' '}
                            <strong className="font-semibold text-[#161B1A]">
                              {formatStock(item.stock_qty, item.base_unit)}
                            </strong>
                          </span>
                          <span className="hidden sm:inline text-[#6C7573]">
                            ({isGu ? 'ન્યૂનતમ:' : 'Min:'}{' '}
                            {formatStock(item.min_stock_alert, item.base_unit)})
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openQuickStock(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-[#D8DDDA] hover:border-[#C2410C] hover:text-[#C2410C] text-[#161B1A] text-[11px] font-semibold shrink-0 transition-colors"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        <span>{isGu ? 'ઉમેરો' : 'Add Stock'}</span>
                      </button>
                    </div>
                  );
                })}
                {totalStockAlerts > combinedAlerts.length && (
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="w-full px-5 py-2.5 text-center text-[11px] font-semibold text-[#4F5856] hover:text-[#161B1A] hover:bg-[#F9FAFA] transition-colors"
                  >
                    {isGu
                      ? `+ બીજી ${totalStockAlerts - combinedAlerts.length} વસ્તુઓ ઇન્વેન્ટરીમાં જુઓ`
                      : `+ View ${totalStockAlerts - combinedAlerts.length} more items in Inventory`}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (5/12): Financial Ledger, Payment Mix & Customer Summary */}
        <div className="lg:col-span-5 space-y-4 sm:space-y-5">
          {/* Panel C: Monthly P&L Ledger (stacked proportion bar — zero donut cramping) */}
          <section className="surface-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-[#161B1A]">{t('monthlyPnl')}</h2>
                <p className="text-[11px] text-[#4F5856] mt-0.5">
                  {isGu ? 'માસિક વેચાણ, ખરીદ પડતર અને ખર્ચ' : 'Sales breakdown vs cost & expenses'}
                </p>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded tabular-nums shrink-0 ${
                  isProfitable ? 'bg-[#F0FDF4] text-[#15803D]' : 'bg-[#FEF2F2] text-[#B91C1C]'
                }`}
              >
                {isProfitable ? `${profitMarginPct}%` : 'Loss'}
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Stacked Horizontal Proportion Bar */}
              <div className="space-y-2">
                <div className="h-3 w-full rounded-md bg-[#F1F3F2] overflow-hidden flex">
                  {cogsPct > 0 && (
                    <div
                      className="h-full bg-[#1B3A3D]"
                      style={{ width: `${Math.min(100, cogsPct)}%` }}
                      title={`Goods Cost: ${formatINR(monthCogs)}`}
                    />
                  )}
                  {expPct > 0 && (
                    <div
                      className="h-full bg-[#D97706]"
                      style={{ width: `${Math.min(100, expPct)}%` }}
                      title={`Expenses: ${formatINR(totalOperatingExp)}`}
                    />
                  )}
                  {profitPct > 0 && (
                    <div
                      className="h-full bg-[#15803D]"
                      style={{ width: `${Math.min(100, profitPct)}%` }}
                      title={`Net Profit: ${formatINR(netProfit)}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#4F5856]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-sm bg-[#1B3A3D]" />
                    {isGu ? 'માલ પડતર' : 'COGS'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-sm bg-[#D97706]" />
                    {isGu ? 'ખર્ચ' : 'Expenses'}
                  </span>
                  {isProfitable && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-sm bg-[#15803D]" />
                      {isGu ? 'ચોખ્ખો નફો' : 'Net Profit'}
                    </span>
                  )}
                </div>
              </div>

              {/* Quiet hairline accounting rows */}
              <div className="divide-y divide-[#ECEFED] border-t border-[#ECEFED] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#4F5856]">{isGu ? 'કુલ માસિક વેચાણ' : 'Total Month Sales'}</span>
                  <span className="font-semibold text-[#161B1A] tabular-nums">
                    {formatINR(monthSales)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#4F5856]">{isGu ? 'વેચાયેલ માલ પડતર (COGS)' : 'Goods Cost (COGS)'}</span>
                  <span className="font-medium text-[#161B1A] tabular-nums">
                    −{formatINR(monthCogs)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#4F5856]">
                    {isGu ? 'ભાડું અને રોજનો ખર્ચ' : 'Rent + Daily Expenses'}
                  </span>
                  <span className="font-medium text-[#161B1A] tabular-nums">
                    −{formatINR(totalOperatingExp)}
                  </span>
                </div>
                <div className="pt-3 flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#161B1A]">
                    {isProfitable
                      ? isGu
                        ? 'ચોખ્ખો નફો'
                        : 'Net Profit'
                      : isGu
                      ? 'ચોખ્ખું નુકસાન'
                      : 'Net Loss'}
                  </span>
                  <span
                    className={`text-sm font-semibold tabular-nums ${
                      isProfitable ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {isProfitable ? '' : '−'}
                    {formatINR(Math.abs(netProfit))}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenExpenses}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F6F7F6] hover:bg-[#ECEFED] border border-[#E3E6E4] text-xs font-semibold text-[#161B1A] transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Receipt className="w-3.5 h-3.5 text-[#C2410C]" />
                  <span>{t('dailyExpBtn')}</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#4F5856]" />
              </button>
            </div>
          </section>

          {/* Panel D: Payment Mix (real data from analytics.payment_split) */}
          {paymentSplit.length > 0 && (
            <section className="surface-card overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEFED] flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#161B1A] flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#1B3A3D]" />
                  <span>{isGu ? 'પેમેન્ટ પ્રકાર' : 'Payment Mix'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-[11px] font-semibold text-[#1B3A3D] hover:underline"
                >
                  {isGu ? 'રિપોર્ટ' : 'Reports'}
                </button>
              </div>
              <div className="p-4 sm:p-5 space-y-3">
                {paymentSplit.map((pm) => {
                  const amt = Number(pm.amount || 0);
                  const pct = totalPaymentAmt > 0 ? Math.round((amt / totalPaymentAmt) * 100) : 0;
                  return (
                    <div key={pm.method} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#161B1A] capitalize">
                          {pm.method}{' '}
                          <span className="text-[#6C7573] font-normal tabular-nums">
                            ({pm.count})
                          </span>
                        </span>
                        <span className="font-semibold text-[#161B1A] tabular-nums">
                          {formatINR(amt)}{' '}
                          <span className="text-[11px] font-normal text-[#6C7573]">· {pct}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F1F3F2] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1B3A3D]"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Panel E: Compact Customer Register Summary */}
          <section className="surface-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-[#ECEFED] flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-[#161B1A] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1B3A3D]" />
                <span>{t('customers')}</span>
              </h2>
              <span className="text-xs font-semibold text-[#161B1A] tabular-nums">
                {data.customers?.total || 0} {isGu ? 'કુલ' : 'total'}
              </span>
            </div>
            <div className="grid grid-cols-3 divide-x divide-[#ECEFED] text-center">
              <div className="py-3 px-2">
                <div className="text-base font-semibold text-[#161B1A] tabular-nums">
                  {data.customers?.old || 0}
                </div>
                <div className="text-[11px] text-[#4F5856]">{isGu ? 'જૂના' : 'Old'}</div>
              </div>
              <div className="py-3 px-2">
                <div className="text-base font-semibold text-[#15803D] tabular-nums">
                  {data.customers?.regular || 0}
                </div>
                <div className="text-[11px] text-[#4F5856]">{isGu ? 'રેગ્યુલર' : 'Regular'}</div>
              </div>
              <div className="py-3 px-2">
                <div className="text-base font-semibold text-[#C2410C] tabular-nums">
                  {data.customers?.new || 0}
                </div>
                <div className="text-[11px] text-[#4F5856]">{isGu ? 'નવા' : 'New'}</div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Dashboard Order QR Scanner Modal (creates real order ONLY when scanned!) */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-[#E3E6E4] shadow-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E6E4] bg-[#F9FAFA] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#C2410C]" />
                <h3 className="text-sm font-semibold text-[#161B1A]">
                  {isGu ? 'ગ્રાહક ઓર્ડર QR સ્કેન કરો' : 'Scan Customer Order QR'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQrActive(false);
                  setQrOpen(false);
                }}
              >
                <X className="w-4 h-4 text-[#4F5856]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-[11px] text-[#4F5856]">
                {isGu
                  ? 'ગ્રાહકના ફોનમાં દેખાતો QR સ્કેન કરો. સ્કેન કર્યા પછી જ ઓર્ડર તમારા ખાતામાં આવશે.'
                  : "Scan the QR code from the customer's phone. The order is added to your system only after scanning."}
              </p>
              <Suspense fallback={<div className="py-8 text-center text-[#4F5856]">Loading scanner...</div>}>
                <BarcodeCameraScanner
                  active={qrActive}
                  compact={true}
                  onActiveChange={setQrActive}
                  onScan={handleOrderQr}
                />
              </Suspense>
              {qrError && (
                <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
                  {qrError}
                </div>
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
                  className="flex-1 rounded-lg border border-[#E3E6E4] px-3 py-2 font-mono font-semibold"
                />
                <button
                  type="submit"
                  disabled={qrBusy || !qrInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white font-semibold disabled:opacity-50 transition-colors"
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

      {/* Direct Stock-In from Dashboard Reconciliation Queue */}
      <QuickStockInModal
        product={quickStockProduct}
        onClose={() => setQuickStockProduct(null)}
        onSaved={async (updated) => {
          if (updated && onProductUpsert) onProductUpsert(updated);
          if (onRefresh) await onRefresh();
        }}
      />
    </div>
  );
}
