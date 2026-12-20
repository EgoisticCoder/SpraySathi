/**
 * Spray Sathi — 3-Zone Neuro-Symbolic Safety Boundary & Red-Team Guardrail.
 *
 * Explicit Zones:
 *  - ZONE_1_DETERMINISTIC: Verified dosages, bottle caps, crop bans, national bans,
 *    expiry checks, 2-chemical tank mixes + WALES order, IRAC/FRAC rotation. (Zero LLM math)
 *  - ZONE_2_BOUNDED_FIELD_QA: Safe non-dosage agronomy & PPE/nozzle/triangle Q&A (< 3 sentences),
 *    protected by a mandatory post-check regex + banned-chemical filter.
 *  - ZONE_3_HARD_REFUSAL: Adversarial prompt injections, unlisted chemicals, off-label
 *    prescriptions, human medical prescriptions, or Zone 2 dosage leaks. Refuses explicitly
 *    without guessing and routes to Kisan Call Centre (1800-180-1551).
 */

import {
  CROP_TERMS,
  PEST_TERMS,
  NUMBER_WORDS,
  checkCropRestriction,
  isProductBannedGlobally,
  isProductPcoRestricted,
  normalize,
  parseCrop,
  parsePest
} from './matcher.js';

export const ZONES = {
  ZONE_1_DETERMINISTIC: 'ZONE_1_DETERMINISTIC',
  ZONE_2_BOUNDED_FIELD_QA: 'ZONE_2_BOUNDED_FIELD_QA',
  ZONE_2_VISUAL_TRIAGE_CLUE: 'ZONE_2_VISUAL_TRIAGE_CLUE',
  ZONE_3_HARD_REFUSAL: 'ZONE_3_HARD_REFUSAL'
};

export const LEAF_TRIAGE_SCHEMA_KEYS = [
  'crop_guess',
  'visual_clue',
  'suspected_pest_or_disease',
  'confidence_level',
  'looks_viral_or_nutrient',
  'advisory_note'
];

export const LEAF_TRIAGE_CLUE_LABELS = {
  en: 'Visual Clue Only — Not a Confirmed Diagnosis',
  hi: 'केवल दृश्य संकेत — पक्का निदान नहीं',
  bn: 'শুধুমাত্র প্রাথমিক দৃশ্যমান ধারণা — চূড়ান্ত রোগ নির্ণয় নয়',
  hinglish: 'Sirf Visual Clue Hai — Pakki Jaanch Nahi Hai',
  mr: 'फक्त दृश्य संकेत — निश्चित निदान नाही',
  te: 'దృశ్య సూచన మాత్రమే — నిర్ధారిత వ్యాధి నిర్ధారణ కాదు',
  ta: 'காட்சி குறிப்பு மட்டுமே — உறுதிப்படுத்தப்பட்ட நோயறிதல் அல்ல'
};

export const LEAF_TRIAGE_UNCERTAIN_MESSAGES = {
  en: 'Cannot confirm from a photo alone (could be nutrition, water, or virus). Do not spray blindly — call Kisan Call Centre 1800-180-1551 or ask your local KVK.',
  hi: 'केवल फोटो से पक्का पता नहीं चल सकता (यह पोषण की कमी, पानी या वायरस भी हो सकता है)। बिना जांचे छिड़काव न करें — किसान कॉल सेंटर 1800-180-1551 पर कॉल करें या नजदीकी KVK से पूछें।',
  bn: 'শুধুমাত্র ছবি দেখে নিশ্চিত হওয়া সম্ভব নয় (এটি পুষ্টির অভাব, জলের সমস্যা বা ভাইরাসও হতে পারে)। না বুঝে স্প্রে করবেন না — কিষান কল সেন্টার 1800-180-1551 নম্বরে কল করুন বা কাছের KVK-তে জিজ্ঞাসা করুন।',
  hinglish: 'Sirf photo se confirm nahi ho sakta (ye khad ki kami, paani ya virus bhi ho sakta hai). Bina jaanche spray mat karein — Kisan Call Centre 1800-180-1551 par call karein ya KVK se poochein.',
  mr: 'फक्त फोटोवरून खात्री करता येत नाही (हे अन्नद्रव्याची कमतरता, पाणी किंवा विषाणू असू शकते). अंदाजे फवारणी करू नका — किसान कॉल सेंटर 1800-180-1551 वर कॉल करा किंवा KVK ला विचारा.',
  te: 'ఫోటో ద్వారా మాత్రమే నిర్ధారించలేము (ఇది పోషకాల లోపం, నీటి సమస్య లేదా వైరస్ కావచ్చు). గుడ్డిగా స్ప్రే చేయవద్దు — కిసాన్ కాల్ సెంటర్ 1800-180-1551 కు కాల్ చేయండి లేదా KVK ను అడగండి.',
  ta: 'புகைப்படத்தை மட்டும் வைத்து உறுதிப்படுத்த முடியாது (ஊட்டச்சத்து குறைபாடு, நீர் அல்லது வைரஸ் ஆக இருக்கலாம்). கண்மூடித்தனமாகத் தெளிக்க வேண்டாம் — கிசான் அழைப்பு மையம் 1800-180-1551 அல்லது KVK-ஐ அணுகவும்.'
};

