const NUMBER_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  ten: 10,
  half: 0.5,
  quarter: 0.25,
  ek: 1,
  be: 2,
  tran: 3,
  char: 4,
  panch: 5,
  ardho: 0.5,
  pa: 0.25,
  'એક': 1,
  'બે': 2,
  'ત્રણ': 3,
  'ચાર': 4,
  'પાંચ': 5,
  'અડધો': 0.5,
  'અડધું': 0.5,
};

function detectUnit(segment, baseUnit) {
  const s = segment.toLowerCase();
  if (baseUnit === 'kg') {
    if (/(gram|gm|g\b|ગ્રામ)/.test(s)) return 'gram';
    return 'kg';
  }
  if (baseUnit === 'litre') {
    if (/(ml|મિલી)/.test(s)) return 'ml';
    return 'litre';
  }
  return baseUnit;
}

function detectQty(segment) {
  const s = segment.toLowerCase();
  const numMatch = s.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) return Number(numMatch[1]);
  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    if (s.includes(word)) return val;
  }
  return 1;
}

export function parseVoiceOrder(transcript, products) {
  if (!transcript || !transcript.trim()) return [];
  const clauses = transcript
    .split(/,|\band\b|\bઅને\b|\+|&|\n/gi)
    .map((c) => c.trim())
    .filter(Boolean);

  const matched = [];
  for (const clause of clauses) {
    const lower = clause.toLowerCase();
    let bestProduct = null;
    let bestScore = 0;

    for (const p of products) {
      if (Number(p.stock_qty) <= 0) continue;
      let score = 0;
      const enWords = p.name_en.toLowerCase().split(/[\s/()-]+/).filter((w) => w.length >= 3);
      const guWords = p.name_gu.toLowerCase().split(/[\s/()-]+/).filter((w) => w.length >= 2);

      if (lower.includes(p.name_en.toLowerCase())) score += 10;
      if (lower.includes(p.name_gu.toLowerCase())) score += 10;
      for (const w of enWords) {
        if (lower.includes(w)) score += 3;
      }
      for (const w of guWords) {
        if (lower.includes(w)) score += 4;
      }

      if (score > bestScore) {
        bestScore = score;
        bestProduct = p;
      }
    }

    if (bestProduct && bestScore > 0) {
      let qty = detectQty(clause);
      let unit = detectUnit(clause, bestProduct.base_unit);
      // Convert 0.5 kg spoken as "half kilo" into 500 gram for clarity
      if (bestProduct.base_unit === 'kg' && unit === 'kg' && qty < 1) {
        qty = Math.round(qty * 1000);
        unit = 'gram';
      }
      if (bestProduct.base_unit === 'litre' && unit === 'litre' && qty < 1) {
        qty = Math.round(qty * 1000);
        unit = 'ml';
      }
      matched.push({ product: bestProduct, qty_input: qty, unit_input: unit });
    }
  }

  return matched;
}
