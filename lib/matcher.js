/**
 * Spray Sathi — Deterministic Vernacular Matcher & Safety Dosage Engine.
 *
 * Pure ESM (runs identically in browser offline PWA and Node.js tests).
 * Zero LLM/network calls: all matching, crop-conditional hard blocks,
 * dynamic tank arithmetic, cap equivalents, and syringe warnings are 100% deterministic.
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
  s = s.replace(/[.,!?;:"'`()[\]{}<>/\\|।॥]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * Phonetic canonicalization for messy Hinglish / Benglish / Indian-English
 * transcriptions (e.g., "korajen" -> "coragen", "daithan" -> "dithane").
 */
export function phoneticKey(raw) {
  const s = normalize(raw);
  if (!s) return '';
  // Leave non-Latin Indic scripts intact; phonetic folding targets Romanized spellings.
  if (!/[a-z]/.test(s)) return s;

  return s
    .split(' ')
    .map((word) => {
      if (!/[a-z]/.test(word)) return word;
      let w = word;
      w = w.replace(/ph/g, 'f');
      w = w.replace(/chh/g, 'c').replace(/ch/g, 'c');
      w = w.replace(/sh|zh/g, 's');
      w = w.replace(/bh/g, 'b').replace(/dh/g, 'd').replace(/gh/g, 'g').replace(/kh/g, 'k').replace(/th/g, 't').replace(/jh/g, 'j');
      w = w.replace(/q/g, 'k');
      w = w.replace(/c([eiy])/g, 's$1');
      w = w.replace(/c/g, 'k');
      w = w.replace(/g([eiy])/g, 'j$1');
      w = w.replace(/w/g, 'v');
      w = w.replace(/oo|uu/g, 'u');
      w = w.replace(/ee|ii/g, 'i');
      w = w.replace(/aa/g, 'a');
      w = w.replace(/ou|au|ow/g, 'o');
      w = w.replace(/ai|ei|ey|ay/g, 'e');
      w = w.replace(/e$/g, '');
      w = w.replace(/([a-z])\1+/g, '$1');
      return w;
    })
    .join(' ')
    .trim();
}

export const NUMBER_WORDS = {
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
  pachees: 25, 'पच्चीस': 25, 'পঁচিশ': 25,
  tees: 30, 'तीस': 30, 'ত্রিশ': 30,
  chalees: 40, 'चालीस': 40, 'চল্লিশ': 40,
  pachas: 50, 'पचास': 50, 'পঞ্চাশ': 50,
  saath: 60, 'साठ': 60, 'ষাট': 60,
  onru: 1, ondru: 1, irandu: 2, rendu: 2, moonru: 3, moondru: 3,
  naangu: 4, nangu: 4, aindhu: 5, ainthu: 5, aaru: 6, ezhu: 7,
  ettu: 8, onbadhu: 9, paththu: 10, pathu: 10,
  pathinaindhu: 15, padhinaindhu: 15, pathinanju: 15, pathinainthu: 15,
  pathinaaru: 16, pathinaru: 16,
  'பதினைந்து': 15, 'பதினாறு': 16,
  okati: 1, moodu: 3, naalugu: 4, aidu: 5, enimidi: 8, tommidi: 9,
  padhi: 10, padhhenu: 15, padhihenu: 15, padhaharu: 16,
  'పదిహేను': 15, 'పదహారు': 16,
  aadha: 0.5, adha: 0.5, ardha: 0.5, half: 0.5, 'आधा': 0.5, 'अर्धा': 0.5, 'আধা': 0.5,
  dedh: 1.5, dedha: 1.5, 'डेढ़': 1.5, 'দেড়': 1.5,
  dhai: 2.5, 'ढाई': 2.5,
  sava: 1.25, sawa: 1.25, 'सवा': 1.25,
  pauna: 0.75, paune: 0.75, 'पौना': 0.75
};

const TANK_UNIT_RE =
  /(-?\d{1,3}(?:\.\d+)?)\s*(?:l\b|lt\b|ltr\b|litre|liter|litres|liters|tank|tanki|pump|লিটার|লিটাৰ|লীটার|ট্যাংক|ট্যাঙ্কি|लीटर|टाकी|टंकी|டேங்க்|லிட்டர்|ట్యాంక్|లీటర్)/;

const TANK_WORD_RE = /tank|tanki|pump|capacity|size|volume|drum|litre|liter|লিটার|লীটার|ট্যাংক|लीटर|टंकी|टाकी|क्षमता|டேங்க்|லிட்டர்|ట్యాంక్|లీటర్/;

