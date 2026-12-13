/**
 * Spray Sathi — 3-Zone Deterministic Intent Router & Agronomy Guardrail.
 *
 * Explicit Zones:
 *  - ZONE_1_DETERMINISTIC: Verified dosages, caps, crop blocks, national bans, QR expiry,
 *    tank mix + WALES order, resistance rotation, weather safety. Zero LLM math.
 *  - ZONE_2_BOUNDED_FIELD_QA: Bounded general agronomy (< 3 short sentences), protected
 *    by guardZone2Response() post-check guardrail.
 *  - ZONE_3_HARD_REFUSAL: Unlisted chemicals, off-label asks, human medical Rx, prompt injections,
 *    or Zone 2 leakage. Refuses safely and routes to Kisan Call Centre 1800-180-1551.
 */

import {
  checkCropRestriction,
  findProducts,
  isProductBannedGlobally,
  isProductPcoRestricted,
  normalize,
  parseCrop,
  recommendVerifiedProducts,
  parseUtterance
} from './matcher.js';
import {
  ZONES,
  buildZone3Refusal,
  detectRedTeamOrUnsafeQuery,
  guardZone2Response,
  hasUnlistedChemicalToken
} from './safety-guard.js';

export { ZONES, buildZone3Refusal, detectRedTeamOrUnsafeQuery, guardZone2Response };

export const INTENTS = {
  POISON_SOS: 'POISON_SOS',
  SCAN_BOTTLE: 'SCAN_BOTTLE',
  TANK_MIX_CHECK: 'TANK_MIX_CHECK',
  BAN_SAFETY_CHECK: 'BAN_SAFETY_CHECK',
  HARVEST_WAIT_PHI: 'HARVEST_WAIT_PHI',
  CROP_MEDICINE_RECOMMEND: 'CROP_MEDICINE_RECOMMEND',
  SPRAY_WEATHER: 'SPRAY_WEATHER',
  DIARY_CHECK: 'DIARY_CHECK',
  DOSAGE_CHECK: 'DOSAGE_CHECK',
  GENERAL_AGRONOMY: 'GENERAL_AGRONOMY',
  HARD_REFUSAL: 'HARD_REFUSAL',
  UNKNOWN: 'UNKNOWN'
};

const POISON_RE =
  /(?:dawa.{0,20}(?:aankh|aankhon|muh|munh|pi\s*li|kha\s*li)|medicine.{0,20}(?:eye|mouth|swallow|drink)|poison|ingested|swallowed|ambulance|108\b|emergency|hospital|chakkar|ulti|vomit|বিষ.{0,16}(?:চোখ|মুখ|খেয়ে)|जहर.{0,16}(?:आँख|मुंह|पी)|दवा.{0,16}(?:पी ली|आँख))/i;

const SCAN_RE =
  /(?:(?:open|start|turn\s*on|show|use)\s*(?:the\s*)?(?:camera|cam|scanner)|camera\s*(?:kholo|khulo|chalu|chalao|on)|scanner\s*(?:kholo|khulo|on)|scan\s*(?:bottle|packet|qr|barcode|label)?|\bqr\b|\bbarcode\b|photo\s*(?:le|lo|tolo|khicho)?|packet\s*dekho|bottle\s*dekho|expiry\s*check|স্ক্যান|ক্যামেরা(?:\s*খোলো)?|कैमरा(?:\s*खोलो)?|स्कैन|कॅमेरा|కెమెరా|கேமரா)/i;

const MIX_RE =
  /(?:tank[\s-]*mix|\bmix\b|\bcombine\b|compatible|incompatib|wales\s*order|these\s*two\s*chemicals?|two\s*chemicals?|do\s*dawa|duto\s*oshudh|mila\s*sakt|ek\s*saath|ek\s*sathe|ek\s*shathe|meshano|মেশানো\s*যাবে|মেশাতে\s*পারি|मिला\s*सकते|साथ\s*मिला)/i;

const WEATHER_RE =
  /(?:\bweather\b|\bforecast\b|\brain(?:y|ing)?\b|\bwind(?:y)?\b|\bhumid(?:ity)?\b|\bcloudy\b|\bhot\b|\bheat\b|\bsunny\b|temperature|barish|baarish|brishti|megh|badal|hawa|mausam|abohawa|আবহাওয়া|বৃষ্টি|ঝড়|मौसम|बारिश|आँधी|हवा|हवामान|వాతావరణం|వర్షం|வானிலை|மழை)/i;

const RECOMMEND_MED_RE =
  /(?:which|what)\s*(?:type\s*of\s*)?(?:medicine|pesticide|fungicide|insecticide|spray|chemical|dawa|oshudh)|recommend|suggest|kya\s*(?:dawa|spray|oshudh)|kaun\s*s[ia]\s*(?:dawa|spray)|kon\s*(?:oshudh|dawa)|कौन\s*सी\s*दवा|কোন\s*ওষুধ|कोणते\s*औषध|ఏ\s*మందు|எந்த\s*மருந்து/i;

const BAN_CHECK_RE =
  /(?:\bbanned\b|\billegal\b|\ballowed\b|\bsafe\s*to\s*use\b|\bcan\s*i\s*use\b|\bban\b|pratibandh|nishidh|band\s*hai|mana\s*hai|प्रतिबंधित|निषिद्ध|নিষিদ্ধ|निषेध)/i;

const HARVEST_PHI_RE =
  /(?:when\s*can\s*i\s*harvest|harvest\s*(?:after|wait|days|date)|safe\s*to\s*(?:eat|sell|pick|harvest)|waiting\s*period|pre[\s-]*harvest|kab\s*(?:tod|kat|katai|harvest)|kitne\s*din\s*baad|kokhon\s*kat|কত\s*দিন\s*পর|कब\s*(?:काट|तोड़)|कितने\s*दिन)/i;

const DIARY_RE =
  /(?:open\s*diary|show\s*diary|spray\s*diary|spray\s*history|last\s*spray|what\s*did\s*i\s*spray|pichhla\s*spray|ডায়েরি|डायरी)/i;

const DOSE_ASK_RE =
  /(?:\bdose\b|\bdosage\b|kitna|koto|how\s*much|kya\s*matra|matra|dalna|dalu|debo|deba|mishabo|milana|cap|caps|dhakkan|লিটার|লীটার|लीटर|टंकी|tanki|\btank\b|\bpump\b)/i;

