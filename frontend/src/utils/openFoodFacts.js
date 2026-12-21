// Free, no-API-key Open Food Facts v0 API ONLY:
// https://world.openfoodfacts.org/api/v0/product/{barcode}.json
const OFF_TIMEOUT_MS = 8000;
const OFF_V0_BASE_URL = 'https://world.openfoodfacts.org/api/v0/product';

function mapCategoryAndEmoji(rawCategories = [], rawCategoryText = '', productName = '') {
  const hay = `${rawCategories.join(' ')} ${rawCategoryText} ${productName}`.toLowerCase();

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
  if (/(chocolate|candy|sweet|biscuit|cookie|snack|chips|noodle|maggi|namkeen|wafer|cake)/.test(hay)) {
    return { category: 'Sweets & Snacks', emoji: '🍫' };
  }
  if (/(milk|dairy|butter|cheese|curd|tea|coffee|soap|toothpaste|shampoo|detergent|beverage|drink)/.test(hay)) {
    return { category: 'Dairy & Daily', emoji: '🥛' };
  }
  return { category: 'Dairy & Daily', emoji: '🛒' };
}

function guessUnit(quantityText = '') {
  const q = String(quantityText || '').toLowerCase();
  if (/\b(ml|l|litre|liter)\b/.test(q) && /1\s*(l|litre|liter)/.test(q)) return 'litre';
  if (/\b(kg|kilo)\b/.test(q) && /^1(\.0)?\s*(kg|kilo)/.test(q.trim())) return 'kg';
  return 'packet';
}

function cleanDisplayCase(text = '') {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  // Title-case all-lowercase names like "maggi" -> "Maggi" while keeping mixed-case brands intact
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return trimmed;
}

export async function lookupOpenFoodFacts(barcode) {
  const code = String(barcode || '').trim();
  if (!/^[0-9]{6,14}$/.test(code)) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);

  try {
    const res = await fetch(`${OFF_V0_BASE_URL}/${encodeURIComponent(code)}.json`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.status !== 1 || !data?.product) return null;

    const p = data.product;
    const rawName = cleanDisplayCase(p.product_name_en || p.product_name || '');
    const brand = (p.brands || '').split(',')[0].trim();
    const qty = String(p.quantity || '').trim();
    const categoriesText = String(p.categories || '').trim();
    const imageUrl = String(p.image_front_small_url || p.image_front_url || p.image_url || '').trim();

    if (!rawName && !brand) return null;

    let displayName = rawName || brand;
    if (brand && rawName && !rawName.toLowerCase().includes(brand.toLowerCase())) {
      displayName = `${brand} ${rawName}`;
    }
    if (qty && !displayName.toLowerCase().includes(qty.toLowerCase())) {
      displayName = `${displayName} (${qty})`;
    }

    const { category, emoji } = mapCategoryAndEmoji(p.categories_tags || [], categoriesText, displayName);
    return {
      code: String(data.code || code),
      name_en: displayName.slice(0, 140),
      product_name: rawName,
      brand,
      quantity: qty,
      categories: categoriesText,
      category,
      emoji,
      base_unit: guessUnit(qty),
      image_url: imageUrl,
      countries: String(p.countries || '').trim(),
      source: 'Open Food Facts v0',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
