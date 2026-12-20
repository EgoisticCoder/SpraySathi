/**
 * Spray Sathi — Farmer-First Simple Speech Normalizer (`lib/tts-normalizer.js`).
 *
 * Separates visual `displayText` (which retains compliance active ingredients,
 * percentages, IRAC/FRAC and Gazette references on screen) from `spokenText` sent
 * to TTS:
 *  - Strips technical/IUPAC chemical names, formulation codes (WP/SC/EC/SL/WG/SG),
 *    IRAC/FRAC codes, REI jargon, and Gazette citation numbers so farmers never get confused.
 *  - Uses natural Devanagari for Hindi words paired with clear plain English for
 *    brands/numbers/units in `hi` & `hinglish` (e.g. "15 liter टंकी में 3 ढक्कन, यानी 30 gram डालें").
 */

const GAZETTE_SPOKEN = {
  en: 'Government ban order',
  hi: 'सरकारी प्रतिबंध आदेश',
  bn: 'সরকারি নিষেধাজ্ঞা নির্দেশ',
  hinglish: 'सरकारी प्रतिबंध order',
  mr: 'सरकारी बंदी आदेश',
  ta: 'அரசு தடை ஆணை',
  te: 'ప్రభుత్వ నిషేధ ఉత్తర్వు'
};

const HELPLINE_1800_SPOKEN = {
  en: '1 8 0 0, 1 8 0, 1 5 5 1',
  hi: 'अठारह सौ, एक सौ अस्सी, पंद्रह इक्यावन',
  bn: 'আঠারোশো, একশ আশি, পনেরো একান্ন',
  hinglish: '1 8 0 0, 1 8 0, 1 5 5 1',
  mr: 'अठराशे, एकशे ऐंशी, पंधरा एकावन्न',
  ta: '1 8 0 0, 1 8 0, 1 5 5 1',
  te: '1 8 0 0, 1 8 0, 1 5 5 1'
};

const AIIMS_HELPLINE_SPOKEN = {
  en: '1 8 0 0, 1 1 6, 1 1 7',
  hi: 'अठारह सौ, एक सौ सोलह, एक सौ सत्रह',
  bn: 'আঠারোশো, একশ ষোলো, একশ সতেরো',
  hinglish: '1 8 0 0, 1 1 6, 1 1 7',
  mr: 'अठराशे, एकशे सोळा, एकशे सतरा',
  ta: '1 8 0 0, 1 1 6, 1 1 7',
  te: '1 8 0 0, 1 1 6, 1 1 7'
};

/**
 * Maps confusing IUPAC/technical active-ingredient names to familiar farmer brand/common words
 * so Sarvam TTS never confuses farmers with multi-syllable chemistry jargon.
 */