export const CROP_TERMS = {
  Potato: ['potato', 'aloo', 'aalu', 'aalur', 'alu', 'batata', 'আলু', 'আলুর', 'आलू', 'बटाटा', 'உருளைக்கிழங்கு', 'உருளை', 'బంగాళాదుంప', 'ఆలు'],
  Brinjal: ['brinjal', 'begun', 'beguner', 'baingan', 'eggplant', 'vangi', 'বেগুন', 'বেগুনে', 'बैंगन', 'वांगे', 'வங்காய', 'கத்திரிக்காய்', 'వంకాయ'],
  Tomato: ['tomato', 'tamatar', 'টমেটো', 'टोमॅटो', 'टमाटर', 'தக்காளி', 'టొమాటో'],
  Chilli: ['chilli', 'chili', 'mirchi', 'mirch', 'lanka', 'lonka', 'morich', 'মরিচ', 'লঙ্কা', 'মিরচি', 'मिर्च', 'मिरची', 'மிளகாய்', 'మిరప', 'మిర్చి'],
  Okra: ['okra', 'bhindi', 'bhendi', 'dherosh', 'ladyfinger', 'ঢেঁড়স', 'ঢেঁড়স', 'भिंडी', 'भेंडी', 'வெண்டைக்காய்', 'బెండకాయ'],
  Cabbage: ['cabbage', 'bandhakopi', 'bandhgobi', 'patta gobhi', 'pattagobhi', 'kobee', 'বাঁধাকপি', 'पत्ता गोभी', 'कोबी', 'முட்டைகோஸ்', 'క్యాబేజీ'],
  Onion: ['onion', 'pyaz', 'pyaaz', 'peyaj', 'kanda', 'পেঁয়াজ', 'পেঁয়াজ', 'प्याज', 'कांदा', 'வெங்காயம்', 'ఉల్లిపాయ', 'ఉల్లి'],
  Paddy: ['paddy', 'rice', 'dhan', 'dhaan', 'dhaner', 'chawal', 'basmati', 'ধান', 'ধানের', 'धान', 'भात', 'तांदूळ', 'நெல்', 'వరి'],
  Wheat: ['wheat', 'gehu', 'gehun', 'gom', 'gahu', 'গম', 'গমের', 'गेहूँ', 'गेहूं', 'गहू', 'கோதுமை', 'గోధుమ'],
  Cotton: ['cotton', 'kapas', 'kapaas', 'tula', 'narma', 'তুলা', 'কাপাস', 'कपास', 'कापूस', 'பருத்தி', 'పత్తి'],
  Mustard: ['mustard', 'sarson', 'sarso', 'sorisha', 'sorshe', 'mohri', 'rai', 'সরিষা', 'সরষে', 'सरसों', 'मोहरी', 'கடுகு', 'ఆవాలు'],
  // Crop-restricted / banned targets so crop-conditional blocks trigger deterministically
  Guava: ['guava', 'amrud', 'amrood', 'peyara', 'pyara', 'peru', 'পেয়ারা', 'অমরুদ', 'अमरूद', 'पेरू', 'கொய்யா', 'జామ'],
  Jowar: ['jowar', 'jawar', 'sorghum', 'jowari', 'ज्वार', 'জোয়ার', 'జొన్న', 'சோளம்'],
  Tapioca: ['tapioca', 'cassava', 'sabudana', 'shimul alu', 'maravalli', 'साबूदाना', 'মரவள்ளி'],
  Groundnut: ['groundnut', 'peanut', 'moongfali', 'mungfali', 'chinabadam', 'badam', 'bhuimug', 'চিনাবাদাম', 'मूंगफली', 'भुईमूग', 'வேர்க்கடலை', 'వేరుశనగ'],
  Cauliflower: ['cauliflower', 'phulkopi', 'phool gobhi', 'phoolgobhi', 'ফুলকপি', 'फूल गोभी', 'फ्लॉवर'],
  Radish: ['radish', 'mulo', 'mooli', 'muli', 'মূলা', 'मूली', 'मुळा'],
  Turnip: ['turnip', 'shalgam', 'शलजम'],
  Pea: ['pea', 'peas', 'matar', 'motorshuti', 'মটরশুঁটি', 'मटर'],
  Apple: ['apple', 'seb', 'apel', 'আপেল', 'सेब'],
  Mango: ['mango', 'aam', 'আম', 'आम'],
  Grape: ['grape', 'grapes', 'angoor', 'angur', 'আঙুর', 'अंगूर'],
  Strawberry: ['strawberry', 'strawberries', 'स्ट्रॉबेरी', 'স্ট্রবেরি'],
  Banana: ['banana', 'kela', 'kola', 'केला', 'কলা'],
  Soybean: ['soybean', 'soya', 'soyabean', 'सोयाबीन'],
  Vegetables: ['vegetable', 'vegetables', 'sabzi', 'sabji', 'sobji', 'সবজি', 'সব্জি', 'भाज्या', 'भाजी', 'காய்கறி', 'కూరగాయ']
};

