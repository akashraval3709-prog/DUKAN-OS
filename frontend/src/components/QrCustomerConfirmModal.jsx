import React from 'react';
import { AlertTriangle, Phone, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useLang } from '../i18n/LanguageContext';
import { formatINR } from '../utils/units';

export default function QrCustomerConfirmModal({
  pending,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const { lang } = useLang();
  const isGu = lang === 'gu';

  if (!pending?.parsed || !pending?.existingCustomer) return null;

  const { parsed, existingCustomer } = pending;
  const nameMismatch =
    existingCustomer.name.trim().toLowerCase() !== (parsed.customer_name || '').trim().toLowerCase();

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60  p-4"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full border border-[#E3E6E4] shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 bg-[#FEFCE8] border-b border-[#FEF08A] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#A16207] text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#161B1A]">
                {isGu ? 'ગ્રાહકની ઓળખ કન્ફર્મ કરો' : 'Verify Customer Before Creating Order'}
              </h3>
              <p className="text-[11px] text-[#92400E]">
                {isGu
                  ? 'આ ફોન નંબર પહેલેથી દુકાનમાં નોંધાયેલ છે'
                  : 'This phone number matches an existing shop customer'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="p-1 text-[#4F5856] hover:text-[#161B1A]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] space-y-1">
            <div className="text-[10px] font-bold font-medium text-[#15803D] inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isGu ? 'દુકાનમાં નોંધાયેલ ગ્રાહક:' : 'Stored Customer in Shop DB:'}</span>
            </div>
            <div className="text-sm font-semibold text-[#161B1A]">{existingCustomer.name}</div>
            <div className="text-[11px] text-[#1B3A3D] font-medium flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3 h-3" /> {existingCustomer.phone}
              </span>
              {Number(existingCustomer.udhar_balance) > 0 && (
                <span className="font-bold text-[#B91C1C]">
                  {isGu ? 'બાકી ઉધાર:' : 'Udhar:'} {formatINR(existingCustomer.udhar_balance)}
                </span>
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border space-y-1 ${
              nameMismatch
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                : 'bg-[#F6F7F6] border-[#E3E6E4] text-[#1B3A3D]'
            }`}
          >
            <div className="text-[10px] font-bold font-medium">
              {isGu ? 'QR માં લખેલું નામ:' : 'Name Entered inside Scanned QR:'}
            </div>
            <div className="font-bold text-xs">{parsed.customer_name}</div>
            {nameMismatch && (
              <p className="text-[11px] font-medium pt-0.5">
                {isGu
                  ? 'સાવધાન: QR નું નામ અને દુકાનનું નામ અલગ છે! ખોટા ખાતે ઉધાર ન જાય તે માટે કાઉન્ટર પર પૂછી લો.'
                  : 'Warning: QR name differs from stored name! Verify the buyer at the counter before linking or billing Udhar.'}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="flex-1 py-2.5 px-3 rounded-xl border border-[#D8DDDA] bg-white hover:bg-[#F6F7F6] text-[#161B1A] font-bold text-xs transition"
            >
              {isGu ? 'રદ કરો' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            >
              <UserCheck className="w-4 h-4" />
              <span>{busy ? '...' : isGu ? 'સાચા ગ્રાહક કન્ફર્મ કરો' : `Confirm (${existingCustomer.name})`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
