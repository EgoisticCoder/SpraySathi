import type { LangCode } from '../types/spray';

export const LANG_META: Record<LangCode, { label: string; speechCode: string }> = {
  en: { label: 'English', speechCode: 'en-IN' },
  hi: { label: 'हिन्दी', speechCode: 'hi-IN' },
  bn: { label: 'বাংলা', speechCode: 'bn-IN' }
};

export interface UiStrings {
  appName: string;
  pilotBadge: string;
  verifyLabelNote: string;
  navHome: string;
  navScan: string;
  navCatalog: string;
  navWeather: string;
  navDiary: string;
  speakPrompt: string;
  listening: string;
  searchPlaceholder: string;
  scanBottleBtn: string;
  checkDoseBtn: string;
  tankSize: string;
  chooseCrop: string;
  chooseDisease: string;
  safeToSpray: string;
  waitWindow: string;
  doNotSpray: string;
  bannedTitle: string;
  expiredTitle: string;
  bannedSub: string;
  expiredSub: string;
  callKcc: string;
  callSos: string;
  saveDiary: string;
  savedToDiary: string;
  exportCsv: string;
  exportJson: string;
  settings: string;
  darkMode: string;
  lightMode: string;
  language: string;
  offlineReady: string;
  offlineMode: string;
  agronomistAccordion: string;
  sourceLedger: string;
  asOn: string;
  nextWindow: string;
  gridDisclaimer: string;
  useGps: string;
  cachedPrefix: string;
  standUpwind: string;
  phiLabel: string;
  days: string;
  capsLabel: string;
  syringeWarn: string;
  glareWarn: string;
  mismatchWarn: string;
  fallbackManual: string;
  emptyDiary: string;
  memoryTitle: string;
  memoryDescription: string;
  memoryEnable: string;
  memoryDisable: string;
  memoryUnavailable: string;
  memoryForget: string;
  memoryRecall: string;
  memoryEmpty: string;
  spendLabel: string;
  tanksLabel: string;
  repeatWarningTitle: string;
  repeatWarningBody: string;
}

