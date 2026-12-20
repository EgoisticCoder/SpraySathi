/**
 * Spray Sathi — Actionable 3-State Spray-Window Traffic Light (`lib/weather-advisory.js`).
 *
 * Pure ESM (runs offline in browser & Node tests).
 * States:
 *  - GREEN  : SPRAY NOW
 *  - AMBER  : CAUTION / WAIT FOR EVENING
 *  - RED    : DO NOT SPRAY
 */

import { CYCLONE_WARNING_BN, buildTimedNextStep } from './next-step.js';

export const TRAFFIC_LIGHT = {
  GREEN: 'GREEN',
  AMBER: 'AMBER',
  RED: 'RED'
};

/**
 * Evaluates 4-hour spray conditions against deterministic weather + bee + cyclone safety rules:
 *  - Wind gusts >= 35 km/h OR rain >= 20 mm OR rainProb >= 70% -> CYCLONE WARNING (RED, clear drainage)
 *  - Rain probability >= 35% (or rainMm >= 2.0 mm/h) -> DO NOT SPRAY (Wash-off waste risk)
 *  - Wind speed >= 15 km/h -> DO NOT SPRAY (Toxic drift hazard)
 *  - Chemical bee_toxic === true AND local hour in [8..17] -> WAIT FOR EVENING (Pollinator protection)
 */