const TECHNICAL_TO_SIMPLE_BRAND = [
  [/\bChlorantraniliprole\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*(?:SC|GR|WG|WP|SL|EC))?)?/gi, { en: 'Coragen', hi: 'Coragen', bn: 'কোরাজেন', hinglish: 'Coragen' }],
  [/\bImidacloprid\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*(?:SL|SC|WG|WP))?)?/gi, { en: 'Confidor', hi: 'Confidor', bn: 'কনফিডর', hinglish: 'Confidor' }],
  [/\bThiamethoxam\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*(?:WG|FS|SC))?)?/gi, { en: 'Actara', hi: 'Actara', bn: 'অ্যাক্টারা', hinglish: 'Actara' }],
  [/\bMetalaxyl[-\s]?M?\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*\+\s*Mancozeb\s+\d+(?:\.\d+)?\s*%?)?(?:\s*WP)?)?/gi, { en: 'Ridomil Gold', hi: 'Ridomil Gold', bn: 'রিডোমিল গোল্ড', hinglish: 'Ridomil Gold' }],
  [/\bCymoxanil\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*\+\s*Mancozeb\s+\d+(?:\.\d+)?\s*%?)?(?:\s*WP)?)?/gi, { en: 'Curzate', hi: 'Curzate', bn: 'কার্জেট', hinglish: 'Curzate' }],
  [/\bAzoxystrobin\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SC)?)?/gi, { en: 'Amistar', hi: 'Amistar', bn: 'অ্যামিস্টার', hinglish: 'Amistar' }],
  [/\bCarbendazim\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*\+\s*Mancozeb\s+\d+(?:\.\d+)?\s*%?)?(?:\s*WP)?)?/gi, { en: 'Bavistin', hi: 'Bavistin', bn: 'ব্যাভিস্টিন', hinglish: 'Bavistin' }],
  [/\bMancozeb\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*WP)?)?/gi, { en: 'Dithane', hi: 'Dithane', bn: 'ডাইথেন', hinglish: 'Dithane' }],
  [/\bEmamectin\s+Benzoate\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SG)?)?/gi, { en: 'Proclaim', hi: 'Proclaim', bn: 'প্রোক্লেম', hinglish: 'Proclaim' }],
  [/\bCopper\s+Oxychloride\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*WP)?)?/gi, { en: 'Blitox', hi: 'Blitox', bn: 'ব্লাইটক্স', hinglish: 'Blitox' }],
  [/\bTricyclazole\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*WP)?)?/gi, { en: 'Beam', hi: 'Beam', bn: 'বিম', hinglish: 'Beam' }],
  [/\bPropiconazole\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Tilt', hi: 'Tilt', bn: 'টিল্ট', hinglish: 'Tilt' }],
  [/\bLambda[-\s]?cyhalothrin\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Karate', hi: 'Karate', bn: 'ক্যারাটে', hinglish: 'Karate' }],
  [/\bChlorpyrifos\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Dursban', hi: 'Dursban', bn: 'ডার্সবান', hinglish: 'Dursban' }],
  [/\bPendimethalin\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Stomp', hi: 'Stomp', bn: 'স্টম্প', hinglish: 'Stomp' }],
  [/\bGlyphosate\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SL)?)?/gi, { en: 'Roundup', hi: 'Roundup', bn: 'রাউন্ডআপ', hinglish: 'Roundup' }],
  [/\bHexaconazole\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Contaf', hi: 'Contaf', bn: 'কনটাফ', hinglish: 'Contaf' }],
  [/\bTebuconazole\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Folicur', hi: 'Folicur', bn: 'ফলিকিউর', hinglish: 'Folicur' }],
  [/\bDifenoconazole\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Score', hi: 'Score', bn: 'স্কোর', hinglish: 'Score' }],
  [/\bBuprofezin\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SC)?)?/gi, { en: 'Applaud', hi: 'Applaud', bn: 'অ্যাপ্লাউড', hinglish: 'Applaud' }],
  [/\bFlonicamid\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*WG)?)?/gi, { en: 'Ulala', hi: 'Ulala', bn: 'উলালা', hinglish: 'Ulala' }],
  [/\bPymetrozine\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*WG)?)?/gi, { en: 'Chess', hi: 'Chess', bn: 'চেস', hinglish: 'Chess' }],
  [/\bSpinosad\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SC)?)?/gi, { en: 'Tracer', hi: 'Tracer', bn: 'ট্রেসার', hinglish: 'Tracer' }],
  [/\bIndoxacarb\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SC)?)?/gi, { en: 'Avaunt', hi: 'Avaunt', bn: 'অ্যাভন্ট', hinglish: 'Avaunt' }],
  [/\bFlubendiamide\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SC)?)?/gi, { en: 'Fame', hi: 'Fame', bn: 'ফেম', hinglish: 'Fame' }],
  [/\bPretilachlor\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Rifit', hi: 'Rifit', bn: 'রিফিট', hinglish: 'Rifit' }],
  [/\b2,\s*4-?D\s+Amine\s+Salt\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SL)?)?/gi, { en: 'Weedmar', hi: 'Weedmar', bn: 'উইডমার', hinglish: 'Weedmar' }],
  [/\bOxyfluorfen\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Goal', hi: 'Goal', bn: 'গোল', hinglish: 'Goal' }],
  [/\bParaquat\s+Dichloride\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SL)?)?/gi, { en: 'Paraquat', hi: 'Paraquat', bn: 'প্যারাকোয়াট', hinglish: 'Paraquat' }],
  [/\bMonocrotophos\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*SL)?)?/gi, { en: 'Lal Dawa', hi: 'लाल दवा', bn: 'লাল ওষুধ', hinglish: 'Lal Dawa' }],
  [/\bPhorate\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*CG)?)?/gi, { en: 'Thimet', hi: 'Thimet', bn: 'থিমেট', hinglish: 'Thimet' }],
  [/\bMalathion\b(?:\s+\d+(?:\.\d+)?\s*%?(?:\s*EC)?)?/gi, { en: 'Cythion', hi: 'Cythion', bn: 'সাইথিয়ন', hinglish: 'Cythion' }],
  // Devanagari IUPAC names inside Hindi UI labels when present outside parens
  [/क्लोरे?न्ट्रानिलिप्रोल/g, { en: 'Coragen', hi: 'Coragen', bn: 'কোরাজেন', hinglish: 'Coragen' }],
  [/इमिडाक्लोप्रिड/g, { en: 'Confidor', hi: 'Confidor', bn: 'কনফিডর', hinglish: 'Confidor' }],
  [/थियामेथोक्सम/g, { en: 'Actara', hi: 'Actara', bn: 'অ্যাক্টারা', hinglish: 'Actara' }],
  [/मैंकोज़ेब/g, { en: 'Dithane', hi: 'Dithane', bn: 'ডাইথেন', hinglish: 'Dithane' }],
  [/मोनोक्रोटोफॉस/g, { en: 'Lal Dawa', hi: 'लाल दवा', bn: 'লাল ওষুধ', hinglish: 'Lal Dawa' }],
  [/ऑक्सीफ्लुओरफेन/g, { en: 'Goal', hi: 'Goal', bn: 'গোল', hinglish: 'Goal' }],
  [/इमामेक्टिन बेंजोएट/g, { en: 'Proclaim', hi: 'Proclaim', bn: 'প্রোক্লেম', hinglish: 'Proclaim' }]
];