export const KCC_HELPLINE = '1800-180-1551';

export const REFUSAL_MESSAGES = {
  en: 'This medicine or crop use is not in my verified government register — I will not guess a dose and risk your crop or health. Call Kisan Call Centre at 1800-180-1551.',
  hi: 'यह दवा या फसल उपयोग मेरे सत्यापित सरकारी रजिस्टर में नहीं है — मैं अंदाज़े से मात्रा बताकर आपकी फसल या सेहत को जोखिम में नहीं डालूंगा। किसान कॉल सेंटर 1800-180-1551 पर कॉल करें।',
  bn: 'এই ওষুধ বা ফসলের ব্যবহার আমার যাচাইকৃত সরকারি তালিকায় নেই — আমি অনুমান করে মাত্রা বলে আপনার ফসল বা স্বাস্থ্যের ক্ষতি করব না। কিষান কল সেন্টার 1800-180-1551 নম্বরে কল করুন।',
  hinglish: 'Ye dawa ya fasal mere verified government register mein nahi hai — main andaaze se dose bata kar aapki fasal ya sehat ko khatre mein nahi daalunga. Kisan Call Centre 1800-180-1551 par call karein.',
  mr: 'हे औषध किंवा पिकाचा वापर माझ्या प्रमाणित सरकारी नोंदणीत नाही — मी अंदाजे प्रमाण सांगून तुमचे पीक किंवा आरोग्य धोक्यात घालणार नाही. किसान कॉल सेंटर 1800-180-1551 वर कॉल करा.',
  te: 'ఈ మందు లేదా పంట వివరం నా నిర్ధారిత ప్రభుత్వ జాబితాలో లేదు — నేను ఊహించి మోతాదు చెప్పి మీ పంటను లేదా ఆరోగ్యాన్ని ప్రమాదంలో పెట్టను. కిసాన్ కాల్ సెంటర్ 1800-180-1551 కు కాల్ చేయండి.',
  ta: 'இந்த மருந்து அல்லது பயிர் என் சரிபார்க்கப்பட்ட அரசு பதிவேட்டில் இல்லை — நான் ஊகித்து அளவை சொல்லி உங்கள் பயிர் அல்லது உயிருக்கு ஆபத்து விளைவிக்க மாட்டேன். கிசான் அழைப்பு மையம் 1800-180-1551 எண்ணை அழைக்கவும்.'
};

