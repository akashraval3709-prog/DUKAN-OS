import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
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

const STATUS_BADGE = {
  new: 'bg-[#FDF0E8] text-[#E9631A] border-[#E9631A]/30',
  accepted: 'bg-[#315762]/10 text-[#315762] border-[#315762]/20',
  packing: 'bg-[#FFFBEB] text-[#D97706] border-[#D97706]/30',
  ready: 'bg-[#ECFDF5] text-[#15803D] border-[#15803D]/30',
  completed: 'bg-[#EFEFEF] text-[#647880] border-[#E2E6E8]',
  cancelled: 'bg-[#FEF2F2] text-[#DC2626] border-[#DC2626]/25',
};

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
  const storefrontUrl = typeof window !== 'undefined' ? `${window.location.origin}/shop` : 'https://dukan-os.pages.dev/shop';

  useEffect(() => {
    if (!shareOpen) return;
    QRCode.toDataURL(storefrontUrl, { width: 260, margin: 2, color: { dark: '#0F1F24', light: '#FFFFFF' } })
      .then(setStoreQrUrl)
      .catch(() => {});
  }, [shareOpen, storefrontUrl]);

  const lookupOrderFromQr = async (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || qrBusy) return;
    setQrError('');
    setQrBusy(true);
    try {
      const res = await resolveOrCreateOrderFromQr(api, clean);
      if (!res) {
        setQrError(
          isGu
            ? 'આ માન્ય ગ્રાહક ઓર્ડર QR નથી.'
            : 'Not a valid Customer Order QR.'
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

  // Per-order Promise queue so rapid 0ms optimistic clicks never race on the backend
  const orderQueueRef = useRef({});

  const handleStatusChange = (ord, nextStatus) => {
    setError('');
    const prevOrder = { ...ord };
    const optimisticOrder = {
      ...ord,
      status: nextStatus,
      stock_deducted: nextStatus === 'packing' || nextStatus === 'ready' ? true : nextStatus === 'cancelled' ? false : ord.stock_deducted,
    };

    // Instant 0ms UI update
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
      // Wait for any in-flight status transition on this order first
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#1B3138]">
            {t('ordersTitle')}
          </h1>
          <p className="text-xs text-[#647880]">
            {t('ordersSub')}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setQrError('');
              setQrInput('');
              setQrScanOpen(true);
              setQrCamActive(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white text-[11px] sm:text-xs font-semibold transition"
          >
            <ScanBarcode className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>{t('scanQr')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#315762] text-[#0F1F24] text-[11px] sm:text-xs font-semibold transition"
          >
            <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#315762] shrink-0" />
            <span>{t('storeQr')}</span>
          </button>
          <button
            onClick={onOpenCustomerDemo}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#1E3940] hover:bg-[#162C31] text-white text-[11px] sm:text-xs font-semibold transition"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#FDBA74] shrink-0" />
            <span>{t('preview')}</span>
          </button>
        </div>
      </div>

      {error && !completingOrder && (
        <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] text-xs font-semibold px-4 py-2.5 rounded-xl">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {orders.length === 0 ? (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E2E6E8] p-8 text-center text-xs text-[#647880]">
            No home orders yet. Click <strong>"Place Test Customer Order"</strong> above to place a live customer order!
          </div>
        ) : null}
        {orders.map((ord) => (
          <div key={ord.id} className="bg-white rounded-2xl border border-[#E2E6E8] p-4 shadow-2xs space-y-3">
            {/* Customer Photo + Identity Header */}
            <div className="flex items-start justify-between gap-2.5 sm:gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <img
                  src={ord.customer_photo}
                  alt={ord.customer_name}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover ring-2 ring-[#E9631A]/40 bg-[#EFEFEF] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-extrabold text-[#1B3138] truncate">{ord.customer_name}</span>
                    <span className="text-[11px] font-mono text-[#647880] shrink-0">{ord.order_number}</span>
                  </div>
                  <div className="text-xs text-[#647880] flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3 shrink-0" /> {ord.customer_phone}
                  </div>
                  {ord.pickup_note && (
                    <div className="text-[11px] text-[#315762] font-medium mt-1 bg-[#EFEFEF] inline-block px-2 py-0.5 rounded-md max-w-full truncate">
                      📝 {ord.pickup_note}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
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

              <div className="flex flex-wrap items-center gap-2">
                {!['completed', 'cancelled'].includes(ord.status) && (
                  <button
                    type="button"
                    onClick={() => setTallyOrder(ord)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3940] hover:bg-[#162C31] text-white text-xs font-semibold transition"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#FDBA74]" /> {t('tallyAndBill')}
                  </button>
                )}

                {ord.status === 'new' && (
                  <>
                    <button
                      onClick={() => handleStatusChange(ord, 'cancelled')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] text-xs font-bold active:scale-95 transition"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                    <button
                      onClick={() => handleStatusChange(ord, 'packing')}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white text-xs font-bold active:scale-95 transition"
                    >
                      <Package className="w-3.5 h-3.5" /> Accept & Pack
                    </button>
                  </>
                )}

                {(ord.status === 'accepted' || ord.status === 'packing') && (
                  <button
                    onClick={() => handleStatusChange(ord, 'ready')}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold active:scale-95 transition"
                  >
                    <Check className="w-3.5 h-3.5" /> Mark Ready for Pickup
                  </button>
                )}

                {ord.status === 'ready' && (
                  <button
                    onClick={() => {
                      setError('');
                      setCompletingOrder(ord);
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#315762] hover:bg-[#24424B] text-white text-xs font-bold active:scale-95 transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Collect Payment & Complete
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-[#E4E8EC] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 text-[#E9631A]" />
                <h3 className="text-sm font-bold text-[#0F1F24]">Scan Customer Pickup QR</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQrCamActive(false);
                  setQrScanOpen(false);
                }}
              >
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <Suspense fallback={<div className="py-8 text-center text-[#5B6B73]">Loading scanner...</div>}>
                <BarcodeCameraScanner
                  active={qrCamActive}
                  compact={true}
                  onActiveChange={setQrCamActive}
                  onScan={lookupOrderFromQr}
                />
              </Suspense>
              {qrError && (
                <div className="p-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{qrError}</div>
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
                  className="flex-1 rounded-lg border border-[#E4E8EC] px-3 py-2 font-mono font-semibold"
                />
                <button
                  type="submit"
                  disabled={qrBusy || !qrInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#1E3940] text-white font-semibold disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-sm w-full border border-[#E4E8EC] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E8EC] bg-[#FAFBFC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#315762]" />
                <h3 className="text-sm font-bold text-[#0F1F24]">Customer Order Link &amp; QR</h3>
              </div>
              <button type="button" onClick={() => setShareOpen(false)}>
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-center text-xs">
              <p className="text-[#5B6B73]">
                Customers scan this QR or open the link below to select products &amp; generate their Pickup QR.
              </p>
              <div className="inline-block p-3 bg-white border border-[#DCE2E7] rounded-xl shadow-xs">
                {storeQrUrl ? (
                  <img src={storeQrUrl} alt="Storefront QR" className="w-44 h-44" />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-[#5B6B73]">Generating...</div>
                )}
              </div>
              <div className="p-2 rounded-lg bg-[#F4F6F8] border border-[#E4E8EC] font-mono text-[11px] font-semibold text-[#0F1F24] break-all">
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
                  className="py-2 rounded-lg bg-[#1E3940] text-white font-semibold inline-flex items-center justify-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> {linkCopied ? 'Copied!' : 'Copy Link'}
                </button>
                <a
                  href={storefrontUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 rounded-lg bg-[#E9631A] text-white font-semibold inline-flex items-center justify-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Store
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
