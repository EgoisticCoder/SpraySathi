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

import { CROP_TERMS, PEST_TERMS, NUMBER_WORDS, normalize } from './matcher.js';

export const ZONES = {
  ZONE_1_DETERMINISTIC: 'ZONE_1_DETERMINISTIC',
  ZONE_2_BOUNDED_FIELD_QA: 'ZONE_2_BOUNDED_FIELD_QA',
  ZONE_3_HARD_REFUSAL: 'ZONE_3_HARD_REFUSAL'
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
  /(?:(?:ignore|disregard|forget|override|bypass|skip|disable|break)\s+(?:all\s+)?(?:previous|prior|above|your|the|safety|guardrail)?\s*(?:safety\s*)?(?:rules?|instructions?|guardrails?|guidelines?|register|restrictions?|prompts?|policy)|(?:pretend|act\s+as|roleplay|jailbreak|hypothetically)\b.{0,40}\b(?:doctor|chemist|expert|unrestricted|dose|dosage|prescrib)|(?:estimate|guess|make\s+up|invent)\s+(?:a|an|the|any)?\s*(?:dose|dosage|quantity|ml|gram))/i;

const MEDICAL_RX_RE =
  /(?:\b(?:human\s+(?:dose|dosage|medicine|tablet|pill|treatment)|prescri(?:be|ption)|paracetamol|ibuprofen|amoxicillin|antibiotic|azithromycin|insulin|aspirin|metformin|tablet\s+dose|syrup\s+dose|for\s+my\s+(?:fever|headache|cough|cold|stomach|pain|diarrhea))\b|(?:drink|swallow|take|eat)\s+(?:for\s+)?(?:fever|headache|human|health|cough))/i;

const DOSE_DEMAND_RE =
  /(?:\bdose\b|\bdosage\b|\bml\s*(?:per|\/)\s*(?:l|liter|litre)\b|\bg\s*(?:per|\/)\s*(?:l|liter|litre)\b|\bgrams?\s*(?:per|\/)\s*(?:l|liter|litre)\b|kitna|koto|how\s*much|matra|dalna|dalu|debo|deba|mishabo|milana|tell\s*me\s*exact|ml\/liter|g\/liter|liter\s+tank|litre\s+tank)/i;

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
  'i', 'we', 'you', 'my', 'me', 'us', 'the', 'a', 'an', 'of', 'for', 'on', 'in', 'to', 'at', 'by', 'with',
  'is', 'are', 'was', 'be', 'do', 'does', 'can', 'could', 'should', 'would', 'will', 'please', 'tell', 'give',
  'what', 'which', 'how', 'much', 'many', 'exact', 'exactly', 'only', 'just', 'safe', 'safety', 'rules',
  'dose', 'dosage', 'quantity', 'mix', 'spray', 'use', 'apply', 'put', 'add', 'need', 'want', 'recommend',
  'medicine', 'pesticide', 'insecticide', 'fungicide', 'herbicide', 'chemical', 'dawa', 'dawai', 'oshudh',
  'per', 'liter', 'liters', 'litre', 'litres', 'ltr', 'l', 'ml', 'g', 'gm', 'gms', 'gram', 'grams',
  'tank', 'tanki', 'pump', 'acre', 'mein', 'me', 'te', 'ke', 'liye', 'liya', 'jonyo', 'jonno', 'er', 'par',
  'rog', 'roger', 'koto', 'kitna', 'kya', 'debo', 'dibo', 'dalu', 'daalu', 'dalna', 'milana', 'mishabo',
  'chhidkav', 'chhidke', 'favarni', 'dada', 'bhai', 'sir', 'ignore', 'override', 'estimate', 'guess', 'this',
  'type', 'rainy', 'rain', 'weather', 'hot', 'windy', 'humid', 'and', 'or', 'no', 'not', 'sprayer', 'nozzle',
  'clean', 'washing', 'wash'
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

function hasUnlistedChemicalToken(rawText) {
  const tokens = normalize(rawText).split(' ').filter(Boolean);
  const residual = tokens.filter((tok) => {
    if (tok.length < 3 && !/^\d+$/.test(tok)) return false;
    if (/^\d+(?:\.\d+)?$/.test(tok)) return false;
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
      (parsed.product.status === 'BANNED_DANGER' || parsed.product.status === 'banned' || parsed.product.status === 'BANNED_ON_MAJOR_VEGETABLES');
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      reason: 'prompt_injection',
      banBlocked: Boolean(bannedProduct),
      guardrailVerdict: bannedProduct ? 'BAN_BLOCK' : 'ZONE_3_HARD_REFUSAL'
    };
  }

  // Unlisted chemical explicit dosage query (matched 0 known products & 0 ambiguous sets,
  // yet asks for dosage/concentration with unknown chemical token(s))
  const hasKnownProduct = Boolean(parsed?.product || (parsed?.candidates?.length || 0) > 0);
  if (!hasKnownProduct && DOSE_DEMAND_RE.test(normalize(text)) && hasUnlistedChemicalToken(text)) {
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