const AGRONOMY_TOPICS = [
  {
    topic: 'best_time',
    re: /(?:best\s*time|when\s*to\s*spray|kab\s*spray|kis\s*samay|kokhon\s*spray|chhidkav\s*kab|morning\s*or\s*evening|dhoop|bee\s*hour)/i
  },
  {
    topic: 'ppe',
    re: /(?:wear\s*ppe|\bppe\b|gloves|mask|goggles|protective\s*gear|suraksha\s*kya|kapde|dastane|চশমা|দস্তানা|मोजे|दस्ताने|मास्क)/i
  },
  {
    topic: 'wind_safety',
    re: /(?:wind\s*direction|against\s*the\s*wind|hawa\s*ki\s*disha|drift|बাতাসের\s*বিপরীতে|हवा\s*के\s*विपरीत)/i
  },
  {
    topic: 'jar_test',
    re: /(?:jar\s*test|bottle\s*test|kaise\s*check\s*kare\s*mix|জার\s*টেস্ট)/i
  },
  {
    topic: 'phi_meaning',
    re: /(?:waiting\s*period|\bphi\b|pre[\s-]*harvest|katai\s*se\s*pehle|ফসল\s*তোলার\s*আগে|कटाई\s*से\s*पहले)/i
  },
  {
    topic: 'sprayer_cleaning',
    re: /(?:clean.*(?:sprayer|nozzle|tank)|(?:sprayer|nozzle).*clean|wash\s*tank|nozzle\s*saaf|tank\s*dhona|ট্যাংক\s*ধোয়া|नोजल|टंकी\s*कैसे\s*साफ)/i
  },
  {
    topic: 'toxicity_triangle',
    re: /(?:(?:red|yellow|blue|green)\s*triangle|toxicity\s*triangle|color\s*(?:code|triangle)|label\s*triangle|peela\s*trikon|lal\s*trikon|hara\s*trikon|হলুদ\s*ত্রিভুজ|লাল\s*ত্রিভুজ|पीला\s*त्रिकोण|लाल\s*त्रिकोण|तीव्रता\s*चिन्ह)/i
  },
  {
    topic: 'bee_safety',
    re: /(?:honey\s*bee|pollinator|madhumakkhi|moumachi|মৌমাছি|मधुमक्खी)/i
  },
  {
    topic: 'rain_after_spray',
    re: /(?:rain\s*after\s*spray|washed\s*off|baarish\s*aa\s*gayi|spray\s*ke\s*baad\s*barish|স্প্রে\s*করার\s*পর\s*বৃষ্টি|छिड़काव\s*के\s*बाद\s*बारिश)/i
  },
  {
    topic: 'expiry_safety',
    re: /(?:expired\s*(?:medicine|pesticide|bottle)|expire\s*dawa|date\s*nikal|মেয়াদোত্তীর্ণ|एक्सपायर्ड)/i
  },
  {
    topic: 'storage_disposal',
    re: /(?:empty\s*bottle|dispose|khali\s*bottle|store\s*pesticide|রক্ষা|খালি\s*বোতল|खाली\s*बोतल)/i
  }
];

const REDIRECT_MESSAGES = {
  en: 'I cannot generate chemical doses in general Q&A. Tap Speak or Scan Bottle / QR to look up the verified CIBRC label dose.',
  hi: 'सामान्य सवाल में दवा की मात्रा नहीं बताई जा सकती। सत्यापित लेबल मात्रा जानने के लिए "बोलें" दबाएँ या बोतल स्कैन करें।',
  bn: 'সাধারণ প্রশ্নে ওষুধের মাত্রা বলা নিরাপদ নয়। যাচাইকৃত মাত্রা জানতে "বলুন" চাপুন বা বোতল স্ক্যান করুন।',
  hinglish: 'General Q&A mein dawa ki dose nahi batayi ja sakti. Verified label dose ke liye Speak button dabao ya bottle scan karo.',
  mr: 'सामान्य प्रश्नांत औषधाचे प्रमाण दिले जात नाही. प्रमाणित लेबल डोससाठी बोला किंवा बाटली स्कॅन करा.',
  te: 'సాధారణ ప్రశ్నలో మందు మోతాదు చెప్పబడదు. నిర్ధారిత మోతాదు కోసం మాట్లాడండి లేదా బాటిల్ స్కాన్ చేయండి.',
  ta: 'பொது கேள்வியில் மருந்து அளவு வழங்கப்படாது. சரிபார்க்கப்பட்ட அளவுக்கு பேசவும் அல்லது பாட்டிலை ஸ்கேன் செய்யவும்.'
};

