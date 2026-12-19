const GUJARATI_DIGITS = {
  '૦': '0',
  '૧': '1',
  '૨': '2',
  '૩': '3',
  '૪': '4',
  '૫': '5',
  '૬': '6',
  '૭': '7',
  '૮': '8',
  '૯': '9',
};

const NUMBER_WORDS = [
  ['half', '0.5'],
  ['quarter', '0.25'],
  ['ardho', '0.5'],
  ['ardhu', '0.5'],
  ['અડધો', '0.5'],
  ['અડધું', '0.5'],
  ['દોઢ', '1.5'],
  ['સવા', '1.25'],
  ['એક', '1'],
  ['બે', '2'],
  ['ત્રણ', '3'],
  ['ચાર', '4'],
  ['પાંચ', '5'],
  ['છ', '6'],
  ['દસ', '10'],
  ['one', '1'],
  ['two', '2'],
  ['three', '3'],
  ['four', '4'],
  ['five', '5'],
  ['six', '6'],
  ['ten', '10'],
  ['ek', '1'],
  ['be', '2'],
  ['tran', '3'],
  ['char', '4'],
  ['panch', '5'],
];

const SPOKEN_ALIASES = {
  chokha: ['rice', 'basmati', 'kolam'],
  basmati: ['basmati rice'],
  kolam: ['kolam rice'],
  ghau: ['wheat', 'lokwan'],
  gehu: ['wheat'],
  tuver: ['toor dal'],
  toor: ['toor dal'],
  mag: ['moong dal'],
  moong: ['moong dal'],
  chana: ['chana dal', 'besan'],
  besan: ['besan flour'],
  poha: ['thick poha'],
  paua: ['thick poha'],
  rava: ['suji'],
  soji: ['suji'],
  suji: ['suji'],
  singtel: ['groundnut oil'],
  tel: ['oil', 'groundnut oil', 'cottonseed oil'],
  kapasiya: ['cottonseed oil'],
  ghee: ['pure ghee', 'amul pure ghee'],
  khand: ['white sugar', 'sugar'],
  shakkar: ['white sugar', 'sugar'],
  sugar: ['white sugar'],
  gol: ['jaggery'],
  gud: ['jaggery'],
  mithu: ['salt'],
  namak: ['salt'],
  salt: ['salt'],
  haldar: ['turmeric'],
  haldi: ['turmeric'],
  marchu: ['chilli'],
  mirch: ['chilli'],
  mirchi: ['chilli'],
  dhanajiru: ['dhana jeera'],
  jeeru: ['cumin'],
  jeera: ['cumin'],
  rai: ['mustard'],
  kaju: ['cashews', 'kaju katli'],
  badam: ['almonds'],
  kismis: ['raisins'],
  draksh: ['raisins'],
  pista: ['pista'],
  akhrot: ['walnut'],
  katri: ['kaju katli'],
  ladoo: ['motichoor ladoo'],
  ladu: ['motichoor ladoo'],
  sonpapdi: ['soan papdi'],
  jamun: ['gulab jamun'],
  chocolate: ['dairy milk'],
  doodh: ['milk', 'amul gold milk'],
  milk: ['amul gold milk'],
  butter: ['amul butter'],
  chai: ['tea', 'assam tea'],
  cha: ['tea', 'assam tea'],
  tea: ['assam tea'],
  biscuit: ['parle-g'],
  parle: ['parle-g'],
  sabu: ['soap', 'lifebuoy'],
  soap: ['lifebuoy'],
  colgate: ['colgate'],
  paste: ['colgate'],
};

function normalizeTranscript(raw) {
  let s = String(raw || '').trim();
  for (const [gu, en] of Object.entries(GUJARATI_DIGITS)) {
    s = s.split(gu).join(en);
  }
  s = s.toLowerCase();
  for (const [word, num] of NUMBER_WORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), `$1${num}`);
  }
  return s;
}

function splitIntoClauses(normalized) {
  // Replace explicit separators with pipe
  let s = normalized
    .replace(/[,+\n&]+/g, '|')
    .replace(/\s+(?:and|અને|પછી)\s+/gi, '|');

  // Split continuous speech right before a new "<number> [unit]" phrase
  // e.g. "2 kg rice 500 gram sugar 1 litre oil" -> "2 kg rice|500 gram sugar|1 litre oil"
  s = s.replace(/(?<=[a-z\u0A80-\u0AFF]{2,})\s+(?=\d+(?:\.\d+)?\b)/g, '|');

  return s
    .split('|')
    .map((c) => c.trim())
    .filter(Boolean);
}

function detectUnit(segment, baseUnit) {
  if (baseUnit === 'kg') {
    if (/(gram|gms?|gm\b|\dg\b|\sg\b|ગ્રામ)/.test(segment)) return 'gram';
    return 'kg';
  }
  if (baseUnit === 'litre') {
    if (/(ml\b|મિલી)/.test(segment)) return 'ml';
    return 'litre';
  }
  return baseUnit;
}

function detectQty(segment) {
  const numMatch = segment.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) return Number(numMatch[1]);
  return 1;
}

function scoreProduct(clause, product) {
  let score = 0;
  const enLower = product.name_en.toLowerCase();
  const guLower = product.name_gu.toLowerCase();

  if (clause.includes(enLower)) score += 14;
  if (clause.includes(guLower)) score += 14;

  const enWords = enLower.split(/[\s/()-]+/).filter((w) => w.length >= 3);
  const guWords = guLower.split(/[\s/()-]+/).filter((w) => w.length >= 2);
  for (const w of enWords) {
    if (clause.includes(w)) score += 4;
  }
  for (const w of guWords) {
    if (clause.includes(w)) score += 5;
  }

  for (const [alias, targets] of Object.entries(SPOKEN_ALIASES)) {
    if (clause.includes(alias)) {
      for (const t of targets) {
        if (enLower.includes(t)) score += 6;
      }
    }
  }

  return score;
}

export function parseVoiceOrder(transcript, products) {
  if (!transcript || !transcript.trim()) return [];
  const normalized = normalizeTranscript(transcript);
  const clauses = splitIntoClauses(normalized);

  const matchedMap = new Map();

  for (const clause of clauses) {
    let bestProduct = null;
    let bestScore = 0;

    for (const p of products) {
      if (Number(p.stock_qty) <= 0) continue;
      const score = scoreProduct(clause, p);
      if (score > bestScore) {
        bestScore = score;
        bestProduct = p;
      }
    }

    if (bestProduct && bestScore > 0) {
      let qty = detectQty(clause);
      let unit = detectUnit(clause, bestProduct.base_unit);

      if (bestProduct.base_unit === 'kg' && unit === 'kg' && qty < 1) {
        qty = Math.round(qty * 1000);
        unit = 'gram';
      }
      if (bestProduct.base_unit === 'litre' && unit === 'litre' && qty < 1) {
        qty = Math.round(qty * 1000);
        unit = 'ml';
      }

      if (matchedMap.has(bestProduct.id)) {
        const existing = matchedMap.get(bestProduct.id);
        if (existing.unit_input === unit) {
          existing.qty_input = Number(existing.qty_input) + Number(qty);
        }
      } else {
        matchedMap.set(bestProduct.id, { product: bestProduct, qty_input: qty, unit_input: unit });
      }
    }
  }

  return Array.from(matchedMap.values());
}
