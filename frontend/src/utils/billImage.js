import { formatINR } from './units';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function getShopBranding(sale, shopOverride = null) {
  const s = shopOverride || {};
  return {
    shop_name_gu: sale.shop_name_gu || s.shop_name_gu || 'પટેલ કિરાણા સ્ટોર',
    shop_name_en: sale.shop_name_en || s.shop_name_en || 'Patel Kirana Store',
    shop_phone: sale.shop_phone || s.phone || '',
    shop_address: sale.shop_address || s.address || '',
    shop_upi_id: sale.shop_upi_id || s.upi_id || '',
    shop_logo_url: sale.shop_logo_url !== undefined ? sale.shop_logo_url : s.logo_url || null,
    shop_tagline: sale.shop_tagline !== undefined ? sale.shop_tagline : s.tagline || '',
    shop_gst_number: sale.shop_gst_number !== undefined ? sale.shop_gst_number : s.gst_number || '',
    shop_bill_theme_color: sale.shop_bill_theme_color || s.bill_theme_color || '#142326',
    shop_bill_footer_note:
      sale.shop_bill_footer_note !== undefined ? sale.shop_bill_footer_note : s.bill_footer_note || '',
    shop_bill_terms: sale.shop_bill_terms !== undefined ? sale.shop_bill_terms : s.bill_terms || '',
    shop_signature_label:
      sale.shop_signature_label !== undefined ? sale.shop_signature_label : s.signature_label || '',
    shop_show_watermark:
      sale.shop_show_watermark !== undefined
        ? Boolean(sale.shop_show_watermark)
        : s.show_watermark !== undefined
        ? Boolean(s.show_watermark)
        : true,
    shop_show_powered_by:
      sale.shop_show_powered_by !== undefined
        ? Boolean(sale.shop_show_powered_by)
        : Boolean(s.show_powered_by),
  };
}

export function orderToSaleReceipt(order, shop) {
  return {
    bill_number: order.order_number,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    total_amount: order.total_amount,
    payment_method: order.status === 'completed' ? 'order completed' : order.status,
    payment_details: {},
    created_at: order.created_at,
    shop_name_gu: shop?.shop_name_gu || 'પટેલ કિરાણા સ્ટોર',
    shop_name_en: shop?.shop_name_en || 'Patel Kirana Store',
    shop_phone: shop?.phone || '',
    shop_address: shop?.address || '',
    shop_upi_id: shop?.upi_id || '',
    shop_logo_url: shop?.logo_url || null,
    shop_tagline: shop?.tagline || '',
    shop_gst_number: shop?.gst_number || '',
    shop_bill_theme_color: shop?.bill_theme_color || '#142326',
    shop_bill_footer_note: shop?.bill_footer_note || '',
    shop_bill_terms: shop?.bill_terms || '',
    shop_signature_label: shop?.signature_label || '',
    shop_show_watermark: shop?.show_watermark !== undefined ? Boolean(shop.show_watermark) : true,
    shop_show_powered_by: Boolean(shop?.show_powered_by),
    items: (order.items || []).map((it) => ({
      product_name_gu: it.name_gu,
      product_name_en: it.name_en,
      qty_input: it.qty_input,
      unit_input: it.unit_input,
      rate_per_base: it.rate_per_base || 0,
      line_total: it.line_total,
    })),
  };
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  const consumed = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(consumed).join(' ');
  if (remaining) lines.push(remaining);
  return lines.slice(0, maxLines);
}

