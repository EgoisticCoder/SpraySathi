/**
 * Compiles `spray_sathi_dosage_db.csv` into the verified runtime database
 * `data/verified-pesticides.json` with strict schema validation.
 *
 * Run with: npm run build:db
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VALID_STATUSES = new Set([
  'APPROVED',
  'APPROVED_WITH_CROP_RESTRICTIONS',
  'BANNED_DANGER',
  'BANNED_ON_POTATO_AND_GROUNDNUT',
  'BANNED_ON_MAJOR_VEGETABLES'
]);

const VALID_FORMULATIONS = new Set(['WP', 'WG', 'SG', 'SC', 'SL', 'EC', 'CG']);
const VALID_UNITS = new Set(['g', 'ml']);

const BANNED_STATUSES = new Set(['BANNED_DANGER', 'BANNED_ON_MAJOR_VEGETABLES']);

const EXTRA_PRODUCT_META = {
  sulphur_80_wg: {
    localNames: {
      en: 'Sulphur 80% WDG',
      hi: 'सल्फर 80% WDG',
      bn: 'সালফার ৮০% WDG',
      hinglish: 'Sulphur 80 (Sulfex)',
      mr: 'सल्फर ८०% डब्ल्यूडीजी',
      te: 'సల్ఫర్ 80% WDG',
      ta: 'சல்பர் 80% WDG'
    },
    extra_aliases: ['sulphur', 'sulfur', 'sulphur 80', 'sulphur 80 wdg', 'sulfar', 'sulfer', 'sulpher', 'yellow powder', 'holud dawa'],
    packet: {
      color: 'yellow',
      band: 'green',
      shape: 'bag',
      hints: {
        en: 'Yellow bag / pouch, green triangle',
        hi: 'पीला बैग, हरा त्रिकोण',
        bn: 'হলুদ প্যাকেট, সবুজ ত্রিভুজ',
        hinglish: 'Peela bag, green triangle'
      }
    }
  },
  tricyclazole_75_wp: {
    localNames: {
      en: 'Tricyclazole 75% WP (Beam)',
      hi: 'ट्राइसाइक्लाज़ोल 75% WP (बीम)',
      bn: 'ট্রাইসাইক্লাজল ৭৫% WP (বিম)',
      hinglish: 'Beam (Tricyclazole)',
      mr: 'ट्रायसायक्लाझोल ७५% (बीम)',
      te: 'ట్రైసైక్లాజోల్ 75% (బీమ్)',
      ta: 'ட்ரைசைக்ளசோல் 75%'
    },
    extra_aliases: ['tricyclazole', 'tricyclazole 75', 'beam 75', 'baan'],
    packet: {
      color: 'white',
      band: 'yellow',
      shape: 'sachet',
      hints: {
        en: 'Silver/white pouch, yellow triangle',
        hi: 'सफेद/सिल्वर पैकेट, पीला त्रिकोण',
        bn: 'সাদা প্যাকেট, হলুদ ত্রিভুজ',
        hinglish: 'White/silver pouch, yellow triangle'
      }
    }
  },
  propiconazole_25_ec: {
    localNames: {
      en: 'Propiconazole 25% EC (Tilt)',
      hi: 'प्रोपिकोनाज़ोल 25% EC (टिल्ट)',
      bn: 'প্রোপিকোনাজল ২৫% EC (টিল্ট)',
      hinglish: 'Tilt (Propiconazole)',
      mr: 'प्रोपिकोनाझोल २५% (टिल्ट)',
      te: 'ప్రొపికొనజోల్ 25% (టిల్ట్)',
      ta: 'புரோபிகோனசோல் 25%'
    },
    extra_aliases: ['propiconazole', 'propiconazole 25', 'tilt 25'],
    packet: {
      color: 'white',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'Amber/white bottle, yellow triangle',
        hi: 'सफेद बोतल, पीला त्रिकोण',
        bn: 'সাদা বোতল, হলুদ ত্রিভুজ',
        hinglish: 'White bottle, yellow triangle'
      }
    }
  }
};

const PRODUCT_LOCAL_NAMES = {
  mancozeb_75_wp: {
    en: 'Dithane M-45 (Mancozeb 75% WP)',
    hi: 'डाइथेन एम-45 (मैंकोज़ेब 75%)',
    bn: 'ডাইথেন এম-৪৫ (ম্যানকোজেব ৭৫%)',
    hinglish: 'Dithane M-45',
    mr: 'डायथेन एम-४५',
    te: 'డైథేన్ ఎం-45',
    ta: 'டைதேன் எம்-45'
  },
  metalaxyl_m_4_mancozeb_64_wp: {
    en: 'Ridomil Gold (Metalaxyl-M + Mancozeb)',
    hi: 'रिडोमिल गोल्ड',
    bn: 'রিডোমিল গোল্ড',
    hinglish: 'Ridomil Gold',
    mr: 'रिडोमिल गोल्ड',
    te: 'రిడోమిల్ గోల్డ్',
    ta: 'ரிடோமில் கோல்ட்'
  },
  cymoxanil_8_mancozeb_64_wp: {
    en: 'Curzate M-8 (Cymoxanil + Mancozeb)',
    hi: 'कर्ज़ेट एम-8',
    bn: 'কার্জেট এম-৮',
    hinglish: 'Curzate M-8',
    mr: 'कर्झेट एम-८',
    te: 'కర్జేట్ ఎం-8',
    ta: 'கர்சேட் எம்-8'
  },
  carbendazim_12_mancozeb_63_wp: {
    en: 'Saaf (Carbendazim + Mancozeb)',
    hi: 'साफ (कार्बेन्डाजिम + मैंकोज़ेब)',
    bn: 'সাফ (কার্বেন্ডাজিম + ম্যানকোজেব)',
    hinglish: 'Saaf Powder',
    mr: 'साफ पावडर',
    te: 'సాఫ్ మందు',
    ta: 'சாப் மருந்து'
  },
  copper_oxychloride_50_wp: {
    en: 'Blitox-50 (Copper Oxychloride)',
    hi: 'ब्लाइटॉक्स-50 (कॉपर ऑक्सीक्लोराइड)',
    bn: 'ব্লাইটক্স-৫০ (কপার অক্সিক্লোরাইড)',
    hinglish: 'Blitox-50',
    mr: 'ब्लायटॉक्स-५०',
    te: 'బ్లైటాక్స్-50',
    ta: 'பிளைடாக்ஸ்-50'
  },
  azoxystrobin_23_sc: {
    en: 'Amistar (Azoxystrobin 23% SC)',
    hi: 'अमिस्टार (एज़ोक्सीस्ट्रोबिन)',
    bn: 'অ্যামিস্টার (অ্যাজোক্সিস্ট্রোবিন)',
    hinglish: 'Amistar',
    mr: 'अॅमिस्टार',
    te: 'అమిస్టార్',
    ta: 'அமிஸ்டார்'
  },
  chlorantraniliprole_18_5_sc: {
    en: 'Coragen (Chlorantraniliprole 18.5% SC)',
    hi: 'कोराजेन (क्लोरेंट्रानिलिप्रोल)',
    bn: 'কোরাজেন (ক্লোরান্ট্রানিলিপ্রোল)',
    hinglish: 'Coragen',
    mr: 'कोराजन',
    te: 'కొరాజెన్',
    ta: 'கொராஜன்'
  },
  imidacloprid_17_8_sl: {
    en: 'Confidor (Imidacloprid 17.8% SL)',
    hi: 'कॉन्फिडोर (इमिडाक्लोप्रिड)',
    bn: 'কনফিডর (ইমিডাক্লোপ্রিড)',
    hinglish: 'Confidor',
    mr: 'कॉन्फिडोर',
    te: 'కాన్ఫిడోర్',
    ta: 'கான்ஃபிடார்'
  },
  emamectin_benzoate_5_sg: {
    en: 'Proclaim (Emamectin Benzoate 5% SG)',
    hi: 'प्रोक्लेम (इमामेक्टिन बेंजोएट)',
    bn: 'প্রোক্লেম (ইমামেক্টিন বেনজোয়েট)',
    hinglish: 'Proclaim',
    mr: 'प्रोक्लेम',
    te: 'ప్రోక్లెయిమ్',
    ta: 'புரோக்ளைம்'
  },
  thiamethoxam_25_wg: {
    en: 'Actara (Thiamethoxam 25% WG)',
    hi: 'एक्टारा (थियामेथोक्सम)',
    bn: 'অ্যাক্টারা (থিয়ামেথক্সাম)',
    hinglish: 'Actara',
    mr: 'अॅक्टारा',
    te: 'యాక్టారా',
    ta: 'ஆக்டாரா'
  },
  monocrotophos_36_sl: {
    en: 'Monocrotophos 36% SL (BANNED)',
    hi: 'मोनोक्रोटोफॉस 36% (प्रतिबंधित)',
    bn: 'মোনোক্রোটোফস ৩৬% (নিষিদ্ধ)',
    hinglish: 'Monocrotophos 36 (BANNED)',
    mr: 'मोनोक्रोटोफॉस ३६% (बंदी)',
    te: 'మోనోక్రోటోఫాస్ 36% (నిషేధం)',
    ta: 'மோனோகுரோட்டோபாஸ் (தடை)'
  },
  paraquat_dichloride_24_sl: {
    en: 'Paraquat 24% SL (BANNED)',
    hi: 'पैराक्वाट 24% (प्रतिबंधित)',
    bn: 'প্যারাকোয়াট ২৪% (নিষিদ্ধ)',
    hinglish: 'Paraquat / Gramoxone (BANNED)',
    mr: 'पॅराक्वाट २४% (बंदी)',
    te: 'పారాక్వాట్ 24% (నిషేధం)',
    ta: 'பாராகுவாட் (தடை)'
  },
  phorate_10_cg: {
    en: 'Phorate 10% CG (Thimet - BANNED)',
    hi: 'फोरेट 10% / थिमेट (प्रतिबंधित)',
    bn: 'ফোরেট ১০% / থিমেট (নিষিদ্ধ)',
    hinglish: 'Phorate / Thimet (BANNED)',
    mr: 'फोरेट / थिमेट (बंदी)',
    te: 'ఫోరేట్ / థిమెట్ (నిషేధం)',
    ta: 'போரேட் / திமெட் (தடை)'
  },
  oxyfluorfen_23_5_ec: {
    en: 'Goal (Oxyfluorfen 23.5% EC)',
    hi: 'गोल (ऑक्सीफ्लुओरफेन)',
    bn: 'গোল (অক্সিফ্লুরফেন)',
    hinglish: 'Goal (Oxyfluorfen)',
    mr: 'गोल (ऑक्सीफ्लुओरफेन)',
    te: 'గోల్ (ఆక్సిఫ్లోరోఫెన్)',
    ta: 'கோல் (ஆக்சிஃப்ளோர்பென்)'
  },
  malathion_50_ec: {
    en: 'Malathion 50% EC (Vegetable Ban)',
    hi: 'मैलाथियान 50% (सब्जियों पर प्रतिबंधित)',
    bn: 'ম্যালাথিয়ন ৫০% (সবজিতে নিষিদ্ধ)',
    hinglish: 'Malathion 50 (Restricted)',
    mr: 'मॅलॅथिऑन ५०% (भाज्यांवर बंदी)',
    te: 'మాలాథియాన్ 50% (నిషేధం)',
    ta: 'மாலத்தியான் 50% (தடை)'
  }
};

/** RFC-4180 CSV parser supporting BOM, CRLF/LF, and escaped quotes. */
export function parseCsv(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  if (!rows.length) return [];
  const headers = rows[0].map((h) => h.trim());
  const records = [];
  for (let r = 1; r < rows.length; r += 1) {
    const values = rows[r];
    if (values.length === 1 && values[0].trim() === '') continue;
    if (values.length !== headers.length) {
      throw new Error(`CSV column count mismatch on line ${r + 1}: expected ${headers.length}, got ${values.length}`);
    }
    const obj = {};
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = (values[c] ?? '').trim();
    }
    records.push(obj);
  }
  return records;
}

