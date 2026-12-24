import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  MessageCircle,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import { generateBillImage } from '../utils/billImage';
import { formatINR } from '../utils/units';

export default function ReceiptModal({ sale, shop, onClose }) {
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [billImg, setBillImg] = useState(null);
  const [viewMode, setViewMode] = useState('image'); // image | receipt
  const [statusMsg, setStatusMsg] = useState('');
  const [targetPhone, setTargetPhone] = useState('');

  useEffect(() => {
    let active = true;
    setBillImg(null);
    setViewMode('image');
    setStatusMsg('');
    setTargetPhone(sale?.customer_phone || '');
    if (sale) {
      generateBillImage(sale, shop).then((res) => {
        if (active) setBillImg(res);
      });
    }
    return () => {
      active = false;
    };
  }, [sale, shop]);

  if (!sale) return null;

  const normalizeWaDigits = (raw) => {
    const d = String(raw || '').replace(/\D/g, '');
    if (d.length === 10) return `91${d}`;
    if (d.length === 11 && d.startsWith('0')) return `91${d.slice(1)}`;
    return d;
  };
  const waDigits = normalizeWaDigits(targetPhone);

  const linesText = (sale.items || [])
    .map(
      (it) =>
        `• ${it.product_name_gu} (${it.product_name_en}) — ${it.qty_input} ${String(it.unit_input).toUpperCase()} = ${formatINR(
          it.line_total
        )}`
    )
    .join('\n');

  const shopGst = sale.shop_gst_number || shop?.gst_number || '';
  const shopAddr = sale.shop_address || shop?.address || '';
  const shopTag = sale.shop_tagline || shop?.tagline || '';
  const shopFooter = sale.shop_bill_footer_note || shop?.bill_footer_note || 'આભાર! ફરી પધારજો 🙏';

  const receiptMsg =
    `🧾 *${sale.shop_name_gu || shop?.shop_name_gu} (${sale.shop_name_en || shop?.shop_name_en})*\n` +
    (shopTag ? `_${shopTag}_\n` : '') +
    (shopAddr ? `${shopAddr}\n` : '') +
    (shopGst ? `GSTIN: ${shopGst}\n` : '') +
    `Bill No: ${sale.bill_number}\n` +
    `Customer: ${sale.customer_name || 'Walk-in'}\n` +
    `-------------------\n` +
    `${linesText}\n` +
    `-------------------\n` +
    `*Total: ${formatINR(sale.total_amount)}*\n` +
    `Payment: ${String(sale.payment_method).toUpperCase()}\n` +
    (sale.soft_reminder_text ? `\n🙏 ${sale.soft_reminder_text}\n` : '') +
    `\n${shopFooter}`;

  const whatsappUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(receiptMsg)}`
    : `https://wa.me/?text=${encodeURIComponent(receiptMsg)}`;

  const handleCopyText = () => {
    navigator.clipboard?.writeText(receiptMsg);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleDownloadImage = () => {
    if (!billImg?.dataUrl) return;
    const a = document.createElement('a');
    a.href = billImg.dataUrl;
    a.download = billImg.fileName;
    a.click();
    setStatusMsg('Bill PNG downloaded!');
    setTimeout(() => setStatusMsg(''), 2500);
  };

  const handleCopyImage = async () => {
    if (!billImg?.blob) return;
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': billImg.blob })]);
        setCopiedImage(true);
        setStatusMsg('Bill Image copied! WhatsApp Web માં Ctrl+V કરીને paste કરો.');
        setTimeout(() => {
          setCopiedImage(false);
          setStatusMsg('');
        }, 3000);
        return;
      }
    } catch {
      // Fallback to PNG download if browser blocks clipboard image write
    }
    handleDownloadImage();
  };

  const handleOpenDirectCustomerChat = async () => {
    const waDirect = window.Capacitor?.Plugins?.WhatsAppDirect;
    if (waDirect?.openDirectChatWithBill && waDigits) {
      try {
        const res = await waDirect.openDirectChatWithBill({
          phone: targetPhone.trim(),
          base64Png: billImg?.dataUrl || '',
          text: receiptMsg,
        });
        setStatusMsg(
          res?.imageCopied
            ? `Direct chat opened (+${waDigits})! Bill Text ready to send & PNG copied to keyboard clipboard.`
            : `Direct chat opened (+${waDigits}) — tap Send in WhatsApp!`
        );
        return;
      } catch {
        // Fallback below
      }
    }
    if (waDirect?.sendTextDirect) {
      try {
        await waDirect.sendTextDirect({ phone: targetPhone.trim(), text: receiptMsg });
        return;
      } catch {
        // Fallback below
      }
    }
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleShareImage = async () => {
    const waDirect = window.Capacitor?.Plugins?.WhatsAppDirect;
    if (waDirect?.sendImageAndText && billImg?.dataUrl) {
      try {
        await waDirect.sendImageAndText({
          phone: targetPhone.trim(),
          base64Png: billImg.dataUrl,
          caption: receiptMsg,
        });
        return;
      } catch {
        // Fallback below if native launch fails
      }
    }

    if (billImg?.file && navigator.canShare && navigator.canShare({ files: [billImg.file] })) {
      try {
        await navigator.share({
          title: `${sale.shop_name_en} - ${sale.bill_number}`,
          text: receiptMsg,
          files: [billImg.file],
        });
        return;
      } catch {
        // User cancelled or fallback below
      }
    }
    await handleCopyImage();
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleOpenWhatsAppText = async (e) => {
    const waDirect = window.Capacitor?.Plugins?.WhatsAppDirect;
    if (waDirect?.sendTextDirect) {
      e.preventDefault();
      try {
        await waDirect.sendTextDirect({
          phone: targetPhone.trim(),
          text: receiptMsg,
        });
      } catch {
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const handlePrintThermal = () => {
    if (!billImg?.dataUrl) return;
    const win = window.open('', '_blank', 'width=420,height=700,noopener,noreferrer');
    if (!win) return;
    const doc = win.document;
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"><title></title><style>body{margin:0;display:flex;justify-content:center;padding:12px;background:#fff}img{max-width:380px;width:100%;height:auto}@media print{body{padding:0}}</style></head><body></body></html>');
    doc.close();
    doc.title = String(sale.bill_number || 'DukaanOS Bill');
    const img = doc.createElement('img');
    img.src = billImg.dataUrl;
    img.alt = 'DukaanOS Receipt';
    img.onload = () => win.print();
    doc.body.appendChild(img);
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/60  p-4">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#1B3A3D] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#86EFAC]" />
            <div>
              <div className="text-xs font-bold">Bill Ready · {sale.bill_number}</div>
              <div className="text-[11px] text-white/75">Bill Image, Print & WhatsApp Ready</div>
            </div>
          </div>
          <button onClick={onClose} className="text-white/75 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {/* View Toggle */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#F1F3F2] p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setViewMode('image')}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition ${
                viewMode === 'image' ? 'bg-white text-[#1B3A3D] shadow-xs' : 'text-[#4F5856]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#C2410C]" />
              <span>Bill Image (PNG)</span>
            </button>
            <button
              onClick={() => setViewMode('receipt')}
              className={`py-1.5 rounded-lg transition ${
                viewMode === 'receipt' ? 'bg-white text-[#1B3A3D] shadow-xs' : 'text-[#4F5856]'
              }`}
            >
              <span>Text Preview</span>
            </button>
          </div>

          {viewMode === 'image' ? (
            <div className="rounded-xl border border-[#E3E6E4] bg-[#F1F3F2]/60 p-2 text-center">
              {billImg?.dataUrl ? (
                <img src={billImg.dataUrl} alt={`Bill ${sale.bill_number}`} className="w-full rounded-lg shadow-xs" />
              ) : (
                <div className="py-12 text-xs text-[#4F5856]">Generating Branded Bill Image...</div>
              )}
            </div>
          ) : (
            <div className="bg-[#F1F3F2]/70 border border-dashed border-[#1B3A3D]/30 rounded-xl p-4 space-y-3">
              <div className="text-center border-b border-dashed border-[#1B3A3D]/25 pb-2.5 space-y-0.5">
                <div className="text-sm font-bold text-[#161B1A]">{sale.shop_name_gu || shop?.shop_name_gu}</div>
                <div className="text-xs text-[#4F5856]">
                  {sale.shop_name_en || shop?.shop_name_en} · {sale.shop_phone || shop?.phone}
                </div>
                {shopTag && <div className="text-[11px] italic text-[#C2410C]">{shopTag}</div>}
                {shopAddr && <div className="text-[10px] text-[#4F5856]">{shopAddr}</div>}
                {shopGst && <div className="text-[10px] font-mono font-bold text-[#1B3A3D]">GSTIN: {shopGst}</div>}
                <div className="text-[11px] text-[#4F5856] pt-1">
                  {sale.bill_number} · {sale.customer_name}
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                {(sale.items || []).map((it, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#161B1A]">
                        {it.product_name_gu}{' '}
                        <span className="text-[#4F5856] font-normal">({it.product_name_en})</span>
                      </div>
                      <div className="text-[11px] text-[#4F5856]">
                        {it.qty_input} {String(it.unit_input).toUpperCase()}
                        {it.rate_per_base ? ` × ${formatINR(it.rate_per_base)}` : ''}
                      </div>
                    </div>
                    <div className="font-bold tabular-nums text-[#161B1A] shrink-0">
                      {formatINR(it.line_total)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-[#1B3A3D]/25 pt-2.5 flex items-center justify-between">
                <span className="text-[11px] uppercase font-bold px-2 py-0.5 rounded-full bg-[#1B3A3D] text-white">
                  {sale.payment_method}
                </span>
                <div className="text-right">
                  <div className="text-[11px] text-[#4F5856]">Grand Total</div>
                  <div className="text-lg font-semibold text-[#161B1A] tabular-nums">
                    {formatINR(sale.total_amount)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="bg-[#ECFDF5] border border-[#15803D]/30 text-[#15803D] text-[11px] font-semibold px-3 py-2 rounded-xl">
              {statusMsg}
            </div>
          )}

          {sale.soft_reminder_text && (
            <div className="bg-[#FEFCE8] border border-[#A16207]/30 rounded-xl p-3 text-xs text-[#92400E] space-y-1">
              <div className="font-semibold">Udhar Soft Reminder Ready</div>
              <p className="leading-relaxed">{sale.soft_reminder_text}</p>
            </div>
          )}

          {/* Direct Customer WhatsApp Target */}
          <div className="bg-[#F1F3F2]/75 border border-[#E3E6E4] rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[#4F5856]">WhatsApp Customer Number</div>
              <div className="text-[11px] font-semibold text-[#1B3A3D] truncate">
                {waDigits ? `Direct Chat → +${waDigits}` : 'Enter 10-digit number for direct chat'}
              </div>
            </div>
            <input
              type="tel"
              inputMode="numeric"
              value={targetPhone}
              onChange={(e) => setTargetPhone(e.target.value)}
              placeholder="e.g. 9879511223"
              className="w-full sm:w-40 shrink-0 bg-white rounded-lg border border-[#E3E6E4] px-2.5 py-1.5 text-xs font-bold text-[#161B1A] focus:outline-none focus:border-[#C2410C]"
            />
          </div>

          {/* Primary Action: Opens exact customer's WhatsApp chat directly (no contact picker) */}
          {waDigits ? (
            <button
              onClick={handleOpenDirectCustomerChat}
              className="w-full flex items-center justify-center gap-2 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold py-3 rounded-xl shadow-xs transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Open {targetPhone.trim()} Chat (Direct Bill · No Contact Pick)</span>
            </button>
          ) : null}

          {/* Share PNG Attachment */}
          <button
            onClick={handleShareImage}
            disabled={!billImg}
            className="w-full flex items-center justify-center gap-2 bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white text-xs font-bold py-2.5 rounded-xl shadow-xs transition"
          >
            <Share2 className="w-4 h-4" />
            <span>
              {waDigits
                ? 'Share PNG File (WhatsApp Contact Picker)'
                : 'Send Bill Image (WhatsApp / Share)'}
            </span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={handleCopyImage}
              disabled={!billImg}
              className="flex items-center justify-center gap-1 bg-[#1B3A3D] hover:bg-[#1B3A3D] text-white text-[11px] font-semibold py-2 rounded-xl transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedImage ? 'Copied!' : 'Copy Img'}</span>
            </button>
            <button
              onClick={handleDownloadImage}
              disabled={!billImg}
              className="flex items-center justify-center gap-1 bg-[#F1F3F2] hover:bg-[#E3E6E4] text-[#161B1A] text-[11px] font-semibold py-2 rounded-xl transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save PNG</span>
            </button>
            <button
              onClick={handlePrintThermal}
              disabled={!billImg}
              className="flex items-center justify-center gap-1 bg-[#F1F3F2] hover:bg-[#E3E6E4] text-[#161B1A] text-[11px] font-semibold py-2 rounded-xl transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#F1F3F2]">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenWhatsAppText}
              className="flex items-center justify-center gap-1.5 bg-[#1B3A3D] hover:bg-[#1B3A3D] text-white text-xs font-bold py-2 rounded-xl transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{waDigits ? 'Text Only (Direct)' : 'WhatsApp Text'}</span>
            </a>
            <button
              onClick={handleCopyText}
              className="flex items-center justify-center gap-1.5 bg-[#F1F3F2] hover:bg-[#E3E6E4] text-[#161B1A] text-xs font-bold py-2 rounded-xl transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedText ? 'Text Copied!' : 'Copy Bill Text'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