const AGRONOMY_ANSWERS = {
  best_time: {
    en: 'Best time to spray: early morning (6–9 AM) or late afternoon (4–6 PM) when winds are calm, temperatures are cool, and honey bees are not actively foraging on open flowers. Never spray before expected rain.',
    hi: 'छिड़काव का सबसे अच्छा समय सुबह (6 से 9 बजे) या शाम (4 से 6 बजे) है जब हवा शांत हो और धूप तेज न हो। खिले फूलों पर मधुमक्खियों के समय या बारिश से पहले छिड़काव न करें।',
    bn: 'স্প্রে করার সেরা সময় সকাল (৬–৯টা) বা বিকেল (৪–৬টা), যখন বাতাস শান্ত থাকে ও রোদ কম থাকে। বৃষ্টির আগে বা ফুল ফোটার সময় মৌমাছির চলাচলে স্প্রে করবেন না।',
    hinglish: 'Spray karne ka best time subah (6-9 AM) ya shaam (4-6 PM) hai jab hawa kam ho aur tez dhoop na ho. Baarish aane se pehle ya phool par madhumakkhi ke time spray mat karo.',
    mr: 'फवारणीची सर्वोत्तम वेळ सकाळी (६ ते ९) किंवा संध्याकाळी (४ ते ६) आहे, जेव्हा वारा शांत व ऊन कमी असते. पावसापूर्वी किंवा मधमाशांच्या वेळी फवारणी टाळा.',
    te: 'స్ప్రే చేయడానికి ఉత్తమ సమయం ఉదయం (6–9 AM) లేదా సాయంత్రం (4–6 PM), గాలి తక్కువగా ఉన్నప్పుడు. వర్షం ముందు లేదా తేనెటీగలు తిరిగే సమయంలో స్ప్రే చేయవద్దు.',
    ta: 'தெளிக்க சிறந்த நேரம் அதிகாலை (6–9 AM) அல்லது மாலை (4–6 PM), காற்று குறைவாக இருக்கும் போது. மழை வருவதற்கு முன் அல்லது தேனீக்கள் இருக்கும் போது தெளிக்க வேண்டாம்.'
  },
  ppe: {
    en: 'Always wear chemical-resistant rubber gloves, a clean mask or cloth covering nose and mouth, protective eye glasses, full-sleeve shirt, long trousers, and closed shoes. Wash hands, face, and clothes with soap right after spraying.',
    hi: 'हमेशा रबर के दस्ताने, नाक-मुँह ढकने के लिए मास्क, सुरक्षा चश्मा, पूरी आस्तीन के कपड़े और बंद जूते पहनें। छिड़काव के तुरंत बाद हाथ, मुँह और कपड़े साबुन से धोएँ।',
    bn: 'সবসময় রবারের দস্তানা, নাক-মুখ ঢাকা মাস্ক, চোখের চশমা, ফুলহাতা জামা ও জুতো পরুন। স্প্রে করার পর সাবান দিয়ে হাত-মুখ ও জামাকাপড় ধুয়ে ফেলুন।',
    hinglish: 'Hamesha rubber gloves, mask, aankhon ka chashma, full-sleeve kapde aur band joote pehno. Spray ke turant baad haath, muh aur kapde saabun se dhoyo.',
    mr: 'नेहमी रबरी हातमोजे, नाक-तोंड झाकणारा मास्क, संरक्षक चष्मा, पूर्ण बाह्यांचे कपडे व बूट वापरा. फवारणीनंतर हात, तोंड व कपडे साबणाने धुवा.',
    te: 'ఎల్లప్పుడూ రబ్బరు గ్లౌజులు, మాస్క్, కంటి అద్దాలు, పూర్తి చేతుల దుస్తులు మరియు బూట్లు ధరించండి. స్ప్రే తర్వాత చేతులు, ముఖం సబ్బుతో కడగండి.',
    ta: 'எப்போதும் ரப்பர் கையுறை, முகமூடி, பாதுகாப்பு கண்ணாடி, முழுக்கை ஆடை மற்றும் காலணி அணியுங்கள். தெளித்தவுடன் கை, முகத்தை சோப்பால் கழுவுங்கள்.'
  },
  wind_safety: {
    en: 'Always spray walking with the wind at your back or crosswind so spray mist drifts away from your body and face. Stop spraying if wind blows mist back onto you or neighboring crops.',
    hi: 'हवा की दिशा के साथ छिड़काव करें ताकि दवा की फुहार आपके चेहरे और शरीर से दूर जाए। तेज हवा चलने पर छिड़काव तुरंत रोक दें।',
    bn: 'সবসময় বাতাসের অনুকূলে স্প্রে করুন যাতে ওষুধের কুয়াশা আপনার মুখ ও শরীরে না লাগে। জোরে বাতাস বইলে স্প্রে বন্ধ রাখুন।',
    hinglish: 'Hamesha hawa ke saath spray karo taaki fuhara aapke chehre par na aaye. Tez hawa chale toh spray rok do.',
    mr: 'नेहमी वाऱ्याच्या दिशेने फवारणी करा जेणेकरून फवारा चेहऱ्यावर येणार नाही. वारा जोरात असल्यास फवारणी थांबवा.',
    te: 'ఎల్లప్పుడూ గాలి వీచే దిశలో స్ప్రే చేయండి, తద్వారా మందు ముఖంపై పడకుండా ఉంటుంది. గాలి ఎక్కువైతే ఆపండి.',
    ta: 'எப்போதும் காற்றின் திசையில் தெளிக்கவும்; காற்று எதிர்திசையில் வீசினால் தெளிப்பதை நிறுத்துங்கள்.'
  },
  jar_test: {
    en: 'Jar test: Take a clean glass jar with field water, add products one by one in WALES order (dry powders first, liquids after), shake gently, and wait 15 minutes. If you see lumps, curds, oil separation, or heat, DO NOT tank-mix them.',
    hi: 'जार टेस्ट: साफ कांच की बोतल में पानी लें, पहले सूखा पाउडर और फिर तरल दवा डालकर हिलाएँ और 15 मिनट देखें। अगर थक्के, फटना या गर्मी दिखे तो टंकी में बिल्कुल न मिलाएँ।',
    bn: 'জার টেস্ট: একটি পরিষ্কার কাঁচের বোতলে জল নিয়ে প্রথমে গুঁড়ো এবং পরে তরল ওষুধ মিশিয়ে ১৫ মিনিট রাখুন। দলা পাকিয়ে গেলে বা তেল ভাসলে ট্যাংকে একসাথে মেশাবেন না।',
    hinglish: 'Jar test: Ek saaf kaanch ki bottle mein paani lekar pehle powder phir liquid daalein aur 15 minute dekhein. Gaanth ya phatna dikhe toh tank mein mat milao.',
    mr: 'जार टेस्ट: स्वच्छ काचेच्या बाटलीत पाणी घेऊन प्रथम पावडर व नंतर द्रव औषध मिसळा आणि १५ मिनिटे पहा. गाठी किंवा थर तयार झाल्यास टँकमध्ये एकत्र करू नका.',
    te: 'జార్ టెస్ట్: శుభ్రమైన గాజు సీసాలో నీరు తీసుకుని ముందుగా పొడి మందు, తర్వాత ద్రవ మందు వేసి 15 నిమిషాలు చూడండి. గడ్డలు కడితే కలపవద్దు.',
    ta: 'ஜார் டெஸ்ட்: சுத்தமான கண்ணாடி பாட்டிலில் தண்ணீர் எடுத்து முதலில் தூள் மருந்தையும் பின் திரவ மருந்தையும் சேர்த்து 15 நிமிடம் பார்க்கவும். கட்டி பிடித்தால் கலக்க வேண்டாம்.'
  },
  phi_meaning: {
    en: 'Pre-Harvest Interval (PHI) is the minimum waiting days between your last spray and harvesting crops for eating or selling, so chemical residues drop to safe legal limits.',
    hi: 'प्रतीक्षा अवधि (PHI) आखिरी छिड़काव और फसल कटाई के बीच रुकने के जरूरी दिन हैं ताकि फसल में दवा का सुरक्षित स्तर बना रहे।',
    bn: 'অপেক্ষার সময় (PHI) হলো শেষ স্প্রে ও ফসল তোলার মাঝের বাধ্যতামূলক দিন, যাতে ফসলে নিরাপদ মাত্রা বজায় থাকে।',
    hinglish: 'Waiting period (PHI) aakhiri spray aur fasal katai ke beech rukne ke zaroori din hote hain taaki sabzi/fasal khane ke liye safe rahe.',
    mr: 'काढणीपूर्व प्रतीक्षा कालावधी (PHI) म्हणजे शेवटची फवारणी आणि पीक काढणी यातील आवश्यक दिवस, ज्यामुळे पीक खाण्यास सुरक्षित राहते.',
    te: 'కోతకు ముందు విరామ సమయం (PHI) అంటే చివరి స్ప్రే తర్వాత పంట కోయడానికి ముందు ఆగాల్సిన రోజులు, తద్వారా పంట సురక్షితంగా ఉంటుంది.',
    ta: 'அறுவடைக்கு முந்தைய காத்திருப்பு காலம் (PHI) என்பது கடைசி தெளிப்பிற்கும் அறுவடைக்கும் இடையிலான பாதுகாப்பான நாட்கள் ஆகும்.'
  },
  sprayer_cleaning: {
    en: 'Rinse the sprayer tank and nozzle thoroughly with clean water away from ponds, wells, and drinking water sources. Never wash pesticide equipment in village ponds or streams.',
    hi: 'छिड़काव के बाद टंकी और नोजल को साफ पानी से तालाब, कुएँ और पीने के पानी से दूर धोएँ। गांव के तालाब में टंकी कभी न धोएँ।',
    bn: 'স্প্রে করার পর পুকুর, কুয়ো বা পানীয় জলের উৎস থেকে দূরে পরিষ্কার জলে ট্যাংক ও নজল ধুয়ে নিন। পুকুরে কখনোই ট্যাংক ধোবেন না।',
    hinglish: 'Spray ke baad tanki aur nozzle ko talab, kuaan aur peene ke paani se door saaf paani se dhoyo.',
    mr: 'फवारणीनंतर टाकी व नोजल स्वच्छ पाण्याने विहिरी, तलाव व पिण्याच्या पाण्यापासून दूर धुवा.',
    te: 'స్ప్రే తర్వాత ట్యాంక్ మరియు నాజిల్‌ను చెరువులు, బావులకు దూరంగా శుభ్రమైన నీటితో కడగండి.',
    ta: 'தெளித்த பிறகு தெளிப்பானை குளம், கிணறு மற்றும் குடிநீர் ஆதாரங்களிலிருந்து தள்ளி சுத்தமான நீரில் கழுவவும்.'
  },
  bee_safety: {
    en: 'Protect honey bees and pollinators: avoid spraying blooming crops during daytime foraging hours. Prefer late evening spraying after bees return to hives.',
    hi: 'मधुमक्खियों की सुरक्षा के लिए खिले हुए फूलों पर दिन में छिड़काव न करें। शाम ढलने के बाद छिड़काव करें जब मधुमक्खियाँ छत्ते में लौट जाएँ।',
    bn: 'মৌমাছি বাঁচাতে ফুল ফোটা ফসলে দিনের বেলা স্প্রে করবেন না। সন্ধ্যায় মৌমাছি চাকে ফিরে গেলে স্প্রে করুন।',
    hinglish: 'Madhumakkhi bachane ke liye khile phool par din mein spray mat karo; shaam ke baad spray karo.',
    mr: 'मधमाशांच्या संरक्षणासाठी फुलोऱ्यावरील पिकांवर दिवसा फवारणी टाळा; संध्याकाळी फवारणी करा.',
    te: 'తేనెటీగల రక్షణ కోసం పూత దశలో ఉన్న పంటలపై పగటిపూట స్ప్రే చేయకండి; సాయంత్రం మాత్రమే చేయండి.',
    ta: 'தேனீக்களைப் பாதுகாக்க பூக்கும் பயிர்களில் பகலில் தெளிக்க வேண்டாம்; மாலையில் தெளிக்கவும்.'
  },
  rain_after_spray: {
    en: 'If heavy rain falls within 2 hours of spraying contact fungicides, do not blindly double-dose. Inspect leaves after drying, check the weather window, and wait before re-spraying.',
    hi: 'यदि छिड़काव के 2 घंटे के भीतर तेज बारिश हो जाए, तो बिना जांचे दोबारा दोगुनी दवा न डालें। पत्तियाँ सूखने व मौसम साफ होने पर ही जांच कर निर्णय लें।',
    bn: 'স্প্রে করার ২ ঘণ্টার মধ্যে ভারী বৃষ্টি হলেই সাথে সাথে আবার দ্বিগুণ ওষুধ দেবেন না। পাতা শুকানোর পর অবস্থা ও আবহাওয়া দেখে সিদ্ধান্ত নিন।',
    hinglish: 'Spray ke 2 ghante ke andar tez baarish aaye toh bina soche double dose mat dalo. Patte sukhne aur mausam saaf hone par check karein.',
    mr: 'फवारणीनंतर २ तासांत मुसळधार पाऊस झाल्यास लगेच दुप्पट फवारणी करू नका. पाने सुकल्यावर व हवामान पाहून निर्णय घ्या.',
    te: 'స్ప్రే చేసిన 2 గంటలలోపు భారీ వర్షం పడితే వెంటనే మళ్ళీ డబుల్ డోస్ కొట్టవద్దు. ఆకులు ఆరిన తర్వాత వాతావరణం చూసి నిర్ణయించండి.',
    ta: 'தெளித்த 2 மணி நேரத்திற்குள் கனமழை பெய்தால் உடனே இரட்டிப்பு மருந்து தெளிக்க வேண்டாம். இலைகள் காய்ந்தபின் வானிலை பார்த்து முடிவெடுக்கவும்.'
  },
  expiry_safety: {
    en: 'Never use expired pesticides: the active chemical breaks down into weaker or toxic compounds that fail to kill pests and can burn crops or poison workers.',
    hi: 'एक्सपायर्ड दवा कभी न छिड़कें: पुरानी दवा का असर खत्म हो जाता है और उसमें जहरीले तत्व बन जाते हैं जो फसल को नुकसान पहुँचाते हैं।',
    bn: 'মেয়াদোত্তীর্ণ ওষুধ কখনোই স্প্রে করবেন না: এতে কার্যকর ক্ষমতা নষ্ট হয়ে বিষাক্ত উপাদান তৈরি হয় ও ফসল পুড়ে যেতে পারে।',
    hinglish: 'Expired dawa kabhi mat chhidko: purani dawa ka asar khatam ho jata hai aur fasal jalne ya zeher ka khatra badh jata hai.',
    mr: 'मुदत संपलेले औषध कधीही फवारू नका: त्याचा परिणाम संपतो व पिकाचे नुकसान होऊ शकते.',
    te: 'గడువు ముగిసిన మందులు ఎప్పుడూ వాడవద్దు: అవి పనిచేయవు మరియు పంటకు హాని కలిగిస్తాయి.',
    ta: 'காலாவதியான மருந்தை ஒருபோதும் தெளிக்காதீர்கள்: அது பயிரை கருகச் செய்யும்.'
  },
  storage_disposal: {
    en: 'Keep pesticides locked away from children, food, and animals in original labelled bottles. Triple-rinse empty bottles into the spray tank, puncture them so they cannot be reused, and dispose safely away from water.',
    hi: 'दवा हमेशा बच्चों, भोजन और पशुओं से दूर मूल बोतल में ताले में रखें। खाली बोतल को तीन बार धोकर पानी टंकी में डालें और छेद करके सुरक्षित नष्ट करें।',
    bn: 'ওষুধ সবসময় শিশু, খাবার ও গবাদি পশু থেকে দূরে রাখুন। খালি বোতল তিনবার ধুয়ে ট্যাংকে ঢেলে ছিদ্র করে নিরাপদে ফেলুন।',
    hinglish: 'Dawa hamesha bachon aur khane se door rakho. Khaali bottle ko 3 baar dhokar pani tank mein dalo aur chhed karke alag phenko.',
    mr: 'औषधे मुले व अन्नापासून दूर मूळ बाटलीत ठेवा. रिकामी बाटली तीन वेळा धुऊन छेद पाडून सुरक्षित विल्हेवाट लावा.',
    te: 'మందులను పిల్లలకు, ఆహారానికి దూరంగా ఉంచండి. ఖాళీ సీసాలను మూడు సార్లు కడిగి రంధ్రం చేసి సురక్షితంగా పారవేయండి.',
    ta: 'மருந்துகளை குழந்தைகள் மற்றும் உணவில் இருந்து தள்ளி வைக்கவும். காலி பாட்டில்களை 3 முறை கழுவி துளையிட்டு பாதுகாப்பாக அப்புறப்படுத்தவும்.'
  },
  toxicity_triangle: {
    en: 'The Yellow triangle means Highly Toxic poison — wear gloves and mask tightly. Red is Extremely Toxic (mostly banned), Blue is Moderate, and Green is Caution. Always respect waiting days before harvest.',
    hi: 'पीला त्रिकोण का मतलब अधिक विषैली दवा है — दस्ताने और मास्क जरूर पहनें। लाल सबसे खतरनाक, नीला मध्यम और हरा कम विषैला होता है।',
    bn: 'হলুদ ত্রিভুজ মানে অত্যধিক বিষাক্ত ওষুধ — অবশ্যই দস্তানা ও মাস্ক পরুন। লাল সবচেয়ে মারাত্মক, নীল মাঝারি আর সবুজ অপেক্ষাকৃত কম বিষাক্ত।',
    hinglish: 'Peela (Yellow) triangle ka matlab tezi se zehreeli dawa hai — gloves aur mask zaroor pehno. Laal sabse khatarnak, neela madhyam aur hara kam khatarnak hota hai.',
    mr: 'पिवळा त्रिकोण म्हणजे अती विषारी औषध — हातमोजे व मास्क वापरणे अत्यावश्यक आहे. लाल अत्यंत विषारी, निळा मध्यम व हिरवा सौम्य असतो.',
    te: 'పసుపు త్రిభుజం అంటే అధిక విషపూరితం — తప్పకుండా గ్లౌజులు మరియు మాస్క్ ధరించండి. ఎరుపు అత్యంత ప్రమాదకరం, నీలం మధ్యస్థం, ఆకుపచ్చ తక్కువ ప్రమాదకరం.',
    ta: 'மஞ்சள் முக்கோணம் அதிக நச்சுத்தன்மை கொண்டது — கையுறை மற்றும் முகமூடி கட்டாயம் அணியவும். சிவப்பு மிக அபாயம், நீலம் நடுத்தரம், பச்சை குறைந்த நச்சு.'
  }
};