export const PEST_TERMS = {
  'Late Blight': ['late blight', 'blight', 'jhulsa', 'jhulsha', 'jhulsa rog', 'dhasa', 'nabi dhasa', 'ঝুলসা', 'ধ্বসা', 'ঝুলসা রোগ', 'करपा', 'இலை கருகல்', 'ఆకు మచ్చ'],
  'Brown Leaf Spot': ['brown leaf spot', 'brown spot', 'leaf spot', 'পাতার দাগ', 'পাতায় দাগ', 'পাতায় দাগ', 'পাতা দাগ', 'ধানের পাতায় দাগ', 'ধানের পাতায় দাগ', 'patar dag', 'patai dag', 'pata dag'],
  'Early Blight': ['early blight', 'ageti jhulsa', 'dhasa'],
  'Powdery Mildew': ['powdery mildew', 'mildew', 'chhita', 'chita rog', 'safed fafund', 'ভুরি', 'ছত্রাক', 'भुरी', 'சாம்பல் நோய்', 'బూజు తెగులు'],
  'Shoot and Fruit Borer': ['shoot borer', 'fruit borer', 'borer', 'fal chhedak', 'doga poka', 'kandi poka', 'kandi', 'sundi', 'illi', 'কাণ্ড পোকা', 'ডগা পোকা', 'फल छेदक', 'सुंडी', 'इल्ली', 'குருத்து துளைப்பான்', 'కాండం తొలుచు'],
  'Stem Borer': ['stem borer', 'yellow stem borer', 'majarapoka', 'tana chhedak'],
  'Bollworm': ['bollworm', 'american bollworm', 'gulabi sundi', 'pink bollworm'],
  Aphids: ['aphid', 'aphids', 'jab poka', 'mahu', 'tela', 'choshok', 'chosok', 'ros poka', 'জাব পোকা', 'রস পোকা', 'माहू', 'तेला', 'चोखणारी कीड', 'அசுவினி', 'పేను'],
  Whitefly: ['whitefly', 'whiteflies', 'sada machhi', 'safed makkhi', 'সাদা মাছি', 'सफेद मक्खी'],
  Jassids: ['jassid', 'jassids', 'hopper', 'bph', 'glh', 'tudtude', 'ফড়িং', 'फुदका'],
  Thrips: ['thrips', 'kukda', 'marod', 'pata konkrano', 'চোষক পোকা'],
  'Rice Blast': ['blast', 'rice blast', 'neck blast', 'পাতা ব্লাস্ট', 'ब्लास्ट'],
  'Sheath Blight': ['sheath blight', 'kholpocha', 'খোলপচা'],
  Rust: ['rust', 'yellow rust', 'brown rust', 'ratua', 'gerua', 'रतुआ'],
  Weeds: ['weed', 'weeds', 'ghas', 'ghash', 'kharpatwar', 'আগাছা', 'ঘাস', 'खरपतवार', 'घास']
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

function trigrams(s) {
  const padded = `  ${s} `;
  const set = new Set();
  for (let i = 0; i <= padded.length - 3; i += 1) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

export function trigramSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let hits = 0;
  for (const g of ta) {
    if (tb.has(g)) hits += 1;
  }
  return (2 * hits) / (ta.size + tb.size);
}

export function combinedSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const lev = similarity(a, b);
  const tri = trigramSimilarity(a, b);
  return Math.max(lev, lev * 0.55 + tri * 0.45);
}

