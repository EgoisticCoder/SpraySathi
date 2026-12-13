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
  'BANNED_ON_MAJOR_VEGETABLES',
  'RESTRICTED_PCO'
]);

const VALID_FORMULATIONS = new Set(['WP', 'WG', 'SG', 'SC', 'SL', 'EC', 'CG']);
const VALID_UNITS = new Set(['g', 'ml']);

const BANNED_STATUSES = new Set(['BANNED_DANGER', 'BANNED_ON_MAJOR_VEGETABLES', 'RESTRICTED_PCO']);

const EXTRA_PRODUCT_META = {
  sulphur_80_wg: {
    localNames: {
      en: 'Sulfex (Sulphur 80% WDG)',
      hi: 'सल्फेक्स (सल्फर 80% WDG)',
      bn: 'সালফার ৮০% WDG',
      hinglish: 'Sulfex (Sulphur 80)',
      mr: 'सल्फर ८०% डब्ल्यूडीजी',
      te: 'సల్ఫర్ 80% WDG',
      ta: 'சல்பர் 80% WDG'
    },
    extra_aliases: ['sulphur', 'sulfur', 'sulphur 80', 'sulphur 80 wdg', 'sulfar', 'sulfer', 'sulpher', 'sulfex', 'cosavet', 'yellow powder', 'holud dawa'],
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
      en: 'Beam (Tricyclazole 75% WP)',
      hi: 'बीम (ट्राइसाइक्लाज़ोल 75% WP)',
      bn: 'ট্রাইসাইক্লাজল ৭৫% WP (বিম)',
      hinglish: 'Beam (Tricyclazole)',
      mr: 'ट्रायसायक्लाझोल ७५% (बीम)',
      te: 'ట్రైసైక్లాజోల్ 75% (బీమ్)',
      ta: 'ட்ரைசைக்ளசோல் 75%'
    },
    extra_aliases: ['tricyclazole', 'tricyclazole 75', 'beam', 'beam 75', 'baan', 'sivic'],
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
      en: 'Tilt (Propiconazole 25% EC)',
      hi: 'टिल्ट (प्रोपिकोनाज़ोल 25% EC)',
      bn: 'প্রোপিকোনাজল ২৫% EC (টিল্ট)',
      hinglish: 'Tilt (Propiconazole)',
      mr: 'प्रोपिकोनाझोल २५% (टिल्ट)',
      te: 'ప్రొపికొనజోల్ 25% (టిల్ట్)',
      ta: 'புரோபிகோனசோல் 25%'
    },
    extra_aliases: ['propiconazole', 'propiconazole 25', 'tilt', 'tilt 25'],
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
  },
  carbendazim_50_wp: {
    localNames: {
      en: 'Bavistin (Carbendazim 50% WP)',
      hi: 'बाविस्टिन (कार्बेन्डाज़िम 50% WP)',
      bn: 'ব্যাভিস্টিন (কার্বেনডাজিম ৫০% WP)',
      hinglish: 'Bavistin (Carbendazim 50)',
      mr: 'बाविस्टिन (कार्बेन्डाझिम ५०%)',
      te: 'బావిస్టిన్ (కార్బెండజిమ్ 50%)',
      ta: 'பாவிஸ்டின் (கார்பென்டசிம் 50%)'
    },
    extra_aliases: ['carbendazim 50', 'carbendazim 50 wp', 'bavistin 50', 'derosal', 'dhanustin'],
    packet: {
      color: 'white',
      band: 'green',
      shape: 'sachet',
      hints: {
        en: 'White/green powder pack, green triangle',
        hi: 'सफेद-हरा पाउडर पैकेट, हरा त्रिकोण',
        bn: 'সাদা-সবুজ পাউডার প্যাকেট, সবুজ ত্রিভুজ',
        hinglish: 'White-green packet (Bavistin)'
      }
    }
  },
  fipronil_5_sc: {
    localNames: {
      en: 'Regent (Fipronil 5% SC)',
      hi: 'रीजेंट (फिप्रोनिल 5% SC)',
      bn: 'রিজেন্ট (ফিপ্রোনিল ৫% SC)',
      hinglish: 'Regent (Fipronil 5%)',
      mr: 'रीजेंट (फिप्रोनिल ५% SC)',
      te: 'రీజెంట్ (ఫిప్రోనిల్ 5% SC)',
      ta: 'ரீஜென்ட் (பிப்ரோனில் 5% SC)'
    },
    extra_aliases: ['fipronil', 'fipronil 5', 'regent', 'regent sc', 'agadi sc'],
    packet: {
      color: 'white',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'White liquid bottle, yellow triangle',
        hi: 'सफेद तरल बोतल, पीला त्रिकोण',
        bn: 'সাদা তরল বোতল, হলুদ ত্রিভুজ',
        hinglish: 'White bottle (Regent)'
      }
    }
  },
  lambda_cyhalothrin_5_ec: {
    localNames: {
      en: 'Karate (Lambda-cyhalothrin 5% EC)',
      hi: 'कराटे (लैम्ब्डा-सायहेलोथ्रिन 5% EC)',
      bn: 'ক্যারাটে (ল্যাম্বডা-সাইহ্যালোথ্রিন ৫% EC)',
      hinglish: 'Karate (Lambda 5%)',
      mr: 'कराटे (लॅम्बडा-सायहेलोथ्रिन ५%)',
      te: 'కరాటే (లాంబ్డా-సైహలోత్రిన్ 5%)',
      ta: 'கராத்தே (லாம்டா-சைஹாலோத்ரின் 5%)'
    },
    extra_aliases: ['lambda cyhalothrin', 'lambda-cyhalothrin', 'karate', 'kung fu', 'matador', 'reeva 5'],
    packet: {
      color: 'amber',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'Dark amber/silver bottle, yellow triangle',
        hi: 'भूरी/सिल्वर बोतल, पीला त्रिकोण',
        bn: 'বাদামি/সিলভার বোতল, হলুদ ত্রিভুজ',
        hinglish: 'Karate bottle, yellow triangle'
      }
    }
  },
  chlorpyrifos_20_ec: {
    localNames: {
      en: 'Dursban (Chlorpyrifos 20% EC)',
      hi: 'डर्सबान (क्लोरपाइरीफॉस 20% EC)',
      bn: 'ক্লোরপাইরিফস ২০% EC (ডার্সবান)',
      hinglish: 'Dursban (Chlorpyrifos 20%)',
      mr: 'क्लोरपायरिफॉस २०% EC',
      te: 'క్లోర్పైరిఫాస్ 20% EC',
      ta: 'குளோர்பைரிபாஸ் 20% EC'
    },
    extra_aliases: ['chlorpyrifos 20', 'chlorpyriphos 20', 'dursban', 'tricel', 'lethal', 'predator 20'],
    packet: {
      color: 'amber',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'Amber EC bottle, yellow triangle',
        hi: 'भूरी EC बोतल, पीला त्रिकोण',
        bn: 'বাদামি EC বোতল, হলুদ ত্রিভুজ',
        hinglish: 'Amber bottle, yellow triangle'
      }
    }
  },
  pendimethalin_30_ec: {
    localNames: {
      en: 'Stomp (Pendimethalin 30% EC)',
      hi: 'स्टॉम्प (पेंडीमेथालिन 30% EC)',
      bn: 'স্টম্প (পেন্ডিমেথালিন ৩০% EC)',
      hinglish: 'Stomp (Pendimethalin 30%)',
      mr: 'स्टॉम्प (पेंडीमेथालिन ३०%)',
      te: 'స్టాంప్ (పెండిమెథాలిన్ 30%)',
      ta: 'ஸ்டாம்ப் (பென்டிமெத்தலின் 30%)'
    },
    extra_aliases: ['pendimethalin', 'pendimethalin 30', 'stomp', 'pendistar', 'dhanutop', 'dost'],
    packet: {
      color: 'amber',
      band: 'blue',
      shape: 'bottle',
      hints: {
        en: 'Orange-brown emulsion, blue triangle',
        hi: 'नारंगी-भूरी बोतल, नीला त्रिकोण',
        bn: 'কমলা-বাদামি তরল বোতল, নীল ত্রিভুজ',
        hinglish: 'Stomp bottle, blue triangle'
      }
    }
  },
  glyphosate_41_sl: {
    localNames: {
      en: 'Roundup (Glyphosate 41% SL — PCO Only)',
      hi: 'राउंडअप (ग्लाइफोसेट 41% — केवल PCO)',
      bn: 'গ্লাইফোসেট ৪১% SL (শুধুমাত্র PCO — S.O. 4994(E))',
      hinglish: 'Roundup (Glyphosate 41% — PCO Only)',
      mr: 'ग्लायफोसेट ४१% (फक्त PCO साठी प्रतिबंधित)',
      te: 'గ్లైఫోసేట్ 41% (PCO మాత్రమే పరిమితం)',
      ta: 'கிளைபோசேட் 41% (PCO மட்டும்)'
    },
    extra_aliases: ['glyphosate', 'glyphosate 41', 'roundup', 'glycel', 'sweep', 'weedoff'],
    packet: {
      color: 'amber',
      band: 'blue',
      shape: 'bottle',
      hints: {
        en: 'Herbicide bottle — PCO Restricted (S.O. 4994(E))',
        hi: 'खरपतवार बोतल — केवल लाइसेंसी PCO के लिए (S.O. 4994(E))',
        bn: 'আগাছানাশক বোতল — কেবল PCO-র জন্য সীমাবদ্ধ (S.O. 4994(E))',
        hinglish: 'Roundup bottle — PCO restricted'
      }
    }
  },
  hexaconazole_5_ec: {
    localNames: {
      en: 'Contaf (Hexaconazole 5% EC)',
      hi: 'कॉन्टाफ (हेक्साकोनाज़ोल 5% EC)',
      bn: 'কনটাফ (হেক্সাকোনাজল ৫% EC)',
      hinglish: 'Contaf (Hexaconazole)',
      mr: 'कॉन्टाफ (हेक्साकोनाझोल ५%)',
      te: 'కాంటాఫ్ (హెక్సాకొనజోల్ 5%)',
      ta: 'கான்டாப் (ஹெக்ஸாகோனசோல் 5%)'
    },
    extra_aliases: ['hexaconazole', 'hexaconazole 5', 'contaf', 'sitara', 'hexazole'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'bottle',
      hints: {
        en: 'White bottle, blue triangle',
        hi: 'सफेद बोतल, नीला त्रिकोण',
        bn: 'সাদা বোতল, নীল ত্রিভুজ',
        hinglish: 'Contaf bottle, blue triangle'
      }
    }
  },
  tebuconazole_25_9_ec: {
    localNames: {
      en: 'Folicur (Tebuconazole 25.9% EC)',
      hi: 'फोलिक्योर (टेबूकोनाज़ोल 25.9% EC)',
      bn: 'ফলিকিউর (টেবুকোনাজল ২৫.৯% EC)',
      hinglish: 'Folicur (Tebuconazole)',
      mr: 'फोलिक्युअर (टेब्युकोनाझोल २५.९%)',
      te: 'ఫోలిక్యూర్ (టెబుకొనజోల్ 25.9%)',
      ta: 'போலிக்யூர் (டெபுகோனசோல் 25.9%)'
    },
    extra_aliases: ['tebuconazole', 'tebuconazole 25.9', 'folicur', 'orius'],
    packet: {
      color: 'white',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'White/silver bottle, yellow triangle',
        hi: 'सफेद बोतल, पीला त्रिकोण',
        bn: 'সাদা বোতল, হলুদ ত্রিভুজ',
        hinglish: 'Folicur bottle, yellow triangle'
      }
    }
  },
  difenoconazole_25_ec: {
    localNames: {
      en: 'Score (Difenoconazole 25% EC)',
      hi: 'स्कोर (डिफेनोकोनाज़ोल 25% EC)',
      bn: 'স্কোর (ডিফেনোকোনাজল ২৫% EC)',
      hinglish: 'Score (Difenoconazole)',
      mr: 'स्कोर (डायफेनोकोनाझोल २५%)',
      te: 'స్కోర్ (డైఫెనోకొనజోల్ 25%)',
      ta: 'ஸ்கோர் (டிபெனோகோனசோல் 25%)'
    },
    extra_aliases: ['difenoconazole', 'difenoconazole 25', 'score', 'shriram score'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'bottle',
      hints: {
        en: 'Small white bottle, blue triangle',
        hi: 'छोटी सफेद बोतल, नीला त्रिकोण',
        bn: 'ছোট সাদা বোতল, নীল ত্রিভুজ',
        hinglish: 'Score bottle, blue triangle'
      }
    }
  },
  buprofezin_25_sc: {
    localNames: {
      en: 'Applaud (Buprofezin 25% SC)',
      hi: 'एप्लॉड (ब्यूप्रोफेज़िन 25% SC)',
      bn: 'অ্যাপ্লাউড (বুপ্রোফেজিন ২৫% SC)',
      hinglish: 'Applaud (Buprofezin 25%)',
      mr: 'अ‍ॅप्लॉड (ब्युप्रोफेझिन २५%)',
      te: 'అప్లాడ్ (బుప్రోఫెజిన్ 25%)',
      ta: 'அப்ளாட் (புப்ரோபெசின் 25%)'
    },
    extra_aliases: ['buprofezin', 'buprofezin 25', 'applaud', 'bupro', 'flotis'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'bottle',
      hints: {
        en: 'White SC bottle, blue triangle',
        hi: 'सफेद SC बोतल, नीला त्रिकोण',
        bn: 'সাদা SC বোতল, নীল ত্রিভুজ',
        hinglish: 'Applaud bottle, blue triangle'
      }
    }
  },
  flonicamid_50_wg: {
    localNames: {
      en: 'Ulala (Flonicamid 50% WG)',
      hi: 'उलाला (फ्लोनिकामिड 50% WG)',
      bn: 'উলালা (ফ্লোনিকামিড ৫০% WG)',
      hinglish: 'Ulala (Flonicamid 50%)',
      mr: 'उलाला (फ्लोनिकॅमिड ५०%)',
      te: 'ఉలాలా (ఫ్లోనికమిడ్ 50%)',
      ta: 'உலாலா (புளோனிகாமிட் 50%)'
    },
    extra_aliases: ['flonicamid', 'flonicamid 50', 'ulala', 'panama'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'sachet',
      hints: {
        en: 'Red/white foil pouch, blue triangle',
        hi: 'सफेद/लाल पाउच, नीला त्रिकोण',
        bn: 'সাদা-লাল পাউচ, নীল ত্রিভুজ',
        hinglish: 'Ulala pouch, blue triangle'
      }
    }
  },
  pymetrozine_50_wg: {
    localNames: {
      en: 'Chess (Pymetrozine 50% WG)',
      hi: 'चेस (पाइमेट्रोज़िन 50% WG)',
      bn: 'চেস (পাইমেট্রোজিন ৫০% WG)',
      hinglish: 'Chess (Pymetrozine 50%)',
      mr: 'चेस (पायमेट्रोझिन ५०%)',
      te: 'చెస్ (పైమెట్రోజిన్ 50%)',
      ta: 'செஸ் (பைமெட்ரோசின் 50%)'
    },
    extra_aliases: ['pymetrozine', 'pymetrozine 50', 'chess', 'pleno'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'sachet',
      hints: {
        en: 'Silver foil pouch, blue triangle',
        hi: 'सिल्वर पाउच, नीला त्रिकोण',
        bn: 'সিলভার পাউচ, নীল ত্রিভুজ',
        hinglish: 'Chess pouch, blue triangle'
      }
    }
  },
  spinosad_45_sc: {
    localNames: {
      en: 'Tracer (Spinosad 45% SC)',
      hi: 'ट्रेसर (स्पिनोसैड 45% SC)',
      bn: 'ট্রেসার (স্পিনোসাড ৪৫% SC)',
      hinglish: 'Tracer (Spinosad 45%)',
      mr: 'ट्रेसर (स्पिनोसॅड ४५%)',
      te: 'ట్రేసర్ (స్పినోసాడ్ 45%)',
      ta: 'டிரேசர் (ஸ்பினோசாட் 45%)'
    },
    extra_aliases: ['spinosad', 'spinosad 45', 'tracer', 'conserve'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'small bottle',
      hints: {
        en: 'Small white bottle, blue triangle',
        hi: 'छोटी सफेद बोतल, नीला त्रिकोण',
        bn: 'ছোট সাদা বোতল, নীল ত্রিভুজ',
        hinglish: 'Tracer small bottle, blue triangle'
      }
    }
  },
  indoxacarb_14_5_sc: {
    localNames: {
      en: 'Avaunt (Indoxacarb 14.5% SC)',
      hi: 'अवॉन्ट (इंडोक्साकार्ब 14.5% SC)',
      bn: 'অ্যাভন্ট (ইন্ডোক্সাকার্ব ১৪.৫% SC)',
      hinglish: 'Avaunt (Indoxacarb)',
      mr: 'अवॉन्ट (इंडोक्साकार्ब १४.५%)',
      te: 'అవాంట్ (ఇండోక్సాకార్బ్ 14.5%)',
      ta: 'அவான்ட் (இன்டாக்சாகார்ப் 14.5%)'
    },
    extra_aliases: ['indoxacarb', 'indoxacarb 14.5', 'avaunt', 'dhawa gold', 'kingdoxa'],
    packet: {
      color: 'white',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'White bottle, yellow triangle',
        hi: 'सफेद बोतल, पीला त्रिकोण',
        bn: 'সাদা বোতল, হলুদ ত্রিভুজ',
        hinglish: 'Avaunt bottle, yellow triangle'
      }
    }
  },
  flubendiamide_39_35_sc: {
    localNames: {
      en: 'Fame (Flubendiamide 39.35% SC)',
      hi: 'फेम (फ्लूबेंडायमाइड 39.35% SC)',
      bn: 'ফেম (ফ্লুবেন্ডায়ামাইড ৩৯.৩৫% SC)',
      hinglish: 'Fame (Flubendiamide)',
      mr: 'फेम (फ्लुबेंडामाईड ३९.३५%)',
      te: 'ఫేమ్ (ఫ్లూబెండమైడ్ 39.35%)',
      ta: 'பேம் (புளூபென்டியமைட் 39.35%)'
    },
    extra_aliases: ['flubendiamide', 'flubendiamide 39.35', 'fame'],
    packet: {
      color: 'white',
      band: 'blue',
      shape: 'small bottle',
      hints: {
        en: 'Tiny white bottle (use syringe), blue triangle',
        hi: 'छोटी सफेद बोतल (सिरिंज से नापें), नीला त्रिकोण',
        bn: 'ছোট সাদা বোতল (সিরিঞ্জ ব্যবহার করুন), নীল ত্রিভুজ',
        hinglish: 'Fame small bottle, blue triangle'
      }
    }
  },
  pretilachlor_50_ec: {
    localNames: {
      en: 'Rifit (Pretilachlor 50% EC)',
      hi: 'रिफिट (प्रेटिलाक्लोर 50% EC)',
      bn: 'রিফিট (প্রেটিলাক্লোর ৫০% EC)',
      hinglish: 'Rifit (Pretilachlor 50%)',
      mr: 'रिफिट (प्रेटिलाक्लोर ५०%)',
      te: 'రిఫిట్ (ప్రెటిలాక్లోర్ 50%)',
      ta: 'ரிபிட் (பிரிட்டிலகுளோர் 50%)'
    },
    extra_aliases: ['pretilachlor', 'pretilachlor 50', 'rifit', 'eraze'],
    packet: {
      color: 'amber',
      band: 'blue',
      shape: 'bottle',
      hints: {
        en: 'Paddy pre-emergence bottle, blue triangle',
        hi: 'धान खरपतवार बोतल, नीला त्रिकोण',
        bn: 'ধানের আগাছা বোতল, নীল ত্রিভুজ',
        hinglish: 'Rifit paddy bottle, blue triangle'
      }
    }
  },
  '2_4_d_amine_58_sl': {
    localNames: {
      en: 'Weedmar (2,4-D Amine Salt 58% SL)',
      hi: 'वीडमार (2,4-D एमाइन 58% SL)',
      bn: 'উইডমার (২,৪-ডি অ্যামিন ৫৮% SL)',
      hinglish: 'Weedmar (2,4-D Amine 58%)',
      mr: 'वीडमार (२,४-डी अमाईन ५८%)',
      te: 'వీడ్‌మార్ (2,4-D అమైన్ 58%)',
      ta: 'வீட்மார் (2,4-D அமைன் 58%)'
    },
    extra_aliases: ['2 4 d', '2,4-d', '2 4-d', '2 4 d amine', 'weedmar', 'weedout', 'zura'],
    packet: {
      color: 'amber',
      band: 'yellow',
      shape: 'bottle',
      hints: {
        en: 'Amber liquid bottle — NEVER near Cotton/Vegetables',
        hi: 'भूरी बोतल — कपास और सब्जियों से दूर रखें',
        bn: 'বাদামি বোতল — তুলা ও সবজির কাছে স্প্রে করবেন না',
        hinglish: 'Weedmar bottle — Cotton/Vegetables blocked'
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
    en: 'Monocil (Monocrotophos 36% SL — BANNED)',
    hi: 'मोनोसिल / लाल दवा (प्रतिबंधित)',
    bn: 'মোনোসিল / লাল ওষুধ (নিষিদ্ধ)',
    hinglish: 'Monocil / Lal Dawa (BANNED)',
    mr: 'मोनोसिल / लाल औषध (बंदी)',
    te: 'మోనోసిల్ (నిషేధం)',
    ta: 'மோனோசில் (தடை)'
  },
  paraquat_dichloride_24_sl: {
    en: 'Gramoxone (Paraquat 24% SL — BANNED)',
    hi: 'ग्रैमोक्सोन (पैराक्वाट 24% — प्रतिबंधित)',
    bn: 'গ্রামোক্সোন (প্যারাকোয়াট ২৪% — নিষিদ্ধ)',
    hinglish: 'Gramoxone (Paraquat — BANNED)',
    mr: 'ग्रॅमोक्सोन (पॅराक्वाट २४% — बंदी)',
    te: 'గ్రామోక్సోన్ (పారాక్వాట్ 24% — నిషేధం)',
    ta: 'கிராமாக்சோன் (பாராகுவாட் — தடை)'
  },
  phorate_10_cg: {
    en: 'Thimet (Phorate 10% CG — BANNED)',
    hi: 'थिमेट (फोरेट 10% — प्रतिबंधित)',
    bn: 'থিমেট (ফোরেট ১০% — নিষিদ্ধ)',
    hinglish: 'Thimet (Phorate — BANNED)',
    mr: 'थिमेट (फोरेट — बंदी)',
    te: 'థిమెట్ (ఫోరేట్ — నిషేధం)',
    ta: 'திமெட் (போரேட் — தடை)'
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
