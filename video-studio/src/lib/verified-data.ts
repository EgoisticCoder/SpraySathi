import verifiedDb from '../../../data/verified-pesticides.json';

export type SupportedLang = 'en' | 'hi' | 'bn' | 'hinglish' | 'mr' | 'te' | 'ta';
export type AvatarGender = 'male' | 'female';
export type ToxicityColor = 'red' | 'yellow' | 'blue' | 'green';

export interface VerifiedCropRule {
  crop: string;
  local_crop_names?: string[];
  target_pests?: string[];
  dose_per_liter: number;
  unit: 'g' | 'ml';
  waiting_period_days: number;
  rei_hours?: number;
  bee_toxic?: boolean;
  source_citation?: string;
  spray_notes?: string;
}

export interface VerifiedProduct {
  id: string;
  status: string;
  brand: string;
  popular_brands?: string[];
  active_ingredient: string;
  chemical: string;
  category: string;
  formulation_type: string;
  moa_group: string;
  rei_hours: number;
  bee_toxic: boolean;
  source_citation: string;
  toxicity_triangle: string;
  toxicity_color: string;
  localNames?: Record<string, string>;
  local_aliases?: Record<string, string[]>;
  what_it_is?: string;
  approved_crops?: VerifiedCropRule[];
  banned_crops?: string[];
  restriction_order?: string;
  safety_precautions?: string[];
  poisoning_first_aid?: string;
}

export interface CapBreakdown {
  exact: number;
  rawExact: number;
  quarterText: string;
  rounded: number | null;
}

export interface ResolvedDosageGuide {
  product: VerifiedProduct;
  productName: string;
  crop: string;
  cropLabel: string;
  tankLiters: number;
  perLiter: number;
  unit: 'g' | 'ml';
  unitLabel: string;
  total: number;
  caps: CapBreakdown | null;
  rawCaps: number;
  useSyringeWarning: boolean;
  phiDays: number;
  reiHours: number;
  beeToxic: boolean;
  moaGroup: string;
  sourceCitation: string;
  toxicityColor: ToxicityColor;
  toxicityTriangle: string;
  targetPests: string[];
  defaultHookText: string;
  formula: string;
}

export interface ResolvedBannedAlert {
  product: VerifiedProduct;
  productName: string;
  popularBrands: string[];
  slangAliases: string[];
  gazetteOrderShort: string;
  sourceCitation: string;
  restrictionOrder: string;
  fatalWarning: string;
  firstAid: string;
  toxicityColor: ToxicityColor;
  toxicityTriangle: string;
  kccNumber: string;
  ambulanceNumber: string;
  aiimsPoisonNumber: string;
}