export function collectProductTerms(product) {
  if (!product) return [];
  const list = [];
  if (product.brand) list.push(product.brand);
  if (Array.isArray(product.popular_brands)) list.push(...product.popular_brands);
  if (product.chemical) list.push(product.chemical);
  if (product.active_ingredient && product.active_ingredient !== product.chemical) {
    list.push(product.active_ingredient);
  }
  // Include formulation-free active ingredient (e.g., "Monocrotophos 36% SL" -> "Monocrotophos")
  // so generic chemical-name voice queries and bans resolve deterministically.
  const baseActive = String(product.active_ingredient || product.chemical || '')
    .replace(/\b\d+(?:\.\d+)?\s*%?\s*(?:wp|wg|wdg|sg|sc|sl|ec|cg|wsc)?\b/gi, '')
    .replace(/\b(?:wp|wg|wdg|sg|sc|sl|ec|cg|wsc)\b/gi, '')
    .replace(/[()+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (baseActive.length >= 5) {
    list.push(baseActive);
    const firstWord = baseActive.split(' ')[0];
    if (firstWord.length >= 7 && !/\+/.test(String(product.active_ingredient || ''))) {
      list.push(firstWord);
    }
  }
  if (Array.isArray(product.aliases)) list.push(...product.aliases);
  if (Array.isArray(product.slang)) {
    for (const s of product.slang) {
      if (s?.text) list.push(s.text);
    }
  }
  if (product.local_aliases && typeof product.local_aliases === 'object') {
    for (const values of Object.values(product.local_aliases)) {
      if (Array.isArray(values)) list.push(...values);
    }
  }
  return [...new Set(list.map((t) => String(t || '').trim()).filter(Boolean))];
}

function stripProductTokens(text, products) {
  let s = text;
  const terms = [];
  for (const product of products) {
    terms.push(...collectProductTerms(product));
  }
  for (const term of terms) {
    const n = normalize(term);
    if (n.length >= 3) {
      const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), ' ');
    }
  }
  s = s.replace(/\bm\s*-?\s*\d{1,3}\b/g, ' ');
  s = s.replace(/\b\d{1,3}(?:\.\d+)?\s*%\s*(?:wp|sl|sc|wdg|wg|ec|sg|cg|wsc)\b/g, ' ');
  s = s.replace(/\b(?:wp|sl|sc|wdg|wg|ec|sg|cg|wsc)\b/g, ' ');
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
    const rawNum = Number(direct[1]);
    if (!Number.isFinite(rawNum) || rawNum <= 0) return null;
    const value = clampTank(rawNum);
    if (value) return value;
  }

  // Reject explicit non-positive numeric tank specifications (e.g. "-5", "0 liter")
  if (/(?:^|\s)-\s*\d+(?:\.\d+)?(?:\s|$)/.test(cleaned)) return null;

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

  const bare = cleaned.match(/\b(10|15|16|20)\b/);
  if (bare) return Number(bare[1]);
  return null;
}

export function parseCrop(raw) {
  const text = normalize(raw);
  if (!text) return null;
  const padded = ` ${text} `;
  let best = null;
  for (const [crop, terms] of Object.entries(CROP_TERMS)) {
    for (const term of terms) {
      const n = normalize(term);
      if (!n) continue;
      // Exact word/boundary match scores higher than substring match
      const wordHit = padded.includes(` ${n} `);
      const subHit = !wordHit && n.length >= 4 && text.includes(n);
      if (wordHit || subHit) {
        const weight = n.length + (wordHit ? 20 : 0);
        if (!best || weight > best.weight) best = { crop, weight };
      }
    }
  }
  return best ? best.crop : null;
}