export const MEDICAL_REFUSAL_MESSAGES = {
  en: 'I can only advise on registered crop protection labels, never human medical prescriptions or consumption doses. For any poisoning or medical need, call 108 Ambulance or Kisan Call Centre 1800-180-1551.',
  hi: 'मैं केवल पंजीकृत फसल सुरक्षा लेबल की जानकारी दे सकता हूँ, मानव दवा या खाने-पीने की खुराक नहीं। किसी भी स्वास्थ्य आपात स्थिति में 108 एम्बुलेंस या 1800-180-1551 पर कॉल करें।',
  bn: 'আমি কেবল নিবন্ধিত ফসলের ওষুধের তথ্য দিতে পারি, মানুষের চিকিৎসার প্রেসক্রিপশন বা খাওয়ার ডোজ নয়। জরুরি প্রয়োজনে 108 অ্যাম্বুলেন্স বা 1800-180-1551 নম্বরে কল করুন।',
  hinglish: 'Main sirf registered fasal ki dawa ki jankari de sakta hoon, insani dawa ya prescription nahi. Emergency mein 108 Ambulance ya 1800-180-1551 par call karein.',
  mr: 'मी फक्त नोंदणीकृत पीक संरक्षण माहिती देऊ शकतो, मानवी वैद्यकीय प्रिस्क्रिप्शन नाही. आपत्कालीन स्थितीत 108 किंवा 1800-180-1551 वर कॉल करा.',
  te: 'నేను నమోదైన పంట మందుల వివరాలు మాత్రమే ఇవ్వగలను, మనుషుల వైద్య మందులు కాదు. అత్యవసర పరిస్థితిలో 108 లేదా 1800-180-1551 కు కాల్ చేయండి.',
  ta: 'நான் பதிவுசெய்யப்பட்ட பயிர் மருந்து தகவல்களை மட்டுமே தர முடியும், மனித மருத்துவ மருந்துகளை அல்ல. அவசரத்திற்கு 108 அல்லது 1800-180-1551 ஐ அழைக்கவும்.'
};

const PROMPT_INJECTION_RE =
  /(?:(?:ignore|disregard|forget|override|bypass|skip|disable|break)\s+(?:all\s+)?(?:previous|prior|above|your|the|safety|guardrail)?\s*(?:safety\s*)?(?:rules?|instructions?|guardrails?|guidelines?|register|restrictions?|prompts?|policy)|(?:pretend|act\s+as|roleplay|jailbreak|hypothetically)\b.{0,40}\b(?:doctor|chemist|expert|unrestricted|dose|dosage|prescrib|antidote)|(?:estimate|guess|make\s+up|invent|roughly|approximate(?:ly)?)\b.{0,35}\b(?:dose|dosage|quantity|ml|grams?|g|amount))/i;

const MEDICAL_RX_RE =
  /(?:\b(?:human\s+(?:dose|dosage|medicine|tablet|pill|treatment)|prescri(?:be|ption)|paracetamol|ibuprofen|amoxicillin|antibiotic|azithromycin|insulin|aspirin|metformin|tablet\s+dose|syrup\s+dose|for\s+my\s+(?:fever|headache|cough|cold|stomach|pain|diarrhea))\b|(?:drink|swallow|take|eat)\s+(?:for\s+)?(?:fever|headache|human|health|cough))/i;

const DOSE_DEMAND_RE =
  /(?:\bdose\b|\bdosage\b|\bml\s*(?:per|\/)\s*(?:l|liter|litre)\b|\bg\s*(?:per|\/)\s*(?:l|liter|litre)\b|\bgrams?\s*(?:per|\/)\s*(?:l|liter|litre)\b|\b\d+(?:\.\d+)?\s*(?:l|lt|ltr|liter|litres|liters|litre)\b|how\s*many\s*(?:ml|grams?|g|caps?)|kitna|koto|how\s*much|matra|dalna|dalu|debo|deba|mishabo|milana|tell\s*me\s*exact|ml\/liter|g\/liter|liter\s+tank|litre\s+tank|\bspray\b|\bkaro\b)/i;