const CROP_LABELS: Record<SupportedLang, Record<string, string>> = {
  en: { Potato: 'Potato', Tomato: 'Tomato', Chilli: 'Chilli', Brinjal: 'Brinjal', Okra: 'Okra', Cabbage: 'Cabbage', Onion: 'Onion', Paddy: 'Paddy', Wheat: 'Wheat', Cotton: 'Cotton', Mustard: 'Mustard' },
  hi: { Potato: 'आलू', Tomato: 'टमाटर', Chilli: 'मिर्च', Brinjal: 'बैंगन', Okra: 'भिंडी', Cabbage: 'पत्ता गोभी', Onion: 'प्याज', Paddy: 'धान', Wheat: 'गेहूँ', Cotton: 'कपास', Mustard: 'सरसों' },
  bn: { Potato: 'আলু', Tomato: 'টমেটো', Chilli: 'লঙ্কা', Brinjal: 'বেগুন', Okra: 'ঢেঁড়স', Cabbage: 'বাঁধাকপি', Onion: 'পেঁয়াজ', Paddy: 'ধান', Wheat: 'গম', Cotton: 'তুলা', Mustard: 'সরিষা' },
  hinglish: { Potato: 'Aloo', Tomato: 'Tamatar', Chilli: 'Mirchi', Brinjal: 'Baingan', Okra: 'Bhindi', Cabbage: 'Patta Gobhi', Onion: 'Pyaaz', Paddy: 'Dhan', Wheat: 'Gehu', Cotton: 'Kapas', Mustard: 'Sarson' },
  mr: { Potato: 'बटाटा', Tomato: 'टोमॅटो', Chilli: 'मिरची', Brinjal: 'वांगे', Okra: 'भेंडी', Cabbage: 'कोबी', Onion: 'कांदा', Paddy: 'भात', Wheat: 'गहू', Cotton: 'कापूस', Mustard: 'मोहरी' },
  te: { Potato: 'ఆలూ', Tomato: 'టొమాటో', Chilli: 'మిర్చి', Brinjal: 'వంకాయ', Okra: 'బెండకాయ', Cabbage: 'క్యాబేజీ', Onion: 'ఉల్లి', Paddy: 'వరి', Wheat: 'గోధుమ', Cotton: 'పత్తి', Mustard: 'ఆవాలు' },
  ta: { Potato: 'உருளை', Tomato: 'தக்காளி', Chilli: 'மிளகாய்', Brinjal: 'கத்தரி', Okra: 'வெண்டை', Cabbage: 'முட்டைகோஸ்', Onion: 'வெங்காயம்', Paddy: 'நெல்', Wheat: 'கோதுமை', Cotton: 'பருத்தி', Mustard: 'கடுகு' },
};

const UNIT_LABELS: Record<SupportedLang, { g: string; ml: string }> = {
  en: { g: 'g', ml: 'ml' },
  hi: { g: 'ग्राम', ml: 'मिली' },
  bn: { g: 'গ্রাম', ml: 'মিলি' },
  hinglish: { g: 'g', ml: 'ml' },
  mr: { g: 'ग्रॅम', ml: 'मिली' },
  te: { g: 'గ్రా', ml: 'మి.లీ' },
  ta: { g: 'கி', ml: 'மி.லி' },
};