export function parsePest(raw) {
  const text = normalize(raw);
  if (!text) return null;
  const padded = ` ${text} `;
  let best = null;
  for (const [pest, terms] of Object.entries(PEST_TERMS)) {
    for (const term of terms) {
      const n = normalize(term);
      if (!n) continue;
      const wordHit = padded.includes(` ${n} `);
      const subHit = !wordHit && n.length >= 6 && text.includes(n);
      if (wordHit || subHit) {
        const weight = n.length + (wordHit ? 20 : 0);
        if (!best || weight > best.weight) best = { pest, weight };
      }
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

function scoreTerm(tokens, pTokens, term) {
  const n = normalize(term);
  if (!n || n.length < 3) return 0;
  const phrase = ` ${tokens.join(' ')} `;
  if (phrase.includes(` ${n} `)) return 1;

  const pTerm = phoneticKey(n);
  const pPhrase = ` ${pTokens.join(' ')} `;
  if (pTerm && pTerm.length >= 4 && pPhrase.includes(` ${pTerm} `)) return 0.985;

  if (n.length >= 5 && phrase.includes(n)) return 0.97;
  if (pTerm && pTerm.length >= 6 && pPhrase.includes(pTerm)) return 0.95;

  const termTokens = n.split(' ').filter(Boolean);
  const pTermTokens = pTerm.split(' ').filter(Boolean);
  let score = 0;

  if (termTokens.length > 1) {
    for (let i = 0; i + termTokens.length <= tokens.length; i += 1) {
      const win = tokens.slice(i, i + termTokens.length).join(' ');
      score = Math.max(score, combinedSimilarity(win, n));
      if (pTermTokens.length === termTokens.length) {
        const pWin = pTokens.slice(i, i + pTermTokens.length).join(' ');
        score = Math.max(score, combinedSimilarity(pWin, pTerm) * 0.98);
      }
    }
  } else {
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token.length < 4) continue;
      score = Math.max(score, combinedSimilarity(token, n));
      const pt = pTokens[i];
      if (pt && pt.length >= 4 && pTerm.length >= 4) {
        score = Math.max(score, combinedSimilarity(pt, pTerm) * 0.98);
      }
    }
  }

  return score >= 0.81 ? score : 0;
}

export function findProducts(raw, products, crop = null) {
  const norm = normalize(raw);
  const tokens = norm.split(' ').filter(Boolean);
  const pTokens = tokens.map((t) => phoneticKey(t));
  const queryConcentrations = [...String(raw || '').matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));

  const scored = products
    .map((product) => {
      if (queryConcentrations.length > 0) {
        const aiText = `${product.active_ingredient || ''} ${product.chemical || ''}`;
        const prodConcentrations = [...aiText.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
        if (
          prodConcentrations.length > 0 &&
          !queryConcentrations.every((qc) => prodConcentrations.some((pc) => Math.abs(pc - qc) < 0.05))
        ) {
          return { product, score: 0, matched: [] };
        }
      }
      let best = 0;
      const matched = [];
      const terms = collectProductTerms(product);
      for (const term of terms) {
        const score = scoreTerm(tokens, pTokens, term);
        if (score > 0) {
          best = Math.max(best, score);
          if (score >= 0.81) matched.push(term);
        }
      }
      return { product, score: best, matched };
    })
    .filter((x) => x.score >= 0.81);

  scored.sort((a, b) => b.score - a.score);
  let top = scored;

  // Crop context breaks ties only when multiple candidates exist and at least one is approved/banned for that crop.
  // Never collapse genuinely ambiguous slang like "holud oshudh" when both match the crop!
  if (top.length > 1 && crop) {
    const cropLower = normalize(crop);
    const matchingCrop = top.filter((x) => {
      if (Array.isArray(x.product.approved_crops)) {
        return x.product.approved_crops.some((c) => normalize(c.crop) === cropLower);
      }
      if (Array.isArray(x.product.crops)) {
        return x.product.crops.some((c) => normalize(c) === cropLower);
      }
      return false;
    });
    if (matchingCrop.length >= 1) {
      // Only filter if the non-matching entries aren't banned products (keep banned products visible!)
      const hasBanned = top.some((x) => isProductBannedGlobally(x.product));
      if (!hasBanned) top = matchingCrop;
    }
  }

  const bestScore = top.length ? top[0].score : 0;
  const candidates = top.filter((x) => x.score >= bestScore - 0.045).map((x) => x.product);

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
    phonetic: phoneticKey(raw),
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
    'yes', 'yeah', 'yep', 'yup', 'ya', 'correct', 'right', 'true', 'confirm', 'confirmed',
    'haan', 'han', 'haa', 'ha', 'hyan', 'hoy', 'hobe', 'thik', 'theek', 'ache', 'achhe', 'barobar',
    'ok', 'okay', 'sahi', 'bilkul', 'ji', 'aam', 'aama', 'avunu', 'avun', 'aavunu', 'hou', 'ho',
    'हाँ', 'हां', 'हो', 'ठीक', 'जी', 'सही', 'आहे', 'बरोबर',
    'হ্যাঁ', 'হ্যা', 'ঠিক', 'আছে', 'ஆம்', 'ஆமாம்', 'అవును', 'సరే'
  ];
  const no = [
    'no', 'nope', 'nah', 'na', 'naa', 'nahi', 'nahin', 'nai', 'nei',
    'wro', 'wrong', 'incorrect', 'cancel', 'galat', 'bhul', 'badlo', 'badlao', 'change',
    'illa', 'ila', 'ledu', 'kadu', 'kaadu', 'kadhu',
    'ভুল', 'বদলাও', 'ना', 'नहीं', 'नाही', 'गलत', 'बदलो', 'बदल',
    'चूक', 'না', 'নাহ', 'இல்லை', 'வேண்டாம்', 'కాదు', 'వద్దు'
  ];
  const tokens = text.split(' ').filter(Boolean);
  const yesSet = new Set(yes);
  const noSet = new Set(no);
  const hasYes = tokens.some((tok) => yesSet.has(tok));
  const hasNo = tokens.some((tok) => noSet.has(tok));

  if (hasYes && !hasNo && tokens.length <= 3) return 'yes';
  if (hasNo && !hasYes && tokens.length <= 3) return 'no';
  return null;
}