function splitList(str, sep = ';') {
  return String(str || '')
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseToxicityColor(triangle) {
  const m = String(triangle || '').match(/\b(RED|YELLOW|BLUE|GREEN)\b/i);
  return m ? m[1].toLowerCase() : 'yellow';
}

function parseBoolean(val, fieldName, rowId) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'true') return true;
  if (s === 'false') return false;
  throw new Error(`Invalid boolean for ${fieldName} on ${rowId}: "${val}"`);
}

const PRODUCT_PACKETS = {
  mancozeb_75_wp: { color: 'yellow', band: 'red', shape: 'sachet', hints: { en: 'Yellow sachet, red band', bn: 'হলুদ প্যাকেট, লাল দাগ', hi: 'पीला पैकेट, लाल पट्टी', hinglish: 'Peela packet, laal patti' } },
  metalaxyl_m_4_mancozeb_64_wp: { color: 'white', band: 'green', shape: 'sachet', hints: { en: 'White & gold sachet', bn: 'সাদা ও সোনালি প্যাকেট', hi: 'सफेद और सुनहरा पैकेट', hinglish: 'White-gold packet' } },
  cymoxanil_8_mancozeb_64_wp: { color: 'white', band: 'blue', shape: 'sachet', hints: { en: 'Silver/green foil pouch', bn: 'সিলভার/সবুজ প্যাকেট', hi: 'सिल्वर/हरा पैकेट', hinglish: 'Silver-hara pouch' } },
  carbendazim_12_mancozeb_63_wp: { color: 'blue', band: 'green', shape: 'sachet', hints: { en: 'Bright blue UPL Saaf pouch', bn: 'উজ্জ্বল নীল প্যাকেট', hi: 'चमकीला नीला पैकेट', hinglish: 'Neela packet (Saaf)' } },
  copper_oxychloride_50_wp: { color: 'blue', band: 'blue', shape: 'box', hints: { en: 'Blue-green powder pack', bn: 'নীল-সবুজ প্যাকেট', hi: 'नीला-हरा पैकेट', hinglish: 'Blue-green packet' } },
  azoxystrobin_23_sc: { color: 'white', band: 'green', shape: 'bottle', hints: { en: 'White plastic bottle, green label', bn: 'সাদা বোতল, সবুজ লেবেল', hi: 'सफेद बोतल, हरा लेबल', hinglish: 'White bottle, green label' } },
  sulphur_80_wg: { color: 'yellow', band: 'green', shape: 'bag', hints: { en: 'Yellow bag / pouch, green band', bn: 'হলুদ প্যাকেট, সবুজ দাগ', hi: 'पीला बैग, हरा पट्टी', hinglish: 'Peela bag, hari patti' } },
  tricyclazole_75_wp: { color: 'white', band: 'yellow', shape: 'sachet', hints: { en: 'Silver/white pouch, yellow triangle', bn: 'সাদা প্যাকেট, হলুদ ত্রিভুজ', hi: 'सफेद पैकेट, पीला त्रिकोण', hinglish: 'White pouch, yellow triangle' } },
  propiconazole_25_ec: { color: 'white', band: 'yellow', shape: 'bottle', hints: { en: 'White bottle, yellow triangle', bn: 'সাদা বোতল, হলুদ ত্রিভুজ', hi: 'सफेद बोतल, पीला त्रिकोण', hinglish: 'White bottle, yellow triangle' } },
  chlorantraniliprole_18_5_sc: { color: 'white', band: 'blue', shape: 'small bottle', hints: { en: 'Small white bottle, red/green label', bn: 'ছোট সাদা বোতল', hi: 'छोटी सफेद बोतल', hinglish: 'Chhoti safed bottle' } },
  imidacloprid_17_8_sl: { color: 'white', band: 'yellow', shape: 'bottle', hints: { en: 'White bottle, yellow triangle', bn: 'সাদা বোতল, হলুদ ত্রিভুজ', hi: 'सफेद बोतल, पीला त्रिकोण', hinglish: 'White bottle, yellow triangle' } },
  emamectin_benzoate_5_sg: { color: 'white', band: 'yellow', shape: 'sachet', hints: { en: 'Compact pouch, yellow triangle', bn: 'ছোট পাউচ, হলুদ ত্রিভুজ', hi: 'छोटा पाउच, पीला त्रिकोण', hinglish: 'Chhota pouch, yellow triangle' } },
  thiamethoxam_25_wg: { color: 'white', band: 'blue', shape: 'sachet', hints: { en: 'White/green/blue Actara pouch', bn: 'সাদা/সবুজ/নীল প্যাকেট', hi: 'सफेद/नीला पैकेट', hinglish: 'White-blue pouch' } },
  oxyfluorfen_23_5_ec: { color: 'amber', band: 'yellow', shape: 'bottle', hints: { en: 'Amber liquid bottle, yellow triangle', bn: 'খয়েরি তরল বোতল, হলুদ ত্রিভুজ', hi: 'भूरे रंग की बोतल, पीला त्रिकोण', hinglish: 'Bottle, yellow triangle' } },
  monocrotophos_36_sl: { color: 'red', band: 'red', shape: 'bottle', hints: { en: 'Red triangle poison bottle (BANNED)', bn: 'লাল ত্রিভুজ বিষাক্ত বোতল (নিষিদ্ধ)', hi: 'लाल त्रिकोण ज़हर बोतल (प्रतिबंधित)', hinglish: 'Red triangle bottle (BANNED)' } },
  paraquat_dichloride_24_sl: { color: 'blue', band: 'red', shape: 'bottle', hints: { en: 'Dark blue-green herbicide (BANNED)', bn: 'নীল-সবুজ আগাছানাশক (নিষিদ্ধ)', hi: 'नीली-हरी खरपतवार दवा (प्रतिबंधित)', hinglish: 'Neeli ghas dawa (BANNED)' } },
  phorate_10_cg: { color: 'red', band: 'red', shape: 'bag', hints: { en: 'Grey/black granules, red triangle (BANNED)', bn: 'কালো দানা, লাল ত্রিভুজ (নিষিদ্ধ)', hi: 'काले दाने, लाल त्रिकोण (प्रतिबंधित)', hinglish: 'Kaale daane, red triangle (BANNED)' } },
  malathion_50_ec: { color: 'amber', band: 'blue', shape: 'bottle', hints: { en: 'Pungent liquid bottle (Vegetable Ban)', bn: 'গন্ধযুক্ত বোতল (সবজিতে নিষিদ্ধ)', hi: 'तेज़ गंध वाली बोतल (सब्जियों पर प्रतिबंधित)', hinglish: 'Badbudar bottle (Restricted)' } }
};