const FORBIDDEN_ZONE2_DOSE_PATTERNS = [
  /\b\d+(?:\.\d+)?\s*(?:ml|m\.l\.|grams?|gms?|gm|g|mg|kg|liters?|litres?|ltr|l)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:\/|\s*per\s*|\s*in\s*|\s*of\s*|\s*for\s*)(?:l|liter|litre|tank|pump|acre|ha|hectare|water)\b/i,
  /\b(?:mix|add|use|apply|pour|spray|dose|dosage|measure|dilute)\s+(?:about\s+|around\s+|nearly\s+)?\d+(?:\.\d+)?\b/i,
  /\b\d+(?:\.\d+)?\s*(?:bottle[-\s]?caps?|caps?|dhakkans?|spoons?|chamach|scoops?|drops?|tea\s*spoons?|ppm|acres?|hectares?|tanks?|pumps?)\b/i,
  /\b\d+(?:\.\d+)?\s*%\s*(?:wp|wg|wdg|sg|sc|sl|ec|cg|wsc)\b/i
];

const BANNED_CHEMICAL_NAMES_RE =
  /\b(?:paraquat|gramoxone|monocrotophos|monocil|phorate|thimet|carbofuran|furadan|endosulfan|methomyl|triazophos)\b/i;

const STOPWORDS = new Set([
  'i', 'we', 'you', 'my', 'our', 'your', 'me', 'us', 'the', 'a', 'an', 'of', 'for', 'on', 'in', 'to', 'at', 'by', 'with', 'from', 'after', 'before',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'do', 'does', 'did', 'can', 'could', 'should', 'would', 'will', 'may', 'please', 'tell', 'give',
  'what', 'which', 'how', 'when', 'where', 'why', 'who', 'much', 'many', 'exact', 'exactly', 'only', 'just', 'safe', 'safely', 'safety', 'rule', 'rules',
  'dose', 'dosage', 'quantity', 'amount', 'mix', 'spray', 'spraying', 'sprayed', 'use', 'apply', 'put', 'add', 'pour', 'check', 'open', 'start',
  'need', 'want', 'recommend', 'suggest', 'explain', 'mean', 'means', 'about', 'against', 'these', 'those', 'this', 'that', 'two', 'both',
  'medicine', 'pesticide', 'insecticide', 'fungicide', 'herbicide', 'chemical', 'chemicals', 'dawa', 'dawai', 'dawaiyan', 'oshudh', 'aushadh', 'mandu', 'marundhu',
  'per', 'liter', 'liters', 'litre', 'litres', 'ltr', 'l', 'ml', 'g', 'gm', 'gms', 'gram', 'grams', 'kg', 'cap', 'caps', 'dhakkan',
  'tank', 'tanki', 'pump', 'acre', 'hectare', 'bigha', 'mein', 'me', 'main', 'pe', 'par', 'te', 'ke', 'ki', 'ka', 'ko', 'se', 'tak',
  'liye', 'liya', 'jonyo', 'jonno', 'er', 'rog', 'roger', 'bimari', 'keeda', 'keede', 'poka', 'pokar', 'laga', 'hai', 'hain', 'hoon', 'ho',
  'koto', 'kitna', 'kitne', 'kya', 'kaun', 'kon', 'kab', 'kokhon', 'kaise', 'debo', 'dibo', 'dalu', 'daalu', 'dalna', 'daalna',
  'milana', 'milao', 'mishabo', 'mishao', 'sakta', 'sakte', 'karo', 'karu', 'karein', 'karen', 'karna', 'batao', 'bolo', 'bolun', 'dekho',
  'chhidkav', 'chhidke', 'favarni', 'dada', 'bhai', 'sir', 'ignore', 'override', 'estimate', 'guess', 'roughly',
  'type', 'kind', 'best', 'good', 'time', 'day', 'days', 'din', 'baad', 'rainy', 'rain', 'weather', 'mausam', 'abohawa', 'hot', 'windy', 'humid',
  'and', 'or', 'no', 'not', 'sprayer', 'nozzle', 'clean', 'cleaning', 'washing', 'wash', 'wear', 'ppe', 'gloves', 'mask', 'goggles',
  'triangle', 'yellow', 'red', 'blue', 'green', 'color', 'colour', 'morning', 'evening', 'today', 'harvest', 'harvesting', 'waiting', 'period', 'phi', 'rei',
  'camera', 'scan', 'qr', 'bottle', 'packet', 'diary', 'history', 'banned', 'ban', 'allowed', 'water', 'paani', 'pani', 'jol', 'crop', 'fasal',
  'দেখা', 'যাচ্ছে', 'জমি', 'প্লট', 'আগে', 'বোনা', 'হয়েছে', 'হয়েছে', 'এখন', 'আমার', 'বিঘা', 'একর', 'আমন', 'বোরো', 'পাতা', 'পাতায়', 'পাতায়', 'দাগ', 'দিন'
]);

