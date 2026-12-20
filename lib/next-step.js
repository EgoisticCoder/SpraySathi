/**
 * Spray Sathi — Mandatory "One Timed Next Step" Deterministic Closing Block (`lib/next-step.js`).
 *
 * Pure ESM (shared across browser UI, server weather verdicts, and Node tests).
 * Zero LLM dosage math: accepts verified product/weather/resistance context and
 * returns exactly 1 concrete action + 1 explicit time window in `bn`, `hi`, `en`, or `hinglish`.
 */

function pickLang(lang = 'bn') {
  if (lang === 'hi' || lang === 'hinglish' || lang === 'en' || lang === 'bn') return lang;
  return 'bn';
}

export const CYCLONE_WARNING_BN =
  'ঘূর্ণিঝড়/ভারী বৃষ্টির সতর্কতা — এখন স্প্রে করবেন না। আজ বিকেলের মধ্যে জমির নিকাশি নালা পরিষ্কার করুন।';

export const DAY10_RECALL_PROMPT_BN =
  '১০ দিন আগে ধানে স্প্রে করেছিলেন — পাতার দাগ কি কমেছে?';

/**
 * Computes one concrete timed next step for any Spray Sathi advisory state.
 * @returns {{ kind: string, nextStepLabel: string, whenLabel: string, action: string, when: string, spoken: string }}
 */
