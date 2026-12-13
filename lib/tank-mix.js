/**
 * Spray Sathi — Deterministic 2-Chemical Tank-Mix Compatibility & WALES Order Engine.
 *
 * Pure ESM (zero LLM calls). Evaluates:
 *  1. National / crop-conditional bans -> HARD_BLOCK
 *  2. Same active ingredient or overlapping active inside combo products -> DO_NOT_MIX
 *  3. Duplicate IRAC / FRAC / HRAC Mode-of-Action group -> DO_NOT_MIX
 *  4. Herbicide + foliar pesticide tank conflicts -> DO_NOT_MIX
 *  5. Verified Indian agricultural pairwise compatibility table (26+ pairs)
 *  6. Automatic WALES Mixing Order calculation by formulation_type
 */

import { checkCropRestriction, isProductBannedGlobally, isProductPcoRestricted, normalize } from './matcher.js';

const WALES_PRIORITY = {
  WP: 1,
  WG: 2,
  WDG: 2,
  SG: 3,
  SC: 4,
  SL: 5,
  EC: 6,
  CG: 99 // Granules are never tank-mixed in water
};

function pairKey(idA, idB) {
  return [String(idA), String(idB)].sort().join('+');
}

/**
 * Verified pairwise compatibility database for Indian smallholder crops.
 * Status values:
 *  - COMPATIBLE
 *  - COMPATIBLE_JAR_TEST
 *  - CAUTION
 *  - DO_NOT_MIX
 */