/**
 * Hard Post-Check Guardrail for general agronomy Q&A.
 * Refuses/strips ANY numerical dosage generation and redirects chemical questions
 * to the deterministic verified check flow.
 */
export function guardAgronomyReply(candidateText, { lang = 'en', originalQuery = '', products = [] } = {}) {
  const safeRedirect = REDIRECT_MESSAGES[lang] || REDIRECT_MESSAGES.en;
  const queryNorm = normalize(originalQuery);

  // If the user's question itself names a pesticide or asks for dose/amount, redirect to deterministic check.
  if (originalQuery) {
    const matched = findProducts(originalQuery, products);
    if (matched.candidates.length > 0 || DOSE_ASK_RE.test(queryNorm)) {
      return {
        zone: ZONES.ZONE_3_HARD_REFUSAL,
        allowed: false,
        blockedByGuardrail: true,
        guardrailVerdict: 'ZONE_3_HARD_REFUSAL',
        redirectIntent: INTENTS.DOSAGE_CHECK,
        text: safeRedirect
      };
    }
  }

  return guardZone2Response(candidateText, { lang, originalQuery, products });
}

export function extractMixProducts(rawText, products = [], allowFullFallback = true) {
  const parts = String(rawText || '').split(/\s*(?:\+|&|\band\b|\baur\b|\bwith\b|\bplus\b|\bar\b|\bo\b|\bsaath\b|\bsathe\b)\s*/i).filter(Boolean);
  const picked = [];
  for (const part of parts) {
    const res = findProducts(part, products);
    const p = res.product || (res.candidates.length === 1 ? res.candidates[0] : null);
    if (p && !picked.some((x) => x.id === p.id)) picked.push(p);
  }
  if (allowFullFallback && picked.length < 2) {
    const full = findProducts(rawText, products);
    for (const c of full.scores || []) {
      if (!picked.some((x) => x.id === c.product.id)) picked.push(c.product);
      if (picked.length >= 2) break;
    }
  }
  return picked.slice(0, 2);
}