export async function generateBillImage(sale, shopOverride = null) {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with fallback fonts
    }
  }

  const brand = getShopBranding(sale, shopOverride);
  const logoImg = await loadImage(brand.shop_logo_url);
  const themeColor = /^#[0-9a-fA-F]{6}$/.test(brand.shop_bill_theme_color)
    ? brand.shop_bill_theme_color
    : '#142326';

  const items = sale.items || [];
  const width = 760;
  const pad = 24;
  const cardW = width - pad * 2;

  const hasAddress = Boolean(brand.shop_address);
  const hasTagline = Boolean(brand.shop_tagline);
  const hasGst = Boolean(brand.shop_gst_number);
  const hasTerms = Boolean(brand.shop_bill_terms);
  const hasSignature = Boolean(brand.shop_signature_label);

  const headerH = 152 + (hasTagline ? 20 : 0) + (hasAddress ? 18 : 0) + (hasGst ? 20 : 0);
  const metaH = 88;
  const rowH = 56;
  const itemsH = Math.max(items.length, 1) * rowH + 40;
  const extraCashH = sale.payment_method === 'cash' && sale.payment_details?.cash_received ? 30 : 0;
  const totalH = 104 + extraCashH;
  const termsAndSigH = (hasTerms ? 52 : 0) + (hasSignature ? 58 : 0);
  const footerH = 66 + (brand.shop_show_powered_by ? 18 : 0);
  const height = pad + headerH + metaH + itemsH + totalH + termsAndSigH + footerH + pad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Outer soft background
  ctx.fillStyle = '#F6F7F6';
  ctx.fillRect(0, 0, width, height);

  // Main white invoice card
  const cardH = height - pad * 2;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, pad, pad, cardW, cardH, 18);
  ctx.fill();
  ctx.strokeStyle = '#E3E6E4';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Branded Header Block
  ctx.save();
  roundRect(ctx, pad, pad, cardW, headerH, 16);
  ctx.clip();
  ctx.fillStyle = themeColor;
  ctx.fillRect(pad, pad, cardW, headerH);
  // Subtle bottom accent stripe
  ctx.fillStyle = '#C2410C';
  ctx.fillRect(pad, pad + headerH - 4, cardW, 4);
  ctx.restore();
  // Square lower corners below top curve
  ctx.fillStyle = themeColor;
  ctx.fillRect(pad, pad + 26, cardW, headerH - 30);
  ctx.fillStyle = '#C2410C';
  ctx.fillRect(pad, pad + headerH - 4, cardW, 4);

  // Shop Logo / Trademark Box (Left)
  const logoSize = 76;
  const logoX = pad + 28;
  const logoY = pad + 28;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, logoX, logoY, logoSize, logoSize, 14);
  ctx.fill();
  if (logoImg) {
    ctx.save();
    roundRect(ctx, logoX + 4, logoY + 4, logoSize - 8, logoSize - 8, 10);
    ctx.clip();
    const scale = Math.min((logoSize - 8) / logoImg.width, (logoSize - 8) / logoImg.height);
    const dw = logoImg.width * scale;
    const dh = logoImg.height * scale;
    ctx.drawImage(logoImg, logoX + (logoSize - dw) / 2, logoY + (logoSize - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    const initials = (brand.shop_name_en || 'S')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    ctx.fillStyle = themeColor;
    ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || 'S', logoX + logoSize / 2, logoY + logoSize / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // Shop Identity Text
  const textX = logoX + logoSize + 20;
  let hy = pad + 50;

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(brand.shop_name_gu.slice(0, 28), textX, hy);

  hy += 24;
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${brand.shop_name_en}${brand.shop_phone ? `  ·  ${brand.shop_phone}` : ''}`.slice(0, 48),
    textX,
    hy
  );

  if (hasTagline) {
    hy += 20;
    ctx.fillStyle = '#FDBA74';
    ctx.font = 'italic 600 13px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(brand.shop_tagline.slice(0, 56), textX, hy);
  }

  if (hasAddress) {
    hy += 19;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(brand.shop_address.slice(0, 62), textX, hy);
  }

  if (hasGst) {
    hy += 22;
    const gstText = `GSTIN: ${brand.shop_gst_number}`;
    ctx.font = '700 11px "Plus Jakarta Sans", monospace';
    const gw = Math.ceil(ctx.measureText(gstText).width) + 18;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, textX, hy - 14, gw, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(gstText, textX + 9, hy);
  }

  // Invoice Label Badge (Top Right)
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(hasGst ? 'TAX INVOICE' : 'CASH / RETAIL BILL', width - pad - 24, pad + 32);
  ctx.textAlign = 'left';

  // Diagonal Trademark Watermark behind items area
  if (brand.shop_show_watermark) {
    const wmText = (brand.shop_name_en || brand.shop_name_gu || 'STORE').toUpperCase();
    ctx.save();
    ctx.translate(width / 2, pad + headerH + metaH + itemsH / 2);
    ctx.rotate(-0.32);
    ctx.fillStyle = themeColor;
    ctx.globalAlpha = 0.05;
    ctx.font = '800 44px "Plus Jakarta Sans", "Noto Sans Gujarati", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(wmText.slice(0, 22), 0, 0);
    ctx.restore();
  }

  // Meta bar
  let y = pad + headerH + 30;
  ctx.fillStyle = '#5B6B73';
  ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BILL / INVOICE NO', pad + 28, y);
  ctx.fillText('CUSTOMER', pad + 250, y);
  ctx.textAlign = 'right';
  ctx.fillText('DATE', width - pad - 28, y);
  ctx.textAlign = 'left';

  y += 24;
  ctx.fillStyle = '#0F1F24';
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(sale.bill_number || 'BILL', pad + 28, y);
  ctx.fillText((sale.customer_name || 'Walk-in Customer').slice(0, 22), pad + 250, y);
  ctx.textAlign = 'right';
  const dateStr = sale.created_at
    ? new Date(sale.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  ctx.fillText(dateStr, width - pad - 28, y);
  ctx.textAlign = 'left';

  // Divider
  y += 22;
  ctx.strokeStyle = '#DCE2E7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad + 28, y);
  ctx.lineTo(width - pad - 28, y);
  ctx.stroke();

  // Items header
  y += 24;
  ctx.fillStyle = '#5B6B73';
  ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ITEM DESCRIPTION', pad + 28, y);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', width - pad - 28, y);
  ctx.textAlign = 'left';

  // Items rows
  y += 14;
  for (const it of items) {
    y += 24;
    ctx.fillStyle = '#0F1F24';
    ctx.font = '600 16px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${it.product_name_gu} (${it.product_name_en})`.slice(0, 44), pad + 28, y);

    ctx.textAlign = 'right';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formatINR(it.line_total), width - pad - 28, y);
    ctx.textAlign = 'left';

    y += 20;
    ctx.fillStyle = '#5B6B73';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    const ratePart = it.rate_per_base ? ` × ${formatINR(it.rate_per_base)}` : '';
    ctx.fillText(`${it.qty_input} ${String(it.unit_input).toUpperCase()}${ratePart}`, pad + 28, y);

    y += 12;
    ctx.strokeStyle = '#EDF0F2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad + 28, y);
    ctx.lineTo(width - pad - 28, y);
    ctx.stroke();
  }

  // Grand Total Summary Box
  y += 22;
  ctx.fillStyle = '#FAFBFC';
  roundRect(ctx, pad + 24, y, cardW - 48, 82 + extraCashH, 12);
  ctx.fill();
  ctx.strokeStyle = '#DCE2E7';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const payLabel = String(sale.payment_method || 'PAID').toUpperCase();
  const badgeText =
    payLabel === 'UDHAR'
      ? 'UDHAR KHATA'
      : payLabel === 'ORDER COMPLETED' || payLabel === 'COMPLETED'
      ? 'PAID · COMPLETED'
      : `PAID · ${payLabel}`;
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  const badgeW = Math.max(128, Math.ceil(ctx.measureText(badgeText).width) + 28);
  ctx.fillStyle = payLabel === 'UDHAR' ? '#B45309' : '#15803D';
  roundRect(ctx, pad + 42, y + 25, badgeW, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, pad + 42 + badgeW / 2, y + 44);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#5B6B73';
  ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GRAND TOTAL', width - pad - 42, y + 28);
  ctx.fillStyle = '#0F1F24';
  ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatINR(sale.total_amount), width - pad - 42, y + 60);
  ctx.textAlign = 'left';

  if (extraCashH > 0) {
    ctx.fillStyle = '#5B6B73';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Cash Received: ${formatINR(sale.payment_details.cash_received)}   ·   Change: ${formatINR(
        sale.payment_details.change_returned
      )}`,
      pad + 42,
      y + 88
    );
  }

  y += 82 + extraCashH + 18;

  // Terms & Conditions
  if (hasTerms) {
    ctx.fillStyle = '#5B6B73';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TERMS & CONDITIONS', pad + 28, y + 6);
    ctx.font = '500 11px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
    const termLines = wrapTextLines(ctx, brand.shop_bill_terms, cardW - 56, 2);
    termLines.forEach((line, i) => {
      ctx.fillText(line, pad + 28, y + 22 + i * 15);
    });
    y += 52;
  }

  // Signature / Authorized Stamp line
  if (hasSignature) {
    const sigX = width - pad - 28;
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sigX - 190, y + 28);
    ctx.lineTo(sigX, y + 28);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F1F24';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(brand.shop_signature_label.slice(0, 38), sigX, y + 45);
    ctx.textAlign = 'left';
    y += 58;
  }

  // Footer greeting
  const footerText = brand.shop_bill_footer_note || 'આભાર! ફરી પધારજો 🙏';
  const footerY = height - pad - (brand.shop_show_powered_by ? 34 : 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = themeColor;
  ctx.font = '700 15px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(footerText.slice(0, 60), width / 2, footerY);

  if (brand.shop_show_powered_by) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Powered by DukaanOS', width / 2, footerY + 18);
  }
  ctx.textAlign = 'left';

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const dataUrl = canvas.toDataURL('image/png');
  const safeShop = (brand.shop_name_en || 'Bill').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20);
  const fileName = `${safeShop || 'Bill'}-${sale.bill_number || 'Receipt'}.png`;
  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;

  return { dataUrl, blob, file, fileName };
}
