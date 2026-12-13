export const UNIT_OPTIONS = {
  kg: [
    { value: 'kg', label: 'KG' },
    { value: 'gram', label: 'Gram' },
  ],
  litre: [
    { value: 'litre', label: 'Litre' },
    { value: 'ml', label: 'ML' },
  ],
  piece: [{ value: 'piece', label: 'Piece' }],
  packet: [{ value: 'packet', label: 'Packet' }],
};

export const QUICK_WEIGHTS = {
  kg: [
    { label: '250g', qty: 250, unit: 'gram' },
    { label: '500g', qty: 500, unit: 'gram' },
    { label: '1 KG', qty: 1, unit: 'kg' },
    { label: '2 KG', qty: 2, unit: 'kg' },
  ],
  litre: [
    { label: '250ml', qty: 250, unit: 'ml' },
    { label: '500ml', qty: 500, unit: 'ml' },
    { label: '1 L', qty: 1, unit: 'litre' },
    { label: '2 L', qty: 2, unit: 'litre' },
  ],
  piece: [
    { label: '1 Pc', qty: 1, unit: 'piece' },
    { label: '2 Pc', qty: 2, unit: 'piece' },
    { label: '5 Pc', qty: 5, unit: 'piece' },
  ],
  packet: [
    { label: '1 Pkt', qty: 1, unit: 'packet' },
    { label: '2 Pkt', qty: 2, unit: 'packet' },
    { label: '5 Pkt', qty: 5, unit: 'packet' },
  ],
};

export function toBaseQty(qty, inputUnit, baseUnit) {
  const q = Number(qty) || 0;
  if (inputUnit === baseUnit) return q;
  if (baseUnit === 'kg' && inputUnit === 'gram') return q / 1000;
  if (baseUnit === 'litre' && inputUnit === 'ml') return q / 1000;
  return q;
}

export function calcLineTotal(qty, inputUnit, product) {
  const baseQty = toBaseQty(qty, inputUnit, product.base_unit);
  return Math.round(baseQty * Number(product.selling_price) * 100) / 100;
}

export function formatINR(amount) {
  const n = Number(amount || 0);
  return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

export function formatStock(qty, baseUnit) {
  const n = Number(qty || 0);
  const label = baseUnit.toUpperCase();
  return `${Number(n.toFixed(3))} ${label}`;
}