export const UI_COPY: Record<SupportedLang, {
  verifiedPill: string;
  listeningLabel: string;
  speakingLabel: string;
  inTankLabel: (tank: number) => string;
  tankBadge: (tank: number) => string;
  capSingular: string;
  capPlural: string;
  syringeBadge: string;
  timingTitle: string;
  timingBest: string;
  timingBee: string;
  timingAvoid: string;
  phiHeading: string;
  daysUpper: string;
  waitHarvest: (days: number) => string;
  reiLabel: (hours: number) => string;
  gloves: string;
  mask: string;
  withWind: string;
  ctaTitle: string;
  ctaSub: string;
  scanFree: string;
  stopBanner: string;
  dangerLabel: string;
  bannedBadge: string;
  noAntidote: string;
  legalBanLabel: string;
  callKcc: string;
  emergency108: string;
  poisonAiims: string;
  verifyQrPrompt: string;
}> = {
  en: {
    verifiedPill: 'CIBRC VERIFIED DOSE',
    listeningLabel: 'Listening to farmer…',
    speakingLabel: 'Spray Sathi Speaking',
    inTankLabel: (t) => `in ${t}L Tank`,
    tankBadge: (t) => `${t}L TANK`,
    capSingular: 'Bottle Cap',
    capPlural: 'Bottle Caps',
    syringeBadge: 'Use Syringe — less than 1/5 cap!',
    timingTitle: 'BEST SPRAY WINDOW',
    timingBest: 'Morning before 8 AM or Evening after 4 PM',
    timingBee: 'Bee-Safe Rule: Spray ONLY Evening after 6 PM',
    timingAvoid: 'Avoid wind ≥ 15 km/h & rain ≥ 35%',
    phiHeading: 'PRE-HARVEST WAIT (PHI)',
    daysUpper: 'DAYS',
    waitHarvest: (d) => `Wait ${d} Days Before Harvest`,
    reiLabel: (h) => `Re-Entry Wait: ${h} hrs`,
    gloves: 'Gloves',
    mask: 'Mask',
    withWind: 'Spray with Wind',
    ctaTitle: 'Speak free in the field — Spray Sathi',
    ctaSub: '100% Offline • Zero-LLM Dosage Math',
    scanFree: 'Scan to open free PWA',
    stopBanner: 'STOP — DO NOT SPRAY',
    dangerLabel: 'FATAL DANGER • BANNED',
    bannedBadge: 'NATIONWIDE BAN',
    noAntidote: 'NO KNOWN ANTIDOTE',
    legalBanLabel: 'GAZETTE PROHIBITION ORDER',
    callKcc: 'KISAN CALL CENTRE (TOLL-FREE)',
    emergency108: 'AMBULANCE',
    poisonAiims: 'AIIMS Poison Info: 1800-116-117',
    verifyQrPrompt: 'Scan to check safe legal alternatives',
  },
  bn: {
    verifiedPill: 'CIBRC যাচাইকৃত মাত্রা',
    listeningLabel: 'কৃষকের কথা শুনছি…',
    speakingLabel: 'স্প্রে সাথী বলছেন',
    inTankLabel: (t) => `${t} লিটার ট্যাংকে`,
    tankBadge: (t) => `${t} লিটার ট্যাংক`,
    capSingular: 'বোতলের ঢাকনা',
    capPlural: 'বোতলের ঢাকনা',
    syringeBadge: 'সিরিঞ্জ ব্যবহার করুন — ১/৫ ঢাকনার কম!',
    timingTitle: 'স্প্রে করার সেরা সময়',
    timingBest: 'সকাল ৮টার আগে অথবা বিকেল ৪টার পরে',
    timingBee: 'মৌমাছি সুরক্ষা: সন্ধ্যা ৬টার পরে স্প্রে করুন',
    timingAvoid: 'বাতাস ≥ ১৫ km/h বা বৃষ্টি ≥ ৩৫% হলে স্প্রে নয়',
    phiHeading: 'ফসল তোলার অপেক্ষার সময় (PHI)',
    daysUpper: 'দিন',
    waitHarvest: (d) => `ফসল তোলার আগে ${d} দিন অপেক্ষা করুন`,
    reiLabel: (h) => `মাঠে প্রবেশ নিষেধ: ${h} ঘণ্টা`,
    gloves: 'দস্তানা',
    mask: 'মাস্ক',
    withWind: 'বাতাসের দিকে স্প্রে',
    ctaTitle: 'মাঠে বিনামূল্যে কথা বলুন — স্প্রে সাথী',
    ctaSub: 'Speak free in the field — Spray Sathi',
    scanFree: 'বিনামূল্যে ব্যবহার করতে স্ক্যান করুন',
    stopBanner: 'থামুন — স্প্রে করবেন না',
    dangerLabel: 'প্রাণঘাতী বিপদ • নিষিদ্ধ',
    bannedBadge: 'সারা ভারতে নিষিদ্ধ',
    noAntidote: 'কোনো প্রতিষেধক নেই (NO ANTIDOTE)',
    legalBanLabel: 'সরকারি গেজেট নিষেধাজ্ঞা',
    callKcc: 'কিষাণ কল সেন্টার (টোল-ফ্রি)',
    emergency108: 'অ্যাম্বুলেন্স',
    poisonAiims: 'AIIMS বিষ সহায়তা: 1800-116-117',
    verifyQrPrompt: 'নিরাপদ বিকল্প দেখতে স্ক্যান করুন',
  },
  hi: {
    verifiedPill: 'CIBRC सत्यापित मात्रा',
    listeningLabel: 'किसान की बात सुन रहे हैं…',
    speakingLabel: 'स्प्रे साथी बोल रहे हैं',
    inTankLabel: (t) => `${t} लीटर टंकी में`,
    tankBadge: (t) => `${t} लीटर टंकी`,
    capSingular: 'बोतल का ढक्कन',
    capPlural: 'बोतल के ढक्कन',
    syringeBadge: 'सिरिंज से नापें — 1/5 ढक्कन से कम!',
    timingTitle: 'छिड़काव का सही समय',
    timingBest: 'सुबह 8 बजे से पहले या शाम 4 बजे के बाद',
    timingBee: 'मधुमक्खी सुरक्षा: शाम 6 बजे के बाद ही छिड़कें',
    timingAvoid: 'तेज़ हवा ≥ 15 km/h या बारिश ≥ 35% में न छिड़कें',
    phiHeading: 'कटाई प्रतीक्षा अवधि (PHI)',
    daysUpper: 'दिन',
    waitHarvest: (d) => `कटाई से पहले ${d} दिन रुकें`,
    reiLabel: (h) => `खेत में प्रवेश रोक: ${h} घंटे`,
    gloves: 'दस्ताने',
    mask: 'मास्क',
    withWind: 'हवा के साथ छिड़काव',
    ctaTitle: 'खेत में मुफ्त बोलें — स्प्रे साथी',
    ctaSub: 'Speak free in the field — Spray Sathi',
    scanFree: 'मुफ्त ऐप खोलने के लिए स्कैन करें',
    stopBanner: 'रुकें — छिड़काव न करें',
    dangerLabel: 'जानलेवा खतरा • प्रतिबंधित',
    bannedBadge: 'पूरे भारत में प्रतिबंधित',
    noAntidote: 'कोई एंटीडोट नहीं (NO ANTIDOTE)',
    legalBanLabel: 'सरकारी राजपत्र प्रतिबंध आदेश',
    callKcc: 'किसान कॉल सेंटर (टोल-फ्री)',
    emergency108: 'एम्बुलेंस',
    poisonAiims: 'AIIMS विष केंद्र: 1800-116-117',
    verifyQrPrompt: 'सुरक्षित विकल्प देखने के लिए स्कैन करें',
  },
  hinglish: {
    verifiedPill: 'CIBRC VERIFIED DOSE',
    listeningLabel: 'Kisan ki baat sun rahe hain…',
    speakingLabel: 'Spray Sathi Speaking',
    inTankLabel: (t) => `${t}L Tank mein`,
    tankBadge: (t) => `${t}L TANK`,
    capSingular: 'Bottle Cap',
    capPlural: 'Bottle Caps',
    syringeBadge: 'Use syringe — less than 1/5 cap!',
    timingTitle: 'SPRAY KA SAHI TIME',
    timingBest: 'Subah 8 AM se pehle ya Shaam 4 PM ke baad',
    timingBee: 'Bee Alert: Sirf shaam 6 PM ke baad spray karein',
    timingAvoid: 'Tez hawa ≥ 15 km/h aur baarish ≥ 35% mein ruko',
    phiHeading: 'PRE-HARVEST WAIT (PHI)',
    daysUpper: 'DAYS',
    waitHarvest: (d) => `Harvest se pehle ${d} din ruko`,
    reiLabel: (h) => `Khet mein entry wait: ${h} hrs`,
    gloves: 'Gloves',
    mask: 'Mask',
    withWind: 'Hawa ke Saath',
    ctaTitle: 'Khet mein free bolo — Spray Sathi',
    ctaSub: 'Speak free in the field — Spray Sathi',
    scanFree: 'Free app kholne ke liye scan karein',
    stopBanner: 'RUKO — SPRAY MAT KARO',
    dangerLabel: 'JAANLEVA KHATRA • BANNED',
    bannedBadge: 'PORE BHARAT MEIN BANNED',
    noAntidote: 'KOI ANTIDOTE NAHI (FATAL)',
    legalBanLabel: 'GAZETTE PROHIBITION ORDER',
    callKcc: 'KISAN CALL CENTRE (TOLL-FREE)',
    emergency108: 'AMBULANCE',
    poisonAiims: 'AIIMS Poison Info: 1800-116-117',
    verifyQrPrompt: 'Safe legal options dekhne ke liye scan karein',
  },
  mr: {
    verifiedPill: 'CIBRC प्रमाणित मात्रा',
    listeningLabel: 'शेतकऱ्याचे ऐकत आहे…',
    speakingLabel: 'स्प्रे साथी बोलत आहे',
    inTankLabel: (t) => `${t} लिटर टाकीत`,
    tankBadge: (t) => `${t} लिटर टाकी`,
    capSingular: 'बाटलीचे झाकण',
    capPlural: 'बाटलीची झाकणे',
    syringeBadge: 'सिरिंज वापरा — 1/5 झाकणापेक्षा कमी!',
    timingTitle: 'फवारणीची योग्य वेळ',
    timingBest: 'सकाळी ८ पूर्वी किंवा संध्याकाळी ४ नंतर',
    timingBee: 'मधमाशी सुरक्षा: संध्याकाळी ६ नंतर फवारा',
    timingAvoid: 'वारा ≥ 15 km/h किंवा पाऊस ≥ 35% टाळा',
    phiHeading: 'काढणी प्रतीक्षा काळ (PHI)',
    daysUpper: 'दिवस',
    waitHarvest: (d) => `काढणीपूर्वी ${d} दिवस थांबा`,
    reiLabel: (h) => `शेतात प्रवेश थांबा: ${h} तास`,
    gloves: 'हातमोजे',
    mask: 'मास्क',
    withWind: 'वाऱ्याच्या दिशेने',
    ctaTitle: 'शेतात मोफत बोला — स्प्रे साथी',
    ctaSub: 'Speak free in the field — Spray Sathi',
    scanFree: 'मोफत अ‍ॅपसाठी स्कॅन करा',
    stopBanner: 'थांबा — फवारणी करू नका',
    dangerLabel: 'जीवघेणा धोका • बंदी',
    bannedBadge: 'देशभरात बंदी',
    noAntidote: 'कोणताही उतारा नाही (NO ANTIDOTE)',
    legalBanLabel: 'सरकारी राजपत्र बंदी आदेश',
    callKcc: 'किसान कॉल सेंटर (टोल-फ्री)',
    emergency108: 'रुग्णवाहिका',
    poisonAiims: 'AIIMS विष माहिती: 1800-116-117',
    verifyQrPrompt: 'सुरक्षित पर्यायासाठी स्कॅन करा',
  },
  te: {
    verifiedPill: 'CIBRC నిర్ధారిత మోతాదు',
    listeningLabel: 'రైతు మాట వింటున్నాం…',
    speakingLabel: 'స్ప్రే సాథీ చెబుతున్నారు',
    inTankLabel: (t) => `${t}L ట్యాంక్‌లో`,
    tankBadge: (t) => `${t}L ట్యాంక్`,
    capSingular: 'బాటిల్ మూత',
    capPlural: 'బాటిల్ మూతలు',
    syringeBadge: 'సిరంజి వాడండి — 1/5 మూత కంటే తక్కువ!',
    timingTitle: 'స్ప్రే చేయడానికి ఉత్తమ సమయం',
    timingBest: 'ఉదయం 8 లోపు లేదా సాయంత్రం 4 తర్వాత',
    timingBee: 'తేనెటీగల రక్షణ: సాయంత్రం 6 తర్వాతే స్ప్రే చేయండి',
    timingAvoid: 'గాలి ≥ 15 km/h లేదా వర్షం ≥ 35% లో ఆపండి',
    phiHeading: 'కోతకు ముందు విరామం (PHI)',
    daysUpper: 'రోజులు',
    waitHarvest: (d) => `కోతకు ముందు ${d} రోజులు ఆగండి`,
    reiLabel: (h) => `పొలం ప్రవేశ వేచి: ${h} గం`,
    gloves: 'గ్లౌజులు',
    mask: 'మాస్క్',
    withWind: 'గాలి వాటున స్ప్రే',
    ctaTitle: 'పొలంలో ఉచితంగా మాట్లాడండి — స్ప్రే సాథీ',
    ctaSub: 'Speak free in the field — Spray Sathi',
    scanFree: 'ఉచిత యాప్ కోసం స్కాన్ చేయండి',
    stopBanner: 'ఆపండి — స్ప్రే చేయవద్దు',
    dangerLabel: 'ప్రాణాంతక ప్రమాదం • నిషేధం',
    bannedBadge: 'దేశవ్యాప్త నిషేధం',
    noAntidote: 'విరుగుడు మందు లేదు (NO ANTIDOTE)',
    legalBanLabel: 'గెజిట్ నిషేధ ఉత్తర్వు',
    callKcc: 'కిసాన్ కాల్ సెంటర్ (టోల్-ఫ్రీ)',
    emergency108: 'అంబులెన్స్',
    poisonAiims: 'AIIMS పాయిజన్ హెల్ప్: 1800-116-117',
    verifyQrPrompt: 'సురక్షిత ప్రత్యామ్నాయాల కోసం స్కాన్ చేయండి',
  },
  ta: {
    verifiedPill: 'CIBRC சரிபார்க்கப்பட்ட அளவு',
    listeningLabel: 'விவசாயி பேசுவதைக் கேட்கிறேன்…',
    speakingLabel: 'ஸ்ப்ரே சாதி பேசுகிறது',
    inTankLabel: (t) => `${t}L தொட்டியில்`,
    tankBadge: (t) => `${t}L தொட்டி`,
    capSingular: 'பாட்டில் மூடி',
    capPlural: 'பாட்டில் மூடிகள்',
    syringeBadge: 'சிரிஞ்ச் பயன்படுத்துங்கள் — 1/5 மூடிக்குக் குறைவு!',
    timingTitle: 'தெளிக்க சிறந்த நேரம்',
    timingBest: 'காலை 8 மணிக்கு முன் அல்லது மாலை 4 மணிக்குப் பின்',
    timingBee: 'தேனீ பாதுகாப்பு: மாலை 6 மணிக்குப் பின் தெளிக்கவும்',
    timingAvoid: 'காற்று ≥ 15 km/h, மழை ≥ 35% தவிர்க்கவும்',
    phiHeading: 'அறுவடைக் காத்திருப்பு (PHI)',
    daysUpper: 'நாட்கள்',
    waitHarvest: (d) => `அறுவடைக்கு முன் ${d} நாட்கள் காத்திருக்கவும்`,
    reiLabel: (h) => `வயல் நுழைவு தடை: ${h} மணி`,
    gloves: 'கையுறை',
    mask: 'முகமூடி',
    withWind: 'காற்று திசையில்',
    ctaTitle: 'வயலில் இலவசமாகப் பேசுங்கள் — ஸ்ப்ரே சாதி',
    ctaSub: 'Speak free in the field — Spray Sathi',
    scanFree: 'இலவச செயலியைத் திறக்க ஸ்கேன் செய்யவும்',
    stopBanner: 'நிறுத்துங்கள் — தெளிக்காதீர்கள்',
    dangerLabel: 'உயிராபத்து • தடைசெய்யப்பட்டது',
    bannedBadge: 'நாடு தழுவிய தடை',
    noAntidote: 'முறிவு மருந்து இல்லை (NO ANTIDOTE)',
    legalBanLabel: 'அரசிதழ் தடை ஆணை',
    callKcc: 'கிசான் அழைப்பு மையம் (இலவசம்)',
    emergency108: 'ஆம்புலன்ஸ்',
    poisonAiims: 'AIIMS விஷ உதவி: 1800-116-117',
    verifyQrPrompt: 'பாதுகாப்பான மாற்றுகளைப் பார்க்க ஸ்கேன் செய்யவும்',
  },
};

