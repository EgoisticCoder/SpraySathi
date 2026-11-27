/**
 * Spray Sathi — deterministic field language understanding.
 *
 * Nothing here calls an AI model. Speech is mapped to label rules by
 * normalisation, alias matching and a small edit-distance fuzzy matcher;
 * every dose comes from data/pesticides.json.
 */

const DIGIT_BASES = [0x0966, 0x09e6, 0x0be6, 0x0c66, 0x0c67];

export function normalize(raw) {
  if (raw == null) return '';
  let s = String(raw).toLowerCase();
  s = s.replace(/[०-९০-৯௦-௯౦-౯ౘ-ౙ]/g, (ch) => {
    const cp = ch.codePointAt(0);
    for (const base of DIGIT_BASES) {
      if (cp >= base && cp <= base + 9) return String(cp - base);
    }
    return ch;
  });
  s = s.replace(/[.,!?;:"'`()[\]{}<>/\\|]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** Number words used by farmers across the supported languages. */
export const NUMBER_WORDS = {
  // Hindi / Bengali / Marathi (roman + native script)
  ek: 1, ekka: 1, 'एक': 1, 'এক': 1,
  do: 2, don: 2, 'दो': 2, 'दोन': 2, 'দুই': 2, 'দু': 2,
  teen: 3, tin: 3, theen: 3, 'तीन': 3, 'তিন': 3,
  char: 4, chaar: 4, 'चार': 4, 'চার': 4,
  panch: 5, pach: 5, paanch: 5, 'पांच': 5, 'पाच': 5, 'পাঁচ': 5,
  chhe: 6, chhoy: 6, chay: 6, 'छह': 6, 'सहा': 6, 'ছয়': 6,
  saat: 7, sat: 7, 'सात': 7, 'সাত': 7,
  aath: 8, 'आठ': 8, 'আট': 8,
  nau: 9, noy: 9, 'नौ': 9, 'नऊ': 9, 'নয়': 9,
  das: 10, dosh: 10, 'दस': 10, 'दहा': 10, 'দশ': 10,
  gyarah: 11, gyara: 11, 'ग्यारह': 11, 'अकरा': 11, 'এগারো': 11,
  barah: 12, bara: 12, 'बारा': 12, 'বারো': 12,
  terah: 13, tera: 13, 'तेरा': 13, 'তেরো': 13,
  chaudah: 14, choudah: 14, chouddo: 14, 'चौदह': 14, 'चौदा': 14, 'চৌদ্দ': 14,
  pandrah: 15, pandra: 15, pandro: 15, ponero: 15, pandhrah: 15, pandara: 15,
  'पंद्रह': 15, 'पंधरा': 15, 'পনেরো': 15, 'পান্দরা': 15,
  solah: 16, solo: 16, sholo: 16, shola: 16, 'सोलह': 16, 'सोळा': 16, 'ষোলো': 16,
  satrah: 17, 'सत्रह': 17, 'সতেরো': 17,
  atharah: 18, 'अठारह': 18, 'আঠারো': 18,
  unnis: 19, 'उन्नीस': 19, 'উনিশ': 19,
  bees: 20, bish: 20, 'बीस': 20, 'वीस': 20, 'বিশ': 20,
  pachees: 25, pachees: 25, 'पच्चीस': 25, 'পঁচিশ': 25,
  tees: 30, 'तीस': 30, 'ত্রিশ': 30,
  chalees: 40, 'चालीस': 40, 'চল্লিশ': 40,
  pachas: 50, 'पचास': 50, 'পঞ্চাশ': 50,
  saath: 60, 'साठ': 60, 'ষাট': 60,
  // Tamil
  onru: 1, ondru: 1, irandu: 2, rendu: 2, moonru: 3, moondru: 3,
  naangu: 4, nangu: 4, aindhu: 5, ainthu: 5, aaru: 6, ezhu: 7,
  ettu: 8, onbadhu: 9, paththu: 10, pathu: 10,
  pathinaindhu: 15, padhinaindhu: 15, pathinanju: 15, pathinainthu: 15,
  pathinaaru: 16, pathinaru: 16,
  'பதினைந்து': 15, 'பதினாறு': 16,
  // Telugu
  okati: 1, moodu: 3, naalugu: 4, aidu: 5, enimidi: 8, tommidi: 9,
  padhi: 10, padhhenu: 15, padhihenu: 15, padhaharu: 16,
  'పదిహేను': 15, 'పదహారు': 16,
  // fractions
  aadha: 0.5, adha: 0.5, ardha: 0.5, half: 0.5, 'आधा': 0.5, 'अर्धा': 0.5, 'আধা': 0.5,
  dedh: 1.5, dedha: 1.5, 'डेढ़': 1.5, 'দেড়': 1.5,
  dhai: 2.5, 'ढाई': 2.5,
  sava: 1.25, sawa: 1.25, 'सवा': 1.25,
  pauna: 0.75, paune: 0.75, 'पौना': 0.75
};

const TANK_UNIT_RE =
  /(\d{1,3}(?:\.\d+)?)\s*(?:\bl\b|\blt\b|\bltr\b|litre|liter|litres|liters|tank|pump|লিটার|লিটাৰ|লীটার|लीटर|टाकी|टंकी|டேங்க்|லிட்டர்|ట్యాంక్|లీటర్)/;

const TANK_WORD_RE = /tank|pump|litre|liter|লিটার|লীটার|लीटर|டேங்க்|லிட்டர்|ట్యాంక్|లీటర్/;

const CROP_TERMS = {
  Potato: ['potato', 'aloo', 'aalu', 'aalur', 'alu', 'batata', 'আলু', 'আলুর', 'आलू', 'बटाटा', 'உருளைக்கிழங்கு', 'உருளை', 'బంగాళాదుంప', 'ఆలు'],
  Brinjal: ['brinjal', 'brinjal', 'begun', 'baingan', 'eggplant', 'বেগুন', 'वांगे', 'வங்காய', 'கத்திரிக்காய்', 'వంకాయ'],
  Tomato: ['tomato', 'tamatar', 'টমেটো', 'टोमॅटो', 'टमाटर', 'தக்காளி', 'టొమాటో'],
  Chilli: ['chilli', 'chili', 'mirchi', 'mirch', 'lanka', 'morich', 'মরিচ', 'মিরচি', 'मिरची', 'மிளகாய்', 'మిరప', 'మిర్చి'],
  Vegetables: ['vegetable', 'vegetables', 'sabzi', 'sabji', 'sobji', 'সবজি', 'সব্জি', 'भाज्या', 'भाजी', 'காய்கறி', 'కూరగాయ']
};

const PEST_TERMS = {
  'Late Blight': ['late blight', 'blight', 'jhulsa', 'jhulsha', 'jhulsa rog', 'ঝুলসা', 'ঝুলসা রোগ', 'करपा', 'இலை கருகல்', 'ఆకు మచ్చ'],
  'Shoot Borer': ['shoot borer', 'borer', 'kandi poka', 'kandi', 'কাণ্ড পোকা', 'குருத்து துளைப்பான்', 'కాండం తొలుచు'],
  Aphids: ['aphid', 'aphids', 'choshok', 'chosok', 'ros poka', 'joshok', 'রস পোকা', 'चोखणारी कीड', 'அசுவினி', 'పేను'],
  'Powdery Mildew': ['powdery mildew', 'mildew', 'chhita', 'chita rog', 'ছত্রাক', 'भुरी', 'சாம்பல் நோய்', 'బూజు తెగులు'],
  'Sucking pests': ['sucking pest', 'sucking pests', 'choshok poka', 'ros poka', 'रस चूसने', 'రసం పీల్చు']
};

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a, b) {
  if (!a || !b) return 0;
  const max = Math.max(a.length, b.length);
  return 1 - levenshtein(a, b) / max;
}

function stripProductTokens(text, products) {
  let s = text;
  const terms = [];
  for (const product of products) {
    terms.push(product.brand, ...(product.aliases || []));
    for (const slang of product.slang || []) terms.push(slang.text);
  }
  for (const term of terms) {
    const n = normalize(term);
    if (n.length >= 3) {
      const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), ' ');
    }
  }
  // formulation codes such as "M-45", "75% WP", "18.5 SC"
  s = s.replace(/\bm\s*-?\s*\d{1,3}\b/g, ' ');
  s = s.replace(/\b\d{1,3}(?:\.\d+)?\s*%\s*(?:wp|sl|sc|wdg|ec|sg|wsc)\b/g, ' ');
  s = s.replace(/\b(?:wp|sl|sc|wdg|ec|sg|wsc)\b/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function clampTank(value) {
  if (!Number.isFinite(value)) return null;
  if (value < 1 || value > 200) return null;
  return Math.round(value * 10) / 10;
}

export function parseTank(raw, products = []) {
  const text = normalize(raw);
  if (!text) return null;
  const cleaned = stripProductTokens(text, products);

  const direct = cleaned.match(TANK_UNIT_RE);
  if (direct) {
    const value = clampTank(Number(direct[1]));
    if (value) return value;
  }

  const hasTankWord = TANK_WORD_RE.test(cleaned);
  const tokens = cleaned.split(' ').map((t) => t.replace(/[^\p{L}\p{N}\p{M}]/gu, ''));
  const wordValues = [];
  for (const token of tokens) {
    const value = NUMBER_WORDS[token];
    if (value != null && value >= 1) {
      const plausible = hasTankWord || [5, 10, 15, 16, 18, 20, 25, 50, 100, 200].includes(value);
      if (plausible) wordValues.push(value);
    }
  }
  if (wordValues.length) return clampTank(wordValues[wordValues.length - 1]);

  if (hasTankWord) {
    const anyNumber = cleaned.match(/\b(\d{1,3}(?:\.\d+)?)\b/);
    if (anyNumber) {
      const value = clampTank(Number(anyNumber[1]));
      if (value) return value;
    }
  }

  // A bare 15/16 is almost certainly the sprayer in this context.
  const bare = cleaned.match(/\b(15|16)\b/);
  if (bare) return Number(bare[1]);
  return null;
}

export function parseCrop(raw) {
  const text = normalize(raw);
  let best = null;
  for (const [crop, terms] of Object.entries(CROP_TERMS)) {
    for (const term of terms) {
      const n = normalize(term);
      if (text.includes(n) && (!best || n.length > best.length)) best = { crop, length: n.length };
    }
  }
  return best ? best.crop : null;
}

export function parsePest(raw) {
  const text = normalize(raw);
  let best = null;
  for (const [pest, terms] of Object.entries(PEST_TERMS)) {
    for (const term of terms) {
      const n = normalize(term);
      if (text.includes(n) && (!best || n.length > best.length)) best = { pest, length: n.length };
    }
  }
  return best ? best.pest : null;
}

export function parseSpokenQuantity(raw) {
  const text = normalize(raw);
  const fraction = text.match(/\b(half|aadha|adha|ardha|dedh|dedha|dhai|sava|sawa|pauna|paune|quarter)\b/);
  const cap = /\b(cap|caps|ঢাকনা|ढक्कन|மூடி|మూత)\b/.test(text);
  if (fraction) {
    const value = NUMBER_WORDS[fraction[1]];
    if (value != null) return { value, unit: cap ? 'cap' : null, raw: fraction[0] };
  }
  const numeric = text.match(/(\d+(?:\.\d+)?)\s*(cap|caps|ঢাকনা|ढक्कन|மூடி|మూత)/);
  if (numeric) return { value: Number(numeric[1]), unit: 'cap', raw: numeric[0] };
  return null;
}

function scoreTerm(tokens, term) {
  const n = normalize(term);
  if (!n || n.length < 3) return 0;
  const phrase = ` ${tokens.join(' ')} `;
  if (phrase.includes(` ${n} `)) return 1;
  if (n.length >= 5 && phrase.includes(n)) return 0.97;

  const termTokens = n.split(' ').filter(Boolean);
  let score = 0;

  if (termTokens.length > 1) {
    // Compare multi-word names as a whole phrase. Matching one shared word
    // such as "oshudh" would wrongly pull in every other medicine.
    for (let i = 0; i + termTokens.length <= tokens.length; i += 1) {
      const window = tokens.slice(i, i + termTokens.length).join(' ');
      score = Math.max(score, similarity(window, n));
    }
  } else {
    for (const token of tokens) {
      if (token.length < 4) continue;
      score = Math.max(score, similarity(token, n));
    }
  }

  return score >= 0.84 ? score : 0;
}

export function findProducts(raw, products, crop = null) {
  const tokens = normalize(raw).split(' ').filter(Boolean);
  const scored = products.map((product) => {
    let best = 0;
    const matched = [];
    const terms = [product.brand, ...(product.aliases || []), product.chemical, ...(product.slang || []).map((s) => s.text)];
    for (const term of terms) {
      const score = scoreTerm(tokens, term);
      if (score > 0) {
        best = Math.max(best, score);
        if (score >= 0.8) matched.push(term);
      }
    }
    return { product, score: best, matched };
  }).filter((x) => x.score >= 0.8);

  scored.sort((a, b) => b.score - a.score);
  let top = scored;

  // Crop context can break a tie, but never invents a match.
  if (top.length > 1 && crop) {
    const filtered = top.filter((x) => (x.product.crops || []).includes(crop));
    if (filtered.length >= 1) top = filtered;
  }

  const bestScore = top.length ? top[0].score : 0;
  const candidates = top.filter((x) => x.score >= bestScore - 0.05).map((x) => x.product);

  return {
    product: candidates.length === 1 ? candidates[0] : null,
    candidates,
    scores: scored
  };
}

export function parseUtterance(raw, products = []) {
  const crop = parseCrop(raw);
  const tank = parseTank(raw, products);
  const pest = parsePest(raw);
  const quantity = parseSpokenQuantity(raw);
  const { product, candidates, scores } = findProducts(raw, products, crop);
  return {
    raw,
    normalized: normalize(raw),
    crop,
    tank,
    pest,
    quantity,
    product,
    candidates,
    scores
  };
}

export function mergeSlots(previous = {}, next = {}) {
  return {
    crop: next.crop || previous.crop || null,
    tank: next.tank || previous.tank || null,
    pest: next.pest || previous.pest || null,
    quantity: next.quantity || previous.quantity || null,
    product: next.product || previous.product || null,
    candidates: next.candidates && next.candidates.length > 1 ? next.candidates : null
  };
}

export function parseYesNo(raw) {
  const text = normalize(raw);
  if (!text) return null;
  const yes = [
    'yes', 'yeah', 'yep', 'haan', 'han', 'haa', 'ha', 'hyan', 'hoy', 'hobe', 'thik', 'theek',
    'ok', 'okay', 'sahi', 'bilkul', 'aam', 'aama', 'avunu', 'avun', 'aavunu', 'hou', 'ho',
    'हाँ', 'हां', 'हो', 'ठीक', 'হ্যাঁ', 'হ্যা', 'ঠিক', 'ஆம்', 'ஆமாம்', 'అవును', 'సరే'
  ];
  const no = [
    'no', 'nope', 'na', 'naa', 'nah', 'nahi', 'nahin', 'nai', 'nei', 'illa', 'ila', 'ledu',
    'kadu', 'kaadu', 'kadhu', 'wro', 'wrong', 'galat', 'bhul', 'ভুল', 'ना', 'नहीं', 'नाही',
    'चूक', 'না', 'নাহ', 'இல்லை', 'வேண்டாம்', 'కాదు', 'వద్దు'
  ];
  const tokens = text.split(' ');
  const hasYes = tokens.some((tok) => yes.includes(tok));
  const hasNo = tokens.some((tok) => no.includes(tok));
  // ASR may add a short politeness phrase. Never decide when the transcript
  // contains both answers or unrelated content; confirmation buttons remain available.
  if (hasYes && !hasNo && tokens.length <= 2 && yes.includes(tokens[0])) return 'yes';
  if (hasNo && !hasYes && tokens.length <= 2 && no.includes(tokens[0])) return 'no';
  return null;
}

/** Return only exact crop and target matches from approved local label records. */
export function recommendProducts(crop, pest, products = []) {
  if (!crop || !pest || !Array.isArray(products)) return [];
  const key = (value) => normalize(value).toLocaleLowerCase();
  return products.filter((product) => product?.status === 'approved' &&
    (product.crops || []).some((value) => key(value) === key(crop)) &&
    (product.pests || []).some((value) => key(value) === key(pest)));
}

export function round(value, places = 2) {
  const f = 10 ** places;
  return Math.round((value + Number.EPSILON) * f) / f;
}

export function formatNumber(value, maxDecimals = 2) {
  const rounded = round(Number(value), maxDecimals);
  return String(rounded);
}

/**
 * Capsule description. 1 cap = 10 ml or 10 g unless the label data says otherwise.
 * Returns { exact, quarterText, spokenApprox, rounded } for localisation in the UI.
 */
export function describeCaps(caps) {
  if (caps == null || !Number.isFinite(caps) || caps <= 0) return null;
  const quarters = Math.round(caps * 4) / 4;
  const nearestWhole = Math.round(quarters);
  const delta = Math.abs(quarters - nearestWhole);

  let approx = null;
  if (delta > 0 && delta <= 0.26 && nearestWhole >= 2) approx = nearestWhole;

  const fraction = quarters % 1;
  let fractionGlyph = '';
  if (Math.abs(fraction - 0.25) < 0.01) fractionGlyph = '¼';
  if (Math.abs(fraction - 0.5) < 0.01) fractionGlyph = '½';
  if (Math.abs(fraction - 0.75) < 0.01) fractionGlyph = '¾';

  const whole = Math.floor(quarters);
  const quarterText = fractionGlyph
    ? `${whole > 0 ? whole : ''}${fractionGlyph}`
    : String(quarters);

  return {
    caps: quarters,
    exact: quarters,
    quarterText,
    rounded: approx,
    spokenNumber: approx != null ? approx : (Number.isInteger(quarters) ? quarters : quarterText)
  };
}

export function computeDose(product, tankLiters, units = { cap_ml: 10, cap_g: 10, scoop_g: 15 }) {
  if (!product) return { blocked: true, reason: 'unknown-product' };
  if (product.status === 'banned') {
    return {
      blocked: true,
      reason: 'banned',
      product,
      message: product.bannedNote || 'Banned on vegetables.'
    };
  }
  const tank = Number(tankLiters);
  const perLiter = Number(product.dosePerLiter);
  if (!Number.isFinite(tank) || tank <= 0 || !Number.isFinite(perLiter) || perLiter <= 0) {
    return { blocked: true, reason: 'invalid-dose' };
  }

  const total = round(perLiter * tank, 2);
  const unit = product.doseUnit || 'g';
  const capAmount = unit === 'ml' ? units.cap_ml : units.cap_g;
  const caps = total / capAmount;
  const scoops = unit === 'g' ? total / units.scoop_g : null;

  return {
    blocked: false,
    product,
    tank,
    perLiter,
    unit,
    total,
    totalLabel: `${formatNumber(total)} ${unit}`,
    caps: describeCaps(caps),
    scoops: scoops ? describeCaps(scoops) : null,
    formula: `${formatNumber(perLiter)} ${unit}/L × ${formatNumber(tank)} L = ${formatNumber(total)} ${unit}`
  };
}

export function safeHarvestDate(phiDays, from = new Date()) {
  if (!Number.isFinite(Number(phiDays))) return null;
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + Number(phiDays));
  return d;
}

export function formatSafeDate(phiDays, locale = 'en-IN', from = new Date()) {
  const d = safeHarvestDate(phiDays, from);
  if (!d) return '';
  try {
    return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return d.toDateString();
  }
}