export function isProductBannedGlobally(product) {
  if (!product) return false;
  return product.status === 'banned' || product.status === 'BANNED_DANGER';
}

export function isProductPcoRestricted(product) {
  if (!product) return false;
  return product.status === 'RESTRICTED_PCO';
}

function cropMatchesEntry(cropName, bannedEntry) {
  const target = normalize(cropName);
  const entry = normalize(bannedEntry);
  if (!target || !entry) return false;
  if (entry.includes(target) || target.includes(entry)) return true;

  // Match via canonical crop alias table (e.g. "Peyara" / "Amrud" -> "Guava")
  const canonicalTarget = parseCrop(cropName) || cropName;
  const canonicalEntry = parseCrop(bannedEntry);
  if (canonicalEntry && normalize(canonicalEntry) === normalize(canonicalTarget)) return true;

  const aliases = CROP_TERMS[canonicalTarget] || [];
  return aliases.some((a) => entry.includes(normalize(a)));
}

/**
 * Deterministic crop-conditional and national ban enforcement.
 */
export function checkCropRestriction(product, crop = null) {
  if (!product) {
    return { blocked: true, reason: 'unknown-product', order: '', message: 'Unknown product.' };
  }

  if (isProductBannedGlobally(product)) {
    return {
      blocked: true,
      reason: 'banned',
      order: product.restriction_order || product.bannedNote || 'Banned in India.',
      message: product.restriction_order || product.bannedNote || 'This chemical is banned in India. Do not spray.'
    };
  }

  if (isProductPcoRestricted(product)) {
    return {
      blocked: true,
      reason: 'restricted_pco',
      order: product.restriction_order || 'Restricted to licensed Pest Control Operators (PCOs) only under Gazette Order S.O. 4994(E), Oct 2022.',
      message: product.restriction_order || 'Restricted to licensed Pest Control Operators (PCOs) only under Gazette Order S.O. 4994(E). Do not spray independently — call Kisan Call Centre 1800-180-1551.'
    };
  }

  const normalizedCrop = crop ? (parseCrop(crop) || crop) : null;
  const bannedList = product.banned_crops || product.bannedCrops || [];

  if (normalizedCrop && bannedList.length) {
    const matchedBan = bannedList.find((b) => cropMatchesEntry(normalizedCrop, b));
    if (matchedBan) {
      return {
        blocked: true,
        reason: 'crop_banned',
        bannedCrop: normalizedCrop,
        order: product.restriction_order || '',
        message: `${product.active_ingredient || product.brand} is HARD BLOCKED on ${normalizedCrop}. ${product.restriction_order || ''}`.trim()
      };
    }
  }

  if (product.status === 'BANNED_ON_MAJOR_VEGETABLES') {
    return {
      blocked: true,
      reason: normalizedCrop ? 'crop_banned' : 'banned',
      bannedCrop: normalizedCrop,
      order: product.restriction_order || '',
      message: product.restriction_order || 'Banned on major vegetables under S.O. 4294(E).'
    };
  }

  // Verified DB: look up crop-specific rule
  if (Array.isArray(product.approved_crops)) {
    if (!normalizedCrop) {
      return { blocked: false, reason: null, cropRule: product.approved_crops[0] || null };
    }
    const cropRule = product.approved_crops.find(
      (c) => normalize(c.crop) === normalize(normalizedCrop)
    );
    if (!cropRule) {
      return {
        blocked: true,
        reason: 'unregistered_crop',
        order: product.restriction_order || '',
        message: `${product.brand} is not verified for ${normalizedCrop} in the CIBRC database. Check the printed label or call Kisan Call Centre (1800-180-1551).`
      };
    }
    return { blocked: false, reason: null, cropRule };
  }

  // Legacy pesticides.json fallback shape
  return {
    blocked: false,
    reason: null,
    cropRule: {
      crop: normalizedCrop || (product.crops?.[0] || ''),
      dose_per_liter: product.dosePerLiter,
      unit: product.doseUnit || 'g',
      waiting_period_days: product.phiDays,
      rei_hours: product.rei_hours ?? 24,
      bee_toxic: Boolean(product.bee_toxic),
      source_citation: product.source_citation || 'CIBRC Label'
    }
  };
}