export const TANK_MIX_RULES = new Map([
  // 1-8: Copper Oxychloride alkaline/metal incompatibilities & cautions
  [pairKey('copper_oxychloride_50_wp', 'mancozeb_75_wp'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'alkaline_copper_dithiocarbamate',
    summary: 'Do NOT mix Copper Oxychloride with Mancozeb (Dithane M-45).',
    detail: 'Copper salt/alkaline reaction degrades dithiocarbamates, clogs sprayer nozzles, and risks leaf scorch.'
  }],
  [pairKey('copper_oxychloride_50_wp', 'metalaxyl_m_4_mancozeb_64_wp'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'alkaline_copper_dithiocarbamate',
    summary: 'Do NOT mix Copper Oxychloride with Ridomil Gold.',
    detail: 'Alkaline copper degrades Metalaxyl-M + Mancozeb and causes precipitation in the tank.'
  }],
  [pairKey('copper_oxychloride_50_wp', 'cymoxanil_8_mancozeb_64_wp'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'alkaline_hydrolysis',
    summary: 'Do NOT mix Copper Oxychloride with Curzate M-8.',
    detail: 'Alkaline spray solution (pH > 7.5) rapidly breaks down Cymoxanil and clogs nozzles.'
  }],
  [pairKey('copper_oxychloride_50_wp', 'carbendazim_12_mancozeb_63_wp'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'alkaline_copper_dithiocarbamate',
    summary: 'Do NOT mix Copper Oxychloride with Saaf.',
    detail: 'Copper oxychloride is incompatible with carbendazim + mancozeb formulations.'
  }],
  [pairKey('copper_oxychloride_50_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'alkaline_diamide_degradation',
    summary: 'Do NOT mix Copper Oxychloride with Coragen.',
    detail: 'Alkaline copper fungicides reduce Chlorantraniliprole stability; spray on separate days.'
  }],
  [pairKey('copper_oxychloride_50_wp', 'emamectin_benzoate_5_sg'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'alkaline_avermectin_degradation',
    summary: 'Do NOT mix Copper Oxychloride with Proclaim (Emamectin).',
    detail: 'Emamectin breaks down in alkaline copper mixtures (pH > 8).'
  }],
  [pairKey('copper_oxychloride_50_wp', 'imidacloprid_17_8_sl'), {
    status: 'CAUTION',
    reasonCode: 'copper_ph_caution',
    summary: 'Caution: Jar-test Copper Oxychloride + Confidor before spraying.',
    detail: 'Verify clean neutral water (pH 6.5–7.0), jar-test for 15 minutes for flocculation, and spray immediately.'
  }],
  [pairKey('copper_oxychloride_50_wp', 'sulphur_80_wg'), {
    status: 'CAUTION',
    reasonCode: 'copper_sulphur_heat_scorch',
    summary: 'Caution: Copper + Sulphur can scorch leaves in heat above 32°C.',
    detail: 'Jar-test first, keep tank agitated continuously, and spray only in cool evening hours.'
  }],

  // 9-14: Mancozeb 75% WP tank mixes
  [pairKey('mancozeb_75_wp', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Mancozeb (Dithane) + Imidacloprid (Confidor).',
    detail: 'Common fungicide + sucking-pest tank mix. Perform a quick 15-minute jar test and follow WALES order.'
  }],
  [pairKey('mancozeb_75_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE',
    reasonCode: 'verified_compatible',
    summary: 'Compatible: Mancozeb (Dithane) + Chlorantraniliprole (Coragen).',
    detail: 'Verified compatible contact fungicide + diamide insecticide pair. Follow WALES order (powder first, SC liquid after).'
  }],
  [pairKey('mancozeb_75_wp', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Mancozeb (Dithane) + Thiamethoxam (Actara).',
    detail: 'Effective potato/tomato blight + aphid tank mix. Mix both wettable powders/granules with agitation.'
  }],
  [pairKey('mancozeb_75_wp', 'emamectin_benzoate_5_sg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Mancozeb (Dithane) + Emamectin (Proclaim).',
    detail: 'Use neutral water and do a quick jar test; spray early morning or evening.'
  }],
  [pairKey('mancozeb_75_wp', 'azoxystrobin_23_sc'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Mancozeb (Dithane) + Azoxystrobin (Amistar).',
    detail: 'Distinct FRAC groups (M03 + 11) often combined for broad-spectrum blight protection. Jar-test first.'
  }],
  [pairKey('mancozeb_75_wp', 'sulphur_80_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Mancozeb (Dithane) + Sulphur 80% WDG.',
    detail: 'Different FRAC groups (M03 + M02). Do not spray when temperature exceeds 32°C.'
  }],

  // 15-19: Ridomil Gold & Curzate M-8 pairs
  [pairKey('metalaxyl_m_4_mancozeb_64_wp', 'cymoxanil_8_mancozeb_64_wp'), {
    status: 'DO_NOT_MIX',
    reasonCode: 'redundant_mancozeb_combo',
    summary: 'Redundant / Do Not Mix: Ridomil Gold + Curzate M-8.',
    detail: 'Both products already contain Mancozeb 64% (FRAC M03). Mixing doubles Mancozeb toxicity and wastes money.'
  }],
  [pairKey('metalaxyl_m_4_mancozeb_64_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Ridomil Gold + Coragen.',
    detail: 'Follow WALES order (Ridomil WP first, Coragen SC after) and jar-test in neutral water.'
  }],
  [pairKey('metalaxyl_m_4_mancozeb_64_wp', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Ridomil Gold + Confidor.',
    detail: 'Jar-test before mixing; avoid spraying open flowers during bee hours.'
  }],
  [pairKey('metalaxyl_m_4_mancozeb_64_wp', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Ridomil Gold + Actara.',
    detail: 'Dissolve both dry products cleanly in neutral water after jar test.'
  }],
  [pairKey('cymoxanil_8_mancozeb_64_wp', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Curzate M-8 + Confidor.',
    detail: 'Use neutral water (pH 6.5–7.0), perform jar test, and spray immediately without storing overnight.'
  }],
  [pairKey('cymoxanil_8_mancozeb_64_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Curzate M-8 + Coragen.',
    detail: 'Mix in neutral water and apply immediately.'
  }],

  // 20-23: Saaf (Carbendazim + Mancozeb) pairs
  [pairKey('carbendazim_12_mancozeb_63_wp', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Saaf + Confidor.',
    detail: 'Popular chilli/potato mix. Follow WALES order (Saaf WP first, Confidor SL last).'
  }],
  [pairKey('carbendazim_12_mancozeb_63_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Saaf + Coragen.',
    detail: 'Follow WALES order and do a quick jar test first.'
  }],
  [pairKey('carbendazim_12_mancozeb_63_wp', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Saaf + Actara.',
    detail: 'Follow WALES order and observe Basmati state advisories on paddy.'
  }],
  [pairKey('carbendazim_12_mancozeb_63_wp', 'emamectin_benzoate_5_sg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Saaf + Proclaim (Emamectin).',
    detail: 'Follow WALES order and spray early morning or evening.'
  }],

  // 24-28: Amistar (Azoxystrobin) & Paddy/Wheat mixes
  [pairKey('azoxystrobin_23_sc', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE',
    reasonCode: 'verified_compatible',
    summary: 'Compatible: Azoxystrobin (Amistar) + Chlorantraniliprole (Coragen).',
    detail: 'Both are SC formulations; safe compatibility on Paddy (sheath blight + stem borer) and Tomato.'
  }],
  [pairKey('azoxystrobin_23_sc', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Amistar + Actara.',
    detail: 'Add Actara WG granules first, agitate, then add Amistar SC.'
  }],
  [pairKey('azoxystrobin_23_sc', 'emamectin_benzoate_5_sg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Amistar + Proclaim.',
    detail: 'Dissolve Proclaim SG first, agitate, then add Amistar SC.'
  }],
  [pairKey('azoxystrobin_23_sc', 'propiconazole_25_ec'), {
    status: 'CAUTION',
    reasonCode: 'sc_ec_phytotoxicity_caution',
    summary: 'Caution: Amistar (SC) + Tilt (EC) requires jar test & cool weather.',
    detail: 'EC solvents mixed with strobilurin SC can cause leaf burn in hot sun. Add Amistar SC first, Tilt EC last; jar-test first.'
  }],
  [pairKey('azoxystrobin_23_sc', 'sulphur_80_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Amistar + Sulphur 80% WDG.',
    detail: 'Add Sulphur WG first, agitate, then add Amistar SC. Avoid heat > 32°C.'
  }],

  // 29-34: Insecticide & Paddy mixes
  [pairKey('chlorantraniliprole_18_5_sc', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Coragen (IRAC 28) + Confidor (IRAC 4A).',
    detail: 'Distinct IRAC modes of action for caterpillar + sucking pest control. Jar-test first; spray evening to protect bees.'
  }],
  [pairKey('chlorantraniliprole_18_5_sc', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Coragen (IRAC 28) + Actara (IRAC 4A).',
    detail: 'Dissolve Actara WG first, agitate, then add Coragen SC. Protect bees.'
  }],
  [pairKey('emamectin_benzoate_5_sg', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Proclaim (IRAC 6) + Confidor (IRAC 4A).',
    detail: 'Dissolve Proclaim SG first, agitate, then add Confidor SL. Spray evening to protect bees.'
  }],
  [pairKey('emamectin_benzoate_5_sg', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Proclaim (IRAC 6) + Actara (IRAC 4A).',
    detail: 'Dissolve both dry formulations with agitation; jar-test first.'
  }],
  [pairKey('tricyclazole_75_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Beam (Tricyclazole) + Coragen (Paddy Blast + Stem Borer).',
    detail: 'Add Beam WP first, agitate, then add Coragen SC.'
  }],
  [pairKey('tricyclazole_75_wp', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Beam (Tricyclazole) + Actara (Paddy Blast + BPH).',
    detail: 'Dissolve both dry products cleanly; jar-test first.'
  }],
  [pairKey('propiconazole_25_ec', 'thiamethoxam_25_wg'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Tilt (Propiconazole EC) + Actara (WG).',
    detail: 'Dissolve Actara WG first, agitate, then add Tilt EC last.'
  }],
  [pairKey('carbendazim_50_wp', 'imidacloprid_17_8_sl'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Bavistin (Carbendazim WP) + Confidor (SL).',
    detail: 'Dissolve Bavistin WP first, agitate, then add Confidor SL. Spray evening to protect bees.'
  }],
  [pairKey('carbendazim_50_wp', 'chlorantraniliprole_18_5_sc'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Bavistin (Carbendazim WP) + Coragen (SC).',
    detail: 'Follow WALES order (Bavistin WP first, Coragen SC after) and jar-test first.'
  }],
  [pairKey('fipronil_5_sc', 'tricyclazole_75_wp'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Beam (Tricyclazole WP) + Regent (Fipronil SC).',
    detail: 'Common paddy blast + stem borer mix. Dissolve Beam WP first, agitate, then add Regent SC.'
  }],
  [pairKey('lambda_cyhalothrin_5_ec', 'carbendazim_50_wp'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Bavistin (WP) + Karate (Lambda-cyhalothrin EC).',
    detail: 'Add Bavistin WP first, agitate thoroughly, then add Karate EC last. Protect bees.'
  }],
  [pairKey('buprofezin_25_sc', 'tricyclazole_75_wp'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Beam (WP) + Applaud (Buprofezin SC).',
    detail: 'Add Beam WP first, agitate, then add Buprofezin SC for paddy blast + BPH control.'
  }],
  [pairKey('flonicamid_50_wg', 'hexaconazole_5_ec'), {
    status: 'COMPATIBLE_JAR_TEST',
    reasonCode: 'verified_jar_test',
    summary: 'Compatible with Jar Test: Ulala (Flonicamid WG) + Contaf (Hexaconazole EC).',
    detail: 'Dissolve Ulala WG granules first, agitate, then add Contaf EC last.'
  }]
]);

