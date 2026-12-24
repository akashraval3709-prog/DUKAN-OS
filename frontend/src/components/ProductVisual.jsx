import React, { useEffect, useState } from 'react';
import { getSmartProductBadge } from '../utils/productBadge';

/**
 * Product visual across POS, Inventory, Cart & Customer Storefront:
 *  - Shows real product photo (image_url) when available
 *  - Otherwise renders a clean typographic category badge with short type tag + brand monogram
 */
export default function ProductVisual({ product, size = 'card', muted = false }) {
  const badge = getSmartProductBadge(product);
  const imgUrl = product?.image_url;
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [imgUrl]);

  if (imgUrl && !imgBroken) {
    const sizeCls =
      size === 'mini'
        ? 'w-9 h-9 rounded-lg object-cover bg-white border border-[#E3E6E4] shrink-0'
        : size === 'thumb'
        ? 'w-11 h-11 rounded-lg object-cover bg-white border border-[#E3E6E4] shrink-0'
        : 'w-full h-full object-contain bg-white p-2';

    return (
      <img
        src={imgUrl}
        alt={product?.name_en || product?.name_gu || 'Product'}
        onError={() => setImgBroken(true)}
        className={`${sizeCls} ${muted ? 'grayscale opacity-70' : ''}`}
        loading="lazy"
      />
    );
  }

  if (size === 'mini') {
    return (
      <div
        className={`w-9 h-9 rounded-lg flex flex-col items-center justify-center shrink-0 border relative overflow-hidden ${
          muted ? 'grayscale opacity-70' : ''
        }`}
        style={{ backgroundColor: badge.bg, borderColor: badge.border, color: badge.text }}
      >
        <span className="text-[11px] font-semibold leading-none">{badge.monogram}</span>
        <span className="text-[9px] leading-none opacity-75 mt-0.5">{badge.shortTag}</span>
      </div>
    );
  }

  if (size === 'thumb') {
    return (
      <div
        className={`w-11 h-11 rounded-lg flex flex-col items-center justify-center shrink-0 border relative overflow-hidden ${
          muted ? 'grayscale opacity-70' : ''
        }`}
        style={{ backgroundColor: badge.bg, borderColor: badge.border, color: badge.text }}
      >
        <span className="text-xs font-semibold leading-none">{badge.monogram}</span>
        <span className="text-[10px] leading-none opacity-75 mt-0.5">{badge.shortTag}</span>
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full flex items-center justify-center ${muted ? 'grayscale opacity-70' : ''}`}
      style={{ backgroundColor: badge.bg }}
    >
      <div
        className="w-16 h-16 rounded-xl flex flex-col items-center justify-center border bg-white"
        style={{ borderColor: badge.border, color: badge.text }}
      >
        <span className="text-lg font-semibold leading-none tracking-tight">{badge.monogram}</span>
        <span className="text-[11px] font-medium leading-none opacity-75 mt-1">{badge.shortTag}</span>
      </div>
    </div>
  );
}