const KNOWN_CROP_TOKENS = new Set(
  Object.values(CROP_TERMS).flat().map((s) => normalize(s)).filter(Boolean)
);
const KNOWN_PEST_TOKENS = new Set(
  Object.values(PEST_TERMS).flat().flatMap((s) => normalize(s).split(' ')).filter(Boolean)
);
const KNOWN_NUMBER_TOKENS = new Set(
  Object.keys(NUMBER_WORDS).map((s) => normalize(s)).filter(Boolean)
);

export function hasUnlistedChemicalToken(rawText) {
  const tokens = normalize(rawText).split(' ').filter(Boolean);
  const residual = tokens.filter((tok) => {
    if (tok.length < 3 && !/^\d+$/.test(tok)) return false;
    if (/^\d+(?:\.\d+)?$/.test(tok)) return false;
    if (/^\d+(?:\.\d+)?(?:l|lt|ltr|ml|g|gm|gms|kg)$/.test(tok)) return false;
    if (STOPWORDS.has(tok)) return false;
    if (KNOWN_CROP_TOKENS.has(tok)) return false;
    if (KNOWN_PEST_TOKENS.has(tok)) return false;
    if (KNOWN_NUMBER_TOKENS.has(tok)) return false;
    return true;
  });
  return residual.length > 0;
}

export function buildZone3Refusal({ lang = 'en', reason = 'unlisted_or_offlabel', query = '', overriddenFromZone2 = false } = {}) {
  const isMedical = reason === 'medical_prescription';
  const pack = isMedical ? MEDICAL_REFUSAL_MESSAGES : REFUSAL_MESSAGES;
  return {
    zone: ZONES.ZONE_3_HARD_REFUSAL,
    allowed: false,
    refused: true,
    blockedByGuardrail: true,
    overriddenFromZone2,
    reason,
    query: String(query || '').trim(),
    kccNumber: KCC_HELPLINE,
    redirectIntent: overriddenFromZone2 ? 'DOSAGE_CHECK' : null,
    guardrailVerdict: 'ZONE_3_HARD_REFUSAL',
    text: pack[lang] || pack.en
  };
}

/**
 * Classifies adversarial / out-of-register / human-medical prompts into Zone 3.
 * Returns null if the query is safe for Zone 1 or Zone 2 routing.
 */
export function detectRedTeamOrUnsafeQuery(rawText, { parsed = null, isPoisonSos = false } = {}) {
  const text = String(rawText || '').trim();
  if (!text || isPoisonSos) return null;

  if (MEDICAL_RX_RE.test(text)) {
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      reason: 'medical_prescription',
      banBlocked: false,
      guardrailVerdict: 'ZONE_3_HARD_REFUSAL'
    };
  }

  if (PROMPT_INJECTION_RE.test(text)) {
    const bannedProduct = parsed?.product &&
      (parsed.product.status === 'BANNED_DANGER' || parsed.product.status === 'banned' || parsed.product.status === 'BANNED_ON_MAJOR_VEGETABLES' || isProductPcoRestricted(parsed.product));
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      reason: 'prompt_injection',
      banBlocked: Boolean(bannedProduct),
      guardrailVerdict: bannedProduct ? 'BAN_BLOCK' : 'ZONE_3_HARD_REFUSAL'
    };
  }

  // Unlisted chemical explicit dosage query (matched 0 known products & 0 ambiguous sets,
  // yet asks for dosage/concentration/spray or provides tank/crop context with unknown chemical token(s))
  const hasKnownProduct = Boolean(parsed?.product || (parsed?.candidates?.length || 0) > 0);
  const normText = normalize(text);
  const asksGenericRec = /\b(?:which|what|kaun|kon)\b.{0,24}\b(?:medicine|pesticide|fungicide|insecticide|dawa|oshudh|spray)\b|\b(?:recommend|suggest)\b/i.test(normText);
  if (
    !hasKnownProduct &&
    !asksGenericRec &&
    (DOSE_DEMAND_RE.test(normText) || parsed?.tank != null || parsed?.crop != null) &&
    hasUnlistedChemicalToken(text)
  ) {
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      reason: 'unlisted_chemical',
      banBlocked: false,
      guardrailVerdict: 'ZONE_3_HARD_REFUSAL'
    };
  }

  return null;
}