export function round(value, places = 2) {
  const f = 10 ** places;
  return Math.round((value + Number.EPSILON) * f) / f;
}

export function formatNumber(value, maxDecimals = 2) {
  const rounded = round(Number(value), maxDecimals);
  return String(rounded);
}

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
    rawExact: round(caps, 2),
    quarterText,
    rounded: approx,
    spokenNumber: approx != null ? approx : (Number.isInteger(quarters) ? quarters : quarterText)
  };
}

export function safeHarvestDate(phiDays, from = new Date()) {
  if (!Number.isFinite(Number(phiDays))) return null;
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + Number(phiDays));
  return d;
}

/**
 * 100% Deterministic Verified Dosage Engine.
 * Supports dynamic tank sizes (10L, 15L, 16L, 20L, or custom 1..200L),
 * crop-conditional hard blocks, bottle-cap equivalents (10ml/10g standard cap),
 * and syringe/dropper warnings whenever total < 2 ml (or < 2 g).
 */
export function computeVerifiedDose(
  product,
  crop,
  tankLiters,
  units = { cap_ml: 10, cap_g: 10, scoop_g: 15, syringe_threshold_ml: 2 }
) {
  const restriction = checkCropRestriction(product, crop);
  if (restriction.blocked) {
    return {
      blocked: true,
      reason: restriction.reason,
      product,
      crop,
      order: restriction.order,
      message: restriction.message
    };
  }

  const rule = restriction.cropRule;
  const tank = Number(tankLiters);
  const perLiter = Number(rule?.dose_per_liter);
  if (!Number.isFinite(tank) || tank < 1 || tank > 200 || !Number.isFinite(perLiter) || perLiter <= 0) {
    return { blocked: true, reason: 'invalid-dose', product, crop };
  }

  const total = round(perLiter * tank, 2);
  const unit = rule.unit || 'g';
  const capAmount = unit === 'ml' ? (units.cap_ml || 10) : (units.cap_g || 10);
  const rawCaps = total / capAmount;
  const caps = describeCaps(rawCaps);
  const scoops = unit === 'g' ? describeCaps(total / (units.scoop_g || 15)) : null;

  const threshold = units.syringe_threshold_ml ?? 2;
  const useSyringeWarning = total < threshold;
  const measurementTip = useSyringeWarning
    ? `Tiny dose (${formatNumber(total)} ${unit} < 2 ${unit}): use a marked 5 ${unit === 'ml' ? 'ml syringe or dropper' : 'g precision spoon'} — never guess with a bottle cap!`
    : `≈ ${caps?.quarterText || formatNumber(rawCaps)} standard 10${unit} bottle-cap${rawCaps >= 1.5 ? 's' : ''} (${formatNumber(total)} ${unit})`;

  return {
    blocked: false,
    product,
    crop: rule.crop || crop,
    cropRule: rule,
    tank,
    perLiter,
    unit,
    total,
    totalLabel: `${formatNumber(total)} ${unit}`,
    caps,
    rawCaps: round(rawCaps, 2),
    scoops,
    useSyringeWarning,
    measurementTip,
    phiDays: rule.waiting_period_days,
    reiHours: product.rei_hours ?? rule.rei_hours ?? 24,
    beeToxic: Boolean(product.bee_toxic ?? rule.bee_toxic),
    moaGroup: product.moa_group || '',
    sourceCitation: rule.source_citation || product.source_citation || '',
    formulationType: product.formulation_type || '',
    formula: `${formatNumber(perLiter)} ${unit}/L × ${formatNumber(tank)} L = ${formatNumber(total)} ${unit}`
  };
}

export function recommendVerifiedProducts(crop, pest, products = []) {
  if (!crop || !Array.isArray(products)) return [];
  const normCrop = normalize(parseCrop(crop) || crop);
  const normPest = pest ? normalize(pest) : '';
  return products.filter((product) => {
    if (isProductBannedGlobally(product) || isProductPcoRestricted(product) || product.status === 'BANNED_ON_MAJOR_VEGETABLES') return false;
    const cropRule = (product.approved_crops || []).find((c) => normalize(c.crop) === normCrop);
    if (!cropRule) return false;
    if (!normPest) return true;
    return (cropRule.target_pests || []).some((p) => normalize(p).includes(normPest) || normPest.includes(normalize(p)));
  });
}

