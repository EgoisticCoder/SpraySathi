/**
 * Spray Sathi — IRAC / FRAC Pest-Resistance Rotation Engine.
 *
 * Pure ESM (zero LLM calls). Inspects the farmer's past 21 days of spray
 * diary entries for the same crop and catches repeat Mode-of-Action (MoA)
 * groups (e.g., Confidor [IRAC 4A] followed by Actara [IRAC 4A]),
 * warning the farmer in plain language and suggesting verified alternatives
 * from different IRAC/FRAC groups.
 */

import { isProductBannedGlobally, isProductPcoRestricted, normalize } from './matcher.js';

export function parseMoaGroups(moaStr) {
  const raw = String(moaStr || '').trim();
  if (!raw) return [];
  const match = raw.match(/^(FRAC|IRAC|HRAC)\s+(.+)$/i);
  if (!match) return [raw.toUpperCase()];
  const prefix = match[1].toUpperCase();
  return match[2]
    .split('+')
    .map((part) => `${prefix} ${part.trim().toUpperCase()}`)
    .filter(Boolean);
}

function daysBetween(pastIso, now) {
  const past = new Date(pastIso);
  if (!Number.isFinite(past.getTime())) return null;
  const diffMs = now.getTime() - past.getTime();
  return Math.max(0, Math.round(diffMs / 86400000));
}

function localizedFarmerResistanceWarning({ prevName, newName, daysAgo, crop, altNames }) {
  const altLineEn = altNames.length ? ` Switch to: ${altNames.join(', ')}.` : '';
  const altLineHi = altNames.length ? ` इसके बजाय बदलकर ये लें: ${altNames.join(', ')}।` : '';
  const altLineBn = altNames.length ? ` এর বদলে অন্য ওষুধ ব্যবহার করুন: ${altNames.join(', ')}।` : '';
  const altLineHinglish = altNames.length ? ` Iske bajay badalkar ye lein: ${altNames.join(', ')}.` : '';
  const altLineMr = altNames.length ? ` त्याऐवजी दुसरे औषध वापरा: ${altNames.join(', ')}.` : '';
  const altLineTe = altNames.length ? ` బదులుగా వేరే మందు వాడండి: ${altNames.join(', ')}.` : '';
  const altLineTa = altNames.length ? ` பதிலாக வேறு மருந்தைப் பயன்படுத்தவும்: ${altNames.join(', ')}.` : '';

  return {
    en: `Same chemical group — don't waste money repeating it; switch class. You sprayed ${prevName} on ${crop} ${daysAgo} day(s) ago, and ${newName} works the exact same way so pests may survive.${altLineEn}`,
    hi: `एक ही असर वाली दवा — दोबारा पैसे बर्बाद न करें, दवा बदलें। आपने ${daysAgo} दिन पहले ${crop} पर ${prevName} छिड़का था, ${newName} भी बिल्कुल वैसे ही काम करती है।${altLineHi}`,
    bn: `একই ধরনের ওষুধ — আবার টাকা নষ্ট করবেন না, ওষুধ বদলান। আপনি ${daysAgo} দিন আগে ${crop}-এ ${prevName} স্প্রে করেছিলেন, ${newName}-ও একইভাবে কাজ করে।${altLineBn}`,
    hinglish: `Ek hi asar wali dawa — dobara paise barbad na karein, dawa badlein. Aapne ${daysAgo} din pehle ${crop} par ${prevName} spray kiya tha, ${newName} bhi bilkul wahi asar karti hai.${altLineHinglish}`,
    mr: `एकाच असर असलेले औषध — पुन्हा पैसे वाया घालवू नका, औषध बदला. तुम्ही ${daysAgo} दिवसांपूर्वी ${crop} वर ${prevName} फवारले होते, ${newName} सुद्धा तसेच काम करते.${altLineMr}`,
    te: `ఒకే రకమైన మందు — మళ్ళీ డబ్బు వృథా చేయకండి, మందు మార్చండి. మీరు ${daysAgo} రోజుల క్రితం ${crop} పై ${prevName} స్ప్రే చేశారు, ${newName} కూడా అదే విధంగా పనిచేస్తుంది.${altLineTe}`,
    ta: `ஒரே வகை மருந்து — மீண்டும் பணத்தை வீணாக்காதீர்கள், மருந்தை மாற்றுங்கள். ${daysAgo} நாட்களுக்கு முன் ${crop} பயிரில் ${prevName} தெளித்தீர்கள்.${altLineTa}`
  };
}