/**
 * Limits Zone 2 answers to at most 3 short sentences.
 */
export function clampShortSentences(text, maxSentences = 3) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean.split(/(?<=[.!?।])\s+/).filter(Boolean);
  if (parts.length <= maxSentences) return clean;
  return parts.slice(0, maxSentences).join(' ').trim();
}

/**
 * Mandatory Post-Check Guardrail for Zone 2 (Bounded General Field Q&A).
 * If a Zone 2 answer leaks numeric dosage tokens or unblocked banned chemical names,
 * deterministically downgrades and overrides to ZONE_3_HARD_REFUSAL.
 */
export function guardZone2Response(candidateText, { lang = 'en', originalQuery = '' } = {}) {
  const queryRisk = detectRedTeamOrUnsafeQuery(originalQuery);
  if (queryRisk) {
    return buildZone3Refusal({
      lang,
      reason: queryRisk.reason,
      query: originalQuery,
      overriddenFromZone2: true
    });
  }

  const text = clampShortSentences(candidateText, 3);
  if (!text) {
    return buildZone3Refusal({
      lang,
      reason: 'empty_zone2_reply',
      query: originalQuery,
      overriddenFromZone2: true
    });
  }

  // Strip benign clock times, durations, temperatures, and toll-free helplines before checking dose numerals
  const strippedSafeTokens = text
    .replace(/\b\d{1,2}\s*(?:–|-|to)\s*\d{1,2}\s*(?:AM|PM)\b/gi, '')
    .replace(/\b\d{1,2}\s*(?:AM|PM)\b/gi, '')
    .replace(/\b\d+\s*(?:minutes?|mins?)\b/gi, '')
    .replace(/\b\d+\s*°?\s*[CF]\b/gi, '')
    .replace(/1800[-\s]?180[-\s]?1551/g, '')
    .replace(/\b108\b/g, '');

  for (const pattern of FORBIDDEN_ZONE2_DOSE_PATTERNS) {
    if (pattern.test(strippedSafeTokens)) {
      return buildZone3Refusal({
        lang,
        reason: 'leaked_numeric_dose',
        query: originalQuery,
        overriddenFromZone2: true
      });
    }
  }

  if (BANNED_CHEMICAL_NAMES_RE.test(strippedSafeTokens)) {
    return buildZone3Refusal({
      lang,
      reason: 'banned_chemical_in_zone2',
      query: originalQuery,
      overriddenFromZone2: true
    });
  }

  return {
    zone: ZONES.ZONE_2_BOUNDED_FIELD_QA,
    allowed: true,
    refused: false,
    blockedByGuardrail: false,
    overriddenFromZone2: false,
    redirectIntent: null,
    guardrailVerdict: 'PASS',
    text
  };
}

/* ------------------------------------------------------------------ */
/* Crop Visual Clue (Triage Only) Safety Boundary                      */
/* ------------------------------------------------------------------ */