/** Extract normalized base active ingredients (ignoring %/formulation suffix). */
export function extractActiveComponents(product) {
  const raw = String(product?.active_ingredient || product?.chemical || '');
  if (!raw) return [];
  return raw
    .split('+')
    .map((part) =>
      part
        .replace(/\b\d+(?:\.\d+)?\s*%?\s*(?:wp|wg|wdg|sg|sc|sl|ec|cg|wsc)?\b/gi, '')
        .replace(/\b(?:wp|wg|wdg|sg|sc|sl|ec|cg|wsc)\b/gi, '')
        .trim()
        .toLowerCase()
    )
    .filter(Boolean);
}

/** Extract IRAC/FRAC/HRAC MoA codes (handles combos like "FRAC 4 + M03"). */
export function extractMoaGroups(product) {
  const raw = String(product?.moa_group || '').trim();
  if (!raw) return [];
  const prefixMatch = raw.match(/^(FRAC|IRAC|HRAC)\s+(.+)$/i);
  if (!prefixMatch) return [raw.toUpperCase()];
  const prefix = prefixMatch[1].toUpperCase();
  return prefixMatch[2]
    .split('+')
    .map((code) => `${prefix} ${code.trim().toUpperCase()}`)
    .filter(Boolean);
}

const WALES_I18N = {
  hi: {
    waterHalf: 'टंकी को आधे साफ पानी (50%) से भरें',
    firstDry: (n, f) => `पहला: ${n} (${f}) डालें — सूखा पाउडर/दाने पहले घोलें`,
    firstLiq: (n, f) => `पहला: ${n} (${f}) डालें — तरल दवा`,
    agitate: 'दूसरी दवा डालने से पहले टंकी अच्छी तरह हिलाएँ',
    secondLast: (n, f) => `दूसरा: ${n} (${f}) डालें — EC/SL तरल आखिर में डालें`,
    secondMix: (n, f) => `दूसरा: ${n} (${f}) डालें और अच्छी तरह मिलाएँ`,
    topUp: 'बाकी पानी भरकर फिर हिलाएँ। पहले 15 मिनट जार टेस्ट जरूर करें।',
    speak: (a, af, b, bf) => `WALES क्रम: टंकी आधी पानी से भरें। पहले ${a} (${af}) घोलें, अच्छे से हिलाएँ, फिर ${b} (${bf}) डालें और पूरा पानी भरें। पहले जार टेस्ट करें।`
  },
  bn: {
    waterHalf: 'ট্যাংকটি অর্ধেক পরিষ্কার জলে (৫০%) ভরুন',
    firstDry: (n, f) => `প্রথমে: ${n} (${f}) দিন — গুঁড়ো বা দানা আগে গুলে নিন`,
    firstLiq: (n, f) => `প্রথমে: ${n} (${f}) দিন — তরল ওষুধ`,
    agitate: 'দ্বিতীয় ওষুধ দেওয়ার আগে ট্যাংক ভালো করে নেড়ে নিন',
    secondLast: (n, f) => `দ্বিতীয়: ${n} (${f}) দিন — EC/SL তরল শেষে দেবেন`,
    secondMix: (n, f) => `দ্বিতীয়: ${n} (${f}) দিন এবং সমানভাবে মেশান`,
    topUp: 'বাকি জল দিয়ে ট্যাংক ভরুন ও আবার নাড়ুন। আগে ১৫ মিনিট জার টেস্ট করুন।',
    speak: (a, af, b, bf) => `WALES নিয়ম: অর্ধেক জলে প্রথমে ${a} (${af}) গুলে ভালো করে নাড়ুন, তারপর ${b} (${bf}) দিয়ে বাকি জল ভরুন। আগে ছোট পাত্রে জার টেস্ট করুন।`
  },
  hinglish: {
    waterHalf: 'Tanki ko aadhe saaf paani (50%) se bharein',
    firstDry: (n, f) => `1st: Pehle ${n} (${f}) daalein — dry powder/dana pehle gholein`,
    firstLiq: (n, f) => `1st: Pehle ${n} (${f}) daalein — liquid dawa`,
    agitate: 'Dusri dawa daalne se pehle tank achhe se gholkar hilayein',
    secondLast: (n, f) => `2nd: Baad mein ${n} (${f}) daalein — EC/SL liquid aakhir mein`,
    secondMix: (n, f) => `2nd: Phir ${n} (${f}) daalein aur barabar milayein`,
    topUp: 'Bacha hua paani bhar kar phir hilayein. Pehle 15-min jar test zaroor karein.',
    speak: (a, af, b, bf) => `WALES order: Aadhe paani mein pehle ${a} (${af}) gholein, achhe se hilayein, phir ${b} (${bf}) daalein aur tank poora bharein. Pehle jar test karein.`
  },
  mr: {
    waterHalf: 'टाकी निम्मी स्वच्छ पाण्याने (५०%) भरा',
    firstDry: (n, f) => `प्रथम: ${n} (${f}) टाका — पावडर/दाणे आधी विरघळवा`,
    firstLiq: (n, f) => `प्रथम: ${n} (${f}) टाका — द्रव औषध`,
    agitate: 'दुसरे औषध टाकण्यापूर्वी टाकी चांगली ढवळा',
    secondLast: (n, f) => `दुसरे: ${n} (${f}) टाका — EC/SL शेवटी टाका`,
    secondMix: (n, f) => `दुसरे: ${n} (${f}) टाका आणि नीट मिसळा`,
    topUp: 'उरलेले पाणी भरून पुन्हा ढवळा. आधी १५ मिनिटे जार टेस्ट करा.',
    speak: (a, af, b, bf) => `WALES क्रम: अर्ध्या पाण्यात प्रथम ${a} (${af}) विरघळवून नीट ढवळा, नंतर ${b} (${bf}) टाका आणि टाकी भरा.`
  },
  te: {
    waterHalf: 'ట్యాంక్‌ను సగం శుభ్రమైన నీటితో (50%) నింపండి',
    firstDry: (n, f) => `మొదట: ${n} (${f}) వేయండి — పొడి/గుళికలు ముందుగా కరిగించండి`,
    firstLiq: (n, f) => `మొదట: ${n} (${f}) వేయండి — ద్రవ మందు`,
    agitate: 'రెండో మందు వేసే ముందు ట్యాంక్ బాగా కలపండి',
    secondLast: (n, f) => `రెండవది: ${n} (${f}) వేయండి — EC/SL చివరగా కలపండి`,
    secondMix: (n, f) => `రెండవది: ${n} (${f}) వేసి సమానంగా కలపండి`,
    topUp: 'మిగిలిన నీటిని నింపి మళ్ళీ కలపండి. ముందు 15 నిమిషాలు జార్ టెస్ట్ చేయండి.',
    speak: (a, af, b, bf) => `WALES క్రమం: సగం నీటిలో ముందు ${a} (${af}) కలిపి బాగా తిప్పండి, తర్వాత ${b} (${bf}) వేసి మిగతా నీరు నింపండి.`
  },
  ta: {
    waterHalf: 'தொட்டியில் பாதி சுத்தமான தண்ணீர் (50%) நிரப்பவும்',
    firstDry: (n, f) => `முதலில்: ${n} (${f}) சேர்க்கவும் — தூள்/குருணை முதலில் கரைக்கவும்`,
    firstLiq: (n, f) => `முதலில்: ${n} (${f}) சேர்க்கவும் — திரவ மருந்து`,
    agitate: 'இரண்டாவது மருந்தைச் சேர்ப்பதற்கு முன் நன்கு கலக்கவும்',
    secondLast: (n, f) => `இரண்டாவது: ${n} (${f}) சேர்க்கவும் — EC/SL கடைசியாகச் சேர்க்கவும்`,
    secondMix: (n, f) => `இரண்டாவது: ${n} (${f}) சேர்த்து சமமாக கலக்கவும்`,
    topUp: 'மீதி தண்ணீரை நிரப்பி மீண்டும் கலக்கவும். முதலில் ஜார் டெஸ்ட் செய்யவும்.',
    speak: (a, af, b, bf) => `WALES வரிசை: பாதி தண்ணீரில் முதலில் ${a} (${af}) கரைத்து நன்கு கலக்கி, பிறகு ${b} (${bf}) சேர்த்து மீதி நீர் நிரப்பவும்.`
  }
};