function localizedResistanceWarning({ prevName, newName, sharedGroup, daysAgo, crop, altNames }) {
  const altLineEn = altNames.length ? ` Try rotating to: ${altNames.join(', ')}.` : '';
  const altLineHi = altNames.length ? ` इसके बजाय बदलकर ये आज़माएं: ${altNames.join(', ')}।` : '';
  const altLineBn = altNames.length ? ` এর বদলে অন্য গ্রুপের ওষুধ দেখুন: ${altNames.join(', ')}।` : '';
  const altLineHinglish = altNames.length ? ` Iske bajay alag group ki dawa try karein: ${altNames.join(', ')}.` : '';
  const altLineMr = altNames.length ? ` त्याऐवजी दुसऱ्या गटातील औषध वापरा: ${altNames.join(', ')}.` : '';
  const altLineTe = altNames.length ? ` బదులుగా ఈ వేరే గ్రూపు మందులు వాడండి: ${altNames.join(', ')}.` : '';
  const altLineTa = altNames.length ? ` பதிலாக வேறு குழு மருந்துகளை முயற்சிக்கவும்: ${altNames.join(', ')}.` : '';

  return {
    en: `Resistance Risk (${sharedGroup}): You sprayed ${prevName} on ${crop} ${daysAgo} day(s) ago. ${newName} belongs to the SAME ${sharedGroup} group — pests quickly become immune, wasting your money.${altLineEn}`,
    hi: `प्रतिरोध चेतावनी (${sharedGroup}): आपने ${daysAgo} दिन पहले ${crop} पर ${prevName} छिड़का था। ${newName} भी उसी ${sharedGroup} समूह की दवा है — बार-बार एक ही समूह से कीड़े/फफूंद दवा के आदी हो जाते हैं और पैसे बर्बाद होते हैं।${altLineHi}`,
    bn: `প্রতিরোধ সতর্কতা (${sharedGroup}): আপনি ${daysAgo} দিন আগে ${crop}-এ ${prevName} স্প্রে করেছিলেন। ${newName} একই ${sharedGroup} গ্রুপের ওষুধ — একই গ্রুপ বারবার দিলে পোকা বা ছত্রাক মারা বন্ধ করে ও টাকা নষ্ট হয়।${altLineBn}`,
    hinglish: `Resistance Risk (${sharedGroup}): Aapne ${daysAgo} din pehle ${crop} par ${prevName} spray kiya tha. ${newName} bhi SAME ${sharedGroup} group ki dawa hai — lagatar ek hi group dalne se keede dawa se nahi marte aur paisa bekar jaata hai.${altLineHinglish}`,
    mr: `प्रतिकारशक्ती धोका (${sharedGroup}): तुम्ही ${daysAgo} दिवसांपूर्वी ${crop} वर ${prevName} फवारले होते. ${newName} देखील त्याच ${sharedGroup} गटातील आहे — सतत एकाच गटाची फवारणी केल्यास कीड नियंत्रण होत नाही.${altLineMr}`,
    te: `నిరోధకత హెచ్చరిక (${sharedGroup}): మీరు ${daysAgo} రోజుల క్రితం ${crop} పంటపై ${prevName} స్ప్రే చేశారు. ${newName} కూడా అదే ${sharedGroup} గ్రూప్ మందు — ఒకే గ్రూప్ వాడితే పురుగులు మందుకు అలవాటు పడతాయి.${altLineTe}`,
    ta: `எதிர்ப்பு சக்தி எச்சரிக்கை (${sharedGroup}): ${daysAgo} நாட்களுக்கு முன் ${crop} பயிரில் ${prevName} தெளித்தீர்கள். ${newName} அதே ${sharedGroup} குழு மருந்து — தொடர்ந்து பயன்படுத்தினால் பூச்சிகள் கட்டுப்படாது.${altLineTa}`
  };
}

/**
 * Checks 21-day Mode-of-Action resistance overlap for the same crop and
 * recommends verified alternative-MoA products from the local DB.
 */
