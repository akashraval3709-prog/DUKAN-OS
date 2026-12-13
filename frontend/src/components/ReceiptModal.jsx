import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import { generateBillImage } from '../utils/billImage';
import { formatINR } from '../utils/units';

export default function ReceiptModal({ sale, onClose, onOpenPro }) {
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [billImg, setBillImg] = useState(null);
  const [viewMode, setViewMode] = useState('image'); // image | receipt
  const [shareNote, setShareNote] = useState('');

  useEffect(() => {
    let active = true;
    setBillImg(null);
    setShareNote('');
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

  const handleCopyImage = async () => {
    if (!billImg?.blob) return;
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': billImg.blob })]);
        setCopiedImage(true);
        setShareNote('Bill Image copied! WhatsApp Web માં જઈને Ctrl+V paste કરો.');
        setTimeout(() => setCopiedImage(false), 2500);
        return;
      }
    } catch {
      // fallback to download if clipboard image is blocked
    }
    handleDownloadImage();
  };

  const handleDownloadImage = () => {
    if (!billImg?.dataUrl) return;
    const a = document.createElement('a');
    a.href = billImg.dataUrl;
    a.download = billImg.fileName;
    a.click();
    setShareNote('Bill PNG downloaded!');
  };

  const handleShareImage = async () => {
    if (billImg?.file && navigator.canShare && navigator.canShare({ files: [billImg.file] })) {
      try {
        await navigator.share({
          title: `${sale.shop_name_en} - ${sale.bill_number}`,
          text: receiptMsg,
          files: [billImg.file],
        });
        return;
      } catch {
        // user cancelled or unsupported
      }
    }
    // Desktop fallback: copy image to clipboard & open WhatsApp chat
    await handleCopyImage();
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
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
              <div className="text-[11px] text-white/75">Billing Image & WhatsApp Receipt Ready</div>
            </div>
          </div>
          <button onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {/* View Toggle: Bill Image vs Receipt */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#EFEFEF] p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setViewMode('image')}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition ${
                viewMode === 'image' ? 'bg-white text-[#315762] shadow-xs' : 'text-[#647880]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#E9631A]" />
              <span>Bill Image (PNG)</span>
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
            <div className="rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/60 p-2 text-center">
              {billImg?.dataUrl ? (
                <img
                  src={billImg.dataUrl}
                  alt={`Bill ${sale.bill_number}`}
                  className="w-full rounded-lg shadow-xs"
                />
              ) : (
                <div className="py-12 text-xs text-[#647880]">Generating Branded Bill Image...</div>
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

          {shareNote && (
            <div className="bg-[#ECFDF5] border border-[#15803D]/30 text-[#15803D] text-[11px] font-semibold px-3 py-2 rounded-xl">
              {shareNote}
            </div>
          )}

          {/* Soft Reminder Banner if Udhar */}
          {sale.soft_reminder_text && (
            <div className="bg-[#FFFBEB] border border-[#D97706]/30 rounded-xl p-3 text-xs text-[#92400E] space-y-1">
              <div className="font-bold">🙏 Udhar Soft Reminder Ready:</div>
              <p className="leading-relaxed">{sale.soft_reminder_text}</p>
            </div>
          )}

          {/* Primary Image Send / Copy / Download */}
          <button
            onClick={handleShareImage}
            disabled={!billImg}
            className="w-full flex items-center justify-center gap-2 bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-50 text-white text-xs font-bold py-2.5 rounded-xl shadow-xs transition"
          >
            <Share2 className="w-4 h-4" />
            <span>Send Bill Image (WhatsApp / Share)</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleCopyImage}
              disabled={!billImg}
              className="flex items-center justify-center gap-1.5 bg-[#315762] hover:bg-[#24424B] text-white text-xs font-semibold py-2 rounded-xl transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedImage ? 'Image Copied!' : 'Copy Bill Image'}</span>
            </button>
            <button
              onClick={handleDownloadImage}
              disabled={!billImg}
              className="flex items-center justify-center gap-1.5 bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#1B3138] text-xs font-semibold py-2 rounded-xl transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
          </div>

          {/* Existing Text Share Actions (kept as requested) */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#EFEFEF]">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold py-2 rounded-xl transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp Text</span>
            </a>
            <button
              onClick={handleCopyText}
              className="flex items-center justify-center gap-1.5 bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#1B3138] text-xs font-semibold py-2 rounded-xl transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedText ? 'Text Copied!' : 'Copy Bill Text'}</span>
            </button>
          </div>

          <button
            onClick={() =>
              onOpenPro({
                title: 'Auto WhatsApp Bill Image API',
                description:
                  'Demo માં તમે 1 click થી Bill Image share/copy કરી શકો છો. Full Version માં order complete થતાં જ customer ના WhatsApp પર image automatic મોકલાઈ જશે.',
                bullets: [
                  'Zero-click WhatsApp Business API image dispatch',
                  'Automatic Gujarati + English branded receipt image',
                  'Scheduled Udhar soft reminders automatically sent',
                ],
              })
            }
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl border border-[#E9631A]/35 bg-[#FDF0E8] text-xs font-semibold text-[#E9631A] hover:bg-[#fbe3d5] transition"
          >
            <span className="flex items-center gap-2">
              <Printer className="w-4 h-4" />
              <span>Auto-Send Image Without Click</span>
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