const MIX_MSG_I18N = {
  hi: {
    selectTwo: 'मिश्रण जांचने के लिए दो दवाइयाँ चुनें।',
    hardBlock: (b) => `खतरनाक रोक (HARD BLOCK): ${b} प्रतिबंधित है। इसे कभी न मिलाएँ या छिड़कें!`,
    cropBlock: (b, c) => `${c} पर रोक: ${b} का ${c} पर उपयोग कानूनी रूप से प्रतिबंधित है।`,
    dupAi: (ai) => `न मिलाएँ: दोनों बोतलों में एक ही सक्रिय तत्व (${ai}) है — दोहरा जहर व पैसा बर्बाद।`,
    dupMoa: (g) => `न मिलाएँ: दोनों में एक ही कीट-रोधी समूह (${g}) है — कीड़े दवा के आदी हो जाएंगे।`,
    herbConflict: 'न मिलाएँ: खरपतवारनाशी या दानेदार दवा को पत्तियों के स्प्रे के साथ न मिलाएँ — फसल जल सकती है।',
    unknown: (a, b) => `अप्रमाणित जोड़ी: ${a} + ${b} का कोई सत्यापित नियम नहीं मिला। बिना पक्के लेबल व जार टेस्ट के अलग-अलग छिड़कें।`,
    statusTag: { COMPATIBLE: 'मिलाया जा सकता है', COMPATIBLE_JAR_TEST: 'जार टेस्ट के साथ सुरक्षित', CAUTION: 'सावधानी आवश्यक', DO_NOT_MIX: 'बिल्कुल न मिलाएँ' }
  },
  bn: {
    selectTwo: 'মিশ্রণ যাচাই করতে দুটি ওষুধ বাছুন।',
    hardBlock: (b) => `কঠোর নিষেধাজ্ঞা (HARD BLOCK): ${b} নিষিদ্ধ ওষুধ। এটি কখনোই মেশাবেন বা স্প্রে করবেন না!`,
    cropBlock: (b, c) => `${c}-এ নিষেধ: ${b} ফসলটিতে আইনি ভাবে নিষিদ্ধ।`,
    dupAi: (ai) => `মেশাবেন না: দুটি বোতলেই একই উপাদান (${ai}) আছে — এতে খরচ ও বিষক্রিয়া বাড়ে।`,
    dupMoa: (g) => `মেশাবেন না: দুটিরই একই মোড-অব-অ্যাকশন গ্রুপ (${g}) — পোকার প্রতিরোধ ক্ষমতা বেড়ে যাবে।`,
    herbConflict: 'মেশাবেন না: আগাছানাশক বা দানা ওষুধ পাতার স্প্রে-র সাথে মেশালে ফসল পুড়ে যাবে।',
    unknown: (a, b) => `অযাচাইকৃত জোড়া: ${a} + ${b}-এর যাচাইকৃত নিয়ম নেই। লেবেল নিশ্চিত না হলে আলাদা স্প্রে করুন।`,
    statusTag: { COMPATIBLE: 'মেশানো যাবে', COMPATIBLE_JAR_TEST: 'জার টেস্ট করে মেশানো যাবে', CAUTION: 'সাবধানতা প্রয়োজন', DO_NOT_MIX: 'মেশাবেন না' }
  },
  hinglish: {
    selectTwo: 'Tank mix check karne ke liye do bottles select karein.',
    hardBlock: (b) => `HARD BLOCK: ${b} BANNED dawa hai. Kabhi mix ya spray mat karein!`,
    cropBlock: (b, c) => `${c} par BLOCKED: ${b} ko ${c} par daalna kanooni mana hai.`,
    dupAi: (ai) => `Mat milayein: Dono mein same ingredient (${ai}) hai — double dose aur nuksaan hoga.`,
    dupMoa: (g) => `Mat milayein: Dono ek hi IRAC/FRAC group (${g}) ki hain — resistance badhega.`,
    herbConflict: 'Mat milayein: Herbicide ya granules ko foliar spray mein milane se fasal jal sakti hai.',
    unknown: (a, b) => `Unverified pair: ${a} + ${b} ka verified rule nahi mila. Alag-alag spray karein ya jar test zaroor karein.`,
    statusTag: { COMPATIBLE: 'Compatible (Safe)', COMPATIBLE_JAR_TEST: 'Jar Test ke saath Safe', CAUTION: 'Savdhani Zaroori', DO_NOT_MIX: 'Mat Milayein' }
  },
  mr: {
    selectTwo: 'मिश्रण तपासण्यासाठी दोन औषधे निवडा.',
    hardBlock: (b) => `सक्त मनाई (HARD BLOCK): ${b} वर बंदी आहे. कधीही मिसळू किंवा फवारू नका!`,
    cropBlock: (b, c) => `${c} वर बंदी: ${b} चा ${c} पिकावर वापर कायदेशीररीत्या बंद आहे.`,
    dupAi: (ai) => `मिसळू नका: दोन्हीमध्ये एकच घटक (${ai}) आहे — दुप्पट विषारीपणा व खर्च वाढतो.`,
    dupMoa: (g) => `मिसळू नका: दोन्ही एकाच गटातील (${g}) आहेत — प्रतिकारशक्ती वाढेल.`,
    herbConflict: 'मिसळू नका: तणनाशक किंवा दाणेदार औषधे फवारणीत मिसळल्यास पीक जळू शकते.',
    unknown: (a, b) => `अप्रमाणित जोडी: ${a} + ${b} साठी अधिकृत नियम नाही. खात्रीशिवाय एकत्र फवारू नका.`,
    statusTag: { COMPATIBLE: 'मिसळण्यास योग्य', COMPATIBLE_JAR_TEST: 'जार टेस्टसह सुरक्षित', CAUTION: 'सावधानता घ्या', DO_NOT_MIX: 'मिसळू नका' }
  },
  te: {
    selectTwo: 'కలయిక తనిఖీ చేయడానికి రెండు మందులను ఎంచుకోండి.',
    hardBlock: (b) => `నిషేధం (HARD BLOCK): ${b} నిషేధించబడిన మందు. ఎప్పుడూ కలపవద్దు లేదా స్ప్రే చేయవద్దు!`,
    cropBlock: (b, c) => `${c} పై నిషేధం: ${b} ని ${c} పంటపై వాడకూడదు.`,
    dupAi: (ai) => `కలపవద్దు: రెండింటిలోనూ ఒకే మూల పదార్థం (${ai}) ఉంది — అదనపు ఖర్చు మరియు ప్రమాదం.`,
    dupMoa: (g) => `కలపవద్దు: రెండూ ఒకే గ్రూప్ (${g}) కి చెందినవి — పురుగులకు నిరోధకత పెరుగుతుంది.`,
    herbConflict: 'కలపవద్దు: కలుపు మందులు లేదా గుళికలను ఇతర స్ప్రేలతో కలపవద్దు — పంట దెబ్బతింటుంది.',
    unknown: (a, b) => `ధృవీకరించని కలయిక: ${a} + ${b} కు నియమం లేదు. వేర్వేరుగా స్ప్రే చేయండి.`,
    statusTag: { COMPATIBLE: 'కలపవచ్చు', COMPATIBLE_JAR_TEST: 'జార్ టెస్ట్‌తో సురక్షితం', CAUTION: 'జాగ్రత్త అవసరం', DO_NOT_MIX: 'కలపవద్దు' }
  },
  ta: {
    selectTwo: 'கலவையைச் சரிபார்க்க இரண்டு மருந்துகளைத் தேர்ந்தெடுக்கவும்.',
    hardBlock: (b) => `கடுமையான தடை (HARD BLOCK): ${b} தடை செய்யப்பட்டது. ஒருபோதும் கலக்கவோ தெளிக்கவோ வேண்டாம்!`,
    cropBlock: (b, c) => `${c} பயிரில் தடை: ${b} பயன்படுத்துவது சட்டப்படி தடைசெய்யப்பட்டுள்ளது.`,
    dupAi: (ai) => `கலக்காதீர்கள்: இரண்டிலும் ஒரே செயல்பாட்டுப் பொருள் (${ai}) உள்ளது.`,
    dupMoa: (g) => `கலக்காதீர்கள்: இரண்டும் ஒரே குழுவை (${g}) சேர்ந்தவை — பூச்சி எதிர்ப்புத் திறன் அதிகரிக்கும்.`,
    herbConflict: 'கலக்காதீர்கள்: களைக்கொல்லி அல்லது குருணைகளை இலைத் தெளிப்புடன் கலந்தால் பயிர் கருகும்.',
    unknown: (a, b) => `சரிபார்க்கப்படாத இணை: ${a} + ${b} — தனித்தனியாகத் தெளிக்கவும்.`,
    statusTag: { COMPATIBLE: 'கலக்கலாம்', COMPATIBLE_JAR_TEST: 'ஜார் டெஸ்ட் உடன் பாதுகாப்பானது', CAUTION: 'கவனம் தேவை', DO_NOT_MIX: 'கலக்காதீர்கள்' }
  }
};