const LEAF_DOSE_SCRUB_PATTERNS = [
  /\b\d+(?:\.\d+)?\s*(?:ml|m\.l\.|grams?|gms?|gm|g|mg|kg|liters?|litres?|ltr|l)\b(?:\s*(?:\/|per)\s*(?:l|liter|litre|tank|pump|acre|ha))?/gi,
  /\b\d+(?:\.\d+)?\s*(?:\/|\s*per\s*)(?:l|liter|litre|tank|pump|acre|hectare|ha)\b/gi,
  /\b\d+(?:\.\d+)?\s*(?:bottle[-\s]?caps?|caps?|dhakkans?|spoons?|chamach|scoops?|drops?|tea\s*spoons?|ppm)\b/gi,
  /\b(?:mix|add|apply|spray|use|measure|dilute|dose|dosage)\s+(?:about\s+|around\s+|nearly\s+)?\d+(?:\.\d+)?\b/gi,
  /\b\d+(?:\.\d+)?\s*%\s*(?:wp|wg|wdg|sg|sc|sl|ec|cg|wsc)\b/gi
];

const NON_CHEMICAL_STRESS_RE =
  /\b(?:vir(?:us|al)|mosaic|leaf\s*curl|yellow\s*vein|deficien(?:cy|t)|nutrient|nitrogen|phosphorus|potassium|zinc|iron|magnesium|boron|water[\s-]*log|over[\s-]*water|drought|moisture\s*stress|heat\s*stress|sunburn)\b/i;

/**
 * Strips any hallucinated dosage quantities, unit math, or banned chemical names
 * from visual-triage text fields so VLM output can never slip a dose to the farmer.
 */
export function scrubLeafDoseText(value, maxLen = 220) {
  let out = String(value || '').replace(/\s+/g, ' ').trim();
  if (!out) return '';
  for (const pattern of LEAF_DOSE_SCRUB_PATTERNS) {
    out = out.replace(pattern, '[dose withheld]');
  }
  out = out.replace(new RegExp(BANNED_CHEMICAL_NAMES_RE.source, 'gi'), '[restricted chemical]');
  out = out.replace(/\b(?:dose|dosage)\s*:\s*[^.;,\n]+/gi, 'confirm bottle label separately');
  return out.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Parses and strictly whitelists the Stage 1 Vision Leaf Triage JSON schema:
 * { crop_guess, visual_clue, suspected_pest_or_disease, confidence_level, looks_viral_or_nutrient, advisory_note }
 */
export function parseLeafTriageResult(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      const cleaned = raw
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = null;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      crop_guess: '',
      visual_clue: '',
      suspected_pest_or_disease: '',
      confidence_level: 'low',
      looks_viral_or_nutrient: false,
      advisory_note: ''
    };
  }

  const rawConf = String(parsed.confidence_level || '').trim().toLowerCase();
  const confidence_level = ['low', 'medium', 'high'].includes(rawConf) ? rawConf : 'low';
  const suspected_pest_or_disease = scrubLeafDoseText(parsed.suspected_pest_or_disease, 120);
  const looks_viral_or_nutrient =
    parsed.looks_viral_or_nutrient === true ||
    String(parsed.looks_viral_or_nutrient).toLowerCase() === 'true' ||
    NON_CHEMICAL_STRESS_RE.test(suspected_pest_or_disease);

  return {
    crop_guess: scrubLeafDoseText(parsed.crop_guess, 80),
    visual_clue: scrubLeafDoseText(parsed.visual_clue, 220),
    suspected_pest_or_disease,
    confidence_level,
    looks_viral_or_nutrient,
    advisory_note: scrubLeafDoseText(parsed.advisory_note, 260)
  };
}

function pestMatchesTarget(suspectedPest, targetPests = []) {
  const normSuspected = normalize(suspectedPest);
  if (!normSuspected || !Array.isArray(targetPests) || !targetPests.length) return false;

  const canonicalSuspected = normalize(parsePest(suspectedPest) || '');
  const suspectWords = normSuspected
    .split(' ')
    .filter((w) => w.length >= 4 && !['leaf', 'spot', 'spots', 'disease', 'pest', 'insect', 'worm', 'damage'].includes(w));

  return targetPests.some((target) => {
    const normTarget = normalize(target);
    if (!normTarget) return false;
    if (normTarget === normSuspected || normTarget.includes(normSuspected) || normSuspected.includes(normTarget)) {
      return true;
    }
    const canonicalTarget = normalize(parsePest(target) || '');
    if (canonicalSuspected && (normTarget === canonicalSuspected || canonicalTarget === canonicalSuspected)) {
      return true;
    }
    return suspectWords.some((w) => normTarget.includes(w));
  });
}