export function evaluateSprayWindow({
  rainProbPercent = 0,
  rainMm = 0,
  windSpeedKmh = 0,
  windGustsKmh = 0,
  beeToxic = false,
  localHour = 9,
  lang = 'en'
} = {}) {
  const rainProb = Math.max(0, Number(rainProbPercent) || 0);
  const rainRate = Math.max(0, Number(rainMm) || 0);
  const wind = Math.max(0, Number(windSpeedKmh) || 0);
  const gusts = Math.max(0, Number(windGustsKmh) || 0);
  const hour = Number.isFinite(Number(localHour)) ? Number(localHour) : 9;
  const daytimeBeeHours = hour >= 8 && hour < 18;

  if (gusts >= 35 || rainRate >= 20 || rainProb >= 70) {
    const headlines = {
      en: 'CYCLONE / HEAVY STORM — DO NOT SPRAY',
      hi: 'चक्रवात / भारी बारिश चेतावनी — छिड़काव न करें',
      bn: 'ঘূর্ণিঝড়/ভারী বৃষ্টির সতর্কতা — এখন স্প্রে করবেন না',
      hinglish: 'CYCLONE / BHAARI BAARISH — DO NOT SPRAY',
      mr: 'चक्रीवादळ / मुसळधार पाऊस — फवारणी करू नका',
      te: 'తుఫాను / భారీ వర్షం — స్ప్రే చేయవద్దు',
      ta: 'புயல் / கனமழை எச்சரிக்கை — தெளிக்காதீர்கள்'
    };
    const details = {
      en: `Gusts ${gusts} km/h · Rain ${rainRate} mm (${rainProb}%). Clear field drainage channels before this evening.`,
      hi: `तेज झोंके ${gusts} km/h · बारिश ${rainRate} mm (${rainProb}%)। आज शाम से पहले खेत की नालियाँ साफ करें।`,
      bn: `ঝোড়ো হাওয়া ${gusts} km/h · বৃষ্টি ${rainRate} mm (${rainProb}%)। আজ বিকেলের মধ্যে জমির নিকাশি নালা পরিষ্কার করুন।`,
      hinglish: `Jhonke ${gusts} km/h · Baarish ${rainRate} mm (${rainProb}%)। Aaj shaam se pehle drainage naali saaf karein.`,
      mr: `वादळी वारा ${gusts} km/h · पाऊस ${rainRate} mm (${rainProb}%)। आज संध्याकाळपूर्वी निचरा नाले साफ करा.`,
      te: `గాలి ${gusts} km/h · వర్షం ${rainRate} mm (${rainProb}%). ఈ సాయంత్రం లోపు కాలువలు శుభ్రం చేయండి.`,
      ta: `காற்று ${gusts} km/h · மழை ${rainRate} mm (${rainProb}%). இன்று மாலைக்குள் வடிகால் கால்வாய்களை சுத்தம் செய்யவும்.`
    };
    const msgs = {
      en: 'Cyclone or heavy storm warning — do not spray. Clear field drainage channels before this evening.',
      hi: 'चक्रवात या भारी बारिश की चेतावनी — अभी छिड़काव न करें। आज शाम से पहले खेत की निकासी नाली साफ करें।',
      bn: CYCLONE_WARNING_BN,
      hinglish: 'Cyclone ya bhaari baarish alert — abhi spray mat karein. Aaj shaam se pehle khet ki drainage naali saaf karein.',
      mr: 'चक्रीवादळ किंवा मुसळधार पावसाचा इशारा — आत्ता फवारणी करू नका. आज संध्याकाळपूर्वी निचरा नाले साफ करा.',
      te: 'తుఫాను లేదా భారీ వర్షం హెచ్చరిక — ఇప్పుడు స్ప్రే చేయవద్దు. ఈ సాయంత్రం లోపు కాలువలు శుభ్రం చేయండి.',
      ta: 'புயல் அல்லது கனமழை எச்சரிக்கை — இப்போது தெளிக்காதீர்கள். இன்று மாலைக்குள் வடிகால் கால்வாயைச் சுத்தம் செய்யவும்.'
    };
    return {
      light: TRAFFIC_LIGHT.RED,
      status: 'CYCLONE WARNING',
      binaryDecision: 'DO_NOT_SPRAY',
      reasonCode: 'cyclone_storm_warning',
      cycloneRisk: true,
      rainProbPercent: rainProb,
      rainMm: rainRate,
      windSpeedKmh: wind,
      windGustsKmh: gusts,
      beeToxic: Boolean(beeToxic),
      headline: headlines[lang] || headlines.en,
      detail: details[lang] || details.en,
      spokenAdvisory: msgs[lang] || msgs.en,
      nextStep: buildTimedNextStep({ kind: 'cyclone', lang, cycloneRisk: true })
    };
  }

  if (rainProb >= 35 || rainRate >= 2) {
    const headlines = {
      en: 'DO NOT SPRAY — Rain Wash-Off Risk',
      hi: 'छिड़काव न करें — बारिश से धुलने का खतरा',
      bn: 'স্প্রে করবেন না — বৃষ্টিতে ধুয়ে যাওয়ার ঝুঁকি',
      hinglish: 'DO NOT SPRAY — Baarish se dawa dhul jayegi',
      mr: 'फवारणी करू नका — पावसामुळे धुऊन जाण्याचा धोका',
      te: 'స్ప్రే చేయవద్దు — వర్షానికి మందు కొట్టుకుపోయే ప్రమాదం',
      ta: 'தெளிக்காதீர்கள் — மழையில் மருந்து கரையும் ஆபத்து'
    };
    const details = {
      en: `Peak rain probability ${rainProb}% (${rainRate} mm/h) in the next 4 hours.`,
      hi: `अगले 4 घंटों में बारिश की संभावना ${rainProb}% (${rainRate} mm/h) है।`,
      bn: `আগামী ৪ ঘণ্টায় বৃষ্টির সম্ভাবনা ${rainProb}% (${rainRate} mm/h)।`,
      hinglish: `Agle 4 ghante mein baarish ka chance ${rainProb}% (${rainRate} mm/h) hai.`,
      mr: `पुढील ४ तासांत पावसाची शक्यता ${rainProb}% (${rainRate} mm/h) आहे.`,
      te: `వచ్చే 4 గంటల్లో వర్షం అవకాశం ${rainProb}% (${rainRate} mm/h).`,
      ta: `அடுத்த 4 மணி நேரத்தில் மழை வாய்ப்பு ${rainProb}% (${rainRate} mm/h).`
    };
    const msgs = {
      en: `DO NOT SPRAY: ${rainProb}% rain chance in the next 4 hours will wash off medicine and waste your money.`,
      hi: `छिड़काव न करें: अगले 4 घंटों में ${rainProb}% बारिश की संभावना है, दवा धुल जाएगी।`,
      bn: `স্প্রে করবেন না: আগামী ৪ ঘণ্টায় ${rainProb}% বৃষ্টির সম্ভাবনা আছে, ওষুধ ধুয়ে যাবে।`,
      hinglish: `DO NOT SPRAY: Agle 4 ghante mein ${rainProb}% baarish ka chance hai, dawa dhul jayegi.`,
      mr: `फवारणी करू नका: पुढील ४ तासांत ${rainProb}% पावसाची शक्यता आहे, औषध वाहून जाईल.`,
      te: `స్ప్రే చేయవద్దు: వచ్చే 4 గంటల్లో ${rainProb}% వర్షం పడే అవకాశం ఉంది, మందు వృథా అవుతుంది.`,
      ta: `தெளிக்காதீர்கள்: அடுத்த 4 மணி நேரத்தில் ${rainProb}% மழை வாய்ப்பு உள்ளது, மருந்து வீணாகும்.`
    };
    return {
      light: TRAFFIC_LIGHT.RED,
      status: 'DO NOT SPRAY',
      binaryDecision: 'DO_NOT_SPRAY',
      reasonCode: 'rain_washoff_risk',
      rainProbPercent: rainProb,
      rainMm: rainRate,
      windSpeedKmh: wind,
      windGustsKmh: gusts,
      cycloneRisk: false,
      beeToxic: Boolean(beeToxic),
      headline: headlines[lang] || headlines.en,
      detail: details[lang] || details.en,
      spokenAdvisory: msgs[lang] || msgs.en,
      nextStep: buildTimedNextStep({ kind: 'weather_stop', lang })
    };
  }

  if (wind >= 15) {
    const headlines = {
      en: 'DO NOT SPRAY — Toxic Drift Hazard',
      hi: 'छिड़काव न करें — तेज हवा से उड़ने का खतरा',
      bn: 'স্প্রে করবেন না — বাতাসে বিষাক্ত ছিটকে যাওয়ার ঝুঁকি',
      hinglish: 'DO NOT SPRAY — Tez hawa se dawa udne ka khatra',
      mr: 'फवारणी करू नका — जोराच्या वाऱ्याचा धोका',
      te: 'స్ప్రే చేయవద్దు — బలమైన గాలి ప్రమాదం',
      ta: 'தெளிக்காதீர்கள் — பலத்த காற்று ஆபத்து'
    };
    const details = {
      en: `Forecast wind ${wind} km/h exceeds safe 15 km/h spraying threshold.`,
      hi: `अनुमानित हवा ${wind} km/h सुरक्षित 15 km/h सीमा से अधिक है।`,
      bn: `পূর্বাভাস বাতাস ${wind} km/h নিরাপদ ১৫ km/h সীমার চেয়ে বেশি।`,
      hinglish: `Hawa ${wind} km/h safe 15 km/h limit se zyada hai.`,
      mr: `वारा ${wind} km/h सुरक्षित १५ km/h मर्यादेपेक्षा जास्त आहे.`,
      te: `గాలి వేగం ${wind} km/h సురక్షిత 15 km/h పరిమితి కంటే ఎక్కువ.`,
      ta: `காற்றின் வேகம் ${wind} km/h பாதுகாப்பான 15 km/h அளவை விட அதிகம்.`
    };
    const msgs = {
      en: `DO NOT SPRAY: Wind speed is ${wind} km/h — toxic spray drift will blow onto your face and neighboring fields.`,
      hi: `छिड़काव न करें: हवा की रफ्तार ${wind} किमी/घंटा है — दवा उड़कर चेहरे और दूसरे खेतों में जाएगी।`,
      bn: `স্প্রে করবেন না: বাতাসের গতি ${wind} কিমি/ঘণ্টা — বিষাক্ত কুয়াশা মুখে ও পাশের জমিতে ছড়াবে।`,
      hinglish: `DO NOT SPRAY: Hawa ${wind} km/h tez hai — fuhara chehre par aur bagal ke khet mein udega.`,
      mr: `फवारणी करू नका: वाऱ्याचा वेग ${wind} किमी/तास आहे — औषधाचे थेंब चेहऱ्यावर व शेजारील शेतात उडतील.`,
      te: `స్ప్రే చేయవద్దు: గాలి వేగం ${wind} కి.మీ/గం ఉంది — మందు ముఖంపై మరియు పక్క పొలాలపై పడుతుంది.`,
      ta: `தெளிக்காதீர்கள்: காற்றின் வேகம் ${wind} கி.மீ/மணி — மருந்து முகத்திலும் பக்கத்து வயலிலும் படும்.`
    };
    return {
      light: TRAFFIC_LIGHT.RED,
      status: 'DO NOT SPRAY',
      binaryDecision: 'DO_NOT_SPRAY',
      reasonCode: 'wind_drift_hazard',
      rainProbPercent: rainProb,
      rainMm: rainRate,
      windSpeedKmh: wind,
      windGustsKmh: gusts,
      cycloneRisk: false,
      beeToxic: Boolean(beeToxic),
      headline: headlines[lang] || headlines.en,
      detail: details[lang] || details.en,
      spokenAdvisory: msgs[lang] || msgs.en,
      nextStep: buildTimedNextStep({ kind: 'weather_stop', lang })
    };
  }

  if (beeToxic && daytimeBeeHours) {
    const headlines = {
      en: 'WAIT FOR EVENING — Honeybee Protection',
      hi: 'शाम तक रुकें — मधुमक्खी सुरक्षा चेतावनी',
      bn: 'সন্ধ্যা পর্যন্ত অপেক্ষা করুন — মৌমাছি সুরক্ষা',
      hinglish: 'WAIT FOR EVENING — Madhumakkhi suraksha',
      mr: 'संध्याकाळपर्यंत थांबा — मधमाशी सुरक्षा',
      te: 'సాయంత్రం వరకు ఆగండి — తేనెటీగల రక్షణ',
      ta: 'மாலை வரை காத்திருங்கள் — தேனீ பாதுகாப்பு'
    };
    const details = {
      en: 'Bee-toxic chemical during daytime hours (8:00 AM – 6:00 PM). Spray before 8 AM or after 6 PM.',
      hi: 'मधुमक्खियों के लिए हानिकारक दवा — सुबह 8 से पहले या शाम 6 बजे के बाद ही छिड़कें।',
      bn: 'মৌমাছির জন্য ক্ষতিকর ওষুধ — সকাল ৮টার আগে বা সন্ধ্যা ৬টার পর স্প্রে করুন।',
      hinglish: 'Madhumakkhi ke liye khatarnak dawa — subah 8 se pehle ya shaam 6 ke baad spray karein.',
      mr: 'मधमाशांसाठी घातक औषध — सकाळी ८ पूर्वी किंवा संध्याकाळी ६ नंतर फवारणी करा.',
      te: 'తేనెటీగలకు ప్రమాదకరమైన మందు — ఉదయం 8 లోపు లేదా సాయంత్రం 6 తర్వాత స్ప్రే చేయండి.',
      ta: 'தேனீக்களுக்கு ஆபத்தான மருந்து — காலை 8 முன் அல்லது மாலை 6 பின் தெளிக்கவும்.'
    };
    const msgs = {
      en: 'WAIT FOR EVENING: This chemical is toxic to honeybees — wait until after 6 PM when bees return to their hives.',
      hi: 'शाम तक रुकें: यह दवा मधुमक्खियों के लिए खतरनाक है — शाम 6 बजे के बाद ही छिड़काव करें।',
      bn: 'সন্ধ্যা পর্যন্ত অপেক্ষা করুন: এই ওষুধ মৌমাছির জন্য ক্ষতিকর — সন্ধ্যা ৬টার পর স্প্রে করুন।',
      hinglish: 'WAIT FOR EVENING: Ye dawa madhumakkhi ke liye khatarnak hai — shaam 6 baje ke baad hi spray karein.',
      mr: 'संध्याकाळपर्यंत थांबा: हे औषध मधमाशांसाठी घातक आहे — संध्याकाळी ६ नंतरच फवारणी करा.',
      te: 'సాయంత్రం వరకు ఆగండి: ఈ మందు తేనెటీగలకు ప్రమాదకరం — సాయంత్రం 6 తర్వాత మాత్రమే స్ప్రే చేయండి.',
      ta: 'மாலை வரை காத்திருங்கள்: இந்த மருந்து தேனீக்களுக்கு ஆபத்தானது — மாலை 6 மணிக்குப் பிறகு தெளிக்கவும்.'
    };
    return {
      light: TRAFFIC_LIGHT.AMBER,
      status: 'WAIT FOR EVENING',
      binaryDecision: 'WAIT_FOR_EVENING',
      reasonCode: 'bee_pollinator_protection',
      rainProbPercent: rainProb,
      rainMm: rainRate,
      windSpeedKmh: wind,
      windGustsKmh: gusts,
      cycloneRisk: false,
      beeToxic: true,
      headline: headlines[lang] || headlines.en,
      detail: details[lang] || details.en,
      spokenAdvisory: msgs[lang] || msgs.en,
      nextStep: buildTimedNextStep({ kind: 'weather_amber', lang })
    };
  }

  if (rainProb >= 20 || wind >= 10) {
    const headlines = {
      en: 'CAUTION — Spray With Care',
      hi: 'सावधानी — संभलकर छिड़काव करें',
      bn: 'সতর্কতা — সাবধানে স্প্রে করুন',
      hinglish: 'CAUTION — Sambhal kar spray karein',
      mr: 'सावधानता — काळजीपूर्वक फवारणी करा',
      te: 'జాగ్రత్త — జాగ్రత్తగా స్ప్రే చేయండి',
      ta: 'கவனம் — எச்சரிக்கையுடன் தெளிக்கவும்'
    };
    const details = {
      en: `Wind ${wind} km/h · Rain chance ${rainProb}%. Avoid spraying against the wind.`,
      hi: `हवा ${wind} km/h · बारिश ${rainProb}%। हवा के विपरीत छिड़काव न करें।`,
      bn: `বাতাস ${wind} km/h · বৃষ্টির সম্ভাবনা ${rainProb}%। বাতাসের বিপরীতে স্প্রে করবেন না।`,
      hinglish: `Hawa ${wind} km/h · Baarish chance ${rainProb}%। Hawa ke against spray na karein.`,
      mr: `वारा ${wind} km/h · पाऊस ${rainProb}%। वाऱ्याच्या दिशेनेच फवारणी करा.`,
      te: `గాలి ${wind} km/h · వర్షం అవకాశం ${rainProb}%. గాలికి ఎదురుగా స్ప్రే చేయవద్దు.`,
      ta: `காற்று ${wind} km/h · மழை ${rainProb}%. காற்றுக்கு எதிர்திசையில் தெளிக்க வேண்டாம்.`
    };
    const msgs = {
      en: `CAUTION: Moderate breeze (${wind} km/h) or light cloud (${rainProb}% rain chance). Walk with the wind at your back.`,
      hi: `सावधानी: हल्की हवा (${wind} किमी/घंटा) या बादल (${rainProb}%) हैं। हवा की दिशा के साथ छिड़काव करें।`,
      bn: `সতর্কতা: মাঝারি বাতাস (${wind} কিমি/ঘণ্টা) বা হালকা মেঘ (${rainProb}%) আছে। বাতাসের অনুকূলে স্প্রে করুন।`,
      hinglish: `CAUTION: Hawa ${wind} km/h ya ${rainProb}% baarish chance hai — hawa ki disha mein hi spray karein.`,
      mr: `सावधानता: मध्यम वारा (${wind} किमी/तास) आहे. वाऱ्याच्या दिशेने फवारणी करा.`,
      te: `జాగ్రత్త: గాలి (${wind} కి.మీ/గం) కొంచెం ఉంది. గాలి వాటుకు అనుగుణంగా స్ప్రే చేయండి.`,
      ta: `கவனம்: மிதமான காற்று (${wind} கி.மீ/மணி) அல்லது மேகம் (${rainProb}%) உள்ளது. காற்றின் திசையில் தெளிக்கவும்.`
    };
    return {
      light: TRAFFIC_LIGHT.AMBER,
      status: 'CAUTION',
      binaryDecision: 'CAUTION',
      reasonCode: 'moderate_conditions',
      rainProbPercent: rainProb,
      rainMm: rainRate,
      windSpeedKmh: wind,
      windGustsKmh: gusts,
      cycloneRisk: false,
      beeToxic: Boolean(beeToxic),
      headline: headlines[lang] || headlines.en,
      detail: details[lang] || details.en,
      spokenAdvisory: msgs[lang] || msgs.en,
      nextStep: buildTimedNextStep({ kind: 'weather_amber', lang })
    };
  }

  const headlines = {
    en: 'SPRAY NOW — Good 4-Hour Window',
    hi: 'अभी छिड़काव करें — मौसम अनुकूल है',
    bn: 'এখনই স্প্রে করুন — ৪ ঘণ্টা আবহাওয়া অনুকূল',
    hinglish: 'SPRAY NOW — Mausam bilkul saaf hai',
    mr: 'आता फवारणी करा — हवामान अनुकूल आहे',
    te: 'ఇప్పుడే స్ప్రే చేయండి — 4 గంటలు అనుకూల వాతావరణం',
    ta: 'இப்போது தெளிக்கலாம் — நல்ல வானிலை'
  };
  const details = {
    en: `Rain probability ${rainProb}% · Wind ${wind} km/h.`,
    hi: `बारिश की संभावना ${rainProb}% · हवा ${wind} km/h।`,
    bn: `বৃষ্টির সম্ভাবনা ${rainProb}% · বাতাস ${wind} km/h।`,
    hinglish: `Baarish chance ${rainProb}% · Hawa ${wind} km/h.`,
    mr: `पाऊस शक्यता ${rainProb}% · वारा ${wind} km/h.`,
    te: `వర్షం అవకాశం ${rainProb}% · గాలి ${wind} km/h.`,
    ta: `மழை வாய்ப்பு ${rainProb}% · காற்று ${wind} km/h.`
  };
  const msgs = {
    en: `SPRAY NOW: Clear 4-hour spray window (${rainProb}% rain chance, calm ${wind} km/h wind).`,
    hi: `अभी छिड़काव करें: अगले 4 घंटे मौसम साफ है (${rainProb}% बारिश, शांत हवा ${wind} किमी/घंटा)।`,
    bn: `এখনই স্প্রে করতে পারেন: আগামী ৪ ঘণ্টা আবহাওয়া পরিষ্কার (${rainProb}% বৃষ্টি, বাতাস ${wind} কিমি/ঘণ্টা)।`,
    hinglish: `SPRAY NOW: Agle 4 ghante mausam saaf hai (${rainProb}% rain, shaant hawa ${wind} km/h).`,
    mr: `आता फवारणी करा: पुढील ४ तास हवामान स्वच्छ आहे (${rainProb}% पाऊस, वारा ${wind} किमी/तास).`,
    te: `ఇప్పుడే స్ప్రే చేయండి: వచ్చే 4 గంటలు వాతావరణం అనుకూలంగా ఉంది (${rainProb}% వర్షం, గాలి ${wind} కి.మీ/గం).`,
    ta: `இப்போது தெளிக்கலாம்: அடுத்த 4 மணி நேரத்திற்கு வானிலை தெளிவாக உள்ளது (${rainProb}% மழை, காற்று ${wind} கி.மீ/மணி).`
  };
  return {
    light: TRAFFIC_LIGHT.GREEN,
    status: 'SPRAY NOW',
    binaryDecision: 'SPRAY_NOW',
    reasonCode: 'clear_window',
    rainProbPercent: rainProb,
    rainMm: rainRate,
    windSpeedKmh: wind,
    windGustsKmh: gusts,
    cycloneRisk: false,
    beeToxic: Boolean(beeToxic),
    headline: headlines[lang] || headlines.en,
    detail: details[lang] || details.en,
    spokenAdvisory: msgs[lang] || msgs.en,
    nextStep: buildTimedNextStep({ kind: 'weather_clear', lang })
  };
}