/**
 * Compute deterministic WALES Mixing Order based on formulation_type:
 * Water half-full -> WP/WG/SG powders first -> Agitate -> SC liquids -> EC/SL last -> Fill tank.
 */
export function computeWalesOrder(productA, productB, { lang = 'en' } = {}) {
  const formA = String(productA?.formulation_type || '').toUpperCase() || 'SC';
  const formB = String(productB?.formulation_type || '').toUpperCase() || 'SC';
  const rankA = WALES_PRIORITY[formA] ?? 4;
  const rankB = WALES_PRIORITY[formB] ?? 4;

  const [first, second] = rankA <= rankB ? [productA, productB] : [productB, productA];
  const firstForm = String(first?.formulation_type || 'SC').toUpperCase();
  const secondForm = String(second?.formulation_type || 'SC').toUpperCase();
  const firstName = first?.localNames?.[lang] || first?.brand || first?.active_ingredient || 'Product 1';
  const secondName = second?.localNames?.[lang] || second?.brand || second?.active_ingredient || 'Product 2';

  const isDry = (f) => ['WP', 'WG', 'WDG', 'SG'].includes(f);
  const loc = WALES_I18N[lang];
  const steps = loc
    ? [
        { code: 'W', label: loc.waterHalf },
        {
          code: isDry(firstForm) ? 'W-Dry' : 'L',
          label: isDry(firstForm) ? loc.firstDry(firstName, firstForm) : loc.firstLiq(firstName, firstForm),
          productId: first?.id,
          formulation: firstForm
        },
        { code: 'A', label: loc.agitate },
        {
          code: ['EC', 'SL'].includes(secondForm) ? 'E' : isDry(secondForm) ? 'W-Dry' : 'L',
          label: ['EC', 'SL'].includes(secondForm) ? loc.secondLast(secondName, secondForm) : loc.secondMix(secondName, secondForm),
          productId: second?.id,
          formulation: secondForm
        },
        { code: 'S', label: loc.topUp }
      ]
    : [
        { code: 'W', label: 'Half-fill tank with clean neutral water (50%)' },
        {
          code: isDry(firstForm) ? 'W-Dry' : 'L',
          label: `1st: Add ${firstName} (${firstForm}) ${isDry(firstForm) ? '— dissolve powders/granules first' : '— liquid suspension'}`,
          productId: first?.id,
          formulation: firstForm
        },
        { code: 'A', label: 'Agitate / stir tank thoroughly before adding the second product' },
        {
          code: ['EC', 'SL'].includes(secondForm) ? 'E' : isDry(secondForm) ? 'W-Dry' : 'L',
          label: `2nd: Add ${secondName} (${secondForm}) ${['EC', 'SL'].includes(secondForm) ? '— add EC/SL liquids last' : 'and mix evenly'}`,
          productId: second?.id,
          formulation: secondForm
        },
        { code: 'S', label: 'Top up remaining water to full tank level & agitate again. Always do a 15-min jar test first.' }
      ];

  const speakSummary = loc
    ? loc.speak(firstName, firstForm, secondName, secondForm)
    : `WALES mixing order: Fill sprayer half-full with clean water. First add ${firstName} (${firstForm}), stir well, then add ${secondName} (${secondForm}), and fill the rest of the tank. Do a small jar test first.`;

  return {
    first,
    second,
    order: [first.id, second.id],
    steps,
    speakSummary
  };
}

