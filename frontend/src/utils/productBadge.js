// Strict word-boundary smart product badge & category detection engine

const KEYWORD_RULES = [
  {
    re: /\b(ballpen|ball\s*pen|gel\s*pen|pen|pencil|marker|highlighter|eraser|sharpener|ruler|notebook|diary|register|folder|glue|tape|stapler|stationery|reynolds|goldex|cello\s*pen)\b|પેન|પેન્સિલ|નોટબુક/i,
    emoji: '🖊️',
    shortTag: 'PEN',
    category: 'Stationery & General',
    unit: 'piece',
    bg: '#EFF6FF',
    border: '#93C5FD',
    text: '#1D4ED8',
    pill: '#DBEAFE',
  },
  {
    re: /\b(battery|batteries|cell|bulb|led\s*bulb|tube\s*light|charger|cable|plug|switch|torch|eveready|duracell|nippo)\b|બેટરી|બલ્બ/i,
    emoji: '🔋',
    shortTag: 'ELEC',
    category: 'Electrical & Home',
    unit: 'piece',
    bg: '#FFFBEB',
    border: '#FCD34D',
    text: '#B45309',
    pill: '#FEF3C7',
  },
  {
    re: /\b(agarbatti|incense|dhoop|kapoor|camphor|diya|matchbox|machis|pooja|puja|kumkum|chandan)\b|અગરબત્તી|કપૂર|દીવો/i,
    emoji: '🪔',
    shortTag: 'POOJA',
    category: 'Pooja & Festive',
    unit: 'packet',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
  {
    re: /\b(lip\s*balm|lip\s*bam|lip\s*guard|lipstick|lip\s*gloss|vaseline|chapstick)\b|લિપ/i,
    emoji: '💄',
    shortTag: 'LIP',
    category: 'Personal Care & Soap',
    unit: 'piece',
    bg: '#FFF1F2',
    border: '#FDA4AF',
    text: '#BE123C',
    pill: '#FFE4E6',
  },
  {
    re: /\b(strawberry|cherry|raspberry|berry)\b|સ્ટ્રોબેરી/i,
    emoji: '🍓',
    shortTag: 'BERRY',
    category: 'Personal Care & Soap',
    unit: 'piece',
    bg: '#FDF2F8',
    border: '#F9A8D4',
    text: '#9D174D',
    pill: '#FCE7F3',
  },
  {
    re: /\b(shampoo|conditioner|hair\s*oil|serum|face\s*wash|cream|lotion|moisturizer|sunscreen)\b|શેમ્પૂ|ક્રીમ/i,
    emoji: '🧴',
    shortTag: 'SHMP',
    category: 'Personal Care & Soap',
    unit: 'piece',
    bg: '#F0FDFA',
    border: '#5EEAD4',
    text: '#0F766E',
    pill: '#CCFBF1',
  },
  {
    re: /\b(soap|sabu|sabun|lifebuoy|dettol|lux|dove|santoor|cinthol|pears|bath\s*bar)\b|સાબુ/i,
    emoji: '🧼',
    shortTag: 'SOAP',
    category: 'Personal Care & Soap',
    unit: 'piece',
    bg: '#ECFDF5',
    border: '#6EE7B7',
    text: '#047857',
    pill: '#D1FAE5',
  },
  {
    re: /\b(toothpaste|toothbrush|colgate|pepsodent|closeup|sensodyne)\b|ટૂથપેસ્ટ/i,
    emoji: '🪥',
    shortTag: 'ORAL',
    category: 'Personal Care & Soap',
    unit: 'piece',
    bg: '#EFF6FF',
    border: '#93C5FD',
    text: '#1E40AF',
    pill: '#DBEAFE',
  },
  {
    re: /\b(phenyl|cleaner|lizol|harpic|vim|detergent|surf|tide|ariel|rin|nirma|ghadi|bleach|broom|mop|sanitizer)\b|ફિનાઇલ|ક્લીનર/i,
    emoji: '🧹',
    shortTag: 'CLEAN',
    category: 'Household & Cleaning',
    unit: 'piece',
    bg: '#F0F9FF',
    border: '#7DD3FC',
    text: '#0369A1',
    pill: '#E0F2FE',
  },
  {
    re: /\b(chocolate|dairy\s*milk|kitkat|perk|snickers|cadbury|bournville|cocoa)\b|ચોકલેટ/i,
    emoji: '🍫',
    shortTag: 'CHOC',
    category: 'Sweets & Snacks',
    unit: 'piece',
    bg: '#FAF5F0',
    border: '#D6B89C',
    text: '#6B3410',
    pill: '#EFE4D8',
  },
  {
    re: /\b(wafer|wafers|chips|balaji|lays|kurkure|bingo|namkeen|bhujia|sev|chevdo|gathiya|farsan)\b|વેફર|ચેવડો|ફરસાણ/i,
    emoji: '🥔',
    shortTag: 'CHIP',
    category: 'Sweets & Snacks',
    unit: 'packet',
    bg: '#FEFCE8',
    border: '#FDE047',
    text: '#854D0E',
    pill: '#FEF08A',
  },
  {
    re: /\b(biscuit|biscuits|parle|oreo|marie|monaco|krackjack|good\s*day|bourbon|cookie|rusk|khari)\b|બિસ્કિટ/i,
    emoji: '🍪',
    shortTag: 'BISC',
    category: 'Dairy & Daily',
    unit: 'packet',
    bg: '#FFFBEB',
    border: '#FCD34D',
    text: '#B45309',
    pill: '#FEF3C7',
  },
  {
    re: /\b(noodle|noodles|maggi|yippee|pasta|macaroni|vermicelli)\b|નૂડલ્સ|મેગી/i,
    emoji: '🍜',
    shortTag: 'NOOD',
    category: 'Sweets & Snacks',
    unit: 'packet',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
  {
    re: /\b(tea|chai|wagh\s*bakri|red\s*label|tata\s*tea|coffee|nescafe|bru)\b|ચા|કોફી/i,
    emoji: '🍵',
    shortTag: 'TEA',
    category: 'Dairy & Daily',
    unit: 'kg',
    bg: '#F0FDF4',
    border: '#86EFAC',
    text: '#166534',
    pill: '#DCFCE7',
  },
  {
    re: /\b(milk|amul\s*gold|amul\s*taaza|curd|dahi|lassi|chaas|buttermilk|paneer|cheese)\b|દૂધ|છાશ/i,
    emoji: '🥛',
    shortTag: 'MILK',
    category: 'Dairy & Daily',
    unit: 'litre',
    bg: '#EFF6FF',
    border: '#93C5FD',
    text: '#1E40AF',
    pill: '#DBEAFE',
  },
  {
    re: /\b(butter|ghee)\b|બટર|ઘી/i,
    emoji: '🧈',
    shortTag: 'GHEE',
    category: 'Oil & Ghee',
    unit: 'litre',
    bg: '#FEFCE8',
    border: '#FCD34D',
    text: '#A16207',
    pill: '#FEF3C7',
  },
  {
    re: /\b(oil|groundnut\s*oil|cottonseed\s*oil|sunflower|fortune)\b|તેલ|સીંગતેલ|કપાસિયા/i,
    emoji: '🫗',
    shortTag: 'OIL',
    category: 'Oil & Ghee',
    unit: 'litre',
    bg: '#FFFBEB',
    border: '#FCD34D',
    text: '#92400E',
    pill: '#FEF3C7',
  },
  {
    re: /\b(chilli|mirch|masala|garam\s*masala|pepper|spice)\b|મરચું|મસાલા/i,
    emoji: '🌶️',
    shortTag: 'SPCE',
    category: 'Spices & Staples',
    unit: 'kg',
    bg: '#FEF2F2',
    border: '#FCA5A5',
    text: '#B91C1C',
    pill: '#FEE2E2',
  },
  {
    re: /\b(turmeric|haldi)\b|હળદર/i,
    emoji: '🧡',
    shortTag: 'HLDI',
    category: 'Spices & Staples',
    unit: 'kg',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
  {
    re: /\b(jeera|cumin|dhana|coriander|mustard\s*seeds|rai|elaichi|cardamom|saunf)\b|જીરું|ધાણા|રાઈ/i,
    emoji: '🌿',
    shortTag: 'HERB',
    category: 'Spices & Staples',
    unit: 'kg',
    bg: '#F0FDF4',
    border: '#86EFAC',
    text: '#15803D',
    pill: '#DCFCE7',
  },
  {
    re: /\b(mango|frooti|maaza|slice|lemon|nimbu|juice|pepsi|coke|cola|sprite|thums|fanta|soda|drink)\b|શરબત|સોડા/i,
    emoji: '🥤',
    shortTag: 'DRNK',
    category: 'Sweets & Snacks',
    unit: 'piece',
    bg: '#ECFEFF',
    border: '#67E8F9',
    text: '#0E7490',
    pill: '#CFFAFE',
  },
  {
    re: /\b(rice|basmati|kolam|poha|mamra)\b|ચોખા|પૌઆ/i,
    emoji: '🍚',
    shortTag: 'RICE',
    category: 'Grains & Dal',
    unit: 'kg',
    bg: '#F8FAFC',
    border: '#CBD5E1',
    text: '#334155',
    pill: '#E2E8F0',
  },
  {
    re: /\b(wheat|atta|flour|besan|maida|suji|rava)\b|ઘઉં|લોટ|બેસન|રવો|સોજી/i,
    emoji: '🌾',
    shortTag: 'GRAIN',
    category: 'Grains & Dal',
    unit: 'kg',
    bg: '#FEFCE8',
    border: '#FDE047',
    text: '#854D0E',
    pill: '#FEF9C3',
  },
  {
    re: /\b(dal|toor|tuver|moong|chana|urad|rajma|chole)\b|દાળ/i,
    emoji: '🥣',
    shortTag: 'DAL',
    category: 'Grains & Dal',
    unit: 'kg',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#9A3412',
    pill: '#FFEDD5',
  },
  {
    re: /\b(sugar|salt|jaggery|gol)\b|ખાંડ|મીઠું|ગોળ/i,
    emoji: '🧂',
    shortTag: 'SALT',
    category: 'Spices & Staples',
    unit: 'kg',
    bg: '#F5F5F4',
    border: '#D6D3D1',
    text: '#44403C',
    pill: '#E7E5E4',
  },
  {
    re: /\b(kaju|cashew|badam|almond|pista|pistachio|walnut|akhrot|kismis|raisin|dates|khajur)\b|કાજુ|બદામ|પિસ્તા|અખરોટ|દ્રાક્ષ/i,
    emoji: '🥜',
    shortTag: 'NUTS',
    category: 'Dry Fruits',
    unit: 'kg',
    bg: '#F6EFEA',
    border: '#D6BBA8',
    text: '#7C2D12',
    pill: '#EDE0D4',
  },
  {
    re: /\b(ladoo|katli|soan|papdi|gulab\s*jamun|mithai|sweet|halwa|barfi|penda)\b|લાડુ|કતરી|સોનપાપડી|ગુલાબ/i,
    emoji: '🍬',
    shortTag: 'SWEET',
    category: 'Sweets & Snacks',
    unit: 'kg',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
];

const CATEGORY_FALLBACK = {
  'Grains & Dal': { emoji: '🌾', shortTag: 'GRAIN', bg: '#FBF6EE', border: '#E8D5B5', text: '#854D0E', pill: '#F3E8D4' },
  'Oil & Ghee': { emoji: '🫗', shortTag: 'OIL', bg: '#FEF9EC', border: '#F5E4B8', text: '#B45309', pill: '#F9EBC4' },
  'Spices & Staples': { emoji: '🌶️', shortTag: 'SPCE', bg: '#FDF3F0', border: '#F2D6CE', text: '#C2410C', pill: '#F8DFD8' },
  'Dry Fruits': { emoji: '🥜', shortTag: 'NUTS', bg: '#F6F2EE', border: '#E4DAD0', text: '#78350F', pill: '#EAE0D5' },
  'Sweets & Snacks': { emoji: '🍬', shortTag: 'SNACK', bg: '#FDF2F4', border: '#F3D5DC', text: '#9F1239', pill: '#F8E0E6' },
  'Dairy & Daily': { emoji: '🥛', shortTag: 'DAILY', bg: '#F1F6FB', border: '#D5E4F2', text: '#1E40AF', pill: '#DFECF8' },
  'Personal Care & Soap': { emoji: '🧼', shortTag: 'CARE', bg: '#EEF9F7', border: '#B2E5DC', text: '#0F766E', pill: '#D8F3EE' },
  'Household & Cleaning': { emoji: '🧹', shortTag: 'CLEAN', bg: '#F0F9FF', border: '#BAE6FD', text: '#0369A1', pill: '#E0F2FE' },
  'Stationery & General': { emoji: '🖊️', shortTag: 'PEN', bg: '#EFF6FF', border: '#93C5FD', text: '#1D4ED8', pill: '#DBEAFE' },
  'Electrical & Home': { emoji: '🔋', shortTag: 'ELEC', bg: '#FFFBEB', border: '#FCD34D', text: '#B45309', pill: '#FEF3C7' },
  'Pooja & Festive': { emoji: '🪔', shortTag: 'POOJA', bg: '#FFF7ED', border: '#FDBA74', text: '#C2410C', pill: '#FFEDD5' },
};

const STOP_WORDS = new Set(['the', 'and', 'with', 'for', 'of', 'new', 'pack', 'pkt', 'pcs', 'pc']);

export function extractMonogram(nameEn = '', nameGu = '') {
  const cleanedEn = String(nameEn || '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim();

  const words = cleanedEn
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w.toLowerCase()));

  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  const cleanGu = String(nameGu || '').trim();
  if (cleanGu) {
    return cleanGu.slice(0, 2);
  }
  return 'PR';
}

export function detectProductMetaFromName(nameEn = '', nameGu = '') {
  const hay = `${nameEn} ${nameGu}`.trim();
  if (!hay) return null;
  const matched = KEYWORD_RULES.find((r) => r.re.test(hay));
  if (!matched) return null;
  return {
    category: matched.category,
    emoji: matched.emoji,
    unit: matched.unit,
    shortTag: matched.shortTag,
  };
}

export function getSmartProductBadge(product) {
  const nameEn = product?.name_en || '';
  const nameGu = product?.name_gu || '';
  const hay = `${nameEn} ${nameGu}`;

  const matchedRule = KEYWORD_RULES.find((r) => r.re.test(hay));
  const fallbackStyle = CATEGORY_FALLBACK[product?.category] || {
    emoji: '📦',
    shortTag: 'ITEM',
    bg: '#F4F6F8',
    border: '#DCE2E7',
    text: '#315762',
    pill: '#E2E8F0',
  };

  const rawEmoji = product?.emoji && product.emoji !== '🛒' ? product.emoji : '';
  const theme = matchedRule || fallbackStyle;
  const emoji = matchedRule ? matchedRule.emoji : rawEmoji || fallbackStyle.emoji;
  const shortTag = matchedRule ? matchedRule.shortTag : fallbackStyle.shortTag;
  const monogram = extractMonogram(nameEn, nameGu);

  return {
    emoji,
    shortTag,
    monogram,
    bg: theme.bg,
    border: theme.border,
    text: theme.text,
    pill: theme.pill,
  };
}