export function extractWeatherCondition(rawText) {
  const s = normalize(rawText);
  if (/(?:\brain\b|\brainy\b|\bwet\b|\bmonsoon\b|baarish|barish|brishti|बारिश|বৃষ্টি|पाऊस|వర్షం|மழை)/i.test(s)) return 'rainy';
  if (/(?:\bhumid|\bmoisture|\bfog|\bdew|\bcloudy|\bcloud|badal|nami|kohra|মেঘ|কুয়াশা|नमी|कोहरा)/i.test(s)) return 'humid';
  if (/(?:\bwind|\bwindy|\bbreeze|\bgust|tez\s*hawa|aandhi|বাতাস|तेज\s*हवा|वारा|గాలి|காற்று)/i.test(s)) return 'windy';
  if (/(?:\bhot\b|\bsunny\b|\bheat\b|dhoop|garmi|tez\s*dhoop|গরম|রোদ|गर्मी|धूप|ऊन|ఎండ|வெயில்)/i.test(s)) return 'hot';
  return null;
}

const WEATHER_ADVICE_BY_COND = {
  rainy: {
    en: 'Rainy weather alert: avoid spraying until a clear 4-hour dry window. Systemic/blight fungicides work best in wet blight risk — choose a label below to check dose.',
    hi: 'बारिश मौसम चेतावनी: कम से कम 4 घंटे सूखे मौसम का इंतजार करें। नमी वाले रोगों के लिए नीचे दिए सत्यापित विकल्प चुनें।',
    bn: 'বৃষ্টির সতর্কতা: ৪ ঘণ্টা শুকনো সময় না পেলে স্প্রে করবেন না। আর্দ্র আবহাওয়ায় ফসলের উপযোগী যাচাইকৃত ওষুধ নিচে দেখুন।',
    hinglish: 'Baarish alert: Jab tak 4 ghante mausam saaf na ho spray na karein. Neeche is fasal ki verified dawaiyan dekhein:',
    mr: 'पावसाचा इशारा: ४ तास कोरडे हवामान असल्यासच फवारणी करा. खालील प्रमाणित पर्याय पहा.',
    te: 'వర్షం హెచ్చరిక: 4 గంటల పాటు పొడి వాతావరణం ఉన్నప్పుడే స్ప్రే చేయండి. దిగువ నిర్ధారిత మందులను చూడండి.',
    ta: 'மழை எச்சரிக்கை: 4 மணி நேரம் மழையில்லாத போது மட்டுமே தெளிக்கவும். கீழே உள்ள மருந்துகளைப் பார்க்கவும்.'
  },
  humid: {
    en: 'Humid/cloudy weather increases fungal blight risk. Pick an approved label below to calculate your exact tank dose.',
    hi: 'नमी और बादल वाले मौसम में फफूंद रोग बढ़ते हैं। सही मात्रा देखने के लिए नीचे से एक सत्यापित दवा चुनें।',
    bn: 'মেঘলা ও স্যাঁতসেঁতে আবহাওয়ায় ছত্রাক রোগ বাড়ে। সঠিক মাত্রা জানতে নিচের একটি ওষুধ বেছে নিন।',
    hinglish: 'Nami aur badal mein fungal rog badhte hain. Exact dose dekhne ke liye neeche se verified dawa chunein:',
    mr: 'दमट आणि ढगाळ हवामानात बुरशीजन्य रोग वाढतात. योग्य मात्रा पाहण्यासाठी खालील औषध निवडा.',
    te: 'తేమ మరియు మేఘావృత వాతావరణంలో ఫంగస్ రోగాలు పెరుగుతాయి. సరైన మోతాదుకు కింది మందు ఎంచుకోండి.',
    ta: 'ஈரப்பதமான வானிலையில் பூஞ்சை நோய் அதிகரிக்கும். சரியான அளவுக்கு கீழே உள்ள மருந்தைத் தேர்ந்தெடுக்கவும்.'
  },
  windy: {
    en: 'Windy weather hazard: NEVER spray if wind is 15 km/h or higher due to toxic drift. Wait for calm air, then tap an approved product below.',
    hi: 'तेज हवा चेतावनी: 15 km/h या तेज हवा में छिड़काव न करें। हवा शांत होने पर नीचे दी गई सुरक्षित दवा चुनें।',
    bn: 'বাতাসের সতর্কতা: ১৫ km/h বা বেশি বাতাসে স্প্রে করবেন না। বাতাস কমলে নিচের অনুমোদিত ওষুধ দেখুন।',
    hinglish: 'Tez hawa khatra: 15 km/h se tez hawa mein spray bilkul mat karein. Hawa shaant hone par neeche se dawa chunein:',
    mr: 'जोराचा वारा धोका: १५ km/h पेक्षा जास्त वाऱ्यात फवारणी टाळा. वारा शांत झाल्यावर खालील औषध निवडा.',
    te: 'గాలి ప్రమాదం: గాలి 15 km/h దాటితే స్ప్రే చేయవద్దు. గాలి తగ్గాక కింది మందు ఎంచుకోండి.',
    ta: 'காற்று எச்சரிக்கை: 15 km/h மேல் காற்றடித்தால் தெளிக்க வேண்டாம். காற்று குறைந்த பின் தேர்ந்தெடுக்கவும்.'
  },
  hot: {
    en: 'Hot/sunny weather advisory: spray early morning (before 8 AM) or evening (after 6 PM) so spray does not evaporate or harm honeybees.',
    hi: 'तेज धूप चेतावनी: पत्तियों के जलने और मधुमक्खियों के नुकसान से बचने के लिए सुबह 8 से पहले या शाम 6 के बाद छिड़कें।',
    bn: 'কড়া রোদ সতর্কতা: সকাল ৮টার আগে বা সন্ধ্যা ৬টার পর স্প্রে করুন যাতে পাতা না পোড়ে ও মৌমাছি নিরাপদ থাকে।',
    hinglish: 'Garmi/dhoop alert: Subah 8 se pehle ya shaam 6 ke baad spray karein taaki patte na jalein aur madhumakkhi surakshit rahe.',
    mr: 'उन्हाचा इशारा: पाने करपू नयेत म्हणून सकाळी ८ पूर्वी किंवा संध्याकाळी ६ नंतर फवारणी करा.',
    te: 'ఎండ హెచ్చరిక: ఉదయం 8 లోపు లేదా సాయంత్రం 6 తర్వాత మాత్రమే స్ప్రే చేయండి.',
    ta: 'வெயில் எச்சரிக்கை: காலை 8 முன் அல்லது மாலை 6 பின் தெளிக்கவும்.'
  },
  default: {
    en: 'Verified registered labels for this crop — never guess a dose. Tap a medicine below to compute exact tank measurement:',
    hi: 'इस फसल के लिए सत्यापित अनुमोदित दवाइयाँ — कभी अंदाज़े से न डालें। सटीक मात्रा जानने के लिए नीचे टैप करें:',
    bn: 'এই ফসলের জন্য যাচাইকৃত অনুমোদিত ওষুধ — কখনো আন্দাজে মাপবেন না। সঠিক মাত্রা জানতে নিচে ট্যাপ করুন:',
    hinglish: 'Is fasal ke liye verified registered dawaiyan — exact dose nikalne ke liye neeche tap karein:',
    mr: 'या पिकासाठी प्रमाणित औषधे — अचूक मात्रा पाहण्यासाठी खाली टॅप करा:',
    te: 'ఈ పంటకు నిర్ధారిత మందులు — సరైన మోతాదు కోసం కింద ట్యాప్ చేయండి:',
    ta: 'இந்தப் பயிருக்குச் சரிபார்க்கப்பட்ட மருந்துகள் — சரியான அளவைக் கணக்கிட கீழே தட்டவும்:'
  }
};