function assertValidRow(row, idx) {
  const line = idx + 2;
  if (!row.id) throw new Error(`Missing id at CSV line ${line}`);
  if (!VALID_STATUSES.has(row.status)) {
    throw new Error(`Invalid status "${row.status}" for ${row.id} at line ${line}`);
  }
  if (!row.active_ingredient) throw new Error(`Missing active_ingredient for ${row.id} at line ${line}`);
  if (!row.source_citation) throw new Error(`Missing source_citation for ${row.id} at line ${line}`);
  if (!row.moa_group) throw new Error(`Missing moa_group for ${row.id} at line ${line}`);
  if (!VALID_FORMULATIONS.has(row.formulation_type)) {
    throw new Error(`Invalid formulation_type "${row.formulation_type}" for ${row.id} at line ${line}`);
  }
  const rei = Number(row.rei_hours);
  if (!Number.isInteger(rei) || (!BANNED_STATUSES.has(row.status) && rei < 0)) {
    throw new Error(`Invalid rei_hours "${row.rei_hours}" for ${row.id} at line ${line}`);
  }
  parseBoolean(row.bee_toxic, 'bee_toxic', row.id);

  if (row.bengali_aliases.includes('লাল दवा')) {
    throw new Error(`Mixed-script typo "লাল दवा" still present on ${row.id} at line ${line}`);
  }

  if (!BANNED_STATUSES.has(row.status)) {
    const dose = Number(row.dose_per_liter);
    if (!Number.isFinite(dose) || dose <= 0) {
      throw new Error(`Invalid dose_per_liter "${row.dose_per_liter}" for ${row.id}/${row.crop} at line ${line}`);
    }
    if (!VALID_UNITS.has(row.unit)) {
      throw new Error(`Invalid unit "${row.unit}" for ${row.id}/${row.crop} at line ${line}`);
    }
    const phi = Number(row.waiting_period_days);
    if (!Number.isFinite(phi) || phi < 0) {
      throw new Error(`Invalid waiting_period_days "${row.waiting_period_days}" for ${row.id}/${row.crop} at line ${line}`);
    }
    if (!row.crop || row.crop.startsWith('NONE')) {
      throw new Error(`Missing approved crop on ${row.id} at line ${line}`);
    }
  }
}