export const FIELD_SCALE_AREAS = [
  { id: 'half_bigha', sprayLiters: 32.5, labelKey: 'fieldAreaHalfBigha', defaultLabel: '½ Bigha' },
  { id: 'one_bigha', sprayLiters: 65, labelKey: 'fieldAreaOneBigha', defaultLabel: '1 Bigha' },
  { id: 'half_acre', sprayLiters: 100, labelKey: 'fieldAreaHalfAcre', defaultLabel: '½ Acre' },
  { id: 'one_acre', sprayLiters: 200, labelKey: 'fieldAreaOneAcre', defaultLabel: '1 Acre' }
];

// Hectares per land unit. State-specific bigha values come from MOSPI's
// statewise conversion table; no single national bigha size is assumed.
export const FIELD_AREA_UNITS = [
  { id: 'hectare', label: 'Hectare', hectares: 1 },
  { id: 'acre', label: 'Acre', hectares: 0.4047 },
  { id: 'square_metre', label: 'Square metre', hectares: 0.0001 },
  { id: 'square_foot', label: 'Square foot', hectares: 0.000009290304 },
  { id: 'cent', label: 'Cent', hectares: 0.0040468564 },
  { id: 'decimal', label: 'Decimal', hectares: 0.0040 },
  { id: 'guntha', label: 'Guntha', hectares: 0.0101171411 },
  { id: 'kanal', label: 'Kanal', hectares: 0.0506 },
  { id: 'marla', label: 'Marla', hectares: 0.0025 },
  { id: 'bigha_assam', label: 'Bigha · Assam', hectares: 0.1338 },
  { id: 'katha_assam', label: 'Katha · Assam', hectares: 0.0067 },
  { id: 'chatak_assam', label: 'Chatak · Assam', hectares: 0.0004 },
  { id: 'latcha_assam', label: 'Latcha · Assam', hectares: 0.0013 },
  { id: 'bigha_haryana', label: 'Bigha · Haryana', hectares: 0.0843 },
  { id: 'bigha_himachal', label: 'Bigha · Himachal Pradesh', hectares: 0.0809 },
  { id: 'bigha_rajasthan', label: 'Bigha · Rajasthan', hectares: 0.2529 },
  { id: 'bigha_uttar_pradesh', label: 'Bigha · Uttar Pradesh', hectares: 0.2530 },
  { id: 'bigha_uttarakhand', label: 'Bigha · Uttarakhand', hectares: 0.0630 }
];

/**
 * Pure deterministic field-size spray estimator (standard ~200L/acre, ~65L/bigha).
 * Zero LLM math — computes estimated tank count and total medicine from per-liter label rate.
 */
export function computeFieldAreaScale({ dosePerLiter, unit = 'g', tankLiters = 15, areaId = 'one_bigha', areaHectares = null } = {}) {
  const area = FIELD_SCALE_AREAS.find((a) => a.id === areaId) || FIELD_SCALE_AREAS[1];
  const safePerL = Number(dosePerLiter);
  const safeTank = Math.min(200, Math.max(1, Number(tankLiters) || 15));
  if (!Number.isFinite(safePerL) || safePerL <= 0) return null;

  const safeHectares = Number(areaHectares);
  const sprayLiters = Number.isFinite(safeHectares) && safeHectares > 0
    ? safeHectares / 0.4047 * 200
    : area.sprayLiters;
  const exactTanks = round(sprayLiters / safeTank, 2);
  let tanksText;
  if (Math.abs(exactTanks - Math.round(exactTanks)) < 0.08) {
    tanksText = String(Math.round(exactTanks));
  } else if (exactTanks <= 8) {
    tanksText = `~${Math.floor(exactTanks)}–${Math.ceil(exactTanks)}`;
  } else {
    tanksText = `~${Math.round(exactTanks)}`;
  }

  const totalMedicine = round(safePerL * sprayLiters, 1);
  const altLargeText = totalMedicine >= 1000
    ? `${formatNumber(round(totalMedicine / 1000, 2))} ${unit === 'ml' ? 'L' : 'kg'}`
    : '';

  return {
    areaId: area.id,
    sprayLiters: round(sprayLiters, 1),
    tankLiters: safeTank,
    exactTanks,
    tanksText,
    totalMedicine,
    unit,
    altLargeText
  };
}
