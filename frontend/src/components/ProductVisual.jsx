import React, { useEffect, useState } from 'react';
import {
  Candy,
  Coffee,
  Cookie,
  Droplets,
  Flame,
  Leaf,
  Milk,
  Package,
  ShoppingBasket,
  Soup,
  Utensils,
  Wheat,
} from 'lucide-react';

const CATEGORY_STYLES = {
  'Grains & Dal': { bg: '#FBF6EE', border: '#EFE2CD', iconColor: '#A16207', badgeBg: '#F3E8D4', Icon: Wheat },
  'Oil & Ghee': { bg: '#FEF9EC', border: '#F5E4B8', iconColor: '#B45309', badgeBg: '#F9EBC4', Icon: Droplets },
  'Spices & Staples': { bg: '#FDF3F0', border: '#F2D6CE', iconColor: '#C2410C', badgeBg: '#F8DFD8', Icon: Flame },
  'Dry Fruits': { bg: '#F6F2EE', border: '#E4DAD0', iconColor: '#78350F', badgeBg: '#EAE0D5', Icon: Leaf },
  'Sweets & Snacks': { bg: '#FDF2F4', border: '#F3D5DC', iconColor: '#9F1239', badgeBg: '#F8E0E6', Icon: Cookie },
  'Dairy & Daily': { bg: '#F1F6FB', border: '#D5E4F2', iconColor: '#1E40AF', badgeBg: '#DFECF8', Icon: Milk },
  'Personal Care & Soap': { bg: '#EEF9F7', border: '#CBECE6', iconColor: '#0F766E', badgeBg: '#D8F3EE', Icon: Package },
  'Household & Cleaning': { bg: '#F3F6FA', border: '#D8E1EC', iconColor: '#315762', badgeBg: '#E4EBF3', Icon: Package },
};

const DEFAULT_STYLE = {
  bg: '#F4F6F8',
  border: '#E4E8EC',
  iconColor: '#315762',
  badgeBg: '#E7ECF0',
  Icon: ShoppingBasket,
};

function pickProductIcon(product, fallbackIcon) {
  const hay = `${product?.name_en || ''} ${product?.category || ''}`.toLowerCase();
  if (/(tea|chai|coffee)/.test(hay)) return Coffee;
  if (/(oil|ghee|milk|curd|buttermilk|water|juice)/.test(hay)) return Droplets;
  if (/(rice|wheat|atta|flour|suji|rava|poha|besan|grain)/.test(hay)) return Wheat;
  if (/(dal|lentil|soup|mix|noodle|maggi)/.test(hay)) return Soup;
  if (/(chilli|turmeric|spice|masala|pepper|cumin|jeera|mustard|rai)/.test(hay)) return Flame;
  if (/(biscuit|cookie|parle|wafer|chips|snack|namkeen)/.test(hay)) return Cookie;
  if (/(chocolate|candy|sweet|ladoo|katli|papdi|jamun|butter)/.test(hay)) return Candy;
  if (/(soap|toothpaste|colgate|salt|sugar|jaggery|shampoo|detergent|cleaner|phenyl)/.test(hay)) return Package;
  if (/(almond|cashew|raisin|pista|walnut|kaju|badam|akhrot)/.test(hay)) return Leaf;
  if (/(food|pack)/.test(hay)) return Utensils;
  return fallbackIcon;
}

/**
 * Clean enterprise product visual:
 *  - Renders real product image if product.image_url is provided (with safe icon fallback on load error)
 *  - Otherwise renders a crisp category-coded Lucide vector icon
 */
export default function ProductVisual({ product, size = 'card' }) {
  const style = CATEGORY_STYLES[product?.category] || DEFAULT_STYLE;
  const Icon = pickProductIcon(product, style.Icon);
  const imgUrl = product?.image_url;
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [imgUrl]);

  if (imgUrl && !imgBroken) {
    return (
      <img
        src={imgUrl}
        alt={product?.name_en || product?.name_gu || 'Product'}
        onError={() => setImgBroken(true)}
        className={
          size === 'thumb'
            ? 'w-10 h-10 rounded-lg object-cover bg-white border border-[#E4E8EC] shrink-0'
            : 'w-full h-full object-contain bg-white p-1.5'
        }
        loading="lazy"
      />
    );
  }

  if (size === 'thumb') {
    return (
      <div
        className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border"
        style={{ backgroundColor: style.bg, borderColor: style.border, color: style.iconColor }}
      >
        <Icon className="w-5 h-5 stroke-[1.75]" />
      </div>
    );
  }

  return (
    <div
      className="w-full h-full flex items-center justify-center relative"
      style={{ backgroundColor: style.bg }}
    >
      <div
        className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center border shadow-2xs transition-transform group-hover:scale-105"
        style={{ backgroundColor: '#FFFFFF', borderColor: style.border, color: style.iconColor }}
      >
        <Icon className="w-7 h-7 sm:w-8 sm:h-8 stroke-[1.6]" />
      </div>
    </div>
  );
}