export function compileVerifiedDb(csvText, companionJson = null) {
  const rows = parseCsv(csvText);
  if (!rows.length) throw new Error('CSV has no data rows');

  const jsonById = new Map();
  for (const item of companionJson?.products || []) {
    jsonById.set(item.id, item);
  }

  const productMap = new Map();
  let totalCombinations = 0;

  rows.forEach((row, idx) => {
    assertValidRow(row, idx);
    const companion = jsonById.get(row.id) || {};
    const extraMeta = EXTRA_PRODUCT_META[row.id] || {};

    if (!productMap.has(row.id)) {
      const bengali = splitList(row.bengali_aliases);
      const hindiHinglish = splitList(row.hindi_hinglish_aliases);
      const compAliases = companion.local_aliases || {};
      const allBrands = splitList(row.popular_brands);
      const toxicityColor = parseToxicityColor(row.toxicity_triangle);
      const localNames = PRODUCT_LOCAL_NAMES[row.id] || extraMeta.localNames || {
        en: `${allBrands[0] || row.active_ingredient}`,
        hi: allBrands[0] || row.active_ingredient,
        bn: allBrands[0] || row.active_ingredient,
        hinglish: allBrands[0] || row.active_ingredient
      };

      productMap.set(row.id, {
        id: row.id,
        status: row.status,
        brand: allBrands[0] || row.active_ingredient,
        popular_brands: allBrands,
        active_ingredient: row.active_ingredient,
        chemical: row.active_ingredient,
        category: row.category,
        formulation_type: row.formulation_type,
        moa_group: row.moa_group,
        rei_hours: Number(row.rei_hours),
        bee_toxic: parseBoolean(row.bee_toxic, 'bee_toxic', row.id),
        source_citation: row.source_citation,
        toxicity_triangle: row.toxicity_triangle,
        toxicity_color: toxicityColor,
        localNames,
        local_aliases: {
          bengali,
          hindi_hinglish: hindiHinglish,
          marathi: compAliases.marathi || [],
          tamil: compAliases.tamil || [],
          telugu: compAliases.telugu || [],
          extra: extraMeta.extra_aliases || []
        },
        visual_identification: companion.visual_identification || {
          formulation_appearance: `${row.formulation_type} formulation`,
          toxicity_triangle_color: row.toxicity_triangle
        },
        packet: PRODUCT_PACKETS[row.id] || extraMeta.packet || null,
        what_it_is: companion.what_it_is || row.category,
        approved_crops: [],
        banned_crops: splitList(row.banned_crops),
        restriction_order: row.restriction_order,
        tank_mix_warnings: companion.tank_mix_warnings || [],
        safety_precautions: splitList(row.safety_precautions, '|'),
        poisoning_first_aid: row.poisoning_first_aid
      });
    }

    const entry = productMap.get(row.id);
    if (!BANNED_STATUSES.has(row.status)) {
      const companionCrop = (companion.approved_crops || []).find(
        (c) => String(c.crop || '').toLowerCase() === row.crop.toLowerCase()
      );
      entry.approved_crops.push({
        crop: row.crop,
        local_crop_names: companionCrop?.local_crop_names || [],
        target_pests: splitList(row.target_pests),
        dose_per_liter: Number(row.dose_per_liter),
        unit: row.unit,
        dose_per_15L_tank: Number(row.dose_per_15L_tank),
        bottle_caps_15L: row.bottle_caps_15L,
        waiting_period_days: Number(row.waiting_period_days),
        rei_hours: Number(row.rei_hours),
        bee_toxic: parseBoolean(row.bee_toxic, 'bee_toxic', row.id),
        source_citation: row.source_citation,
        spray_notes: companionCrop?.spray_notes || ''
      });
      totalCombinations += 1;
    }
  });

  if (totalCombinations < 25) {
    throw new Error(`Expected at least 25 crop-chemical combinations, got ${totalCombinations}`);
  }

  const products = [...productMap.values()];
  return {
    metadata: {
      database_name: 'Spray Sathi Verified Pesticide Dosage & Safety Database',
      version: '2.0.0-india',
      compiled_from: 'spray_sathi_dosage_db.csv',
      total_products: products.length,
      total_crop_combinations: totalCombinations,
      regulatory_sources: companionJson?.metadata?.regulatory_sources || [
        'CIBRC Major Uses of Pesticides (ppqs.gov.in)',
        'Insecticides (Prohibition) Order, 2023 - S.O. 4294(E)',
        'Paraquat Dichloride Prohibition Order, 2026 - S.O. 5234(E)',
        'PPQS AESA-Based IPM Package'
      ],
      units: {
        cap_ml: 10,
        cap_g: 10,
        scoop_g: 15,
        syringe_threshold_ml: 2,
        standard_tank_sizes_l: [10, 15, 16, 20]
      },
      emergency_contacts: {
        kisan_call_centre: '1800-180-1551',
        national_ambulance: '108',
        national_poisons_info_centre_aiims: '1800-116-117'
      }
    },
    products
  };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const csvPath = path.join(root, 'spray_sathi_dosage_db.csv');
  const companionPath = path.join(root, 'spray_sathi_dosage_db.json');
  const outPath = path.join(root, 'data', 'verified-pesticides.json');

  const csvText = await readFile(csvPath, 'utf8');
  let companionJson = null;
  try {
    companionJson = JSON.parse(await readFile(companionPath, 'utf8'));
  } catch {
    companionJson = null;
  }

  const compiled = compileVerifiedDb(csvText, companionJson);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(compiled, null, 2)}\n`, 'utf8');
  console.log(
    `Built ${path.relative(root, outPath)}: ${compiled.metadata.total_products} products, ${compiled.metadata.total_crop_combinations} crop-chemical combinations.`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[build-verified-db] FAILED:', err.message);
    process.exit(1);
  });
}
