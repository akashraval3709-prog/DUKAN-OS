import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Banknote, CheckCircle2, CreditCard, QrCode, Wallet, X } from 'lucide-react';
import { useLang } from '../i18n/LanguageContext';
import { translateErrorMessage } from '../utils/friendlyError';
import { formatINR } from '../utils/units';

const NOTES = [500, 200, 100, 50, 20, 10];

export default function PaymentModal({
  isOpen,
  title,
  totalAmount,
  shop,
  customerSummary,
  allowQuickCustomer = false,
  newCustName = '',
  newCustPhone = '',
  onNewCustNameChange,
  onNewCustPhoneChange,
  hasSelectedCustomer = false,
  submitting = false,
  error = '',
  onClearError,
  onClose,
  onConfirm,
}) {
  const { lang } = useLang();
  const isGu = lang === 'gu';
  const [payMethod, setPayMethod] = useState('cash');
  const [noteCounts, setNoteCounts] = useState({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 });
  const [cardLast4, setCardLast4] = useState('4821');
  const [upiRef, setUpiRef] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [localError, setLocalError] = useState('');

  const upiId = shop?.upi_id || 'patelkirana@okaxis';
  const shopName = shop?.shop_name_en || 'DukaanOS Store';

  const upiUri = useMemo(() => {
    const amt = Number(totalAmount || 0).toFixed(2);
    return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(shopName)}&am=${amt}&cu=INR&tn=${encodeURIComponent(
      'DukaanOS Grocery Bill'
    )}`;
  }, [upiId, shopName, totalAmount]);

  useEffect(() => {
    if (!isOpen || payMethod !== 'upi') return;
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 1,
      color: { dark: '#161B1A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, payMethod, upiUri]);

  const cashReceived = useMemo(() => {
    return Object.entries(noteCounts).reduce((sum, [val, cnt]) => sum + Number(val) * Number(cnt), 0);
  }, [noteCounts]);

  if (!isOpen) return null;

  const changeToReturn = Math.round((cashReceived - totalAmount) * 100) / 100;
  const activeError = localError || (error ? translateErrorMessage(error, 0, lang) : '');

  const adjustNote = (val, delta) => {
    setLocalError('');
    setNoteCounts((prev) => ({
      ...prev,
      [val]: Math.max(0, (prev[val] || 0) + delta),
    }));
  };

  const handleConfirm = () => {
    setLocalError('');
    if (onClearError) onClearError();

    if (payMethod === 'cash' && cashReceived > 0 && cashReceived < totalAmount) {
      setLocalError(
        isGu
          ? `આપેલા રોકડ (${formatINR(cashReceived)}) બિલની રકમ (${formatINR(totalAmount)}) કરતા ઓછા છે.`
          : `Cash received (${formatINR(cashReceived)}) is less than bill total (${formatINR(totalAmount)}).`
      );
      return;
    }
    if (payMethod === 'udhar' && !hasSelectedCustomer && (!newCustPhone.trim() || !newCustName.trim())) {
      setLocalError(
        isGu
          ? 'ઉધાર બિલ માટે ગ્રાહકનું નામ અને મોબાઇલ નંબર જરૂરી છે.'
          : 'Customer name and mobile number are required for Udhar bills.'
      );
      return;
    }

    let paymentDetails = {};
    if (payMethod === 'cash') {
      const effectiveCash = cashReceived > 0 ? cashReceived : totalAmount;
      paymentDetails = {
        notes: noteCounts,
        cash_received: effectiveCash,
        change_returned: Math.max(0, Math.round((effectiveCash - totalAmount) * 100) / 100),
      };
    } else if (payMethod === 'upi') {
      paymentDetails = {
        upi_id: upiId,
        upi_ref: upiRef.trim() || `UPI${Date.now().toString().slice(-6)}`,
        verified: true,
      };
    } else if (payMethod === 'card') {
      paymentDetails = { card_last4: cardLast4 || '0000', pos_status: 'approved' };
    } else if (payMethod === 'udhar') {
      paymentDetails = { khata_added: true };
    }

    onConfirm({ payment_method: payMethod, payment_details: paymentDetails });
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60  p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#1B3A3D] text-white px-5 py-3.5 flex items-center justify-between">
          <div>
            <div className="text-xs text-white/75">{title || 'Select Payment Mode'}</div>
            <div className="text-base font-semibold tabular-nums">
              Total: {formatINR(totalAmount)}
              {customerSummary ? <span className="text-xs font-normal text-white/80"> · {customerSummary}</span> : null}
            </div>
          </div>
          <button onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* 4 Payment Tabs */}
          <div className="grid grid-cols-4 gap-2">
            {[
              { id: 'cash', label: 'Cash', icon: Banknote },
              { id: 'upi', label: 'Online QR', icon: QrCode },
              { id: 'card', label: 'Card', icon: CreditCard },
              { id: 'udhar', label: 'Udhar', icon: Wallet },
            ].map((m) => {
              const Icon = m.icon;
              const active = payMethod === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    setPayMethod(m.id);
                    setLocalError('');
                    if (onClearError) onClearError();
                  }}
                  className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                    active
                      ? 'bg-[#C2410C] border-[#C2410C] text-white shadow-sm'
                      : 'bg-[#F1F3F2]/60 border-[#E3E6E4] text-[#1B3A3D] hover:border-[#1B3A3D]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {activeError && (
            <div className="bg-[#FEF2F2] border border-[#B91C1C]/30 text-[#B91C1C] text-xs font-semibold px-3 py-2 rounded-xl">
              {activeError}
            </div>
          )}

          {/* Tab 1: Interactive Cash Note Counter */}
          {payMethod === 'cash' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#161B1A]">
                  Customer કઈ નોટ આપે છે? (Tap notes to auto-calculate return)
                </span>
                <button
                  onClick={() => setNoteCounts({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 })}
                  className="text-[11px] font-semibold text-[#C2410C] underline"
                >
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {NOTES.map((val) => {
                  const cnt = noteCounts[val] || 0;
                  return (
                    <div
                      key={val}
                      className={`rounded-xl border-2 p-2.5 transition ${
                        cnt > 0 ? 'border-[#C2410C] bg-[#FFF3ED]/60' : 'border-[#E3E6E4] bg-[#F1F3F2]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#1B3A3D]">₹{val}</span>
                        <span className="text-xs font-bold text-[#C2410C]">× {cnt}</span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-2">
                        <button
                          onClick={() => adjustNote(val, -1)}
                          className="flex-1 py-1 rounded-lg bg-white border border-[#E3E6E4] text-xs font-bold hover:bg-[#F1F3F2]"
                        >
                          -
                        </button>
                        <button
                          onClick={() => adjustNote(val, 1)}
                          className="flex-1 py-1 rounded-lg bg-[#1B3A3D] text-white text-xs font-bold hover:bg-[#1B3A3D]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-[#1B3A3D] text-white rounded-xl p-3.5 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[10px] text-white/70">Bill Total</div>
                  <div className="text-sm font-bold tabular-nums">{formatINR(totalAmount)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-white/70">Cash Given</div>
                  <div className="text-sm font-bold tabular-nums text-[#F6CEBA]">
                    {cashReceived > 0 ? formatINR(cashReceived) : 'Exact'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/70">Return Change</div>
                  <div
                    className={`text-sm font-semibold tabular-nums ${
                      cashReceived === 0 || changeToReturn >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {cashReceived === 0
                      ? '₹0'
                      : changeToReturn >= 0
                      ? formatINR(changeToReturn)
                      : `Short ${formatINR(Math.abs(changeToReturn))}`}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Real Scannable Dynamic UPI QR */}
          {payMethod === 'upi' && (
            <div className="bg-[#F1F3F2]/60 rounded-xl p-4 text-center space-y-3 border border-[#E3E6E4]">
              <div className="text-xs font-bold text-[#161B1A]">
                Scan in GPay / PhonePe / Paytm to Pay <span className="text-[#C2410C]">{formatINR(totalAmount)}</span>
              </div>
              <div className="w-44 h-44 mx-auto bg-white p-2.5 rounded-xl border border-[#E3E6E4] shadow-xs flex items-center justify-center">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Live UPI QR" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-xs text-[#4F5856]">Generating QR...</span>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="text-[11px] font-mono text-[#1B3A3D] bg-white px-3 py-1 rounded-full border border-[#E3E6E4]">
                  UPI: {upiId}
                </span>
                <a
                  href={upiUri}
                  className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#15803D] text-white hover:bg-[#166534]"
                >
                  Open UPI App
                </a>
              </div>
              <div className="text-left">
                <label className="text-[11px] font-semibold text-[#4F5856] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" /> UTR / UPI Ref No. (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 432198765432"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                  className="mt-1 w-full text-xs font-mono rounded-lg border border-[#E3E6E4] bg-white px-3 py-2"
                />
              </div>
            </div>
          )}

          {/* Tab 3: Card POS */}
          {payMethod === 'card' && (
            <div className="bg-[#F1F3F2]/60 rounded-xl p-4 space-y-3 border border-[#E3E6E4]">
              <div className="text-xs font-bold text-[#161B1A]">Card Machine (POS) Payment</div>
              <p className="text-[11px] text-[#4F5856]">
                Swipe/Tap card on shop POS machine for <strong>{formatINR(totalAmount)}</strong> and confirm below.
              </p>
              <div>
                <label className="text-[11px] font-semibold text-[#4F5856]">Card Last 4 Digits (Optional)</label>
                <input
                  type="text"
                  maxLength={4}
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value)}
                  className="mt-1 w-full text-xs font-mono rounded-lg border border-[#E3E6E4] bg-white px-3 py-2"
                />
              </div>
            </div>
          )}

          {/* Tab 4: Udhar */}
          {payMethod === 'udhar' && (
            <div className="bg-[#FEFCE8] rounded-xl p-4 space-y-2.5 border border-[#A16207]/30">
              <div className="text-xs font-bold text-[#92400E]">Udhar Khata Entry + Soft Reminder</div>
              <p className="text-[11px] text-[#92400E]">
                Customer ના ખાતામાં <strong>{formatINR(totalAmount)}</strong> ઉધાર લખાશે અને એક નમ્ર WhatsApp reminder message તૈયાર થઈ જશે.
              </p>
              {allowQuickCustomer && !hasSelectedCustomer && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Customer Name *"
                    value={newCustName}
                    onChange={(e) => onNewCustNameChange?.(e.target.value)}
                    className="text-xs rounded-lg border border-[#A16207]/40 bg-white px-2.5 py-2"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile Number *"
                    value={newCustPhone}
                    onChange={(e) => onNewCustPhoneChange?.(e.target.value)}
                    className="text-xs rounded-lg border border-[#A16207]/40 bg-white px-2.5 py-2"
                  />
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleConfirm}
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-bold shadow-sm transition disabled:opacity-60"
          >
            {submitting
              ? isGu
                ? 'બિલ સાચવી રહ્યા છીએ...'
                : 'Saving Bill...'
              : payMethod === 'udhar'
              ? isGu
                ? `${formatINR(totalAmount)} ઉધારમાં ઉમેરો અને બિલ બનાવો`
                : `Add ${formatINR(totalAmount)} to Udhar & Save`
              : isGu
              ? `${payMethod.toUpperCase()} કન્ફર્મ કરો અને બિલ બનાવો`
              : `Confirm ${payMethod.toUpperCase()} & Generate Bill`}
          </button>
        </div>
      </div>
    </div>
  );
}
