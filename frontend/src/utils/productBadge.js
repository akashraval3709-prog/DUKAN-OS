// Recognizable name-driven product badge generator (zero generic shopping-cart clutter)

const KEYWORD_RULES = [
  {
    re: /(strawberry|cherry|raspberry|સ્ટ્રોબેરી)/i,
    emoji: '🍓',
    bg: '#FDF2F8',
    border: '#FBCFE8',
    text: '#9D174D',
    pill: '#FCE7F3',
  },
  {
    re: /(lip\s*balm|lip\s*bam|lip\s*guard|lipstick|lip\s*gloss|vaseline|chapstick|લિપ)/i,
    emoji: '💄',
    bg: '#FFF1F2',
    border: '#FECDD3',
    text: '#BE123C',
    pill: '#FFE4E6',
  },
  {
    re: /(shampoo|conditioner|hair\s*oil|serum|face\s*wash|cream|lotion|moisturizer|sunscreen|શેમ્પૂ|ક્રીમ)/i,
    emoji: '🧴',
    bg: '#F0FDFA',
    border: '#99F6E4',
    text: '#0F766E',
    pill: '#CCFBF1',
  },
  {
    re: /(soap|sabu|સાબુ|lifebuoy|dettol|lux|dove|santoor|cinthol|pears|bath)/i,
    emoji: '🧼',
    bg: '#ECFDF5',
    border: '#A7F3D0',
    text: '#047857',
    pill: '#D1FAE5',
  },
  {
    re: /(toothpaste|toothbrush|colgate|pepsodent|closeup|sensodyne|ટૂથપેસ્ટ)/i,
    emoji: '🪥',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    text: '#1D4ED8',
    pill: '#DBEAFE',
  },
  {
    re: /(phenyl|cleaner|lizol|harpic|vim|detergent|surf|tide|ariel|rin|nirma|ghadi|bleach|sweep|broom|mop)/i,
    emoji: '🧹',
    bg: '#F0F9FF',
    border: '#BAE6FD',
    text: '#0369A1',
    pill: '#E0F2FE',
  },
  {
    re: /(chocolate|dairy\s*milk|kitkat|5\s*star|perk|snickers|cadbury|bournville|cocoa|ચોકલેટ)/i,
    emoji: '🍫',
    bg: '#FAF5F0',
    border: '#D6C3B3',
    text: '#6B3410',
    pill: '#EFE4D8',
  },
  {
    re: /(wafer|chips|balaji|lays|kurkure|bingo|namkeen|bhujia|sev|chevdo|gathiya|farsan|વેફર|ચેવડો)/i,
    emoji: '🥔',
    bg: '#FEFCE8',
    border: '#FDE047',
    text: '#854D0E',
    pill: '#FEF08A',
  },
  {
    re: /(biscuit|parle|oreo|marie|monaco|krackjack|good\s*day|bourbon|cookie|rusk|khari|બિસ્કિટ)/i,
    emoji: '🍪',
    bg: '#FFFBEB',
    border: '#FDE68A',
    text: '#B45309',
    pill: '#FEF3C7',
  },
  {
    re: /(noodle|maggi|yippee|pasta|macaroni|vermicelli|નૂડલ્સ|મેગી)/i,
    emoji: '🍜',
    bg: '#FFF7ED',
    border: '#FED7AA',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
  {
    re: /(tea|chai|wagh\s*bakri|red\s*label|taj|tata\s*tea|coffee|nescafe|bru|ચા)/i,
    emoji: '🍵',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    text: '#166534',
    pill: '#DCFCE7',
  },
  {
    re: /(milk|દૂધ|amul\s*gold|amul\s*taaza|curd|dahi|lassi|chaas|buttermilk|paneer|cheese)/i,
    emoji: '🥛',
    bg: '#EFF6FF',
    border: '#C7DDF9',
    text: '#1E40AF',
    pill: '#DBEAFE',
  },
  {
    re: /(butter|ghee|બટર|ઘી)/i,
    emoji: '🧈',
    bg: '#FEFCE8',
    border: '#FDE68A',
    text: '#A16207',
    pill: '#FEF3C7',
  },
  {
    re: /(oil|તેલ|groundnut|સીંગતેલ|cottonseed|કપાસિયા|sunflower|mustard\s*oil|fortune)/i,
    emoji: '🫗',
    bg: '#FFFBEB',
    border: '#FCD34D',
    text: '#92400E',
    pill: '#FEF3C7',
  },
  {
    re: /(chilli|mirch|મરચું|masala|garam|pepper|mari|મરી)/i,
    emoji: '🌶️',
    bg: '#FEF2F2',
    border: '#FECACA',
    text: '#B91C1C',
    pill: '#FEE2E2',
  },
  {
    re: /(turmeric|haldi|હળદર)/i,
    emoji: '🧡',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
  {
    re: /(jeera|cumin|જીરું|dhana|coriander|ધાણા|rai|રાઈ|elaichi|cardamom|saunf|variali)/i,
    emoji: '🌿',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    text: '#15803D',
    pill: '#DCFCE7',
  },
  {
    re: /(mango|frooti|maaza|slice|lemon|nimbu|orange|citrus|orange\s*juice|juice|pepsi|coke|cola|sprite|thums|fanta|soda|શરબત)/i,
    emoji: '🥤',
    bg: '#ECFEFF',
    border: '#A5F3FC',
    text: '#0E7490',
    pill: '#CFFAFE',
  },
  {
    re: /(rice|ચોખા|basmati|kolam|poha|પૌઆ|mamra)/i,
    emoji: '🍚',
    bg: '#F8FAFC',
    border: '#CBD5E1',
    text: '#334155',
    pill: '#E2E8F0',
  },
  {
    re: /(wheat|ઘઉં|atta|લોટ|besan|બેસન|maida|suji|rava|રવો|સોજી)/i,
    emoji: '🌾',
    bg: '#FEFCE8',
    border: '#EAB308',
    text: '#854D0E',
    pill: '#FEF9C3',
  },
  {
    re: /(dal|દાળ|toor|tuver|moong|chana|urad|rajma|chole)/i,
    emoji: '🥣',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#9A3412',
    pill: '#FFEDD5',
  },
  {
    re: /(sugar|ખાંડ|salt|મીઠું|jaggery|gol|ગોળ)/i,
    emoji: '🧂',
    bg: '#F5F5F4',
    border: '#D6D3D1',
    text: '#44403C',
    pill: '#E7E5E4',
  },
  {
    re: /(kaju|cashew|કાજુ|badam|almond|બદામ|pista|પિસ્તા|walnut|akhrot|અખરોટ|kismis|raisin|દ્રાક્ષ|khajur|dates)/i,
    emoji: '🥜',
    bg: '#F6EFEA',
    border: '#DEC9B8',
    text: '#7C2D12',
    pill: '#EDE0D4',
  },
  {
    re: /(ladoo|લાડુ|katli|કતરી|soan|સોનપાપડી|gulab\s*jamun|ગુલાબ|mithai|sweet|halwa|barfi|penda)/i,
    emoji: '🍬',
    bg: '#FFF7ED',
    border: '#FED7AA',
    text: '#C2410C',
    pill: '#FFEDD5',
  },
];

const CATEGORY_FALLBACK = {
  'Grains & Dal': { emoji: '🌾', bg: '#FBF6EE', border: '#E8D5B5', text: '#854D0E', pill: '#F3E8D4' },
  'Oil & Ghee': { emoji: '🫗', bg: '#FEF9EC', border: '#F5E4B8', text: '#B45309', pill: '#F9EBC4' },
  'Spices & Staples': { emoji: '🌶️', bg: '#FDF3F0', border: '#F2D6CE', text: '#C2410C', pill: '#F8DFD8' },
  'Dry Fruits': { emoji: '🥜', bg: '#F6F2EE', border: '#E4DAD0', text: '#78350F', pill: '#EAE0D5' },
  'Sweets & Snacks': { emoji: '🍬', bg: '#FDF2F4', border: '#F3D5DC', text: '#9F1239', pill: '#F8E0E6' },
  'Dairy & Daily': { emoji: '🥛', bg: '#F1F6FB', border: '#D5E4F2', text: '#1E40AF', pill: '#DFECF8' },
  'Personal Care & Soap': { emoji: '🧼', bg: '#EEF9F7', border: '#B2E5DC', text: '#0F766E', pill: '#D8F3EE' },
  'Household & Cleaning': { emoji: '🧹', bg: '#F0F9FF', border: '#BAE6FD', text: '#0369A1', pill: '#E0F2FE' },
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

export function getSmartProductBadge(product) {
  const nameEn = product?.name_en || '';
  const nameGu = product?.name_gu || '';
  const hay = `${nameEn} ${nameGu} ${product?.category || ''}`;

  const matchedRule = KEYWORD_RULES.find((r) => r.re.test(hay));
  const fallbackStyle = CATEGORY_FALLBACK[product?.category] || {
    emoji: '📦',
    bg: '#F4F6F8',
    border: '#DCE2E7',
    text: '#315762',
    pill: '#E2E8F0',
  };

  // Prefer smart keyword match; otherwise respect non-generic custom emoji if set
  const rawEmoji = product?.emoji && product.emoji !== '🛒' ? product.emoji : '';
  const theme = matchedRule || fallbackStyle;
  const emoji = matchedRule ? matchedRule.emoji : rawEmoji || fallbackStyle.emoji;
  const monogram = extractMonogram(nameEn, nameGu);

  return {
    emoji,
    monogram,
    bg: theme.bg,
    border: theme.border,
    text: theme.text,
    pill: theme.pill,
  };
}
