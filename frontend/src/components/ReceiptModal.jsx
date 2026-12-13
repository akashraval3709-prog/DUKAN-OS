import React, { useState } from 'react';
import { CheckCircle2, Copy, Lock, MessageCircle, Printer, X } from 'lucide-react';
import { formatINR } from '../utils/units';

export default function ReceiptModal({ sale, onClose, onOpenPro }) {
  const [copied, setCopied] = useState(false);
  if (!sale) return null;

  const linesText = (sale.items || [])
    .map(
      (it) =>
        `• ${it.product_name_gu} (${it.product_name_en}) — ${it.qty_input} ${it.unit_input.toUpperCase()} = ${formatINR(it.line_total)}`
    )
    .join('\n');

  const receiptMsg =
    `🧾 *${sale.shop_name_gu} (${sale.shop_name_en})*\n` +
    `Bill No: ${sale.bill_number}\n` +
    `Customer: ${sale.customer_name || 'Walk-in'}\n` +
    `-------------------\n` +
    `${linesText}\n` +
    `-------------------\n` +
    `*Total: ${formatINR(sale.total_amount)}*\n` +
    `Payment: ${sale.payment_method.toUpperCase()}\n` +
    (sale.soft_reminder_text ? `\n🙏 ${sale.soft_reminder_text}\n` : '') +
    `\nઆભાર! ફરી પધારજો 🙏`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(receiptMsg);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const whatsappUrl = sale.customer_phone
    ? `https://wa.me/91${sale.customer_phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(receiptMsg)}`
    : `https://wa.me/?text=${encodeURIComponent(receiptMsg)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#E2E6E8] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#86EFAC]" />
            <div>
              <div className="text-xs font-bold">Bill Saved · {sale.bill_number}</div>
              <div className="text-[11px] text-white/75">Stock & Accounts Auto Updated</div>
            </div>
          </div>
          <button onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Receipt Paper Preview */}
          <div className="bg-[#EFEFEF]/70 border border-dashed border-[#315762]/30 rounded-xl p-4 space-y-3">
            <div className="text-center border-b border-dashed border-[#315762]/25 pb-2.5">
              <div className="text-sm font-bold text-[#1B3138]">{sale.shop_name_gu}</div>
              <div className="text-xs text-[#647880]">{sale.shop_name_en} · {sale.shop_phone}</div>
              <div className="text-[11px] text-[#647880] mt-1">
                {sale.bill_number} · {sale.customer_name}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              {(sale.items || []).map((it, idx) => (
                <div key={idx} className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#1B3138]">
                      {it.product_name_gu} <span className="text-[#647880] font-normal">({it.product_name_en})</span>
                    </div>
                    <div className="text-[11px] text-[#647880]">
                      {it.qty_input} {it.unit_input.toUpperCase()} × {formatINR(it.rate_per_base)}
                    </div>
                  </div>
                  <div className="font-bold tabular-nums text-[#1B3138] shrink-0">{formatINR(it.line_total)}</div>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-[#315762]/25 pt-2.5 flex items-center justify-between">
              <div>
                <span className="text-[11px] uppercase font-bold px-2 py-0.5 rounded-full bg-[#315762] text-white">
                  {sale.payment_method}
                </span>
                {sale.payment_method === 'cash' && sale.payment_details?.cash_received ? (
                  <div className="text-[11px] text-[#647880] mt-1">
                    Cash: {formatINR(sale.payment_details.cash_received)} · Return:{' '}
                    <strong className="text-[#15803D]">{formatINR(sale.payment_details.change_returned)}</strong>
                  </div>
                ) : null}
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#647880]">Grand Total</div>
                <div className="text-lg font-extrabold text-[#1B3138] tabular-nums">{formatINR(sale.total_amount)}</div>
              </div>
            </div>
          </div>

          {/* Soft Reminder Banner if Udhar */}
          {sale.soft_reminder_text && (
            <div className="bg-[#FFFBEB] border border-[#D97706]/30 rounded-xl p-3 text-xs text-[#92400E] space-y-1">
              <div className="font-bold">🙏 Udhar Soft Reminder Ready:</div>
              <p className="leading-relaxed">{sale.soft_reminder_text}</p>
            </div>
          )}

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold py-2.5 rounded-xl transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Share on WhatsApp</span>
            </a>
            <button
              onClick={handleCopy}
              className="flex items-center justify-center gap-1.5 bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#1B3138] text-xs font-semibold py-2.5 rounded-xl transition"
            >
              <Copy className="w-4 h-4" />
              <span>{copied ? 'Copied!' : 'Copy Bill Text'}</span>
            </button>
          </div>

          <button
            onClick={() =>
              onOpenPro({
                title: 'Auto WhatsApp Bill Image & PDF API',
                description:
                  'Demo માં manual WhatsApp share ચાલે છે. Full Version માં payment થતાં જ 1 second માં customer ના WhatsApp પર branded Bill Image automatic પહોંચી જશે.',
                bullets: [
                  'Automatic WhatsApp Business API dispatch (zero clicks)',
                  'Branded Gujarati + English Thermal & Image Bill receipt',
                  'Scheduled Udhar soft reminders automatically sent',
                ],
              })
            }
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E9631A]/35 bg-[#FDF0E8] text-xs font-semibold text-[#E9631A] hover:bg-[#fbe3d5] transition"
          >
            <span className="flex items-center gap-2">
              <Printer className="w-4 h-4" />
              <span>Auto-Send Branded Receipt Image</span>
            </span>
            <span className="inline-flex items-center gap-1 bg-[#E9631A] text-white text-[10px] px-2 py-0.5 rounded-full">
              <Lock className="w-3 h-3" /> Pro
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