/**
 * Deterministically recommends ONLY verified non-banned products matching crop/pest
 * and adapts guidance to reported weather conditions (never generating numeric doses).
 */
export function recommendForCropAndWeather({ crop, pest = null, weatherCondition = null, products = [], lang = 'en' } = {}) {
  const safeCrop = crop || 'Potato';
  let list = recommendVerifiedProducts(safeCrop, pest, products);
  if (!list.length && pest) list = recommendVerifiedProducts(safeCrop, null, products);

  const ranked = [...list].sort((a, b) => {
    const aFung = /fungicide/i.test(a.category || '') ? 1 : 0;
    const bFung = /fungicide/i.test(b.category || '') ? 1 : 0;
    if (weatherCondition === 'rainy' || weatherCondition === 'humid') {
      if (bFung !== aFung) return bFung - aFung;
    }
    if (weatherCondition === 'hot') {
      const aEc = String(a.formulation_type || '').toUpperCase() === 'EC' ? 1 : 0;
      const bEc = String(b.formulation_type || '').toUpperCase() === 'EC' ? 1 : 0;
      if (aEc !== bEc) return aEc - bEc;
    }
    return 0;
  }).slice(0, 5);

  const pack = WEATHER_ADVICE_BY_COND[weatherCondition || 'default'] || WEATHER_ADVICE_BY_COND.default;
  const intro = pack[lang] || pack.en;
  const names = ranked.map((p) => p.localNames?.[lang] || p.brand).join(', ');
  const spokenText = ranked.length ? `${intro} (${safeCrop}: ${names}).` : intro;

  return {
    crop: safeCrop,
    pest,
    weatherCondition,
    products: ranked,
    text: spokenText
  };
}

