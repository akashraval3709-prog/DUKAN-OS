export const ORDER_CART_QR_PREFIX = 'DUKAANOS_CART:';
export const ORDER_NUM_QR_PREFIX = 'DUKAANOS_ORDER:';

/**
 * Encodes a customer cart into a compact self-contained QR string.
 * No database row is created until the shopkeeper actually scans this QR!
 */
export function encodeCartOrderQr({ refCode, customer_name, customer_phone, pickup_note, items }) {
  const payload = {
    v: 1,
    r: String(refCode || '').slice(0, 12),
    n: String(customer_name || '').trim().slice(0, 80),
    p: String(customer_phone || '').trim().slice(0, 20),
    m: String(pickup_note || '').trim().slice(0, 80),
    i: (items || []).map((it) => [
      Number(it.product?.id ?? it.product_id),
      Number(it.qty_input),
      String(it.unit_input || 'piece').toLowerCase(),
    ]),
  };
  return `${ORDER_CART_QR_PREFIX}${JSON.stringify(payload)}`;
}

/**
 * Parses a scanned QR string into either:
 *  - { type: 'cart', refCode, customer_name, customer_phone, pickup_note, items: [{product_id, qty_input, unit_input}] }
 *  - { type: 'order_number', orderNumber }
 *  - null (not an order QR)
 */
export function parseScannedOrderQr(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return null;

  if (clean.startsWith(ORDER_CART_QR_PREFIX)) {
    try {
      const jsonStr = clean.slice(ORDER_CART_QR_PREFIX.length);
      const data = JSON.parse(jsonStr);
      if (!data || !Array.isArray(data.i) || data.i.length === 0) return null;
      const items = data.i
        .map((row) => ({
          product_id: Number(row[0]),
          qty_input: Number(row[1]),
          unit_input: String(row[2] || 'piece').toLowerCase(),
        }))
        .filter((it) => Number.isInteger(it.product_id) && it.product_id > 0 && Number.isFinite(it.qty_input) && it.qty_input > 0);
      if (items.length === 0) return null;
      return {
        type: 'cart',
        refCode: data.r || 'QR',
        customer_name: String(data.n || 'Walk-in Customer').trim() || 'Walk-in Customer',
        customer_phone: String(data.p || '').trim(),
        pickup_note: String(data.m || 'Counter QR Pickup').trim(),
        items,
      };
    } catch {
      return null;
    }
  }

  if (clean.toUpperCase().startsWith(ORDER_NUM_QR_PREFIX)) {
    const orderNumber = clean.slice(ORDER_NUM_QR_PREFIX.length).trim();
    return orderNumber ? { type: 'order_number', orderNumber } : null;
  }

  if (/^ORD-\d+$/i.test(clean)) {
    return { type: 'order_number', orderNumber: clean.toUpperCase() };
  }

  return null;
}

/**
 * Helper used by shopkeeper scanners (Dashboard, Orders, POS):
 *  - If DUKAANOS_CART QR -> creates real order in backend NOW (only upon scan!)
 *  - If legacy ORD-501 QR -> looks up existing order
 */
export async function resolveOrCreateOrderFromQr(api, rawText) {
  const parsed = parseScannedOrderQr(rawText);
  if (!parsed) return null;

  if (parsed.type === 'cart') {
    if (!parsed.customer_phone || parsed.customer_phone.replace(/\D/g, '').length < 8) {
      throw new Error('Customer phone number missing inside QR code.');
    }
    const created = await api.createOrder({
      customer_name: parsed.customer_name,
      customer_phone: parsed.customer_phone,
      pickup_note: parsed.pickup_note || `QR Pass ${parsed.refCode}`,
      items: parsed.items,
    });
    return created;
  }

  return await api.getOrderByNumber(parsed.orderNumber);
}