export const UI_STRINGS: Record<LangCode, UiStrings> = {
  en: {
    appName: 'Spray Sathi',
    pilotBadge: 'Pilot Decision-Support — Verify with Bottle Label',
    verifyLabelNote: 'Always double-check dose and waiting period on the printed bottle label.',
    navHome: 'Home',
    navScan: 'Scan',
    navCatalog: 'Medicines',
    navWeather: 'Weather',
    navDiary: 'Diary',
    speakPrompt: 'Tap & Speak',
    listening: 'Listening… say medicine, crop, and tank size',
    searchPlaceholder: 'Search bottle or name…',
    scanBottleBtn: 'Scan Bottle QR / Label',
    checkDoseBtn: 'Check Safe Dose',
    tankSize: 'Sprayer Tank Size',
    chooseCrop: 'Select Crop',
    chooseDisease: 'Disease / Pest',
    safeToSpray: 'SAFE TO SPRAY NOW',
    waitWindow: 'WAIT — BETTER WINDOW',
    doNotSpray: 'DO NOT SPRAY',
    bannedTitle: 'STOP — Banned or Restricted Chemical',
    expiredTitle: 'STOP — Expired Bottle',
    bannedSub: 'Do not open, mix, or spray this product. Zero dosage shown for your safety.',
    expiredSub: 'This bottle has passed its expiry date. Zero dosage shown — dispose safely or return to dealer.',
    callKcc: 'Call Kisan Call Centre 1800-180-1551',
    callSos: 'Emergency 108',
    saveDiary: 'Save to Spray Diary',
    savedToDiary: 'Saved locally in your Spray Diary',
    exportCsv: 'Export CSV',
    exportJson: 'Export JSON',
    settings: 'Settings',
    darkMode: 'Evening Dark Mode',
    lightMode: 'Daylight Mode',
    language: 'Language',
    offlineReady: 'Offline Ready',
    offlineMode: 'Offline Snapshot',
    agronomistAccordion: 'For Agronomists & Officers',
    sourceLedger: 'Source & Citation Ledger',
    asOn: 'As on',
    nextWindow: 'Next suitable 2-hour window',
    gridDisclaimer: 'Gridded forecast (~10 m height, ~5–11 km grid) is guidance; actual field wind and rain override.',
    useGps: 'Use GPS',
    cachedPrefix: 'Cached',
    standUpwind: 'Stand upwind while spraying',
    phiLabel: 'Wait before harvest',
    days: 'days',
    capsLabel: 'Bottle caps (10 mL/g each)',
    syringeWarn: 'Use a graduated 5 mL syringe — under 1/5 cap!',
    glareWarn: 'Glare or blur detected — tilt bottle into shade and hold steady.',
    mismatchWarn: 'QR and printed date do not match — inspect for old stock or tampering',
    fallbackManual: 'Label scratched? Search by name or speak instead.',
    emptyDiary: 'No sprays saved yet. Save a confirmed spray to track safe harvest dates and expenses.',
    memoryTitle: 'Geniffy farm memory',
    memoryDescription: 'With your consent, confirmed spray diary entries are saved to your private farm memory for future recall.',
    memoryEnable: 'Remember future sprays online',
    memoryDisable: 'Stop online memory',
    memoryUnavailable: 'Geniffy is not configured right now. Your diary stays on this phone.',
    memoryForget: 'Forget online farm memory',
    memoryRecall: 'Recall farm memory',
    memoryEmpty: 'No online farm notes found yet.',
    spendLabel: 'Shop spend (₹, optional)',
    tanksLabel: 'Tanks sprayed',
    repeatWarningTitle: 'Same medicine type sprayed recently',
    repeatWarningBody: 'Spraying the same type within 21 days weakens control and wastes money. Consider a different option.'
  },
  hi: {
    appName: 'स्प्रे साथी',
    pilotBadge: 'पायलट सहायता — बोतल के लेबल से ज़रूर मिलाएं',
    verifyLabelNote: 'हमेशा बोतल पर छपे लेबल से मात्रा और कटाई की प्रतीक्षा अवधि की पुष्टि करें।',
    navHome: 'होम',
    navScan: 'स्कैन',
    navCatalog: 'दवाइयाँ',
    navWeather: 'मौसम',
    navDiary: 'डायरी',
    speakPrompt: 'बोलकर पूछें',
    listening: 'सुन रहा हूँ… दवा, फसल और टंकी का साइज बोलें',
    searchPlaceholder: 'ब्रांड (जैसे डाइथेन, कोराजेन) या देसी नाम खोजें…',
    scanBottleBtn: 'बोतल QR / लेबल स्कैन करें',
    checkDoseBtn: 'सही मात्रा देखें',
    tankSize: 'स्प्रे टंकी का साइज',
    chooseCrop: 'फसल चुनें',
    chooseDisease: 'रोग / कीट',
    safeToSpray: 'अभी छिड़काव सुरक्षित है',
    waitWindow: 'रुकें — बेहतर समय आगे है',
    doNotSpray: 'छिड़काव न करें',
    bannedTitle: 'रुकें — प्रतिबंधित या सीमित दवा',
    expiredTitle: 'रुकें — दवा की तारीख़ निकल चुकी है',
    bannedSub: 'इस बोतल को न खोलें, न मिलाएं और न छिड़कें। सुरक्षा के लिए कोई मात्रा नहीं दिखाई जा रही।',
    expiredSub: 'इस बोतल की एक्सपायरी निकल चुकी है। सुरक्षा के लिए कोई मात्रा नहीं दिखाई जा रही।',
    callKcc: 'किसान कॉल सेंटर 1800-180-1551 पर कॉल करें',
    callSos: 'आपातकाल 108',
    saveDiary: 'स्प्रे डायरी में सहेजें',
    savedToDiary: 'आपकी स्प्रे डायरी में सुरक्षित सहेजा गया',
    exportCsv: 'CSV डाउनलोड',
    exportJson: 'JSON डाउनलोड',
    settings: 'सेटिंग्स',
    darkMode: 'शाम का डार्क मोड',
    lightMode: 'दिन का उजाला मोड',
    language: 'भाषा',
    offlineReady: 'ऑफलाइन तैयार',
    offlineMode: 'ऑफलाइन डेटा',
    agronomistAccordion: 'कृषि अधिकारियों व विशेषज्ञों के लिए',
    sourceLedger: 'स्रोत एवं प्रमाण विवरण',
    asOn: 'दिनांक',
    nextWindow: 'अगला उपयुक्त 2-घंटे का समय',
    gridDisclaimer: 'मौसम अनुमान (~10 मी ऊँचाई, ~5–11 किमी ग्रिड) केवल मार्गदर्शन है; खेत की असल स्थिति सर्वोपरि है।',
    useGps: 'GPS लोकेशन लें',
    cachedPrefix: 'कैश किया गया',
    standUpwind: 'हवा की दिशा में पीठ रखकर छिड़काव करें',
    phiLabel: 'कटाई से पहले प्रतीक्षा',
    days: 'दिन',
    capsLabel: 'बोतल के ढक्कन (10 मि.ली./ग्राम प्रति ढक्कन)',
    syringeWarn: '5 मि.ली. सिरिंज से मापें — 1/5 ढक्कन से कम है!',
    glareWarn: 'चमक या धुंधलापन मिला — बोतल को छाँव में तिरछा पकड़ें।',
    mismatchWarn: 'QR और छपी तारीख़ मेल नहीं खाती — पुरानी या छेड़छाड़ की गई बोतल की जांच करें',
    fallbackManual: 'लेबल मिटा हुआ है? नाम से खोजें या बोलकर चुनें।',
    emptyDiary: 'अभी कोई छिड़काव सहेजा नहीं गया है। कटाई की तारीख़ और खर्च याद रखने के लिए सहेजें।',
    memoryTitle: 'Geniffy खेत की याददाश्त',
    memoryDescription: 'आपकी सहमति से, पुष्टि किए गए स्प्रे डायरी रिकॉर्ड आगे याद रखने के लिए निजी खेत की याददाश्त में सहेजे जाएंगे।',
    memoryEnable: 'आगे के स्प्रे ऑनलाइन याद रखें',
    memoryDisable: 'ऑनलाइन याददाश्त बंद करें',
    memoryUnavailable: 'अभी Geniffy उपलब्ध नहीं है। आपकी डायरी इसी फोन में रहेगी।',
    memoryForget: 'ऑनलाइन खेत की याददाश्त मिटाएं',
    memoryRecall: 'खेत की याददाश्त देखें',
    memoryEmpty: 'ऑनलाइन खेत की कोई जानकारी अभी नहीं मिली।',
    spendLabel: 'खर्च (₹, वैकल्पिक)',
    tanksLabel: 'कितनी टंकियाँ छिड़कीं',
    repeatWarningTitle: 'हाल ही में यही तरह की दवा छिड़की गई थी',
    repeatWarningBody: '21 दिन में बार-बार एक ही तरह की दवा डालने से असर कम होता है। दूसरी दवा चुनें।'
  },
  bn: {
    appName: 'স্প্রে সাথী',
    pilotBadge: 'পাইলট সহায়তা — বোতলের লেবেল দেখে মিলিয়ে নিন',
    verifyLabelNote: 'সবসময় ছাপা লেবেল থেকে মাত্রা এবং ফসল তোলার অপেক্ষার দিন যাচাই করুন।',
    navHome: 'হোম',
    navScan: 'স্ক্যান',
    navCatalog: 'ওষুধ',
    navWeather: 'আবহাওয়া',
    navDiary: 'ডায়েরি',
    speakPrompt: 'ট্যাপ করে বলুন',
    listening: 'শুনছি… ওষুধ, ফসল আর ট্যাংকের মাপ বলুন',
    searchPlaceholder: 'ব্র্যান্ড (যেমন ডাইথেন, কোরাজেন) বা স্থানীয় নাম খুঁজুন…',
    scanBottleBtn: 'বোতল QR / লেবেল স্ক্যান করুন',
    checkDoseBtn: 'সঠিক মাত্রা দেখুন',
    tankSize: 'স্প্রে ট্যাংকের মাপ',
    chooseCrop: 'ফসল বেছে নিন',
    chooseDisease: 'রোগ / পোকা',
    safeToSpray: 'এখন স্প্রে করা নিরাপদ',
    waitWindow: 'অপেক্ষা করুন — ভালো সময় আসছে',
    doNotSpray: 'স্প্রে করবেন না',
    bannedTitle: 'থামুন — নিষিদ্ধ বা সীমিত ওষুধ',
    expiredTitle: 'থামুন — মেয়াদ উত্তীর্ণ বোতল',
    bannedSub: 'এই বোতল খুলবেন না, মেশাবেন না বা স্প্রে করবেন না। নিরাপত্তার জন্য কোনো মাত্রা দেখানো হচ্ছে না।',
    expiredSub: 'এই বোতলের মেয়াদ শেষ। নিরাপত্তার জন্য কোনো মাত্রা দেখানো হচ্ছে না।',
    callKcc: 'কিষান কল সেন্টার 1800-180-1551 নম্বরে কল করুন',
    callSos: 'জরুরি 108',
    saveDiary: 'স্প্রে ডায়েরিতে সেভ করুন',
    savedToDiary: 'আপনার স্প্রে ডায়েরিতে সেভ হয়েছে',
    exportCsv: 'CSV ডাউনলোড',
    exportJson: 'JSON ডাউনলোড',
    settings: 'সেটিংস',
    darkMode: 'সন্ধ্যার ডার্ক মোড',
    lightMode: 'দিনের উজ্জ্বল মোড',
    language: 'ভাষা',
    offlineReady: 'অফলাইনেও চলে',
    offlineMode: 'অফলাইন ডেটা',
    agronomistAccordion: 'কৃষি আধিকারিক ও বিশেষজ্ঞদের জন্য',
    sourceLedger: 'উৎস ও প্রমাণ খাতা',
    asOn: 'তারিখ',
    nextWindow: 'পরবর্তী উপযুক্ত ২ ঘণ্টার সময়',
    gridDisclaimer: 'আবহাওয়ার পূর্বাভাস (~১০ মি উচ্চতা, ~৫–১১ কিমি গ্রিড) নির্দেশিকা মাত্র; জমির বাস্তব অবস্থা চূড়ান্ত।',
    useGps: 'GPS লোকেশন',
    cachedPrefix: 'সংরক্ষিত',
    standUpwind: 'বাতাসের অনুকূলে দাঁড়িয়ে স্প্রে করুন',
    phiLabel: 'ফসল তোলার আগে অপেক্ষা',
    days: 'দিন',
    capsLabel: 'বোতলের ঢাকনা (প্রতি ঢাকনা ১০ মি.লি./গ্রাম)',
    syringeWarn: '৫ মি.লি. সিরিঞ্জ দিয়ে মাপুন — ১/৫ ঢাকনারও কম!',
    glareWarn: 'আলো বা ঝাপসা দেখা যাচ্ছে — বোতল ছায়ায় কাত করে ধরুন।',
    mismatchWarn: 'QR ও ছাপা তারিখ মিলছে না — পুরনো বা নকল স্টক কিনা দেখুন',
    fallbackManual: 'লেবেল ঘষা? নাম লিখে খুঁজুন বা বলুন।',
    emptyDiary: 'এখনও কোনো স্প্রে সেভ করা হয়নি। ফসল তোলার নিরাপদ দিন ও খরচ মনে রাখতে সেভ করুন।',
    memoryTitle: 'Geniffy খামারের স্মৃতি',
    memoryDescription: 'আপনার সম্মতিতে নিশ্চিত স্প্রে ডায়েরির তথ্য ভবিষ্যতে মনে রাখার জন্য ব্যক্তিগত খামার স্মৃতিতে সেভ হবে।',
    memoryEnable: 'পরের স্প্রেগুলি অনলাইনে মনে রাখুন',
    memoryDisable: 'অনলাইন স্মৃতি বন্ধ করুন',
    memoryUnavailable: 'এখন Geniffy সেট আপ নেই। আপনার ডায়েরি এই ফোনেই থাকবে।',
    memoryForget: 'অনলাইন খামারের স্মৃতি মুছুন',
    memoryRecall: 'খামারের স্মৃতি দেখুন',
    memoryEmpty: 'এখনও অনলাইনে খামারের কোনো তথ্য পাওয়া যায়নি।',
    spendLabel: 'খরচ (₹, ঐচ্ছিক)',
    tanksLabel: 'কত ট্যাংক স্প্রে হয়েছে',
    repeatWarningTitle: 'সম্প্রতি একই ধরনের ওষুধ স্প্রে করা হয়েছে',
    repeatWarningBody: '২১ দিনের মধ্যে একই ধরনের ওষুধ দিলে কাজ কমে যায় ও টাকা নষ্ট হয়। অন্য ওষুধ বেছে নিন।'
  }
};