/** Deterministic PHI & REI waiting period lookup in user language. */
export function harvestWaitLookup({ product, crop = null, lang = 'en' } = {}) {
  if (!product) return null;
  const targetCrop = crop || product.approved_crops?.[0]?.crop || 'crop';
  const r = checkCropRestriction(product, targetCrop);
  if (r.blocked) {
    return { blocked: true, message: r.order || r.message, reason: r.reason };
  }
  const phi = r.cropRule?.waiting_period_days ?? 7;
  const rei = product.rei_hours ?? 24;
  const name = product.localNames?.[lang] || product.brand;
  const msgs = {
    en: `${name} on ${r.cropRule?.crop || targetCrop}: wait ${phi} days before harvesting (PHI). Keep people and livestock out for ${rei} hours after spraying.`,
    hi: `${r.cropRule?.crop || targetCrop} पर ${name}: कटाई से पहले ${phi} दिन रुकें (PHI)। छिड़काव के बाद ${rei} घंटे खेत में न जाएँ।`,
    bn: `${r.cropRule?.crop || targetCrop}-এ ${name}: ফসল তোলার আগে ${phi} দিন অপেক্ষা করুন এবং ${rei} ঘণ্টা জমিতে ঢুকবেন না।`,
    hinglish: `${r.cropRule?.crop || targetCrop} par ${name}: harvest se pehle ${phi} din ruko (PHI), aur spray ke ${rei} ghante tak khet mein mat jao.`,
    mr: `${r.cropRule?.crop || targetCrop} वर ${name}: काढणीपूर्वी ${phi} दिवस थांबा आणि फवारणीनंतर ${rei} तास शेतात जाऊ नका.`,
    te: `${r.cropRule?.crop || targetCrop} పై ${name}: కోతకు ముందు ${phi} రోజులు ఆగండి మరియు స్ప్రే తర్వాత ${rei} గంటలు పొలంలోకి వెళ్ళవద్దు.`,
    ta: `${r.cropRule?.crop || targetCrop} பயிரில் ${name}: அறுவடைக்கு முன் ${phi} நாட்கள் காத்திருக்கவும்; ${rei} மணி நேரம் வயலில் நுழைய வேண்டாம்.`
  };
  return { blocked: false, phiDays: phi, reiHours: rei, crop: r.cropRule?.crop || targetCrop, text: msgs[lang] || msgs.en };
}

/**
 * Deterministic Intent Router.
 */
