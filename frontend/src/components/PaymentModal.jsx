import React, { useMemo, useState } from 'react';
import { Banknote, CreditCard, Lock, QrCode, Wallet, X } from 'lucide-react';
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
  onOpenPro,
}) {
  const [payMethod, setPayMethod] = useState('cash');
  const [noteCounts, setNoteCounts] = useState({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 });
  const [cardLast4, setCardLast4] = useState('4821');
  const [localError, setLocalError] = useState('');

  const cashReceived = useMemo(() => {
    return Object.entries(noteCounts).reduce((sum, [val, cnt]) => sum + Number(val) * Number(cnt), 0);
  }, [noteCounts]);

  if (!isOpen) return null;

  const changeToReturn = Math.round((cashReceived - totalAmount) * 100) / 100;
  const activeError = localError || error;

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
      setLocalError(`Cash received (${formatINR(cashReceived)}) is less than total (${formatINR(totalAmount)})`);
      return;
    }
    if (payMethod === 'udhar' && !hasSelectedCustomer && !newCustPhone.trim()) {
      setLocalError('Udhar માટે customer name અને mobile number જરૂરી છે.');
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
      paymentDetails = { upi_id: shop?.upi_id || 'patelkirana@okaxis', verified_demo: true };
    } else if (payMethod === 'card') {
      paymentDetails = { card_last4: cardLast4 || '0000', pos_status: 'approved' };
    } else if (payMethod === 'udhar') {
      paymentDetails = { khata_added: true };
    }

    onConfirm({ payment_method: payMethod, payment_details: paymentDetails });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E2E6E8] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
          <div>
            <div className="text-xs text-white/75">{title || 'Select Payment Mode'}</div>
            <div className="text-base font-extrabold tabular-nums">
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
                      ? 'bg-[#E9631A] border-[#E9631A] text-white shadow-sm'
                      : 'bg-[#EFEFEF]/60 border-[#E2E6E8] text-[#315762] hover:border-[#315762]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {activeError && (
            <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] text-xs font-semibold px-3 py-2 rounded-xl">
              {activeError}
            </div>
          )}

          {/* Tab 1: Interactive Cash Note Counter */}
          {payMethod === 'cash' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1B3138]">
                  Customer કઈ નોટ આપે છે? (Tap notes to auto-calculate return)
                </span>
                <button
                  onClick={() => setNoteCounts({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 })}
                  className="text-[11px] font-semibold text-[#E9631A] underline"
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
                        cnt > 0 ? 'border-[#E9631A] bg-[#FDF0E8]/60' : 'border-[#E2E6E8] bg-[#EFEFEF]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-extrabold text-[#315762]">₹{val}</span>
                        <span className="text-xs font-bold text-[#E9631A]">× {cnt}</span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-2">
                        <button
                          onClick={() => adjustNote(val, -1)}
                          className="flex-1 py-1 rounded-lg bg-white border border-[#E2E6E8] text-xs font-bold hover:bg-[#EFEFEF]"
                        >
                          -
                        </button>
                        <button
                          onClick={() => adjustNote(val, 1)}
                          className="flex-1 py-1 rounded-lg bg-[#315762] text-white text-xs font-bold hover:bg-[#24424B]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-[#315762] text-white rounded-xl p-3.5 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[10px] text-white/70">Bill Total</div>
                  <div className="text-sm font-bold tabular-nums">{formatINR(totalAmount)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-white/70">Cash Given</div>
                  <div className="text-sm font-bold tabular-nums text-[#FDBA74]">
                    {cashReceived > 0 ? formatINR(cashReceived) : 'Exact'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/70">Return Change</div>
                  <div
                    className={`text-sm font-extrabold tabular-nums ${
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

          {/* Tab 2: Online UPI QR */}
          {payMethod === 'upi' && (
            <div className="bg-[#EFEFEF]/60 rounded-xl p-4 text-center space-y-3 border border-[#E2E6E8]">
              <div className="text-xs font-bold text-[#1B3138]">
                Scan UPI QR to Pay <span className="text-[#E9631A]">{formatINR(totalAmount)}</span>
              </div>
              <div className="w-36 h-36 mx-auto bg-white p-2.5 rounded-xl border border-[#E2E6E8] shadow-xs flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-full h-full">
                  <rect x="6" y="6" width="26" height="26" rx="3" fill="none" stroke="#315762" strokeWidth="5" />
                  <rect x="14" y="14" width="10" height="10" fill="#E9631A" />
                  <rect x="68" y="6" width="26" height="26" rx="3" fill="none" stroke="#315762" strokeWidth="5" />
                  <rect x="76" y="14" width="10" height="10" fill="#315762" />
                  <rect x="6" y="68" width="26" height="26" rx="3" fill="none" stroke="#315762" strokeWidth="5" />
                  <rect x="14" y="76" width="10" height="10" fill="#315762" />
                  <path
                    d="M42 10h8v8h-8zM54 14h6v12h-6zM40 30h16v6H40zM10 42h12v8H10zM30 42h10v16H30zM46 44h16v8H46zM68 42h24v10H68zM44 60h12v14H44zM64 60h10v10H64zM80 62h12v12H80zM44 82h20v10H44zM72 80h18v12H72z"
                    fill="#1B3138"
                  />
                </svg>
              </div>
              <div className="text-[11px] font-mono text-[#315762] bg-white inline-block px-3 py-1 rounded-full border border-[#E2E6E8]">
                UPI: {shop?.upi_id || 'patelkirana@okaxis'}
              </div>
              <button
                onClick={() =>
                  onOpenPro({
                    title: 'Live UPI Soundbox & Auto Bank Verification',
                    description:
                      'Demo માં owner "Confirm Payment" button દબાવીને bill પૂરું કરશે. Full Version માં bank webhook થી payment આવતાં જ bill auto-verify થઈ જશે!',
                  })
                }
                className="w-full text-[11px] font-semibold text-[#E9631A] flex items-center justify-center gap-1 hover:underline"
              >
                <Lock className="w-3 h-3" /> Auto Bank Payment Verification (Full Version)
              </button>
            </div>
          )}

          {/* Tab 3: Card POS */}
          {payMethod === 'card' && (
            <div className="bg-[#EFEFEF]/60 rounded-xl p-4 space-y-3 border border-[#E2E6E8]">
              <div className="text-xs font-bold text-[#1B3138]">Card Machine (POS) Payment</div>
              <p className="text-[11px] text-[#647880]">
                Swipe/Tap card on shop POS machine for <strong>{formatINR(totalAmount)}</strong> and confirm below.
              </p>
              <div>
                <label className="text-[11px] font-semibold text-[#647880]">Card Last 4 Digits (Optional)</label>
                <input
                  type="text"
                  maxLength={4}
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value)}
                  className="mt-1 w-full text-xs font-mono rounded-lg border border-[#E2E6E8] bg-white px-3 py-2"
                />
              </div>
            </div>
          )}

          {/* Tab 4: Udhar */}
          {payMethod === 'udhar' && (
            <div className="bg-[#FFFBEB] rounded-xl p-4 space-y-2.5 border border-[#D97706]/30">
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
                    className="text-xs rounded-lg border border-[#D97706]/40 bg-white px-2.5 py-2"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile Number *"
                    value={newCustPhone}
                    onChange={(e) => onNewCustPhoneChange?.(e.target.value)}
                    className="text-xs rounded-lg border border-[#D97706]/40 bg-white px-2.5 py-2"
                  />
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleConfirm}
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white text-sm font-bold shadow-sm transition disabled:opacity-60"
          >
            {submitting
              ? 'Saving Bill...'
              : payMethod === 'udhar'
              ? `Add ${formatINR(totalAmount)} to Udhar & Save`
              : `Confirm ${payMethod.toUpperCase()} & Generate Bill`}
          </button>
        </div>
      </div>
    </div>
  );
}