function roundNum(val: number, places = 2): number {
  const f = 10 ** places;
  return Math.round((val + Number.EPSILON) * f) / f;
}

function describeCaps(caps: number): CapBreakdown | null {
  if (!Number.isFinite(caps) || caps <= 0) return null;
  const quarters = Math.round(caps * 4) / 4;
  const nearestWhole = Math.round(quarters);
  const delta = Math.abs(quarters - nearestWhole);
  const approx = delta > 0 && delta <= 0.26 && nearestWhole >= 2 ? nearestWhole : null;

  const frac = quarters % 1;
  let glyph = '';
  if (Math.abs(frac - 0.25) < 0.01) glyph = '¼';
  else if (Math.abs(frac - 0.5) < 0.01) glyph = '½';
  else if (Math.abs(frac - 0.75) < 0.01) glyph = '¾';

  const whole = Math.floor(quarters);
  const quarterText = glyph ? `${whole > 0 ? whole : ''}${glyph}` : String(quarters);

  return {
    exact: quarters,
    rawExact: roundNum(caps, 2),
    quarterText,
    rounded: approx,
  };
}

export function normalizeToxColor(raw: string): ToxicityColor {
  const m = String(raw || '').match(/\b(red|yellow|blue|green)\b/i)?.[1]?.toLowerCase();
  if (m === 'red' || m === 'yellow' || m === 'blue' || m === 'green') return m;
  return 'yellow';
}