/**
 * Simple brand & product pronunciation table (kept minimal & natural for Sarvam bulbul:v3
 * with enable_preprocessing: true so farmer-facing brands/crops sound crystal-clear).
 */
export const PHONETIC_MAP = {
  'Spray Sathi': { en: 'Spray Saathi', hi: 'Spray साथी', bn: 'স্প্রে সাথী', hinglish: 'Spray साथी' },
  'Dithane M-45': { en: 'Dithane M-45', hi: 'Dithane M-45', bn: 'ডাইথেন এম পঁয়তাল্লিশ', hinglish: 'Dithane M-45' },
  'डाइथेन एम-45': { en: 'Dithane M-45', hi: 'Dithane M-45', bn: 'ডাইথেন এম পঁয়তাল্লিশ', hinglish: 'Dithane M-45' },
  'डाइथेन एम 45': { en: 'Dithane M-45', hi: 'Dithane M-45', bn: 'ডাইথেন এম পঁয়তাল্লিশ', hinglish: 'Dithane M-45' },
  'Indofil M-45': { en: 'Indofil M-45', hi: 'Indofil M-45', bn: 'ইন্ডোফিল এম পঁয়তাল্লিশ', hinglish: 'Indofil M-45' },
  'Uthane M-45': { en: 'Uthane M-45', hi: 'Uthane M-45', bn: 'ইউথেন এম পঁয়তাল্লিশ', hinglish: 'Uthane M-45' },
  Dithane: { en: 'Dithane', hi: 'Dithane', bn: 'ডাইথেন', hinglish: 'Dithane' },
  Zebthane: { en: 'Zebthane', hi: 'Zebthane', bn: 'জেবথেন', hinglish: 'Zebthane' },
  'Ridomil Gold': { en: 'Ridomil Gold', hi: 'Ridomil Gold', bn: 'রিডোমিল গোল্ড', hinglish: 'Ridomil Gold' },
  'रिडोमिल गोल्ड': { en: 'Ridomil Gold', hi: 'Ridomil Gold', bn: 'রিডোমিল গোল্ড', hinglish: 'Ridomil Gold' },
  'Curzate M-8': { en: 'Curzate M-8', hi: 'Curzate M-8', bn: 'কার্জেট এম আট', hinglish: 'Curzate M-8' },
  'कर्ज़ेट एम-8': { en: 'Curzate M-8', hi: 'Curzate M-8', bn: 'কার্জেট এম আট', hinglish: 'Curzate M-8' },
  Saaf: { en: 'Saaf', hi: 'Saaf', bn: 'সাফ', hinglish: 'Saaf' },
  'Blitox-50': { en: 'Blitox-50', hi: 'Blitox-50', bn: 'ব্লাইটক্স পঞ্চাশ', hinglish: 'Blitox-50' },
  'ब्लाइटॉक्स-50': { en: 'Blitox-50', hi: 'Blitox-50', bn: 'ব্লাইটক্স পঞ্চাশ', hinglish: 'Blitox-50' },
  Amistar: { en: 'Amistar', hi: 'Amistar', bn: 'অ্যামিস্টার', hinglish: 'Amistar' },
  अमिस्टार: { en: 'Amistar', hi: 'Amistar', bn: 'অ্যামিস্টার', hinglish: 'Amistar' },
  Sulfex: { en: 'Sulfex', hi: 'Sulfex', bn: 'সালফেক্স', hinglish: 'Sulfex' },
  Beam: { en: 'Beam', hi: 'Beam', bn: 'বিম', hinglish: 'Beam' },
  Tilt: { en: 'Tilt', hi: 'Tilt', bn: 'টিল্ট', hinglish: 'Tilt' },
  Coragen: { en: 'Coragen', hi: 'Coragen', bn: 'কোরাজেন', hinglish: 'Coragen' },
  कोराजेन: { en: 'Coragen', hi: 'Coragen', bn: 'কোরাজেন', hinglish: 'Coragen' },
  Confidor: { en: 'Confidor', hi: 'Confidor', bn: 'কনফিডর', hinglish: 'Confidor' },
  कॉन्फिडोर: { en: 'Confidor', hi: 'Confidor', bn: 'কনফিডর', hinglish: 'Confidor' },
  Proclaim: { en: 'Proclaim', hi: 'Proclaim', bn: 'প্রোক্লেম', hinglish: 'Proclaim' },
  प्रोक्लेम: { en: 'Proclaim', hi: 'Proclaim', bn: 'প্রোক্লেম', hinglish: 'Proclaim' },
  Actara: { en: 'Actara', hi: 'Actara', bn: 'অ্যাক্টারা', hinglish: 'Actara' },
  एक्टारा: { en: 'Actara', hi: 'Actara', bn: 'অ্যাক্টারা', hinglish: 'Actara' },
  Bavistin: { en: 'Bavistin', hi: 'Bavistin', bn: 'ব্যাভিস্টিন', hinglish: 'Bavistin' },
  बाविस्टिन: { en: 'Bavistin', hi: 'Bavistin', bn: 'ব্যাভিস্টিন', hinglish: 'Bavistin' },
  Regent: { en: 'Regent', hi: 'Regent', bn: 'রিজেন্ট', hinglish: 'Regent' },
  Karate: { en: 'Karate', hi: 'Karate', bn: 'ক্যারাটে', hinglish: 'Karate' },
  Stomp: { en: 'Stomp', hi: 'Stomp', bn: 'স্টম্প', hinglish: 'Stomp' },
  Roundup: { en: 'Roundup', hi: 'Roundup', bn: 'রাউন্ডআপ', hinglish: 'Roundup' },
  Gramoxone: { en: 'Gramoxone', hi: 'Gramoxone', bn: 'গ্রামক্সোন', hinglish: 'Gramoxone' },
  Paraquat: { en: 'Para-kwat', hi: 'Paraquat', bn: 'প্যারাকোয়াট', hinglish: 'Paraquat' },
  पैराक्वाट: { en: 'Para-kwat', hi: 'Paraquat', bn: 'প্যারাকোয়াট', hinglish: 'Paraquat' },
  Monocil: { en: 'Monocil', hi: 'Monocil', bn: 'মনোসিল', hinglish: 'Monocil' },
  Thimet: { en: 'Thimet', hi: 'Thimet', bn: 'থিমেট', hinglish: 'Thimet' },
  Contaf: { en: 'Contaf', hi: 'Contaf', bn: 'কনটাফ', hinglish: 'Contaf' },
  Folicur: { en: 'Folicur', hi: 'Folicur', bn: 'ফলিকিউর', hinglish: 'Folicur' },
  Score: { en: 'Score', hi: 'Score', bn: 'স্কোর', hinglish: 'Score' },
  Applaud: { en: 'Applaud', hi: 'Applaud', bn: 'অ্যাপ্লাউড', hinglish: 'Applaud' },
  Ulala: { en: 'Ulala', hi: 'Ulala', bn: 'উলালা', hinglish: 'Ulala' },
  Chess: { en: 'Chess', hi: 'Chess', bn: 'চেস', hinglish: 'Chess' },
  Tracer: { en: 'Tracer', hi: 'Tracer', bn: 'ট্রেসার', hinglish: 'Tracer' },
  Avaunt: { en: 'Avaunt', hi: 'Avaunt', bn: 'অ্যাভন্ট', hinglish: 'Avaunt' },
  Fame: { en: 'Fame', hi: 'Fame', bn: 'ফেম', hinglish: 'Fame' },
  Rifit: { en: 'Rifit', hi: 'Rifit', bn: 'রিফিট', hinglish: 'Rifit' },
  Weedmar: { en: 'Weedmar', hi: 'Weedmar', bn: 'উইডমার', hinglish: 'Weedmar' }
};

