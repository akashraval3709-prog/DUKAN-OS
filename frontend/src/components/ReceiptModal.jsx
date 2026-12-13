import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import { generateBillImage } from '../utils/billImage';
import { formatINR } from '../utils/units';

export default function ReceiptModal({ sale, onClose, onOpenPro }) {
  const [copiedText, setCopiedText] = useState(false);
  const [billImg, setBillImg] = useState(null);
  const [viewMode, setViewMode] = useState('image'); // image | receipt

  useEffect(() => {
    let active = true;
    setBillImg(null);
    setViewMode('image');
    if (sale) {
      generateBillImage(sale).then((res) => {
        if (active) setBillImg(res);
      });
    }
    return () => {
      active = false;
    };
  }, [sale]);

  if (!sale) return null;

  const linesText = (sale.items || [])
    .map(
      (it) =>
        `• ${it.product_name_gu} (${it.product_name_en}) — ${it.qty_input} ${String(it.unit_input).toUpperCase()} = ${formatINR(
          it.line_total
        )}`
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
    `Payment: ${String(sale.payment_method).toUpperCase()}\n` +
    (sale.soft_reminder_text ? `\n🙏 ${sale.soft_reminder_text}\n` : '') +
    `\nઆભાર! ફરી પધારજો 🙏`;

  const handleCopyText = () => {
    navigator.clipboard?.writeText(receiptMsg);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const openImageLockModal = () => {
    onOpenPro({
      title: 'Send & Download Branded Bill Image (Pro)',
      description:
        'Demo માં તમે customer ને કેવી branded Bill Image જશે તેનો Preview જોઈ શકો છો. Customer ના WhatsApp પર Bill Image મોકલવા, Copy કરવા અને PNG Download કરવા માટે Full Version unlock કરો!',
      bullets: [
        'One-click & automatic WhatsApp Branded Bill Image sending',
        'Downloadable & printable high-resolution PNG / PDF receipts',
        'Custom shop logo, GST/QR code, and Gujarati + English header',
      ],
    });
  };

  const whatsappUrl = sale.customer_phone
    ? `https://wa.me/91${sale.customer_phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(receiptMsg)}`
    : `https://wa.me/?text=${encodeURIComponent(receiptMsg)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#E2E6E8] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#86EFAC]" />
            <div>
              <div className="text-xs font-bold">Bill Ready · {sale.bill_number}</div>
              <div className="text-[11px] text-white/75">Text Share Active · Image Preview Only</div>
            </div>
          </div>
          <button onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {/* View Toggle: Bill Image Preview vs Text Receipt */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#EFEFEF] p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setViewMode('image')}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition ${
                viewMode === 'image' ? 'bg-white text-[#315762] shadow-xs' : 'text-[#647880]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#E9631A]" />
              <span>Image Preview</span>
            </button>
            <button
              onClick={() => setViewMode('receipt')}
              className={`py-1.5 rounded-lg transition ${
                viewMode === 'receipt' ? 'bg-white text-[#315762] shadow-xs' : 'text-[#647880]'
              }`}
            >
              <span>Text Preview</span>
            </button>
          </div>

          {viewMode === 'image' ? (
            <div className="relative rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/60 p-2 text-center select-none">
              {billImg?.dataUrl ? (
                <>
                  <img
                    src={billImg.dataUrl}
                    alt={`Bill ${sale.bill_number} Preview`}
                    draggable={false}
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-full rounded-lg shadow-xs pointer-events-none"
                  />
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#315762] text-white text-[10px] font-bold">
                    <Lock className="w-3 h-3 text-[#FDBA74]" />
                    <span>Preview Only in Demo · Send Locked</span>
                  </div>
                </>
              ) : (
                <div className="py-12 text-xs text-[#647880]">Generating Bill Image Preview...</div>
              )}
            </div>
          ) : (
            <div className="bg-[#EFEFEF]/70 border border-dashed border-[#315762]/30 rounded-xl p-4 space-y-3">
              <div className="text-center border-b border-dashed border-[#315762]/25 pb-2.5">
                <div className="text-sm font-bold text-[#1B3138]">{sale.shop_name_gu}</div>
                <div className="text-xs text-[#647880]">
                  {sale.shop_name_en} · {sale.shop_phone}
                </div>
                <div className="text-[11px] text-[#647880] mt-1">
                  {sale.bill_number} · {sale.customer_name}
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                {(sale.items || []).map((it, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#1B3138]">
                        {it.product_name_gu}{' '}
                        <span className="text-[#647880] font-normal">({it.product_name_en})</span>
                      </div>
                      <div className="text-[11px] text-[#647880]">
                        {it.qty_input} {String(it.unit_input).toUpperCase()}
                        {it.rate_per_base ? ` × ${formatINR(it.rate_per_base)}` : ''}
                      </div>
                    </div>
                    <div className="font-bold tabular-nums text-[#1B3138] shrink-0">
                      {formatINR(it.line_total)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-[#315762]/25 pt-2.5 flex items-center justify-between">
                <span className="text-[11px] uppercase font-bold px-2 py-0.5 rounded-full bg-[#315762] text-white">
                  {sale.payment_method}
                </span>
                <div className="text-right">
                  <div className="text-[11px] text-[#647880]">Grand Total</div>
                  <div className="text-lg font-extrabold text-[#1B3138] tabular-nums">
                    {formatINR(sale.total_amount)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Soft Reminder Banner if Udhar */}
          {sale.soft_reminder_text && (
            <div className="bg-[#FFFBEB] border border-[#D97706]/30 rounded-xl p-3 text-xs text-[#92400E] space-y-1">
              <div className="font-bold">🙏 Udhar Soft Reminder Ready:</div>
              <p className="leading-relaxed">{sale.soft_reminder_text}</p>
            </div>
          )}

          {/* Active Text Share Actions */}
          <div className="grid grid-cols-2 gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold py-2.5 rounded-xl transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp Text</span>
            </a>
            <button
              onClick={handleCopyText}
              className="flex items-center justify-center gap-1.5 bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#1B3138] text-xs font-bold py-2.5 rounded-xl transition"
            >
              <Copy className="w-4 h-4" />
              <span>{copiedText ? 'Text Copied!' : 'Copy Bill Text'}</span>
            </button>
          </div>

          {/* Locked Image Send / Copy / Download Actions (Pro Teasers) */}
          <div className="pt-2 border-t border-[#EFEFEF] space-y-2">
            <button
              onClick={openImageLockModal}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E9631A]/40 bg-[#FDF0E8] text-xs font-bold text-[#E9631A] hover:bg-[#fbe3d5] transition"
            >
              <span className="flex items-center gap-2">
                <Share2 className="w-4 h-4" />
                <span>Send Bill Image on WhatsApp</span>
              </span>
              <span className="inline-flex items-center gap-1 bg-[#E9631A] text-white text-[10px] px-2 py-0.5 rounded-full">
                <Lock className="w-3 h-3" /> Pro
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={openImageLockModal}
                className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/60 text-[11px] font-semibold text-[#647880] hover:border-[#E9631A]/40 transition"
              >
                <span className="flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5" /> Copy Image
                </span>
                <Lock className="w-3 h-3 text-[#E9631A]" />
              </button>
              <button
                onClick={openImageLockModal}
                className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/60 text-[11px] font-semibold text-[#647880] hover:border-[#E9631A]/40 transition"
              >
                <span className="flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> Download PNG
                </span>
                <Lock className="w-3 h-3 text-[#E9631A]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
