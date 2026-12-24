import React, { useEffect, useState } from 'react';
import { Layers, PackagePlus, X } from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { UNIT_OPTIONS, formatINR, formatStock } from '../utils/units';

export default function QuickStockInModal({ product, onClose, onSaved }) {
  const { lang } = useLang();
  const isGu = lang === 'gu';

  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('piece');
  const [priceMode, setPriceMode] = useState('same'); // 'same' | 'new_batch'
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!product) return;
    setQty('');
    setUnit(product.base_unit || 'piece');
    setPriceMode('same');
    setPurchasePrice(String(product.purchase_price ?? ''));
    setSellingPrice(String(product.selling_price ?? ''));
    setExpiryDate('');
    setError('');
  }, [product]);

  if (!product) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericQty = Number(qty);
    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      setError(isGu ? 'કૃપા કરીને સાચો જથ્થો (0 થી વધારે) લખો.' : 'Please enter a valid quantity greater than 0.');
      return;
    }
    if (priceMode === 'new_batch' && (!Number.isFinite(Number(sellingPrice)) || Number(sellingPrice) <= 0)) {
      setError(isGu ? 'કૃપા કરીને નવો વેચાણ ભાવ / MRP લખો.' : 'Please enter a valid new selling price / MRP.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const body = {
        qty: numericQty,
        unit,
        price_mode: priceMode,
        purchase_price: purchasePrice !== '' ? Number(purchasePrice) : null,
        note: priceMode === 'new_batch' ? 'Quick stock-in from billing (New Batch)' : 'Quick stock-in from billing',
      };
      if (priceMode === 'new_batch') {
        body.selling_price = Number(sellingPrice);
        body.expiry_date = expiryDate.trim() || null;
      }
      const updated = await api.stockIn(product.id, body);
      await onSaved?.(updated);
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60  p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl max-w-sm w-full border border-[#E3E6E4] shadow-lg overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#E3E6E4] bg-[#F9FAFA] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold font-medium text-[#C2410C] flex items-center gap-1">
              <PackagePlus className="w-3.5 h-3.5" />
              <span>{isGu ? 'ઝડપી માલ ઉમેરો' : 'Quick Add Stock'}</span>
            </div>
            <div className="text-sm font-semibold text-[#161B1A] truncate">
              {product.name_gu} ({product.name_en})
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#4F5856] hover:text-[#161B1A]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
              {error}
            </div>
          )}

          <div className="p-2.5 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] flex items-center justify-between">
            <span>
              {isGu ? 'હાલનો સ્ટોક:' : 'Current Stock:'}{' '}
              <strong className={Number(product.stock_qty) <= 0 ? 'text-[#B91C1C]' : 'text-[#161B1A]'}>
                {formatStock(product.stock_qty, product.base_unit)}
              </strong>
            </span>
            <span className="font-semibold text-[#1B3A3D]">
              MRP: {formatINR(product.selling_price)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4]">
            <button
              type="button"
              onClick={() => setPriceMode('same')}
              className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition ${
                priceMode === 'same' ? 'bg-white text-[#161B1A] shadow-2xs' : 'text-[#4F5856]'
              }`}
            >
              {isGu ? `એજ ભાવ (${formatINR(product.selling_price)})` : `Same (${formatINR(product.selling_price)})`}
            </button>
            <button
              type="button"
              onClick={() => setPriceMode('new_batch')}
              className={`py-1.5 px-2 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition ${
                priceMode === 'new_batch' ? 'bg-[#C2410C] text-white' : 'text-[#4F5856]'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>{isGu ? 'નવો ભાવ / બેચ' : 'New Batch'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="font-medium text-[#4F5856]">
                {isGu ? 'ઉમેરવાનો જથ્થો *' : 'Quantity to Add *'}
              </label>
              <input
                type="number"
                autoFocus
                required
                min="0.01"
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder={isGu ? 'દા.ત. 20' : 'e.g. 20'}
                className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-2.5 py-2 font-semibold"
              />
            </div>
            <div>
              <label className="font-medium text-[#4F5856]">{isGu ? 'એકમ' : 'Unit'}</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-2.5 py-2 bg-white"
              >
                {(UNIT_OPTIONS[product.base_unit] || [{ value: product.base_unit, label: product.base_unit }]).map(
                  (u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          {priceMode === 'new_batch' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-medium text-[#4F5856]">{isGu ? 'નવો ખરીદ ભાવ (₹)' : 'New Buy (₹)'}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-2.5 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#C2410C]">{isGu ? 'નવો MRP / ભાવ (₹) *' : 'New MRP (₹) *'}</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#C2410C]/50 px-2.5 py-2 font-semibold"
                />
              </div>
              <div className="col-span-2">
                <label className="font-medium text-[#4F5856]">
                  {isGu ? 'એક્સપાયરી તારીખ (વૈકલ્પિક)' : 'Expiry Date (Optional)'}
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-2.5 py-2"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-lg bg-[#F6F7F6] hover:bg-[#ECEFED] text-[#1B3A3D] font-semibold"
            >
              {isGu ? 'રદ કરો' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white font-semibold transition"
            >
              {saving
                ? isGu
                  ? 'સાચવી રહ્યા છીએ...'
                  : 'Saving...'
                : isGu
                ? 'સ્ટોક ઉમેરો અને ચાલુ રાખો'
                : 'Save Stock & Continue'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