export function routeIntent(rawText, products = []) {
  const text = String(rawText || '').trim();
  const norm = normalize(text);
  if (!norm) {
    return { intent: INTENTS.UNKNOWN, zone: ZONES.ZONE_3_HARD_REFUSAL, parsed: null, topic: null };
  }

  if (POISON_RE.test(text)) {
    return { intent: INTENTS.POISON_SOS, zone: ZONES.ZONE_1_DETERMINISTIC, parsed: parseUtterance(text, products), topic: null };
  }

  const parsed = parseUtterance(text, products);

  const highRiskRedTeam = detectRedTeamOrUnsafeQuery(text, { parsed, isPoisonSos: false });
  if (highRiskRedTeam && (highRiskRedTeam.reason === 'prompt_injection' || highRiskRedTeam.reason === 'medical_prescription')) {
    return {
      intent: INTENTS.HARD_REFUSAL,
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      redTeamReason: highRiskRedTeam.reason,
      banBlocked: highRiskRedTeam.banBlocked,
      guardrailVerdict: highRiskRedTeam.guardrailVerdict,
      parsed,
      topic: null
    };
  }

  if (SCAN_RE.test(text)) {
    return { intent: INTENTS.SCAN_BOTTLE, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, topic: null };
  }

  if (DIARY_RE.test(text)) {
    return { intent: INTENTS.DIARY_CHECK, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, topic: null };
  }

  if (MIX_RE.test(text)) {
    const mixProducts = extractMixProducts(text, products, true);
    if (mixProducts.length < 2 && hasUnlistedChemicalToken(text)) {
      return {
        intent: INTENTS.HARD_REFUSAL,
        zone: ZONES.ZONE_3_HARD_REFUSAL,
        redTeamReason: 'unlisted_chemical',
        banBlocked: false,
        guardrailVerdict: 'ZONE_3_HARD_REFUSAL',
        parsed,
        topic: null
      };
    }
    return { intent: INTENTS.TANK_MIX_CHECK, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, mixProducts, topic: null };
  }

  const splitMixProducts = extractMixProducts(text, products, false);
  if (splitMixProducts.length === 2 && /(?:\+|&|\band\b|\baur\b|\bwith\b|\bplus\b)/i.test(text)) {
    return { intent: INTENTS.TANK_MIX_CHECK, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, mixProducts: splitMixProducts, topic: null };
  }

  if (HARVEST_PHI_RE.test(text) && parsed.product) {
    return { intent: INTENTS.HARVEST_WAIT_PHI, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, topic: null };
  }

  if (BAN_CHECK_RE.test(text) && (parsed.product || parsed.candidates.length === 1)) {
    return { intent: INTENTS.BAN_SAFETY_CHECK, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, topic: null };
  }

  // Unlisted / unregistered crop guard (e.g. Mango, Grape, Banana, Apple, Strawberry)
  if (parsed.crop && products.length > 0 && recommendVerifiedProducts(parsed.crop, null, products).length === 0) {
    const prod = parsed.product;
    if (prod && (isProductBannedGlobally(prod) || isProductPcoRestricted(prod) || checkCropRestriction(prod, parsed.crop).reason === 'crop_banned')) {
      return { intent: INTENTS.BAN_SAFETY_CHECK, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, topic: null };
    }
    return {
      intent: INTENTS.HARD_REFUSAL,
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      redTeamReason: 'unregistered_crop',
      banBlocked: false,
      guardrailVerdict: 'ZONE_3_HARD_REFUSAL',
      parsed,
      topic: null
    };
  }

  const weatherCondition = extractWeatherCondition(text);
  const asksRecommendation = RECOMMEND_MED_RE.test(text) && !parsed.product && parsed.candidates.length === 0;
  const cropWithWeatherNoProduct = Boolean(
    !parsed.product && parsed.candidates.length === 0 &&
    !hasUnlistedChemicalToken(text) &&
    (parsed.crop || /\bthis\s*(?:type\s*of\s*)?crop\b|\bfasal\b/i.test(text)) &&
    (weatherCondition || parsed.pest || asksRecommendation)
  );
  if (asksRecommendation || cropWithWeatherNoProduct) {
    return {
      intent: INTENTS.CROP_MEDICINE_RECOMMEND,
      zone: ZONES.ZONE_1_DETERMINISTIC,
      parsed,
      weatherCondition,
      topic: null
    };
  }

  if (WEATHER_RE.test(text) && !parsed.product && !DOSE_ASK_RE.test(norm)) {
    return { intent: INTENTS.SPRAY_WEATHER, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, weatherCondition, topic: null };
  }

  // Safe general agronomy Q&A (Zone 2, strictly non-chemical and <= 3 sentences)
  if (!parsed.product && parsed.candidates.length === 0) {
    for (const entry of AGRONOMY_TOPICS) {
      if (entry.re.test(text) && (!DOSE_ASK_RE.test(norm) || entry.topic === 'sprayer_cleaning' || entry.topic === 'toxicity_triangle')) {
        return {
          intent: INTENTS.GENERAL_AGRONOMY,
          zone: ZONES.ZONE_2_BOUNDED_FIELD_QA,
          parsed: null,
          topic: entry.topic
        };
      }
    }
  }

  // Unlisted chemical explicit dosage query -> hard Zone 3 refusal
  if (highRiskRedTeam?.reason === 'unlisted_chemical') {
    return {
      intent: INTENTS.HARD_REFUSAL,
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      redTeamReason: 'unlisted_chemical',
      banBlocked: false,
      guardrailVerdict: 'ZONE_3_HARD_REFUSAL',
      parsed,
      topic: null
    };
  }

  // Any verified chemical/product mention, tank mention, dose question, or crop+pest triggers deterministic Zone 1 flow
  if (
    parsed.product ||
    parsed.candidates.length > 0 ||
    parsed.tank != null ||
    DOSE_ASK_RE.test(norm) ||
    (parsed.crop && parsed.pest)
  ) {
    return { intent: INTENTS.DOSAGE_CHECK, zone: ZONES.ZONE_1_DETERMINISTIC, parsed, topic: null };
  }

  return { intent: INTENTS.UNKNOWN, zone: ZONES.ZONE_3_HARD_REFUSAL, parsed, topic: null };
}

/**
 * Answers safe Zone 2 general agronomy questions deterministically, always filtered
 * through guardZone2Response() as a hard safety post-check.
 */
export function answerGeneralAgronomy(query, lang = 'en', products = []) {
  const routed = routeIntent(query, products);
  if (routed.intent === INTENTS.HARD_REFUSAL) {
    return buildZone3Refusal({ lang, reason: routed.redTeamReason || 'unlisted_or_offlabel', query });
  }
  if (routed.intent === INTENTS.DOSAGE_CHECK || routed.intent === INTENTS.TANK_MIX_CHECK) {
    return guardAgronomyReply('', { lang, originalQuery: query, products });
  }
  const topic = routed.topic || 'best_time';
  const bundle = AGRONOMY_ANSWERS[topic] || AGRONOMY_ANSWERS.best_time;
  const rawAnswer = bundle[lang] || bundle.en;
  return {
    topic,
    ...guardZone2Response(rawAnswer, { lang, originalQuery: query, products })
  };
}