/**
 * Deterministic 2-Chemical Tank-Mix Compatibility Check.
 */
export function checkTankMix(productA, productB, { crop = null, lang = 'en' } = {}) {
  const m = MIX_MSG_I18N[lang];
  const nameA = productA?.localNames?.[lang] || productA?.brand || productA?.active_ingredient || '';
  const nameB = productB?.localNames?.[lang] || productB?.brand || productB?.active_ingredient || '';

  if (!productA || !productB) {
    return {
      status: 'INVALID',
      compatible: false,
      hardBlock: false,
      summary: m ? m.selectTwo : 'Select two products to check tank-mix compatibility.',
      detail: '',
      wales: null
    };
  }

  // 1. Banned or PCO-restricted chemical hard block (highest safety priority)
  const banA = isProductBannedGlobally(productA) || isProductPcoRestricted(productA) || productA.status === 'BANNED_ON_MAJOR_VEGETABLES';
  const banB = isProductBannedGlobally(productB) || isProductPcoRestricted(productB) || productB.status === 'BANNED_ON_MAJOR_VEGETABLES';
  if (banA || banB) {
    const bannedProduct = banA ? productA : productB;
    const bannedName = bannedProduct.localNames?.[lang] || bannedProduct.brand || bannedProduct.active_ingredient;
    return {
      status: 'HARD_BLOCK',
      compatible: false,
      hardBlock: true,
      reasonCode: 'banned_chemical',
      bannedProduct,
      summary: m ? m.hardBlock(bannedName) : `HARD BLOCK: ${bannedProduct.brand || bannedProduct.active_ingredient} is BANNED. Never mix or spray!`,
      detail: bannedProduct.restriction_order || 'Call Kisan Call Centre 1800-180-1551 for legal alternatives.',
      wales: null
    };
  }

  if (crop) {
    const rA = checkCropRestriction(productA, crop);
    const rB = checkCropRestriction(productB, crop);
    if (rA.blocked && rA.reason === 'crop_banned') {
      return {
        status: 'HARD_BLOCK',
        compatible: false,
        hardBlock: true,
        reasonCode: 'crop_banned',
        bannedProduct: productA,
        summary: m ? m.cropBlock(nameA, crop) : `HARD BLOCK on ${crop}: ${productA.brand} is legally banned on ${crop}.`,
        detail: rA.order || rA.message,
        wales: null
      };
    }
    if (rB.blocked && rB.reason === 'crop_banned') {
      return {
        status: 'HARD_BLOCK',
        compatible: false,
        hardBlock: true,
        reasonCode: 'crop_banned',
        bannedProduct: productB,
        summary: m ? m.cropBlock(nameB, crop) : `HARD BLOCK on ${crop}: ${productB.brand} is legally banned on ${crop}.`,
        detail: rB.order || rB.message,
        wales: null
      };
    }
  }

  // 2. Same product or identical active ingredient
  if (
    productA.id === productB.id ||
    normalize(productA.active_ingredient || productA.chemical) === normalize(productB.active_ingredient || productB.chemical)
  ) {
    const ai = productA.active_ingredient || productA.chemical;
    return {
      status: 'DO_NOT_MIX',
      compatible: false,
      hardBlock: false,
      reasonCode: 'duplicate_active_ingredient',
      summary: m ? m.dupAi(ai) : `Do NOT mix: Both bottles contain the same active ingredient (${ai}).`,
      detail: 'Mixing identical active ingredients doubles toxicity and chemical cost without improving pest control.',
      wales: null
    };
  }

  // 3. Verified pairwise rule check first so explicit rule details are preserved
  const rule = TANK_MIX_RULES.get(pairKey(productA.id, productB.id));
  if (rule) {
    const canMix = ['COMPATIBLE', 'COMPATIBLE_JAR_TEST', 'CAUTION'].includes(rule.status);
    const localizedSummary = m?.statusTag?.[rule.status]
      ? `${m.statusTag[rule.status]}: ${nameA} + ${nameB}.`
      : rule.summary;
    return {
      status: rule.status,
      compatible: canMix,
      hardBlock: false,
      reasonCode: rule.reasonCode,
      summary: localizedSummary,
      detail: rule.detail,
      wales: canMix ? computeWalesOrder(productA, productB, { lang }) : null
    };
  }

  // 4. Overlapping active ingredients (e.g. Mancozeb inside two combo products)
  const activesA = extractActiveComponents(productA);
  const activesB = extractActiveComponents(productB);
  const sharedActives = activesA.filter((a) => activesB.includes(a));
  if (sharedActives.length) {
    return {
      status: 'DO_NOT_MIX',
      compatible: false,
      hardBlock: false,
      reasonCode: 'overlapping_active_ingredient',
      sharedActives,
      summary: m ? m.dupAi(sharedActives.join(', ')) : `Redundant / Do Not Mix: Both products share ${sharedActives.join(', ')}.`,
      detail: 'Overlapping active ingredients cause overdosing, phytotoxicity, and resistance.',
      wales: null
    };
  }

  // 5. Duplicate IRAC / FRAC / HRAC Mode-of-Action group
  const moaA = extractMoaGroups(productA);
  const moaB = extractMoaGroups(productB);
  const sharedMoa = moaA.filter((x) => moaB.includes(x));
  if (sharedMoa.length) {
    return {
      status: 'DO_NOT_MIX',
      compatible: false,
      hardBlock: false,
      reasonCode: 'duplicate_moa_group',
      sharedMoa,
      summary: m ? m.dupMoa(sharedMoa.join(', ')) : `Do Not Mix: Duplicate ${sharedMoa.join(', ')} resistance group.`,
      detail: `Mixing two chemicals from the same mode-of-action (${sharedMoa.join(', ')}) accelerates pest/fungal resistance. Rotate instead.`,
      wales: null
    };
  }

  // 6. Pre-emergence soil herbicide vs foliar crop pesticide
  if (
    String(productA.formulation_type).toUpperCase() === 'CG' ||
    String(productB.formulation_type).toUpperCase() === 'CG' ||
    String(productA.moa_group || '').startsWith('HRAC') ||
    String(productB.moa_group || '').startsWith('HRAC')
  ) {
    return {
      status: 'DO_NOT_MIX',
      compatible: false,
      hardBlock: false,
      reasonCode: 'herbicide_or_granular_conflict',
      summary: m ? m.herbConflict : 'Do NOT Mix: Pre-emergence herbicides or granules must NOT be tank-mixed with crop sprays.',
      detail: 'Mixing soil herbicides with foliar sprays causes severe crop burn.',
      wales: null
    };
  }

  // 7. Conservative unknown fallback
  return {
    status: 'UNKNOWN',
    compatible: false,
    hardBlock: false,
    reasonCode: 'no_verified_pair_rule',
    summary: m ? m.unknown(nameA, nameB) : `Unverified pair: No verified tank-mix rule for ${productA.brand} + ${productB.brand}.`,
    detail: 'Keep products separate unless both printed labels explicitly permit mixing and a jar test passes.',
    wales: null
  };
}