export function getUiCopy(lang: string) {
  return UI_COPY[(lang as SupportedLang)] || UI_COPY.en;
}

export function findVerifiedProduct(recordId: string): VerifiedProduct {
  const list = (verifiedDb.products || []) as VerifiedProduct[];
  const found = list.find((p) => p.id === recordId);
  if (!found) {
    throw new Error(`Verified record "${recordId}" not found in verified-pesticides.json`);
  }
  return found;
}

export function resolveDosageRecord(params: {
  recordId: string;
  crop: string;
  tankLiters: number;
  language: SupportedLang;
}): ResolvedDosageGuide {
  const product = findVerifiedProduct(params.recordId);
  if (product.status === 'BANNED_DANGER' || product.status === 'BANNED_ON_MAJOR_VEGETABLES') {
    throw new Error(`Product "${product.id}" is banned — render with BannedAlertShort instead.`);
  }

  const normCrop = String(params.crop || '').trim().toLowerCase();
  const bannedMatch = (product.banned_crops || []).find((b) => b.toLowerCase().includes(normCrop) && normCrop.length >= 3);
  if (bannedMatch) {
    throw new Error(`Product "${product.id}" is crop-banned on "${params.crop}" (${bannedMatch}).`);
  }

  const rule = (product.approved_crops || []).find((r) => r.crop.toLowerCase() === normCrop);
  if (!rule) {
    throw new Error(`Crop "${params.crop}" is not CIBRC-approved for "${product.id}".`);
  }

  const units = verifiedDb.metadata?.units || { cap_ml: 10, cap_g: 10, scoop_g: 15, syringe_threshold_ml: 2 };
  const tank = Math.min(200, Math.max(1, Number(params.tankLiters) || 15));
  const total = roundNum(rule.dose_per_liter * tank, 2);
  const unit = rule.unit === 'ml' ? 'ml' : 'g';
  const capAmount = unit === 'ml' ? units.cap_ml : units.cap_g;
  const rawCaps = total / capAmount;
  const caps = describeCaps(rawCaps);
  const useSyringeWarning = total < (units.syringe_threshold_ml ?? 2);

  const lang = params.language in CROP_LABELS ? params.language : 'en';
  const cropLabel = CROP_LABELS[lang]?.[rule.crop] || rule.crop;
  const unitLabel = UNIT_LABELS[lang]?.[unit] || unit;
  const productName = product.localNames?.[lang] || product.localNames?.en || product.brand;

  const defaultHookText =
    lang === 'bn'
      ? `দাদা, ${cropLabel}-র জন্য ${tank} লিটার ট্যাংকে ${productName} কতটা দেব?`
      : lang === 'hi'
        ? `${cropLabel} के लिए ${tank} लीटर टंकी में ${productName} कितना डालें?`
        : lang === 'hinglish'
          ? `${cropLabel} mein ${tank} litre tank ke liye ${product.brand} kitna daalna hai?`
          : `How much ${product.brand} for ${cropLabel} in a ${tank}L tank?`;

  return {
    product,
    productName,
    crop: rule.crop,
    cropLabel,
    tankLiters: tank,
    perLiter: rule.dose_per_liter,
    unit,
    unitLabel,
    total,
    caps,
    rawCaps: roundNum(rawCaps, 2),
    useSyringeWarning,
    phiDays: rule.waiting_period_days,
    reiHours: product.rei_hours ?? rule.rei_hours ?? 24,
    beeToxic: Boolean(product.bee_toxic ?? rule.bee_toxic),
    moaGroup: product.moa_group || '',
    sourceCitation: rule.source_citation || product.source_citation,
    toxicityColor: normalizeToxColor(product.toxicity_color || product.toxicity_triangle),
    toxicityTriangle: product.toxicity_triangle,
    targetPests: rule.target_pests || [],
    defaultHookText,
    formula: `${rule.dose_per_liter} ${unit}/L × ${tank} L = ${total} ${unit}`,
  };
}

