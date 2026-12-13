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

export async function generateBillImage(sale) {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with system fonts
    }
  }

  const items = sale.items || [];
  const width = 760;
  const headerH = 165;
  const metaH = 98;
  const rowH = 58;
  const itemsH = Math.max(items.length, 1) * rowH + 34;
  const extraCashH =
    sale.payment_method === 'cash' && sale.payment_details?.cash_received ? 36 : 0;
  const totalH = 115 + extraCashH;
  const footerH = 84;
  const height = headerH + metaH + itemsH + totalH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Outer canvas background (#EFEFEF)
  ctx.fillStyle = '#EFEFEF';
  ctx.fillRect(0, 0, width, height);

  // Main white receipt card
  const pad = 24;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, pad, pad, cardW, cardH, 24);
  ctx.fill();
  ctx.strokeStyle = '#E2E6E8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header block (#315762)
  ctx.save();
  roundRect(ctx, pad, pad, cardW, headerH - pad, 22);
  ctx.clip();
  ctx.fillStyle = '#315762';
  ctx.fillRect(pad, pad, cardW, headerH - pad);
  ctx.restore();
  // Square bottom of header
  ctx.fillStyle = '#315762';
  ctx.fillRect(pad, pad + 30, cardW, headerH - pad - 30);

  // Brand badge
  ctx.fillStyle = '#E9631A';
  roundRect(ctx, pad + 28, pad + 24, 114, 30, 15);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('DukaanOS', pad + 48, pad + 44);

  // Shop name Gujarati & English
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(sale.shop_name_gu || 'પટેલ કિરાણા સ્ટોર', pad + 28, pad + 90);

  ctx.fillStyle = '#D5E2E6';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  const shopSub = `${sale.shop_name_en || 'Patel Kirana Store'}${sale.shop_phone ? '  ·  Ph: ' + sale.shop_phone : ''}`;
  ctx.fillText(shopSub, pad + 28, pad + 118);

  // Meta bar
  let y = headerH + 28;
  ctx.fillStyle = '#647880';
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BILL / ORDER NO', pad + 28, y);
  ctx.fillText('CUSTOMER', pad + 260, y);
  ctx.textAlign = 'right';
  ctx.fillText('DATE', width - pad - 28, y);
  ctx.textAlign = 'left';

  y += 26;
  ctx.fillStyle = '#1B3138';
  ctx.font = 'bold 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(sale.bill_number || 'BILL', pad + 28, y);
  ctx.fillText((sale.customer_name || 'Walk-in Customer').slice(0, 24), pad + 260, y);
  ctx.textAlign = 'right';
  const dateStr = sale.created_at
    ? new Date(sale.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  ctx.fillText(dateStr, width - pad - 28, y);
  ctx.textAlign = 'left';

  // Dashed divider
  y += 24;
  ctx.strokeStyle = '#CBD5E1';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(pad + 28, y);
  ctx.lineTo(width - pad - 28, y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Items header
  y += 28;
  ctx.fillStyle = '#647880';
  ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ITEM (વસ્તુ)', pad + 28, y);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', width - pad - 28, y);
  ctx.textAlign = 'left';

  // Items rows
  y += 18;
  for (const it of items) {
    y += 24;
    ctx.fillStyle = '#1B3138';
    ctx.font = 'bold 17px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${it.product_name_gu} (${it.product_name_en})`.slice(0, 44), pad + 28, y);

    ctx.textAlign = 'right';
    ctx.font = 'bold 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formatINR(it.line_total), width - pad - 28, y);
    ctx.textAlign = 'left';

    y += 22;
    ctx.fillStyle = '#647880';
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    const ratePart = it.rate_per_base ? ` × ${formatINR(it.rate_per_base)}` : '';
    ctx.fillText(`${it.qty_input} ${String(it.unit_input).toUpperCase()}${ratePart}`, pad + 28, y);

    y += 12;
    ctx.strokeStyle = '#EFEFEF';
    ctx.beginPath();
    ctx.moveTo(pad + 28, y);
    ctx.lineTo(width - pad - 28, y);
    ctx.stroke();
  }

  // Total Box
  y += 24;
  ctx.fillStyle = '#FDF0E8';
  roundRect(ctx, pad + 24, y, cardW - 48, 86 + extraCashH, 16);
  ctx.fill();
  ctx.strokeStyle = '#FDBA74';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const payLabel = String(sale.payment_method || 'PAID').toUpperCase();
  const badgeText =
    payLabel === 'UDHAR'
      ? 'UDHAR KHATA'
      : payLabel === 'ORDER COMPLETED' || payLabel === 'COMPLETED'
      ? 'PAID · COMPLETED'
      : `PAID · ${payLabel}`;
  ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
  const badgeW = Math.max(136, Math.ceil(ctx.measureText(badgeText).width) + 36);
  ctx.fillStyle = payLabel === 'UDHAR' ? '#D97706' : '#15803D';
  roundRect(ctx, pad + 44, y + 22, badgeW, 34, 17);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, pad + 44 + badgeW / 2, y + 44);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#647880';
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GRAND TOTAL', width - pad - 44, y + 28);
  ctx.fillStyle = '#1B3138';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatINR(sale.total_amount), width - pad - 44, y + 64);
  ctx.textAlign = 'left';

  if (extraCashH > 0) {
    ctx.fillStyle = '#315762';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Cash Given: ${formatINR(sale.payment_details.cash_received)}   |   Return Change: ${formatINR(
        sale.payment_details.change_returned
      )}`,
      pad + 44,
      y + 92
    );
  }

  // Footer
  const footerY = height - pad - 24;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#315762';
  ctx.font = 'bold 16px "Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('આભાર! ફરી પધારજો 🙏   ·   Generated by DukaanOS', width / 2, footerY);
  ctx.textAlign = 'left';

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const dataUrl = canvas.toDataURL('image/png');
  const fileName = `DukaanOS-${sale.bill_number || 'Bill'}.png`;
  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;

  return { dataUrl, blob, file, fileName };
}