export function buildTimedNextStep({
  kind = 'safe',
  lang = 'bn',
  crop = '',
  brand = '',
  phiDays = null,
  cycloneRisk = false,
  weatherLight = 'GREEN',
  resistanceRisk = false,
  altBrand = '',
  recheckDays = 10
} = {}) {
  const l = pickLang(lang);
  const safeCrop = String(crop || '').trim();
  const safeBrand = String(brand || '').trim();
  const safeAlt = String(altBrand || '').trim();
  const days = Number.isFinite(Number(recheckDays)) && Number(recheckDays) > 0 ? Math.round(Number(recheckDays)) : 10;
  const phi = Number.isFinite(Number(phiDays)) && Number(phiDays) >= 0 ? Math.round(Number(phiDays)) : null;

  const labels = {
    bn: { nextStepLabel: 'পরবর্তী ধাপ', whenLabel: 'কখন করবেন' },
    hi: { nextStepLabel: 'अगला कदम', whenLabel: 'कब करें' },
    hinglish: { nextStepLabel: 'Agla Kadam', whenLabel: 'Kab Karein' },
    en: { nextStepLabel: 'Next Step', whenLabel: 'When' }
  }[l];

  let action = '';
  let when = '';
  let finalKind = kind;

  if (cycloneRisk || kind === 'cyclone') {
    finalKind = 'cyclone';
    const copy = {
      bn: {
        action: 'এখন স্প্রে করবেন না — জমির নিকাশি নালা পরিষ্কার করুন',
        when: 'আজ বিকেলের মধ্যে (ঝড়/ভারী বৃষ্টি থামা পর্যন্ত স্প্রে বন্ধ রাখুন)'
      },
      hi: {
        action: 'अभी छिड़काव न करें — खेत की जल-निकासी नालियाँ साफ करें',
        when: 'आज शाम से पहले (तूफान/तेज़ बारिश थमने तक छिड़काव बंद रखें)'
      },
      hinglish: {
        action: 'Abhi spray mat karein — khet ki drainage naali saaf karein',
        when: 'Aaj shaam se pehle (toofan/tez baarish rukne tak spray band rakhein)'
      },
      en: {
        action: 'Do not spray — clear field drainage channels',
        when: 'Before this evening (hold spraying until storm passes)'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'banned' || kind === 'expired') {
    const copy = {
      bn: {
        action: 'এই বোতলটি ব্যবহার করবেন না — কিষাণ কল সেন্টার 1800-180-1551 নম্বরে কল করুন',
        when: 'এখনই (কোনো স্প্রে নয়); বিষক্রিয়া হলে অবিলম্বে 108 নম্বরে কল করুন'
      },
      hi: {
        action: 'इस बोतल का इस्तेमाल न करें — किसान कॉल सेंटर 1800-180-1551 पर कॉल करें',
        when: 'अभी (छिड़काव बिल्कुल न करें); आपात स्थिति में 108 पर कॉल करें'
      },
      hinglish: {
        action: 'Ye bottle use mat karein — Kisan Call Centre 1800-180-1551 par call karein',
        when: 'Abhi (spray mat karein); emergency mein 108 par call karein'
      },
      en: {
        action: 'Do not use this bottle — call Kisan Call Centre 1800-180-1551',
        when: 'Right now (no spraying); call 108 immediately for any exposure'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'refusal') {
    const copy = {
      bn: {
        action: 'অনুমান করে স্প্রে করবেন না — 1800-180-1551 বা কাছের KVK-তে যাচাই করুন',
        when: 'আজই, কোনো ওষুধ কেনা বা স্প্রে করার আগে'
      },
      hi: {
        action: 'अंदाज़े से छिड़काव न करें — 1800-180-1551 या नजदीकी KVK से जांचें',
        when: 'आज ही, दवा खरीदने या छिड़काव से पहले'
      },
      hinglish: {
        action: 'Andaaze se spray mat karein — 1800-180-1551 ya KVK se verify karein',
        when: 'Aaj hi, dawa lene ya spray karne se pehle'
      },
      en: {
        action: 'Do not guess or spray — verify with 1800-180-1551 or your local KVK',
        when: 'Today, before buying or spraying any chemical'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'weather_stop' || (kind === 'safe' && weatherLight === 'RED')) {
    finalKind = 'weather_stop';
    const copy = {
      bn: {
        action: 'আজ স্প্রে করবেন না — আবহাওয়া শান্ত হওয়া পর্যন্ত অপেক্ষা করুন',
        when: 'আগামীকাল সকাল ৮টার আগে বাতাস ও বৃষ্টি দেখে আবার যাচাই করুন'
      },
      hi: {
        action: 'आज छिड़काव रोकें — हवा शांत और बारिश थमने तक इंतजार करें',
        when: 'कल सुबह 8 बजे से पहले मौसम दोबारा जाँचें'
      },
      hinglish: {
        action: 'Aaj spray rokein — hawa/baarish rukne ka intezaar karein',
        when: 'Kal subah 8 baje se pehle mausam phir check karein'
      },
      en: {
        action: 'Hold spraying today — wait for calm, dry air',
        when: 'Re-check weather tomorrow before 8 AM'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'day10_recall') {
    const copy = {
      bn: {
        action: 'ধানের পাতার দাগ দেখে নিচের ১টি বোতাম চাপুন (কমেছে / কমেনি / বদলেছে)',
        when: 'আজই জমিতে ঘুরে দেখার পর'
      },
      hi: {
        action: 'धान के पत्ते देखकर नीचे 1 बटन दबाएं (कम हुआ / नहीं हुआ / बदला)',
        when: 'आज खेत में जाँच करने के बाद'
      },
      hinglish: {
        action: 'Dhan ke patte dekh kar neeche 1 button dabayein',
        when: 'Aaj khet mein check karne ke baad'
      },
      en: {
        action: 'Check the Paddy leaves and tap 1 reply below (Improved / Not improved / Corrected)',
        when: 'Today during your field walk'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'day10_improved') {
    const copy = {
      bn: {
        action: 'এখন বাড়তি স্প্রে করবেন না — জমির জল ও পাতা নজর রাখুন',
        when: phi != null ? `৭ দিন পর আবার দেখুন (কটার আগে কমপক্ষে ${phi} দিন অপেক্ষা)` : '৭ দিন পর আবার পাতা দেখুন'
      },
      hi: {
        action: 'अभी अतिरिक्त छिड़काव न करें — पत्तियों और जल-निकासी पर नज़र रखें',
        when: phi != null ? `7 दिन बाद फिर देखें (कटाई से पहले कम से कम ${phi} दिन रुकें)` : '7 दिन बाद पत्तियाँ फिर देखें'
      },
      hinglish: {
        action: 'Abhi extra spray mat karein — patton par nazar rakhein',
        when: phi != null ? `7 din baad phir dekhein (katai se pehle ${phi} din wait)` : '7 din baad phir dekhein'
      },
      en: {
        action: 'Skip extra spraying — keep monitoring leaves and drainage',
        when: phi != null ? `Re-check leaves in 7 days (keep at least ${phi} days wait before harvest)` : 'Re-check leaves in 7 days'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'day10_not_improved') {
    const altTextBn = safeAlt ? ` (${safeAlt})` : '';
    const copy = {
      bn: {
        action: `একই গ্রুপের ওষুধ আর দেবেন না — অন্য গ্রুপের ওষুধ${altTextBn} বা KVK পরামর্শ নিন`,
        when: 'আবহাওয়া শান্ত থাকলে আগামীকাল সকাল ৮টার আগে নতুন যাচাইকৃত ওষুধ নিয়ে সিদ্ধান্ত নিন'
      },
      hi: {
        action: `एक ही समूह की दवा दोबारा न डालें — अलग समूह${altTextBn} या KVK से सलाह लें`,
        when: 'मौसम साफ हो तो कल सुबह 8 बजे से पहले अगला निर्णय लें'
      },
      hinglish: {
        action: `Same group repeat na karein — alag class${altTextBn} ya KVK se poochein`,
        when: 'Mausam saaf ho toh kal subah 8 baje se pehle decide karein'
      },
      en: {
        action: `Do not repeat the same chemical group — switch class${altTextBn} or ask your KVK`,
        when: 'Before 8 AM tomorrow once weather is calm'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'day10_corrected') {
    const copy = {
      bn: {
        action: 'নতুন জমি ও ফসলের তথ্য সংরক্ষিত হয়েছে — নতুন ফসলের লেবেল যাচাই করুন',
        when: '৭ দিন পর আবার পাতা ও আবহাওয়া দেখুন'
      },
      hi: {
        action: 'नए खेत व फसल की जानकारी सहेजी गई है — नई फसल का लेबल जाँचें',
        when: '7 दिन बाद पत्तियाँ और मौसम फिर देखें'
      },
      hinglish: {
        action: 'Updated plot aur fasal save ho gaya hai — naye crop ka label check karein',
        when: '7 din baad patte aur mausam phir dekhein'
      },
      en: {
        action: 'Plot and crop record updated — check verified labels for the updated crop',
        when: 'Re-check leaves and weather in 7 days'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (resistanceRisk || kind === 'resistance') {
    finalKind = 'resistance';
    const altHint = safeAlt ? ` (${safeAlt})` : '';
    const copy = {
      bn: {
        action: `একই গ্রুপের ওষুধ বদলে অন্য গ্রুপের ওষুধ বেছে নিন${altHint}`,
        when: 'স্প্রে করার আগে বোতল বদলান; সকাল ৮টার আগে বা সন্ধ্যা ৬টার পরে স্প্রে করুন'
      },
      hi: {
        action: `एक ही समूह की दवा बदलकर दूसरा समूह चुनें${altHint}`,
        when: 'छिड़काव से पहले बोतल बदलें; सुबह 8 से पहले या शाम 6 के बाद छिड़कें'
      },
      hinglish: {
        action: `Same chemical class badal kar doosra group chunein${altHint}`,
        when: 'Spray se pehle bottle badlein; subah 8 se pehle ya shaam 6 ke baad spray karein'
      },
      en: {
        action: `Switch away from the repeated chemical group${altHint}`,
        when: 'Before spraying; apply before 8 AM or after 6 PM'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'mix') {
    const copy = {
      bn: {
        action: 'বড় ট্যাংকে ঢালার আগে ছোট কাঁচের জারে ১৫ মিনিট পরীক্ষা (জার টেস্ট) করুন',
        when: 'স্প্রে করার ঠিক আগে (সকাল ৮টার আগে বা সন্ধ্যা ৬টার পরে)'
      },
      hi: {
        action: 'बड़ी टंकी से पहले साफ कांच के जार में 15 मिनट जाँच (जार टेस्ट) करें',
        when: 'छिड़काव से ठीक पहले (सुबह 8 से पहले या शाम 6 के बाद)'
      },
      hinglish: {
        action: 'Bade tank se pehle kaanch ke jar mein 15 minute jar test karein',
        when: 'Spray se theek pehle (subah 8 se pehle ya shaam 6 ke baad)'
      },
      en: {
        action: 'Run a 15-minute glass jar test before filling the full tank',
        when: 'Right before spraying (before 8 AM or after 6 PM)'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'leaf_triage') {
    const copy = {
      bn: {
        action: 'বোতলটি স্ক্যান করে বা কৃষি আধিকারিক / KVK-এর সাথে যাচাই করে নিশ্চিত করুন',
        when: 'আজই, কোনো স্প্রে শুরু করার আগে'
      },
      hi: {
        action: 'बोतल स्कैन करें या कृषि अधिकारी / KVK से पुष्टि करें',
        when: 'आज ही, कोई भी छिड़काव शुरू करने से पहले'
      },
      hinglish: {
        action: 'Bottle scan karein ya KVK / agri-officer se confirm karein',
        when: 'Aaj hi, spray shuru karne se pehle'
      },
      en: {
        action: 'Confirm the physical bottle or check with your KVK before spraying',
        when: 'Today, before starting any spray'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'recommend') {
    const copy = {
      bn: {
        action: 'নিচের ১টি যাচাইকৃত ওষুধ বেছে নিয়ে বোতলটি নিশ্চিত করুন (অনুমান করে স্প্রে নয়)',
        when: 'আগামীকাল সকাল ৮টার আগে স্প্রে পরিকল্পনা করুন; ১০ দিন পর পাতা আবার দেখুন'
      },
      hi: {
        action: 'नीचे से 1 सत्यापित दवा चुनकर बोतल की पुष्टि करें',
        when: 'कल सुबह 8 बजे से पहले छिड़काव की योजना बनाएं; 10 दिन बाद फिर देखें'
      },
      hinglish: {
        action: 'Neeche se 1 verified dawa chun kar bottle confirm karein',
        when: 'Kal subah 8 baje se pehle plan karein; 10 din baad patte phir dekhein'
      },
      en: {
        action: 'Pick 1 verified medicine below and confirm the bottle before dosing',
        when: 'Plan to spray tomorrow before 8 AM; re-check leaves in 10 days'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'weather_clear') {
    const copy = {
      bn: {
        action: 'আবহাওয়া শান্ত আছে — যাচাইকৃত ওষুধ ও সঠিক ঢাকনা মাপে স্প্রে করুন',
        when: 'আগামী ৪ ঘণ্টার মধ্যে (ফুল ফোটা ফসলে সকাল ৮টার আগে বা সন্ধ্যা ৬টার পরে)'
      },
      hi: {
        action: 'मौसम शांत है — सत्यापित मात्रा में सुरक्षित छिड़काव करें',
        when: 'अगले 4 घंटों में (सुबह 8 से पहले या शाम 6 के बाद बेहतर)'
      },
      hinglish: {
        action: 'Mausam saaf hai — verified measure se safe spray karein',
        when: 'Agle 4 ghante mein (subah 8 se pehle ya shaam 6 ke baad best)'
      },
      en: {
        action: 'Weather is calm — apply your verified label dose with gloves and mask',
        when: 'Within the next 4 hours (before 8 AM or after 6 PM for blooming crops)'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else if (kind === 'weather_amber') {
    const copy = {
      bn: {
        action: 'এখনই স্প্রে করবেন না — মৌমাছি ও তাপ থেকে ফসল বাঁচান',
        when: 'আজ সন্ধ্যা ৬টার পরে বা আগামীকাল সকাল ৮টার আগে স্প্রে করুন'
      },
      hi: {
        action: 'अभी छिड़काव रोकें — मधुमक्खी व तेज धूप से बचाएँ',
        when: 'आज शाम 6 बजे के बाद या कल सुबह 8 बजे से पहले छिड़कें'
      },
      hinglish: {
        action: 'Abhi spray rokein — madhumakkhi aur garmi se bachayein',
        when: 'Aaj shaam 6 baje ke baad ya kal subah 8 baje se pehle'
      },
      en: {
        action: 'Wait for cooler evening hours to protect honeybees and leaves',
        when: 'Spray after 6 PM today or before 8 AM tomorrow'
      }
    }[l];
    action = copy.action;
    when = copy.when;
  } else {
    // Default approved deterministic spray card (`safe`)
    const prodTag = safeBrand ? ` (${safeBrand})` : '';
    const cropTag = safeCrop ? ` ${safeCrop}` : '';
    const copy = {
      bn: {
        action: `সঠিক ঢাকনা মাপে${prodTag} স্প্রে করুন; দস্তানা ও মাস্ক পরুন`,
        when: `আগামীকাল সকাল ৮টার আগে স্প্রে করুন; ${days} দিন পর পাতা আবার দেখুন`
      },
      hi: {
        action: `सही ढक्कन माप से${prodTag} छिड़कें; दस्ताने व मास्क पहनें`,
        when: `कल सुबह 8 बजे से पहले छिड़कें; ${days} दिन बाद पत्ते फिर देखें`
      },
      hinglish: {
        action: `Sahi dhakkan naap se${prodTag} spray karein; gloves aur mask pehnein`,
        when: `Kal subah 8 baje se pehle spray karein; ${days} din baad patte phir dekhein`
      },
      en: {
        action: `Spray verified dose${prodTag}${cropTag ? ` on${cropTag}` : ''}; wear gloves and mask`,
        when: `Tomorrow before 8 AM; re-check leaves in ${days} days`
      }
    }[l];
    action = copy.action;
    when = copy.when;
  }

  return {
    kind: finalKind,
    nextStepLabel: labels.nextStepLabel,
    whenLabel: labels.whenLabel,
    action,
    when,
    spoken: `${labels.nextStepLabel}: ${action}. ${labels.whenLabel}: ${when}.`
  };
}