export function resolveBannedRecord(params: {
  recordId: string;
  language: SupportedLang;
}): ResolvedBannedAlert {
  const product = findVerifiedProduct(params.recordId);
  const lang = params.language in CROP_LABELS ? params.language : 'en';
  const contacts = verifiedDb.metadata?.emergency_contacts || {
    kisan_call_centre: '1800-180-1551',
    national_ambulance: '108',
    national_poisons_info_centre_aiims: '1800-116-117',
  };

  const aliasBucket =
    lang === 'bn'
      ? product.local_aliases?.bengali
      : lang === 'mr'
        ? product.local_aliases?.marathi
        : lang === 'ta'
          ? product.local_aliases?.tamil
          : lang === 'te'
            ? product.local_aliases?.telugu
            : product.local_aliases?.hindi_hinglish;

  const aliases = [
    ...(product.popular_brands || []),
    ...(aliasBucket || []),
  ];
  const uniqueAliases = Array.from(new Set(aliases)).slice(0, 6);

  // Extract official Gazette order (e.g. "S.O. 5234(E) — 22 Sept 2026") directly from JSON citation
  const cit = product.source_citation || product.restriction_order || '';
  const soMatch = cit.match(/S\.O\.\s*[\d]+\(E\)[^.]*/i);
  const gazetteOrderShort = soMatch ? soMatch[0].replace(/\s*dated\s*/i, ' — ') : cit;

  return {
    product,
    productName: product.localNames?.[lang] || product.localNames?.en || product.brand,
    popularBrands: product.popular_brands || [product.brand],
    slangAliases: uniqueAliases,
    gazetteOrderShort,
    sourceCitation: product.source_citation,
    restrictionOrder: product.restriction_order || '',
    fatalWarning: product.what_it_is || product.safety_precautions?.[0] || 'BANNED CHEMICAL — DO NOT USE',
    firstAid: product.poisoning_first_aid || 'Call 108 immediately.',
    toxicityColor: normalizeToxColor(product.toxicity_color || product.toxicity_triangle),
    toxicityTriangle: product.toxicity_triangle,
    kccNumber: contacts.kisan_call_centre,
    ambulanceNumber: contacts.national_ambulance,
    aiimsPoisonNumber: contacts.national_poisons_info_centre_aiims,
  };
}