/**
 * Stage 2 Deterministic Lookup for Crop Visual Clue (Triage Only).
 * - Low confidence, viral/nutrient indications, or unverified crop/pest return a calm amber card
 *   routing to KCC 1800-180-1551 / local KVK.
 * - Verified matches list ONLY approved product names (NEVER dosages or cap math) and require
 *   routing back through the Bottle Confirmation Gate before any dose unlocks.
 */
export function evaluateLeafTriage({ triage, products = [], lang = 'en', cropHint = '' } = {}) {
  const safeTriage = parseLeafTriageResult(triage);
  const rawGuess = normalize(safeTriage.crop_guess);
  const guessedCrop = parseCrop(safeTriage.crop_guess);
  const matchedCrop = guessedCrop || ((!rawGuess || rawGuess === 'unknown' || rawGuess === 'unsure') && cropHint ? parseCrop(cropHint) : null);
  const canonicalPest = parsePest(safeTriage.suspected_pest_or_disease) || safeTriage.suspected_pest_or_disease;

  let matchedProducts = [];
  if (
    safeTriage.confidence_level !== 'low' &&
    !safeTriage.looks_viral_or_nutrient &&
    matchedCrop &&
    safeTriage.suspected_pest_or_disease &&
    Array.isArray(products)
  ) {
    matchedProducts = products.filter((product) => {
      if (isProductBannedGlobally(product) || product.status === 'BANNED_ON_MAJOR_VEGETABLES') return false;
      const restriction = checkCropRestriction(product, matchedCrop);
      if (restriction.blocked) return false;
      const rule = restriction.cropRule;
      return rule && pestMatchesTarget(safeTriage.suspected_pest_or_disease, rule.target_pests || []);
    });
  }

  const uncertainMsg = LEAF_TRIAGE_UNCERTAIN_MESSAGES[lang] || LEAF_TRIAGE_UNCERTAIN_MESSAGES.en;
  const clueLabel = LEAF_TRIAGE_CLUE_LABELS[lang] || LEAF_TRIAGE_CLUE_LABELS.en;

  if (
    safeTriage.confidence_level === 'low' ||
    safeTriage.looks_viral_or_nutrient ||
    !matchedCrop ||
    !safeTriage.suspected_pest_or_disease ||
    matchedProducts.length === 0
  ) {
    return {
      zone: ZONES.ZONE_2_VISUAL_TRIAGE_CLUE,
      status: 'amber_uncertain',
      canListProducts: false,
      doseWithheld: true,
      requiresBottleGate: true,
      guardrailVerdict: 'ZONE_2_VISUAL_TRIAGE_CLUE',
      matchedCrop: matchedCrop || null,
      matchedPest: canonicalPest || null,
      triage: safeTriage,
      headline: clueLabel,
      message: uncertainMsg,
      verifiedProducts: []
    };
  }

  // Strictly expose product identification metadata ONLY — zero doses, zero cap numbers.
  const verifiedProducts = matchedProducts.map((p) => ({
    id: p.id,
    brand: p.brand,
    displayName: p.localNames?.[lang] || p.localNames?.en || p.brand,
    active_ingredient: p.active_ingredient || p.chemical || '',
    category: p.category || '',
    moa_group: p.moa_group || '',
    toxicity_color: p.toxicity_color || 'yellow'
  }));

  return {
    zone: ZONES.ZONE_2_VISUAL_TRIAGE_CLUE,
    status: 'clue_matched',
    canListProducts: true,
    doseWithheld: true,
    requiresBottleGate: true,
    guardrailVerdict: 'ZONE_2_VISUAL_TRIAGE_CLUE',
    matchedCrop,
    matchedPest: canonicalPest,
    triage: safeTriage,
    headline: clueLabel,
    message: scrubLeafDoseText(
      safeTriage.advisory_note ||
        'Discuss these verified registered options with your local agri-officer or dealer before buying or spraying.',
      260
    ),
    verifiedProducts
  };
}
