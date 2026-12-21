import { api } from '../api';

// Multi-API waterfall:
//   1. Backend endpoint (Local MySQL DB -> Open Food Facts v2 -> Open Beauty Facts v2 -> Open Products Facts v2 -> UPCitemdb)
//   2. Client-side CORS-friendly fallback (Open Food Facts v2 -> Open Beauty Facts v2 -> Open Products Facts v2)
const OFF_TIMEOUT_MS = 5000;

const CLIENT_FALLBACK_APIS = [
  {
    url: (code) => `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    source: 'Open Food Facts',
    hint: '',
  },
  {
    url: (code) => `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    source: 'Open Beauty Facts',
    hint: 'soap shampoo cosmetic beauty personal care',
  },
  {
    url: (code) => `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
    source: 'Open Products Facts',
    hint: 'household cleaner detergent',
  },
];

function mapCategoryAndEmoji(rawCategories = [], rawCategoryText = '', productName = '', hint = '') {
  const hay = `${hint} ${rawCategories.join(' ')} ${rawCategoryText} ${productName}`.toLowerCase();

  if (/(soap|shampoo|conditioner|lotion|cream|lip|balm|face|body|hair|cosmetic|beauty|toothpaste|toothbrush|deodorant|perfume|sabun|personal)/.test(hay)) {
    if (/(toothbrush|toothpaste)/.test(hay)) return { category: 'Personal Care & Soap', emoji: '🪥' };
    if (/(shampoo|lotion|cream|conditioner|serum)/.test(hay)) return { category: 'Personal Care & Soap', emoji: '🧴' };
    return { category: 'Personal Care & Soap', emoji: '🧼' };
  }
  if (/(phenyl|cleaner|detergent|wash|bleach|dish|broom|mop|household|cleaning|sanitizer|floor|fabric)/.test(hay)) {
    return { category: 'Household & Cleaning', emoji: '🧹' };
  }
  if (/(oil|ghee|butter-oil|sunflower|groundnut|mustard-oil|tel)/.test(hay)) {
    return { category: 'Oil & Ghee', emoji: '🫗' };
  }
  if (/(almond|cashew|raisin|pistachio|walnut|nut|dry-fruit|badam|kaju|pista)/.test(hay)) {
    return { category: 'Dry Fruits', emoji: '🥜' };
  }
  if (/(spice|masala|turmeric|chilli|cumin|salt|sugar|jaggery|pepper|condiment)/.test(hay)) {
    return { category: 'Spices & Staples', emoji: '🧂' };
  }
  if (/(rice|wheat|flour|atta|besan|dal|lentil|grain|poha|suji|rava|pulse)/.test(hay)) {
    return { category: 'Grains & Dal', emoji: '🌾' };
  }
  if (/(chocolate|candy|sweet|biscuit|cookie|snack|chips|noodle|maggi|namkeen|wafer|cake|cola|soda|drink|juice|beverage)/.test(hay)) {
    return { category: 'Sweets & Snacks', emoji: '🍫' };
  }
  if (/(milk|dairy|butter|cheese|curd|tea|coffee)/.test(hay)) {
    return { category: 'Dairy & Daily', emoji: '🥛' };
  }
  return { category: 'Dairy & Daily', emoji: '🛒' };
}

function guessUnit(quantityText = '', category = '') {
  const q = String(quantityText || '').toLowerCase();
  if (/\b(ml|l|litre|liter)\b/.test(q) && /1\s*(l|litre|liter)/.test(q)) return 'litre';
  if (/\b(kg|kilo)\b/.test(q) && /^1(\.0)?\s*(kg|kilo)/.test(q.trim())) return 'kg';
  if ((category === 'Personal Care & Soap' || category === 'Household & Cleaning') && /(soap|bar|bottle|tube|ml)/.test(q)) {
    return 'piece';
  }
  return 'packet';
}

function cleanDisplayCase(text = '') {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return trimmed;
}

async function fetchOpenFactsDirect(code) {
  for (const cfg of CLIENT_FALLBACK_APIS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);
    try {
      const res = await fetch(cfg.url(code), { signal: controller.signal });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.status !== 1 || !data?.product) continue;

      const p = data.product;
      const rawName = cleanDisplayCase(p.product_name_en || p.product_name || '');
      const brand = (p.brands || '').split(',')[0].trim();
      const qty = String(p.quantity || '').trim();
      const categoriesText = String(p.categories || '').trim();
      const imageUrl = String(p.image_front_small_url || p.image_front_url || p.image_url || '').trim();

      if (!rawName && !brand) continue;

      let displayName = rawName || brand;
      if (brand && rawName && !rawName.toLowerCase().includes(brand.toLowerCase())) {
        displayName = `${brand} ${rawName}`;
      }
      if (qty && !displayName.toLowerCase().includes(qty.toLowerCase())) {
        displayName = `${displayName} (${qty})`;
      }

      const { category, emoji } = mapCategoryAndEmoji(
        p.categories_tags || [],
        categoriesText,
        displayName,
        cfg.hint
      );

      return {
        code: String(data.code || code),
        name_en: displayName.slice(0, 140),
        product_name: rawName,
        brand,
        quantity: qty,
        categories: categoriesText,
        category,
        emoji,
        base_unit: guessUnit(qty, category),
        image_url: imageUrl,
        source: cfg.source,
      };
    } catch {
      // Try next API in chain
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Full waterfall lookup:
 *   Returns { foundInDb: boolean, product: Product|null, suggestion: object|null }
 */
export async function lookupBarcodeWaterfall(barcode) {
  const code = String(barcode || '').trim();
  if (!/^[0-9A-Za-z-]{4,32}$/.test(code)) {
    return { foundInDb: false, product: null, suggestion: null };
  }

  try {
    const res = await api.lookupBarcodeWaterfall(code);
    if (res?.found_in_db && res?.product) {
      return { foundInDb: true, product: res.product, suggestion: null };
    }
    if (res?.suggestion) {
      return { foundInDb: false, product: null, suggestion: res.suggestion };
    }
    // Backend succeeded and checked all 4 external APIs cleanly
    return { foundInDb: false, product: null, suggestion: null };
  } catch {
    // Offline / backend fallback: run browser Open Food / Beauty / Products Facts chain
    if (/^[0-9]{6,14}$/.test(code)) {
      const suggestion = await fetchOpenFactsDirect(code);
      return { foundInDb: false, product: null, suggestion };
    }
    return { foundInDb: false, product: null, suggestion: null };
  }
}

export async function lookupOpenFoodFacts(barcode) {
  const res = await lookupBarcodeWaterfall(barcode);
  return res.suggestion || null;
}