const PHONETIC_KEYS = Object.keys(PHONETIC_MAP).sort((a, b) => b.length - a.length);
const PHONETIC_LOOKUP = new Map(
  PHONETIC_KEYS.map((key) => [key.toLowerCase(), PHONETIC_MAP[key]])
);

function escapeRe(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PHONETIC_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(${PHONETIC_KEYS.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`,
  'giu'
);

/**
 * Normalizes a language code or `{ sarvam, speech }` descriptor to `bn`, `hi`, `hinglish`, or `en`.
 */
export function normalizeSpeechLang(lang = 'bn') {
  const raw = lang && typeof lang === 'object'
    ? (lang.sarvam || lang.code || lang.speech || 'bn')
    : String(lang || 'bn');
  const lower = raw.trim().toLowerCase();
  if (lower === 'hinglish') return 'hinglish';
  const base = lower.split('-')[0];
  if (['bn', 'hi', 'en', 'hinglish'].includes(base)) return base;
  return 'bn';
}

/**
 * Deterministic 64-bit FNV-1a dual-lane hex digest for synchronous CacheStorage keys.
 */
export function hashText(text) {
  const str = String(text || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function simplifyTechnicalTerms(text, lang) {
  let out = String(text || '');

  // Strip parenthetical chemical compositions & regulatory groups when paired with a brand
  out = out
    .replace(/\((?:IRAC|FRAC|HRAC)\s*[^)]*\)/gi, '')
    .replace(/\(\s*(?:PHI|REI)\s*\)/gi, '')
    .replace(/\(\s*(?:[^)]*(?:WP|WG|WDG|SC|SL|EC|SG|CG|Mancozeb|Imidacloprid|Chlorantraniliprole|Thiamethoxam|Metalaxyl|Cymoxanil|Carbendazim|Azoxystrobin|Emamectin|Copper|Tricyclazole|Propiconazole|Oxyfluorfen|Paraquat|Monocrotophos|Glyphosate|Fipronil|Lambda|Chlorpyrifos|Pendimethalin|Hexaconazole|Tebuconazole|Difenoconazole|Buprofezin|Flonicamid|Pymetrozine|Spinosad|Indoxacarb|Flubendiamide|Pretilachlor|मैंकोज़ेब|इमिडाक्लोप्रिड|क्लोरेंट्रानिलिप्रोल|थियामेथोक्सम|मोनोक्रोटोफॉस)[^)]*)\)/gi, '');

  // Strip standalone formulation/IRAC/FRAC/REI tags
  out = out
    .replace(/\b(?:IRAC|FRAC|HRAC)\s*[A-Za-z0-9+. /-]*\b/gi, '')
    .replace(/\bREI\s*\d+\s*h?\b/gi, '')
    .replace(/(\d)\s*%\s*(?:WP|WG|WDG|SC|SL|EC|SG|CG|WSC)\b/gi, '')
    .replace(/(?<![A-Za-z])(?:WP|WG|WDG|SC|SL|EC|SG|CG|WSC)(?![A-Za-z])/g, '');

  // Replace standalone complex IUPAC active ingredient names with familiar simple names
  for (const [re, replacements] of TECHNICAL_TO_SIMPLE_BRAND) {
    out = out.replace(re, replacements[lang] || replacements.en);
  }

  return out;
}

function expandUnits(text, lang) {
  let out = text;

  if (lang === 'en') {
    out = out.replace(/(\d+(?:\.\d+)?)\s*ml\s*\/\s*(?:l|liter|litre)\b/gi, '$1 milliliters per liter');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:gms?|gm|g)\s*\/\s*(?:l|liter|litre)\b/gi, '$1 grams per liter');
    out = out.replace(/(\d+(?:\.\d+)?)\s*km\s*\/\s*h\b/gi, '$1 kilometers per hour');
    out = out.replace(/(\d+(?:\.\d+)?)\s*ml\b/gi, (_, n) => `${n} ${Number(n) === 1 ? 'milliliter' : 'milliliters'}`);
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:gms?|gm|g)\b/gi, (_, n) => `${n} ${Number(n) === 1 ? 'gram' : 'grams'}`);
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:ltrs?|ltr|lt|l|litres?)\b/gi, (_, n) => `${n} ${Number(n) === 1 ? 'liter' : 'liters'}`);
    out = out.replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, (_, n) => `${n} ${Number(n) === 1 ? 'kilogram' : 'kilograms'}`);
    out = out.replace(/(\d+(?:\.\d+)?)\s*h\b/gi, (_, n) => `${n} ${Number(n) === 1 ? 'hour' : 'hours'}`);
  } else if (lang === 'bn') {
    // Convert Bengali digits to standard ASCII digits for consistent unit matching,
    // then expand units naturally into Bengali speech words.
    const bnDigits = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    out = out.replace(/[০-৯]/g, (d) => bnDigits[d]);
    out = out.replace(/(\d+(?:\.\d+)?)\s*ml\s*\/\s*(?:l|liter|litre)\b/gi, '$1 মিলি প্রতি লিটার');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:gms?|gm|g)\s*\/\s*(?:l|liter|litre)\b/gi, '$1 গ্রাম প্রতি লিটার');
    out = out.replace(/(\d+(?:\.\d+)?)\s*km\s*\/\s*h\b/gi, '$1 কিমি প্রতি ঘণ্টা');
    out = out.replace(/(\d+(?:\.\d+)?)\s*mm\b/gi, '$1 মিলিমিটার');
    out = out.replace(/(\d+(?:\.\d+)?)\s*ml\b/gi, '$1 মিলি');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:gms?|gm|g)\b/gi, '$1 গ্রাম');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:ltrs?|ltr|lt|l|litres?)\b/gi, '$1 লিটার');
    out = out.replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, '$1 কেজি');
    out = out.replace(/(\d+(?:\.\d+)?)\s*h\b/gi, '$1 ঘণ্টা');
  } else {
    // Hindi & Hinglish: crisp plain English unit terms inside natural Devanagari sentence
    out = out.replace(/(\d+(?:\.\d+)?)\s*ml\s*\/\s*(?:l|liter|litre)\b/gi, '$1 ml per liter');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:gms?|gm|g)\s*\/\s*(?:l|liter|litre)\b/gi, '$1 gram per liter');
    out = out.replace(/(\d+(?:\.\d+)?)\s*km\s*\/\s*h\b/gi, '$1 kilometer per hour');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:ml\b|मिली(?=$|[\s,.;:!?।)]))/gi, '$1 ml');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:(?:gms?|gm|g)\b|ग्राम(?=$|[\s,.;:!?।)]))/gi, '$1 gram');
    out = out.replace(/(\d+(?:\.\d+)?)\s*(?:(?:ltrs?|ltr|lt|l|litres?)\b|लीटर(?=$|[\s,.;:!?।)]))/gi, '$1 liter');
    out = out.replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, '$1 kilo');
    out = out.replace(/(\d+(?:\.\d+)?)\s*h\b/gi, '$1 घंटे');
  }

  return out;
}

function expandFractionsAndSymbols(text, lang) {
  const fracMap = {
    en: { '¼': 'quarter', '½': 'half', '¾': 'three-quarters', '×': 'times', and: 'and' },
    bn: { '¼': 'এক চতুর্থাংশ', '½': 'আধা', '¾': 'তিন চতুর্থাংশ', '×': 'গুণ', and: 'এবং' },
    hi: { '¼': 'चौथाई', '½': 'आधा', '¾': 'पौना', '×': 'गुना', and: 'और' },
    hinglish: { '¼': 'चौथाई', '½': 'आधा', '¾': 'पौना', '×': 'गुना', and: 'और' }
  }[lang] || { '¼': 'quarter', '½': 'half', '¾': 'three-quarters', '×': 'times', and: 'and' };

  return text
    .replace(/(\d)([¼½¾])/g, (_, n, f) => `${n} ${fracMap.and} ${fracMap[f]}`)
    .replace(/[¼½¾]/g, (f) => ` ${fracMap[f]} `)
    .replace(/×/g, ` ${fracMap['×']} `)
    .replace(/[≈]/g, ' ')
    .replace(/[·•→—]/g, ', ');
}

/**
 * Formats display text into simple, clear, jargon-free spoken text for Cloud/Browser TTS.
 * Never mutates UI display strings.
 */
export function formatTextForSpeech(text, lang = 'en') {
  if (text == null) return '';
  let out = String(text).trim();
  if (!out) return '';

  const l = normalizeSpeechLang(lang);

  // 1. Expand gazette shorthand into plain farmer speech
  out = out.replace(/\bS\.?\s*O\.?\s*\d+\([Ee]\)/g, GAZETTE_SPOKEN[l] || GAZETTE_SPOKEN.en);

  // 2. Format toll-free helplines clearly
  out = out.replace(/1800[-\s]?180[-\s]?1551/g, HELPLINE_1800_SPOKEN[l] || HELPLINE_1800_SPOKEN.en);
  out = out.replace(/1800[-\s]?116[-\s]?117/g, AIIMS_HELPLINE_SPOKEN[l] || AIIMS_HELPLINE_SPOKEN.en);

  // 3. Strip chemical/IUPAC/formulation jargon & keep familiar product/brand words simple
  out = simplifyTechnicalTerms(out, l);

  // 4. Clean brand pronouncers (single-pass longest-first)
  out = out.replace(PHONETIC_RE, (match) => {
    const entry = PHONETIC_LOOKUP.get(match.toLowerCase());
    if (!entry) return match;
    return entry[l] || entry.en || match;
  });

  // 5. Expand unit abbreviations cleanly
  out = expandUnits(out, l);

  // 6. Clean up unicode fractions and punctuation separators
  out = expandFractionsAndSymbols(out, l);

  // 7. Tidy residual empty parens/punctuation & whitespace
  out = out
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:!?।])/g, '$1')
    .replace(/,{2,}/g, ',')
    .replace(/\s+/g, ' ')
    .trim();

  return out;
}

/**
 * Builds deterministic CacheStorage metadata for `(lang, gender, speed, normalizedTextHash)`.
 */
export function buildTtsCacheKey({ lang = 'en', gender = 'female', speed = 0.96, text = '' } = {}) {
  const normLang = normalizeSpeechLang(lang);
  const normGender = gender === 'male' ? 'male' : 'female';
  const normSpeed = (Math.round((Number(speed) || 0.96) * 100) / 100).toFixed(2);
  const spokenText = formatTextForSpeech(text, normLang);
  const normalizedTextHash = hashText(spokenText);
  return {
    lang: normLang,
    gender: normGender,
    speed: normSpeed,
    spokenText,
    normalizedTextHash,
    key: `${normLang}:${normGender}:${normSpeed}:${normalizedTextHash}`
  };
}
