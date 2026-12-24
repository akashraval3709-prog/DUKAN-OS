import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Package,
  Phone,
  QrCode,
  ScanBarcode,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { translateErrorMessage } from '../utils/friendlyError';
import { confirmAndCreateOrderFromQr, resolveOrCreateOrderFromQr } from '../utils/orderQr';
import { formatINR } from '../utils/units';
import OrderTallyModal from './OrderTallyModal';
import PaymentModal from './PaymentModal';
import QrCustomerConfirmModal from './QrCustomerConfirmModal';

const BarcodeCameraScanner = lazy(() => import('./BarcodeCameraScanner'));

function getOrderStatusMeta(status, isGu) {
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
    case 'cancelled':
      return {
        label: isGu ? 'રદ' : 'Cancelled',
        className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
      };
    default:
      return {
        label: status || 'Pending',
        className: 'bg-[#F1F3F2] text-[#4F5856] border-[#E3E6E4]',
      };
  }
}

export default function OrdersView({
  orders,
  products = [],
  shop,
  onOptimisticOrderUpdate,
  onOrderSynced,
  onOrderCompletedWithSale,
  onOpenCustomerDemo,
  onOpenOrderBill,
}) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // active | all | completed
  const [completingOrder, setCompletingOrder] = useState(null);
  const [tallyOrder, setTallyOrder] = useState(null);
  const [completingBusy, setCompletingBusy] = useState(false);

  // Scan Customer Pickup QR modal
  const [qrScanOpen, setQrScanOpen] = useState(false);
  const [qrCamActive, setQrCamActive] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrError, setQrError] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [pendingQrConfirm, setPendingQrConfirm] = useState(null);

  // Share Customer Storefront URL & Counter QR modal
  const [shareOpen, setShareOpen] = useState(false);
  const [storeQrUrl, setStoreQrUrl] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const storefrontUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/shop` : 'https://dukan-os.pages.dev/shop';

  useEffect(() => {
    if (!shareOpen) return;
    QRCode.toDataURL(storefrontUrl, { width: 260, margin: 2, color: { dark: '#161B1A', light: '#FFFFFF' } })
      .then(setStoreQrUrl)
      .catch(() => {});
  }, [shareOpen, storefrontUrl]);

  const counts = useMemo(() => {
    const active = orders.filter((o) => ['new', 'accepted', 'packing', 'ready'].includes(o.status)).length;
    const completed = orders.filter((o) => o.status === 'completed').length;
    const ready = orders.filter((o) => o.status === 'ready').length;
    return { active, completed, ready, all: orders.length };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    if (statusFilter === 'active') {
      return orders.filter((o) => ['new', 'accepted', 'packing', 'ready'].includes(o.status));
    }
    if (statusFilter === 'completed') {
      return orders.filter((o) => ['completed', 'cancelled'].includes(o.status));
    }
    return orders;
  }, [orders, statusFilter]);

  const lookupOrderFromQr = async (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || qrBusy) return;
    setQrError('');
    setQrBusy(true);
    try {
      const res = await resolveOrCreateOrderFromQr(api, clean);
      if (!res) {
        setQrError(
          isGu ? 'આ માન્ય ગ્રાહક ઓર્ડર QR નથી.' : 'Not a valid Customer Order QR.'
        );
        return;
      }
      if (res.needsConfirm) {
        setQrCamActive(false);
        setQrScanOpen(false);
        setQrInput('');
        setPendingQrConfirm(res);
        return;
      }
      const ord = res.order;
      setQrCamActive(false);
      setQrScanOpen(false);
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
      setError(translateErrorMessage(err?.message, err?.status, lang));
      setPendingQrConfirm(null);
    } finally {
      setQrBusy(false);
    }
  };

  const orderQueueRef = useRef({});

  const handleStatusChange = (ord, nextStatus) => {
    setError('');
    const prevOrder = { ...ord };
    const optimisticOrder = {
      ...ord,
      status: nextStatus,
      stock_deducted:
        nextStatus === 'packing' || nextStatus === 'ready'
          ? true
          : nextStatus === 'cancelled'
          ? false
          : ord.stock_deducted,
    };

    onOptimisticOrderUpdate?.(optimisticOrder);

    const prevPromise = orderQueueRef.current[ord.id] || Promise.resolve();
    const nextPromise = prevPromise
      .catch(() => {})
      .then(async () => {
        const updated = await api.updateOrderStatus(ord.id, nextStatus);
        onOrderSynced?.(updated);
      })
      .catch((err) => {
        setError(translateErrorMessage(err?.message, err?.status, lang));
        onOptimisticOrderUpdate?.(prevOrder);
      });

    orderQueueRef.current[ord.id] = nextPromise;
  };

  const handleCompletePayment = async ({ payment_method, payment_details }) => {
    if (!completingOrder) return;
    setError('');
    setCompletingBusy(true);
    try {
      await (orderQueueRef.current[completingOrder.id] || Promise.resolve()).catch(() => {});
      const res = await api.completeOrder(completingOrder.id, {
        payment_method,
        payment_details,
      });
      setCompletingOrder(null);
      if (res.order) onOrderSynced?.(res.order);
      if (res.sale) onOrderCompletedWithSale?.(res.sale);
    } catch (err) {
      setError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setCompletingBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] sm:text-[22px] font-semibold text-[#161B1A] tracking-tight leading-tight">
            {t('ordersTitle')}
          </h1>
          <p className="text-xs text-[#4F5856] mt-0.5">{t('ordersSub')}</p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setQrError('');
              setQrInput('');
              setQrScanOpen(true);
              setQrCamActive(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
            <span>{t('scanQr')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-white border border-[#D8DDDA] hover:border-[#1B3A3D] text-[#161B1A] text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <QrCode className="w-3.5 h-3.5 text-[#1B3A3D] shrink-0" />
            <span>{t('storeQr')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenCustomerDemo}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#F6CEBA] shrink-0" />
            <span>{t('preview')}</span>
          </button>
        </div>
      </header>

      {/* Summary Strip + Queue Filter */}
      <section className="surface-card overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-[#ECEFED]">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#4F5856]">
              {isGu ? 'ચાલુ ઓર્ડર' : 'Active Queue'}
            </div>
            <div className="text-xl sm:text-[24px] font-semibold text-[#C2410C] tabular-nums leading-tight mt-0.5">
              {counts.active}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#4F5856]">
              {isGu ? 'પિકઅપ માટે તૈયાર' : 'Ready for Pickup'}
            </div>
            <div className="text-xl sm:text-[24px] font-semibold text-[#15803D] tabular-nums leading-tight mt-0.5">
              {counts.ready}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#4F5856]">
              {isGu ? 'પૂર્ણ થયેલ' : 'Completed'}
            </div>
            <div className="text-xl sm:text-[24px] font-semibold text-[#161B1A] tabular-nums leading-tight mt-0.5">
              {counts.completed}
            </div>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#F9FAFA] border-t border-[#ECEFED] flex items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F3F2] border border-[#E3E6E4] text-xs font-medium">
            {[
              { id: 'active', label: isGu ? 'ચાલુ' : 'Active', count: counts.active },
              { id: 'completed', label: isGu ? 'પૂર્ણ / રદ' : 'Closed', count: orders.length - counts.active },
              { id: 'all', label: isGu ? 'બધા' : 'All', count: counts.all },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 rounded-md transition-colors tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-white text-[#161B1A] font-semibold shadow-2xs'
                    : 'text-[#4F5856] hover:text-[#161B1A]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && !completingOrder && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium px-4 py-2.5 rounded-lg">
          {error}
        </div>
      )}

      {/* Orders Grid */}
      {visibleOrders.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-1.5">
          <ClipboardList className="w-5 h-5 text-[#9AA3A0] mx-auto" />
          <div className="text-xs font-semibold text-[#161B1A]">
            {statusFilter === 'active'
              ? isGu
                ? 'હાલ કોઈ ચાલુ ઓર્ડર નથી'
                : 'No active orders in queue'
              : isGu
              ? 'કોઈ ઓર્ડર મળ્યા નથી'
              : 'No orders found'}
          </div>
          <p className="text-[11px] text-[#4F5856]">
            {isGu
              ? 'ગ્રાહકનો Pickup QR સ્કેન કરો અથવા All ટૅબ જુઓ.'
              : 'Scan a customer Pickup QR above or switch to All orders.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleOrders.map((ord) => {
            const st = getOrderStatusMeta(ord.status, isGu);
            return (
              <article key={ord.id} className="surface-card overflow-hidden flex flex-col">
                {/* Identity Header */}
                <div className="px-4 py-3.5 border-b border-[#ECEFED] flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <img
                      src={ord.customer_photo}
                      alt={ord.customer_name}
                      className="w-11 h-11 rounded-full object-cover border border-[#E3E6E4] bg-[#F1F3F2] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[#161B1A] truncate">
                          {ord.customer_name}
                        </span>
                        <span className="text-[11px] font-mono text-[#6C7573] shrink-0">
                          {ord.order_number}
                        </span>
                      </div>
                      <div className="text-xs text-[#4F5856] flex items-center gap-1 mt-0.5 tabular-nums">
                        <Phone className="w-3 h-3 shrink-0" /> {ord.customer_phone}
                      </div>
                      {ord.pickup_note && (
                        <div className="text-[11px] text-[#4F5856] mt-1 truncate">
                          {isGu ? 'નોંધ:' : 'Note:'} {ord.pickup_note}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded border ${st.className}`}>
                      {st.label}
                    </span>
                    <div className="text-base font-semibold text-[#161B1A] tabular-nums mt-1">
                      {formatINR(ord.total_amount)}
                    </div>
                  </div>
                </div>

                {/* Hairline Itemized List */}
                <div className="divide-y divide-[#ECEFED] px-4 text-xs flex-1">
                  {(ord.items || []).map((it, idx) => (
                    <div key={idx} className="py-2 flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">
                        <strong className="font-medium text-[#161B1A]">{it.name_gu}</strong>{' '}
                        <span className="text-[#6C7573] text-[11px]">({it.name_en})</span>
                      </span>
                      <span className="font-semibold text-[#161B1A] tabular-nums shrink-0 text-[11px]">
                        {it.qty_input} {String(it.unit_input).toUpperCase()} · {formatINR(it.line_total)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Action Footer */}
                <div className="px-4 py-3 bg-[#F9FAFA] border-t border-[#ECEFED] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#4F5856] inline-flex items-center gap-1.5">
                    {ord.stock_deducted ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
                        <span className="text-[#15803D]">
                          {isGu ? 'સ્ટોક કપાયો છે' : 'Stock deducted'}
                        </span>
                      </>
                    ) : (
                      <span>{isGu ? 'સ્ટોક હજુ કપાયો નથી' : 'Stock pending'}</span>
                    )}
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!['completed', 'cancelled'].includes(ord.status) && (
                      <button
                        type="button"
                        onClick={() => setTallyOrder(ord)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#142326] hover:bg-[#1B3A3D] text-white text-[11px] font-semibold transition-colors"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-[#F6CEBA]" /> {t('tallyAndBill')}
                      </button>
                    )}

                    {ord.status === 'new' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord, 'cancelled')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] text-[11px] font-semibold transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" /> {isGu ? 'રદ' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord, 'packing')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white text-[11px] font-semibold transition-colors"
                        >
                          <Package className="w-3.5 h-3.5" /> {isGu ? 'સ્વીકારો અને પેક કરો' : 'Accept & Pack'}
                        </button>
                      </>
                    )}

                    {(ord.status === 'accepted' || ord.status === 'packing') && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(ord, 'ready')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" /> {isGu ? 'તૈયાર માર્ક કરો' : 'Mark Ready'}
                      </button>
                    )}

                    {ord.status === 'ready' && (
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setCompletingOrder(ord);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white text-[11px] font-semibold transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> {isGu ? 'પેમેન્ટ લો અને પૂર્ણ કરો' : 'Collect Payment'}
                      </button>
                    )}

                    {(ord.status === 'ready' || ord.status === 'completed') && onOpenOrderBill && (
                      <button
                        type="button"
                        onClick={() => onOpenOrderBill(ord)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-[#D8DDDA] hover:border-[#C2410C] text-[#161B1A] text-[11px] font-semibold transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-[#C2410C]" /> {isGu ? 'બિલ' : 'Bill'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* One-by-One Tally, Pack & Batch MRP Billing Modal */}
      <OrderTallyModal
        order={tallyOrder}
        products={products}
        shop={shop}
        onClose={() => setTallyOrder(null)}
        onOrderSynced={onOrderSynced}
        onSaleCompleted={onOrderCompletedWithSale}
      />

      {/* Scan Customer Pickup QR Modal */}
      {qrScanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-[#E3E6E4] shadow-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E6E4] bg-[#F9FAFA] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 text-[#C2410C]" />
                <h3 className="text-sm font-semibold text-[#161B1A]">
                  {isGu ? 'ગ્રાહક Pickup QR સ્કેન કરો' : 'Scan Customer Pickup QR'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQrCamActive(false);
                  setQrScanOpen(false);
                }}
              >
                <X className="w-4 h-4 text-[#4F5856]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <Suspense fallback={<div className="py-8 text-center text-[#4F5856]">Loading scanner...</div>}>
                <BarcodeCameraScanner
                  active={qrCamActive}
                  compact={true}
                  onActiveChange={setQrCamActive}
                  onScan={lookupOrderFromQr}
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
                  lookupOrderFromQr(qrInput);
                }}
                className="flex gap-2"
              >
                <input
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Or type Order No (e.g. ORD-501)"
                  className="flex-1 rounded-lg border border-[#E3E6E4] px-3 py-2 font-mono font-semibold"
                />
                <button
                  type="submit"
                  disabled={qrBusy || !qrInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white font-semibold disabled:opacity-50 transition-colors"
                >
                  {qrBusy ? 'Finding...' : 'Open'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Share Customer Storefront Link & Counter QR Poster Modal */}
      {shareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-xl max-w-sm w-full border border-[#E3E6E4] shadow-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E6E4] bg-[#F9FAFA] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#1B3A3D]" />
                <h3 className="text-sm font-semibold text-[#161B1A]">
                  {isGu ? 'ગ્રાહક ઓર્ડર લિંક અને QR' : 'Customer Order Link & QR'}
                </h3>
              </div>
              <button type="button" onClick={() => setShareOpen(false)}>
                <X className="w-4 h-4 text-[#4F5856]" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-center text-xs">
              <p className="text-[#4F5856]">
                {isGu
                  ? 'ગ્રાહકો આ QR સ્કેન કરીને સીધા વસ્તુઓ પસંદ કરી પોતાનો Pickup QR બનાવી શકશે.'
                  : 'Customers scan this QR or open the link below to select products and generate their Pickup QR.'}
              </p>
              <div className="inline-block p-3 bg-white border border-[#D8DDDA] rounded-lg">
                {storeQrUrl ? (
                  <img src={storeQrUrl} alt="Storefront QR" className="w-44 h-44" />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-[#4F5856]">Generating...</div>
                )}
              </div>
              <div className="p-2 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] font-mono text-[11px] font-semibold text-[#161B1A] break-all">
                {storefrontUrl}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(storefrontUrl);
                    setLinkCopied(true);
                    setTimeout(() => setLinkCopied(false), 1800);
                  }}
                  className="py-2 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" /> {linkCopied ? (isGu ? 'કોપી થઈ' : 'Copied') : isGu ? 'લિંક કોપી' : 'Copy Link'}
                </button>
                <a
                  href={storefrontUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> {isGu ? 'સ્ટોર ખોલો' : 'Open Store'}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal when completing a Home Order */}
      <PaymentModal
        isOpen={Boolean(completingOrder)}
        title={completingOrder ? `Complete ${completingOrder.order_number} · Select Payment` : ''}
        totalAmount={completingOrder ? Number(completingOrder.total_amount) : 0}
        customerSummary={completingOrder ? `${completingOrder.customer_name} (${completingOrder.customer_phone})` : ''}
        shop={shop}
        allowQuickCustomer={false}
        hasSelectedCustomer={true}
        submitting={completingBusy}
        error={error}
        onClearError={() => setError('')}
        onClose={() => setCompletingOrder(null)}
        onConfirm={handleCompletePayment}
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
