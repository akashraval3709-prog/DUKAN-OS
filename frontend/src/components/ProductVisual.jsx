import React, { useEffect, useState } from 'react';
import { getSmartProductBadge } from '../utils/productBadge';

/**
 * Recognizable product visual across POS, Inventory, Cart & Customer Storefront:
 *  - Shows real product photo (image_url) when available
 *  - Otherwise renders a crisp color-coded badge with icon + short product type tag (PEN/LIP/SOAP) + brand monogram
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
        ? 'w-8 h-8 rounded-lg object-cover bg-white border border-[#E4E8EC] shrink-0'
        : size === 'thumb'
        ? 'w-11 h-11 rounded-xl object-cover bg-white border border-[#E4E8EC] shrink-0'
        : 'w-full h-full object-contain bg-white p-1.5';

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
        <span className="text-sm leading-none -mt-1">{badge.emoji}</span>
        <span
          className="absolute bottom-0 inset-x-0 text-[7px] font-extrabold text-center leading-tight py-[1px] tracking-tighter"
          style={{ backgroundColor: badge.pill, color: badge.text }}
        >
          {badge.shortTag}·{badge.monogram}
        </span>
      </div>
    );
  }

  if (size === 'thumb') {
    return (
      <div
        className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 border relative overflow-hidden ${
          muted ? 'grayscale opacity-70' : ''
        }`}
        style={{ backgroundColor: badge.bg, borderColor: badge.border, color: badge.text }}
      >
        <span className="text-xl leading-none -mt-2">{badge.emoji}</span>
        <span
          className="absolute bottom-0 inset-x-0 text-[8px] font-extrabold text-center leading-tight py-[1.5px] tracking-tight"
          style={{ backgroundColor: badge.pill, color: badge.text }}
        >
          {badge.shortTag}·{badge.monogram}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full flex items-center justify-center relative ${muted ? 'grayscale opacity-70' : ''}`}
      style={{ backgroundColor: badge.bg }}
    >
      <div
        className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-2xl flex flex-col items-center justify-center border shadow-2xs transition-transform group-hover:scale-105 relative overflow-hidden"
        style={{ backgroundColor: '#FFFFFF', borderColor: badge.border, color: badge.text }}
      >
        <span className="text-2xl sm:text-3xl leading-none -mt-2">{badge.emoji}</span>
        <span
          className="absolute bottom-0 inset-x-0 text-[9px] font-extrabold text-center tracking-wide leading-tight py-[2px]"
          style={{ backgroundColor: badge.pill, color: badge.text }}
        >
          {badge.shortTag} · {badge.monogram}
        </span>
      </div>
    </div>
  );
}