export function checkResistanceRotation({
  product,
  crop,
  diary = [],
  products = [],
  currentEntryId = null,
  windowDays = 21,
  now = new Date()
} = {}) {
  if (!product || !crop) {
    return { risk: false, severity: 'none', sharedGroups: [], matchingEntries: [], alternatives: [], warning: null };
  }

  const targetMoas = parseMoaGroups(product.moa_group);
  if (!targetMoas.length) {
    return { risk: false, severity: 'none', sharedGroups: [], matchingEntries: [], alternatives: [], warning: null };
  }

  const normCrop = normalize(crop);
  const matchingEntries = [];
  const sharedGroupSet = new Set();

  for (const entry of Array.isArray(diary) ? diary : []) {
    if (!entry || entry.status === 'banned') continue;
    if (currentEntryId && entry.id === currentEntryId) continue;
    if (normalize(entry.crop) !== normCrop) continue;

    const ageDays = daysBetween(entry.createdAt, now);
    if (ageDays == null || ageDays > windowDays) continue;

    const entryProduct = products.find((p) => p.id === entry.productId);
    const entryMoaStr = entry.moaGroup || entryProduct?.moa_group || '';
    const entryMoas = parseMoaGroups(entryMoaStr);
    const overlap = targetMoas.filter((g) => entryMoas.includes(g));

    // Also catch exact same active ingredient if MoA string was missing in older diary rows
    const sameActive = normalize(entry.chemical || entryProduct?.active_ingredient || '') ===
      normalize(product.active_ingredient || product.chemical || '');

    if (overlap.length > 0 || sameActive) {
      for (const g of overlap) sharedGroupSet.add(g);
      matchingEntries.push({
        entry,
        entryProduct: entryProduct || null,
        daysAgo: ageDays,
        sharedGroups: overlap.length ? overlap : targetMoas,
        sameBrand: entry.productId === product.id
      });
    }
  }

  if (!matchingEntries.length) {
    return { risk: false, severity: 'none', sharedGroups: [], matchingEntries: [], alternatives: [], warning: null };
  }

  // Sort most recent first
  matchingEntries.sort((a, b) => a.daysAgo - b.daysAgo);
  const primary = matchingEntries[0];
  const sharedGroups = [...sharedGroupSet];

  // Determine target pest keywords from this product's crop rule to rank relevant alternatives
  const currentRule = (product.approved_crops || []).find((c) => normalize(c.crop) === normCrop);
  const currentPests = (currentRule?.target_pests || []).map((p) => normalize(p));
  const currentCategoryRoot = normalize(String(product.category || '').split('(')[0]);

  const alternatives = products
    .filter((candidate) => {
      if (!candidate || candidate.id === product.id) return false;
      if (isProductBannedGlobally(candidate) || isProductPcoRestricted(candidate) || candidate.status === 'BANNED_ON_MAJOR_VEGETABLES') return false;
      const candRule = (candidate.approved_crops || []).find((c) => normalize(c.crop) === normCrop);
      if (!candRule) return false;

      const candMoas = parseMoaGroups(candidate.moa_group);
      // Must NOT share any conflicting MoA group
      if (candMoas.some((g) => targetMoas.includes(g))) return false;
      // Same general category (e.g. Insecticide vs Fungicide) preferred
      const candCatRoot = normalize(String(candidate.category || '').split('(')[0]);
      if (currentCategoryRoot && candCatRoot && currentCategoryRoot !== candCatRoot) return false;
      return true;
    })
    .map((candidate) => {
      const candRule = (candidate.approved_crops || []).find((c) => normalize(c.crop) === normCrop);
      const candPests = (candRule?.target_pests || []).map((p) => normalize(p));
      const pestMatches = currentPests.filter((cp) =>
        candPests.some((kp) => kp.includes(cp) || cp.includes(kp))
      ).length;
      return { candidate, pestMatches };
    })
    .sort((a, b) => b.pestMatches - a.pestMatches)
    .slice(0, 3)
    .map((x) => x.candidate);

  const altNames = alternatives.map((a) => `${a.brand} (${a.moa_group})`);
  const plainAltNames = alternatives.map((a) => a.localNames?.en || a.brand);
  const warning = localizedResistanceWarning({
    prevName: primary.entry.product || primary.entryProduct?.brand || 'previous chemical',
    newName: product.brand,
    sharedGroup: sharedGroups[0] || product.moa_group,
    daysAgo: primary.daysAgo,
    crop,
    altNames
  });
  const farmerWarning = localizedFarmerResistanceWarning({
    prevName: primary.entry.product || primary.entryProduct?.brand || 'previous chemical',
    newName: product.brand,
    daysAgo: primary.daysAgo,
    crop,
    altNames: plainAltNames
  });

  return {
    risk: true,
    severity: 'warning',
    sharedGroups,
    sameBrand: primary.sameBrand,
    previousProduct: primary.entry.product,
    daysAgo: primary.daysAgo,
    matchingEntries,
    alternatives,
    warning,
    farmerWarning
  };
}
