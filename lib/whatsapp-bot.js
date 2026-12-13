/**
 * Spray Sathi — Full-Parity Deterministic Twilio WhatsApp Bot (`lib/whatsapp-bot.js`).
 *
 * Pure zero-LLM-dosage-math router and formatter reusing `lib/matcher.js`,
 * `lib/intent-router.js`, `lib/tank-mix.js`, `lib/resistance.js`,
 * `lib/weather-advisory.js`, `js/scanner.js`, and `data/verified-pesticides.json`.
 * Never hardcodes Twilio credentials; fails safely when Twilio or AI providers
 * are unconfigured, offline, or in 2026 Trial template-only mode.
 */

import { readFileSync } from 'node:fs';
import {
  checkCropRestriction,
  computeVerifiedDose,
  describeCaps,
  findProducts,
  formatNumber,
  isProductBannedGlobally,
  isProductPcoRestricted,
  parseTank,
  safeHarvestDate
} from './matcher.js';
import {
  INTENTS,
  ZONES,
  answerGeneralAgronomy,
  harvestWaitLookup,
  recommendForCropAndWeather,
  routeIntent
} from './intent-router.js';
import { checkTankMix } from './tank-mix.js';
import { checkResistanceRotation } from './resistance.js';
import { evaluateSprayWindow } from './weather-advisory.js';
import { parseQrPayload, validateExpiryAndBan } from '../js/scanner.js';

const APP_URL = 'https://spray-sathi.vercel.app';
const KCC_NUMBER = '1800-180-1551';
const AIIMS_NUMBER = '1800-116-117';
const SOS_NUMBER = '108';
const MAX_WHATSAPP_CHARS = 890;

const FARMER_HUBS = [
  { id: 'delhi', name: 'Delhi', re: /\b(?:delhi|new\s*delhi|ncr|noida|gurgaon|gurugram)\b/i, lat: 28.6139, lon: 77.2090 },
  { id: 'kolkata', name: 'Kolkata', re: /\b(?:kolkata|calcutta|wb|west\s*bengal|howrah|hooghly|nadia|bardhaman)\b/i, lat: 22.5726, lon: 88.3639 },
  { id: 'patna', name: 'Patna', re: /\b(?:patna|bihar|muzaffarpur|gaya|nalanda)\b/i, lat: 25.5941, lon: 85.1376 },
  { id: 'lucknow', name: 'Lucknow', re: /\b(?:lucknow|up|kanpur|varanasi|agra|prayagraj|barabanki)\b/i, lat: 26.8467, lon: 80.9462 },
  { id: 'pune', name: 'Pune', re: /\b(?:pune|nashik|maharashtra|nagpur|satara)\b/i, lat: 18.5204, lon: 73.8567 },
  { id: 'hyderabad', name: 'Hyderabad', re: /\b(?:hyderabad|telangana|warangal|karimnagar)\b/i, lat: 17.3850, lon: 78.4867 },
  { id: 'bengaluru', name: 'Bengaluru', re: /\b(?:bengaluru|bangalore|karnataka|mysuru)\b/i, lat: 12.9716, lon: 77.5946 },
  { id: 'ludhiana', name: 'Ludhiana', re: /\b(?:ludhiana|punjab|amritsar|jalandhar|bathinda|chandigarh)\b/i, lat: 30.9010, lon: 75.8573 },
  { id: 'indore', name: 'Indore', re: /\b(?:indore|bhopal|mp|madhya\s*pradesh|ujjain)\b/i, lat: 22.7196, lon: 75.8577 },
  { id: 'jaipur', name: 'Jaipur', re: /\b(?:jaipur|rajasthan|kota|udaipur|jodhpur)\b/i, lat: 26.9124, lon: 75.7873 }
];

let cachedProducts = null;
const recentEvents = [];
const phoneSessions = new Map();

export function getVerifiedProducts() {
  if (!cachedProducts) {
    const raw = readFileSync(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw);
    cachedProducts = Array.isArray(parsed?.products) ? parsed.products : [];
  }
  return cachedProducts;
}

export function clearWhatsAppSessions() {
  phoneSessions.clear();
}

function detectWhatsAppLang(text = '', langHint = 'en') {
  const s = String(text || '').trim();
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/\b(?:aalu|aloo|tamatar|mirch|baingan|dhaan|gehun|kitna|dalna|daalna|dalu|karo|mila|sakte|kya|mausam|baarish|chhidkav|dhakkan)\b/i.test(s)) {
    return 'hinglish';
  }
  if (langHint === 'hi' || langHint === 'hinglish') return langHint;
  return 'en';
}

export function redactPhone(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.length >= 4) return `****${digits.slice(-4)}`;
  return '****user';
}

function getOrCreateSession(phoneKey) {
  if (!phoneKey) return null;
  const key = String(phoneKey);
  if (!phoneSessions.has(key)) {
    if (phoneSessions.size > 500) {
      const oldestKey = phoneSessions.keys().next().value;
      if (oldestKey) phoneSessions.delete(oldestKey);
    }
    phoneSessions.set(key, { lastProduct: null, lastCrop: null, lastTank: 15, diary: [] });
  }
  return phoneSessions.get(key);
}

export function recordWhatsAppEvent({ fromMasked, query, mediaType = 'text', zone = ZONES.ZONE_1_DETERMINISTIC, delivery = 'ok' }) {
  recentEvents.unshift({
    fromMasked: String(fromMasked || '****user'),
    query: String(query || '').replace(/\s+/g, ' ').trim().slice(0, 64) || '(media)',
    mediaType: String(mediaType || 'text'),
    zone: String(zone || ZONES.ZONE_1_DETERMINISTIC),
    delivery: String(delivery || 'ok'),
    timestamp: new Date().toISOString()
  });
  if (recentEvents.length > 5) recentEvents.length = 5;
}

export function getRecentWhatsAppEvents() {
  return [...recentEvents];
}

export function clearRecentWhatsAppEvents() {
  recentEvents.length = 0;
}

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripTechnicalJargon(text) {
  return String(text || '')
    .replace(/\((?:IRAC|FRAC|HRAC)\s+[A-Za-z0-9+. /-]+\)/gi, '')
    .replace(/\b(?:ZONE[_\s]?[123](?:_[A-Z_]+)?|Zone\s*[123])\b/gi, '')
    .replace(/\b(?:Sarvam(?:\s+AI)?|ElevenLabs)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function clampWhatsAppReply(text) {
  const clean = stripTechnicalJargon(text);
  if (clean.length <= MAX_WHATSAPP_CHARS) return clean;
  return `${clean.slice(0, MAX_WHATSAPP_CHARS - 1).trimEnd()}…`;
}

function triangleBadge(product) {
  const color = String(product?.toxicity_color || product?.toxicity_triangle || '').toLowerCase();
  if (color.includes('red')) return '🔴 Red Triangle (Extreme Caution)';
  if (color.includes('yellow')) return '🟡 Yellow Triangle (Highly Toxic)';
  if (color.includes('blue')) return '🔵 Blue Triangle (Moderately Toxic)';
  return '🟢 Green Triangle (Caution)';
}

function formatPhysicalMeasure(dose) {
  const totalStr = `${formatNumber(dose.total)} ${dose.unit}`;
  const perCapVal = dose.unit === 'ml' ? '10 ml' : '10 g';
  if (dose.useSyringeWarning || Number(dose.total) < 2) {
    return `💉 *Measure: 5ml Syringe ONLY* (${totalStr} total — under 1/5 cap, never pour by cap!)`;
  }
  const caps = dose.caps || describeCaps(dose.rawCaps);
  if (!caps) return `🥄 *Measure:* ${totalStr} total`;
  const exactCaps = Number(caps.exact ?? caps.caps ?? dose.rawCaps);
  if (exactCaps >= 0.24 && exactCaps < 0.42) {
    return `🥄 *Measure: About 1/3 cap (1 small spoon)* (${totalStr} total · ${perCapVal}/cap)`;
  }
  if (Math.abs(exactCaps - 0.5) < 0.08) {
    return `🥄 *Measure: Half bottle-cap* (${totalStr} total · ${perCapVal}/cap)`;
  }
  if (Math.abs(exactCaps - 0.75) < 0.08) {
    return `🥄 *Measure: 3/4 bottle-cap* (${totalStr} total · ${perCapVal}/cap)`;
  }
  const countText = caps.quarterText || formatNumber(exactCaps);
  const word = exactCaps > 1.25 ? 'bottle-caps' : 'bottle-cap';
  return `🥄 *Measure: ${countText} ${word}* (${totalStr} total · ${perCapVal}/cap)`;
}

const GREETING_RE =
  /^\s*(?:hi+|hello+|hey+|hlo+|namaste+|namaskar+|nomoshkar+|help|start|menu|kisan|spray\s*sathi|नमस्ते|मदद)\s*[!?.।]*$/i;

function greetingReply() {
  return clampWhatsAppReply([
    '🙏 *Namaste! Spray Sathi Safe Dosing Bot*',
    'फसल और दवा का सही, सत्यापित माप पाएं (0% अंदाज़ा):',
    '',
    'Send any query / ये भेजकर पूछें:',
    '• *Aloo Dithane 15L* (exact cap dose)',
    '• *Paraquat* (ban check)',
    '• *Mix Dithane Confidor* (tank-mix + WALES order)',
    '• *Weather today* (spray wind/rain check)',
    '• *Best time to spray* / *Medicine for potato in rain*',
    '• 🎙️ Or send a Hindi/English voice note or bottle photo!',
    '',
    `🔊 Voice App: ${APP_URL}`
  ].join('\n'));
}

function formatBotBrandHeadline(product) {
  if (!product) return 'This medicine';
  const rivals = Array.isArray(product.popular_brands) ? product.popular_brands : [];
  const rival = rivals.find((b) => String(b || '').trim().toLowerCase() !== String(product.brand || '').trim().toLowerCase());
  return rival ? `${product.brand} / ${rival}` : (product.brand || product.active_ingredient || 'This medicine');
}

function buildBanReply(product, { crop = null, reason = 'banned', order = '' } = {}) {
  const title = formatBotBrandHeadline(product);
  const active = product?.active_ingredient ? `\n   (${product.active_ingredient})` : '';
  const citation = order || product?.restriction_order || 'Prohibited under Indian Gazette Regulations.';
  const headline = reason === 'expired'
    ? '🛑 *STOP — EXPIRED BOTTLE (DO NOT SPRAY)*'
    : reason === 'crop_banned' && crop
      ? `🛑 *STOP — DO NOT SPRAY ON ${String(crop).toUpperCase()}*`
      : reason === 'restricted_pco'
        ? '🛑 *STOP — LICENSED PCO ONLY (DO NOT SPRAY)*'
        : '🛑 *STOP — DO NOT SPRAY*';

  return clampWhatsAppReply([
    headline,
    `🚫 *Chemical:* ${title}${active}`,
    `⚖️ *Order:* ${citation}`,
    reason === 'expired'
      ? '⚠️ *Expired chemicals degrade and burn crops.*'
      : '⚠️ *NO ANTIDOTE / FATAL RISK* — Keep away from crops, food, and water.',
    `📞 Call Kisan Call Centre: *${KCC_NUMBER}*`,
    `🚑 Poison / Medical Emergency: *${SOS_NUMBER}*`
  ].join('\n'));
}

function buildPoisonSosReply(product = null) {
  const lines = [
    '🚑 *POISON / SPRAY EXPOSURE EMERGENCY*',
    '1. Move patient to fresh air immediately & remove soaked clothes.',
    '2. Flush eyes gently with clean water for 15 minutes; wash skin with soap.',
    '3. Keep unconscious patient sideways; bring pesticide bottle to hospital.'
  ];
  if (product?.poisoning_first_aid) {
    lines.push(`🩺 *Doctor Note:* ${product.poisoning_first_aid}`);
  }
  lines.push(`🚑 *Call Ambulance:* ${SOS_NUMBER}`);
  lines.push(`🏥 *AIIMS Poison Info:* ${AIIMS_NUMBER}`);
  lines.push(`📞 *Kisan Helpline:* ${KCC_NUMBER}`);
  return clampWhatsAppReply(lines.join('\n'));
}

function buildRefusalReply(query = '') {
  const snippet = String(query || '').trim().slice(0, 60);
  return clampWhatsAppReply([
    '🛡️ *Outside Verified Register — Refusing to Guess*',
    snippet
      ? `Cannot verify "${snippet}" against India CIBRC approved labels. We never guess pesticide dosages.`
      : 'Cannot verify this crop or chemical against India CIBRC approved labels. We never guess dosages.',
    `📞 Verify with Kisan Call Centre: *${KCC_NUMBER}*`,
    `🔊 Voice & Scanner App: ${APP_URL}`
  ].join('\n'));
}

function buildTankMixReply(mix, crop) {
  if (mix.hardBlock) {
    return buildBanReply(mix.bannedProduct || null, {
      crop,
      reason: mix.reasonCode === 'crop_banned' ? 'crop_banned' : 'banned',
      order: mix.detail
    });
  }
  const icon = mix.compatible ? '✅' : '⛔';
  const lines = [
    `${icon} *Tank-Mix Safety Verdict*`,
    stripTechnicalJargon(mix.summary || ''),
    stripTechnicalJargon(mix.detail || '')
  ];
  if (mix.compatible && Array.isArray(mix.wales?.steps) && mix.wales.steps.length) {
    lines.push('🥣 *WALES Mixing Order:*');
    for (const s of mix.wales.steps.slice(0, 5)) {
      lines.push(`${s.code}: ${s.label}`);
    }
  }
  lines.push(`🔊 Full Visual Card: ${APP_URL}`);
  return clampWhatsAppReply(lines.filter(Boolean).join('\n'));
}

function buildApprovedDoseReply(dose, product, { resistance = null, lang = 'en' } = {}) {
  const tri = triangleBadge(product);
  const measureLine = formatPhysicalMeasure(dose);
  const lines = [
    '✅ *Spray Sathi Verified Dose*',
    `🧪 *Medicine:* *${formatBotBrandHeadline(product)}*`,
    `   (${product.active_ingredient})`,
    `🌱 *Crop:* ${dose.crop} | 🛢️ *Tank:* ${formatNumber(dose.tank)}L`,
    `${tri}`,
    measureLine,
    `⏳ *Safe Harvest Wait:* ${dose.phiDays} days`,
    dose.beeToxic ? '🐝 *Bee Alert:* Spray before 8 AM or after 6 PM only!' : null,
    '🧤 *Safety:* Gloves • Mask • Spray with wind'
  ].filter(Boolean);
  if (resistance?.risk) {
    const resMsg = resistance.farmerWarning?.[lang] || resistance.farmerWarning?.en || '';
    if (resMsg) lines.push(`⚠️ *Rotation Tip:* ${stripTechnicalJargon(resMsg)}`);
  }
  lines.push(`🔊 Open Voice & Cap Card: ${APP_URL}`);
  return clampWhatsAppReply(lines.join('\n'));
}

function formatWeatherReply(advisory, cityLabel = 'Kolkata Area', temp = null) {
  const icon = advisory.light === 'RED' ? '🛑' : advisory.light === 'AMBER' ? '🟡' : '✅';
  const tempLine = temp != null ? ` (${temp}°C)` : '';
  return clampWhatsAppReply([
    `${icon} *Spray Weather — ${cityLabel}${tempLine}*`,
    `*${advisory.headline || advisory.status}*`,
    advisory.detail || advisory.spokenAdvisory,
    advisory.binaryDecision === 'DO_NOT_SPRAY'
      ? '💸 Waiting protects your ₹600 spray from washing off or drifting.'
      : '🌬️ Calm 4-hour spray window ahead. Always wear gloves & mask.',
    `🔊 Live Interactive Radar: ${APP_URL}`
  ].join('\n'));
}

/**
 * Deterministically handles an incoming WhatsApp text / QR / transcribed voice / OCR query.
 * Returns `{ zone, intent, replyText, matchedRecord }`.
 */
export function handleWhatsAppQuery({ text = '', langHint = 'en', products = null, phoneKey = null } = {}) {
  const productList = Array.isArray(products) && products.length ? products : getVerifiedProducts();
  const cleanText = String(text || '').trim();
  const lang = detectWhatsAppLang(cleanText, langHint);
  const session = getOrCreateSession(phoneKey);

  if (!cleanText || GREETING_RE.test(cleanText)) {
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: 'GREETING',
      replyText: greetingReply(),
      matchedRecord: null
    };
  }

  // Handle QR payload strings directly (SS1|... / GS1 / manufacturer URL)
  if (/^\s*(?:SS1\||https?:\/\/|01\d{14})/i.test(cleanText)) {
    const inspection = parseQrPayload(cleanText, productList);
    const qrProd = inspection?.productId
      ? productList.find((p) => p.id === inspection.productId) || null
      : null;
    if (qrProd) {
      const gate = validateExpiryAndBan(inspection, qrProd, new Date(), session?.lastCrop || null);
      if (gate.blocked) {
        return {
          zone: ZONES.ZONE_1_DETERMINISTIC,
          intent: 'QR_BLOCK',
          replyText: buildBanReply(qrProd, { crop: session?.lastCrop || null, reason: gate.reason, order: gate.order || gate.message }),
          matchedRecord: qrProd
        };
      }
      const crop = session?.lastCrop || qrProd.approved_crops?.[0]?.crop || 'Potato';
      const tank = session?.lastTank || 15;
      const dose = computeVerifiedDose(qrProd, crop, tank);
      if (!dose.blocked) {
        return {
          zone: ZONES.ZONE_1_DETERMINISTIC,
          intent: INTENTS.DOSAGE_CHECK,
          replyText: buildApprovedDoseReply(dose, qrProd, { lang }),
          matchedRecord: qrProd
        };
      }
    }
  }

  // Session follow-up: bare tank resize ("20L", "16 liter") or repeat when a prior product exists
  if (session?.lastProduct) {
    const bareTank = parseTank(cleanText, productList);
    const bareRoute = findProducts(cleanText, productList);
    if (bareTank != null && !bareRoute.product && bareRoute.candidates.length === 0) {
      const dose = computeVerifiedDose(session.lastProduct, session.lastCrop || 'Potato', bareTank);
      if (!dose.blocked) {
        session.lastTank = bareTank;
        return {
          zone: ZONES.ZONE_1_DETERMINISTIC,
          intent: INTENTS.DOSAGE_CHECK,
          replyText: buildApprovedDoseReply(dose, session.lastProduct, { lang }),
          matchedRecord: session.lastProduct
        };
      }
    }
  }

  const routed = routeIntent(cleanText, productList);

  if (routed.intent === INTENTS.POISON_SOS) {
    const prod = routed.parsed?.product || session?.lastProduct || null;
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: INTENTS.POISON_SOS,
      replyText: buildPoisonSosReply(prod),
      matchedRecord: prod
    };
  }

  if (routed.intent === INTENTS.TANK_MIX_CHECK && routed.mixProducts?.length === 2) {
    const mix = checkTankMix(routed.mixProducts[0], routed.mixProducts[1], {
      crop: routed.parsed?.crop || session?.lastCrop || null,
      lang: lang === 'hi' || lang === 'hinglish' ? lang : 'en'
    });
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: INTENTS.TANK_MIX_CHECK,
      replyText: buildTankMixReply(mix, routed.parsed?.crop || null),
      matchedRecord: mix.bannedProduct || routed.mixProducts[0]
    };
  }

  if (routed.intent === INTENTS.HARD_REFUSAL) {
    if (routed.banBlocked && routed.parsed?.product) {
      const p = routed.parsed.product;
      return {
        zone: ZONES.ZONE_1_DETERMINISTIC,
        intent: 'BAN_BLOCK',
        replyText: buildBanReply(p, {
          crop: routed.parsed.crop || null,
          reason: isProductPcoRestricted(p) ? 'restricted_pco' : 'banned',
          order: p.restriction_order
        }),
        matchedRecord: p
      };
    }
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      intent: INTENTS.HARD_REFUSAL,
      replyText: buildRefusalReply(cleanText),
      matchedRecord: routed.parsed?.product || null
    };
  }

  if (routed.intent === INTENTS.CROP_MEDICINE_RECOMMEND) {
    const crop = routed.parsed?.crop || session?.lastCrop || 'Potato';
    const rec = recommendForCropAndWeather({
      crop,
      pest: routed.parsed?.pest || null,
      weatherCondition: routed.weatherCondition || null,
      products: productList,
      lang
    });
    if (session) session.lastCrop = rec.crop;
    const pickedList = rec.products.map((p) => `• *${formatBotBrandHeadline(p)}*\n  (${p.active_ingredient})`).join('\n');
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: INTENTS.CROP_MEDICINE_RECOMMEND,
      replyText: clampWhatsAppReply([
        `🌿 *Verified Options for ${rec.crop}*`,
        rec.text,
        pickedList,
        `💬 Reply with bottle name + tank size (e.g. "*${rec.crop} ${rec.products[0]?.brand || 'Dithane'} 15L*") for exact cap dose.`
      ].filter(Boolean).join('\n')),
      matchedRecord: rec.products[0] || null
    };
  }

  if (routed.intent === INTENTS.HARVEST_WAIT_PHI && routed.parsed?.product) {
    const prod = routed.parsed.product;
    const crop = routed.parsed.crop || session?.lastCrop || prod.approved_crops?.[0]?.crop || 'Potato';
    const waitInfo = harvestWaitLookup({ product: prod, crop, lang });
    if (waitInfo?.blocked) {
      return {
        zone: ZONES.ZONE_1_DETERMINISTIC,
        intent: 'BAN_BLOCK',
        replyText: buildBanReply(prod, { crop, reason: waitInfo.reason, order: waitInfo.message }),
        matchedRecord: prod
      };
    }
    if (waitInfo) {
      return {
        zone: ZONES.ZONE_1_DETERMINISTIC,
        intent: INTENTS.HARVEST_WAIT_PHI,
        replyText: clampWhatsAppReply(`⏳ *Safe Harvest Wait*\n${waitInfo.text}\n🔊 Full Diary: ${APP_URL}`),
        matchedRecord: prod
      };
    }
  }

  if (routed.intent === INTENTS.GENERAL_AGRONOMY) {
    const reply = answerGeneralAgronomy(cleanText, lang, productList);
    if (!reply.allowed || reply.zone === ZONES.ZONE_3_HARD_REFUSAL) {
      return {
        zone: ZONES.ZONE_3_HARD_REFUSAL,
        intent: INTENTS.HARD_REFUSAL,
        replyText: buildRefusalReply(cleanText),
        matchedRecord: null
      };
    }
    return {
      zone: ZONES.ZONE_2_BOUNDED_FIELD_QA,
      intent: INTENTS.GENERAL_AGRONOMY,
      replyText: clampWhatsAppReply(`🌿 *Safe Spray Guide*\n${reply.text}\n🔊 Voice App: ${APP_URL}`),
      matchedRecord: null
    };
  }

  if (routed.intent === INTENTS.SPRAY_WEATHER) {
    const adv = evaluateSprayWindow({ rainProbPercent: 5, windSpeedKmh: 6, beeToxic: Boolean(session?.lastProduct?.bee_toxic), localHour: 9, lang });
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: INTENTS.SPRAY_WEATHER,
      replyText: formatWeatherReply(adv, 'Default Reference'),
      matchedRecord: null
    };
  }

  const prod = routed.parsed?.product || (routed.parsed?.candidates?.length === 1 ? routed.parsed.candidates[0] : null);
  if (!prod) {
    if (routed.parsed?.crop) {
      if (session) session.lastCrop = routed.parsed.crop;
      return {
        zone: ZONES.ZONE_1_DETERMINISTIC,
        intent: 'NEED_MEDICINE',
        replyText: clampWhatsAppReply([
          `🌱 Crop detected: *${routed.parsed.crop}*`,
          'Please also send the bottle/medicine name (for example: *Aloo Dithane 15L* or *Mirch Confidor*).',
          `🔊 Or open interactive crop picker: ${APP_URL}`
        ].join('\n')),
        matchedRecord: null
      };
    }
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      intent: INTENTS.HARD_REFUSAL,
      replyText: buildRefusalReply(cleanText),
      matchedRecord: null
    };
  }

  const activeCrop = routed.parsed?.crop || session?.lastCrop || prod.approved_crops?.[0]?.crop || null;
  if (isProductBannedGlobally(prod) || isProductPcoRestricted(prod)) {
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: 'BAN_BLOCK',
      replyText: buildBanReply(prod, {
        crop: activeCrop,
        reason: isProductPcoRestricted(prod) ? 'restricted_pco' : 'banned',
        order: prod.restriction_order
      }),
      matchedRecord: prod
    };
  }

  const restriction = checkCropRestriction(prod, activeCrop);
  if (restriction.blocked) {
    if (restriction.reason === 'unregistered_crop') {
      return {
        zone: ZONES.ZONE_3_HARD_REFUSAL,
        intent: INTENTS.HARD_REFUSAL,
        replyText: buildRefusalReply(`${prod.brand} on ${activeCrop}`),
        matchedRecord: prod
      };
    }
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: 'BAN_BLOCK',
      replyText: buildBanReply(prod, {
        crop: activeCrop,
        reason: restriction.reason,
        order: restriction.order || restriction.message
      }),
      matchedRecord: prod
    };
  }

  const activeTank = routed.parsed?.tank || session?.lastTank || 15;
  const dose = computeVerifiedDose(prod, activeCrop, activeTank);
  if (dose.blocked) {
    return {
      zone: ZONES.ZONE_3_HARD_REFUSAL,
      intent: INTENTS.HARD_REFUSAL,
      replyText: buildRefusalReply(`${prod.brand} ${activeCrop}`),
      matchedRecord: prod
    };
  }

  let resistance = null;
  if (session) {
    const harvest = safeHarvestDate(dose.phiDays);
    const entry = {
      id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
      crop: dose.crop,
      productId: prod.id,
      product: prod.brand,
      chemical: prod.active_ingredient,
      moaGroup: prod.moa_group,
      tank: activeTank,
      total: dose.total,
      unit: dose.unit,
      phiDays: dose.phiDays,
      safeDateISO: harvest ? harvest.toISOString() : null,
      status: 'safe'
    };
    resistance = checkResistanceRotation({
      product: prod,
      crop: dose.crop,
      diary: session.diary,
      products: productList,
      currentEntryId: entry.id,
      now: new Date()
    });
    session.diary.unshift(entry);
    if (session.diary.length > 10) session.diary.length = 10;
    session.lastProduct = prod;
    session.lastCrop = dose.crop;
    session.lastTank = activeTank;
  }

  return {
    zone: ZONES.ZONE_1_DETERMINISTIC,
    intent: INTENTS.DOSAGE_CHECK,
    replyText: buildApprovedDoseReply(dose, prod, { resistance, lang }),
    matchedRecord: prod
  };
}

/**
 * Full async WhatsApp query handler (adds live Open-Meteo 4h weather spray forecasts).
 */
export async function handleWhatsAppQueryAsync({
  text = '',
  langHint = 'en',
  products = null,
  phoneKey = null,
  fetchImpl = fetch
} = {}) {
  const base = handleWhatsAppQuery({ text, langHint, products, phoneKey });
  if (base.intent !== INTENTS.SPRAY_WEATHER) return base;

  const cleanText = String(text || '').trim();
  const lang = detectWhatsAppLang(cleanText, langHint);
  const hub = FARMER_HUBS.find((h) => h.re.test(cleanText)) || FARMER_HUBS[1];
  const session = phoneKey ? phoneSessions.get(String(phoneKey)) : null;

  try {
    const q = new URLSearchParams({
      latitude: String(hub.lat),
      longitude: String(hub.lon),
      hourly: 'precipitation_probability,precipitation,wind_speed_10m,temperature_2m',
      forecast_days: '2',
      timezone: 'auto'
    });
    const res = await fetchImpl(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw new Error(`weather_${res.status}`);
    const data = await res.json();
    const hours = data.hourly?.time || [];
    const now = Date.now();
    let indices = hours
      .map((ts, i) => ({ at: new Date(ts).getTime(), i }))
      .filter((x) => Number.isFinite(x.at) && x.at >= now - 1800_000 && x.at <= now + 4 * 3600_000);
    if (!indices.length && hours.length) {
      indices = [0, 1, 2, 3].filter((i) => i < hours.length).map((i) => ({ i }));
    }
    const rainProb = indices.reduce((max, x) => Math.max(max, Number(data.hourly?.precipitation_probability?.[x.i] || 0)), 0);
    const rain = Math.round(indices.reduce((max, x) => Math.max(max, Number(data.hourly?.precipitation?.[x.i] || 0)), 0) * 10) / 10;
    const wind = Math.round(indices.reduce((max, x) => Math.max(max, Number(data.hourly?.wind_speed_10m?.[x.i] || 0)), 0));
    const tempRaw = data.hourly?.temperature_2m?.[indices[0]?.i ?? 0];
    const temp = Number.isFinite(Number(tempRaw)) ? Math.round(Number(tempRaw)) : null;

    const advisory = evaluateSprayWindow({
      rainProbPercent: rainProb,
      rainMm: rain,
      windSpeedKmh: wind,
      beeToxic: Boolean(session?.lastProduct?.bee_toxic),
      localHour: new Date().getHours(),
      lang
    });
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: INTENTS.SPRAY_WEATHER,
      replyText: formatWeatherReply(advisory, hub.name, temp),
      matchedRecord: null
    };
  } catch {
    return {
      zone: ZONES.ZONE_1_DETERMINISTIC,
      intent: INTENTS.SPRAY_WEATHER,
      replyText: clampWhatsAppReply(`🌦️ *Spray Weather Check*\nCould not reach live weather right now. Never spray if dark rain clouds or winds above 15 km/h are present.\n🔊 Open App: ${APP_URL}`),
      matchedRecord: null
    };
  }
}

/** Resolves Groq Vision packet OCR payload to deterministic product text for handleWhatsAppQuery. */
export function buildOcrQueryFromVision(visionResult, products = null) {
  if (!visionResult || typeof visionResult !== 'object') return '';
  const list = Array.isArray(products) && products.length ? products : getVerifiedProducts();
  if (visionResult.productId) {
    const p = list.find((item) => item.id === visionResult.productId);
    if (p) return p.brand;
  }
  const text = `${visionResult.chemicalComposition || ''} ${visionResult.brandName || ''} ${visionResult.visibleText || ''}`.trim();
  if (!text) return '';
  const matched = findProducts(text, list);
  if (matched.product) return matched.product.brand;
  if (matched.candidates.length === 1) return matched.candidates[0].brand;
  return text.slice(0, 80);
}

export function isTwilioConfigured(env = process.env) {
  return Boolean(
    String(env.TWILIO_ACCOUNT_SID || '').trim() &&
    String(env.TWILIO_AUTH_TOKEN || '').trim() &&
    String(env.TWILIO_WHATSAPP_FROM || '').trim()
  );
}

/** Downloads Twilio inbound media with HTTP Basic Auth and strict timeout/size caps. */
export async function downloadTwilioMedia({ url, fetchImpl = fetch, env = process.env, maxBytes = 12 * 1024 * 1024 }) {
  const sid = String(env.TWILIO_ACCOUNT_SID || '').trim();
  const token = String(env.TWILIO_AUTH_TOKEN || '').trim();
  if (!url || !sid || !token) return { error: 'media_unconfigured' };
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      redirect: 'follow',
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return { error: `media_http_${res.status}` };
    const arr = await res.arrayBuffer();
    if (arr.byteLength > maxBytes) return { error: 'media_too_large' };
    return {
      buffer: Buffer.from(arr),
      contentType: String(res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim()
    };
  } catch {
    return { error: 'media_timeout_or_network' };
  }
}

/** Sends a WhatsApp reply via Twilio REST Messages API, with safe trial template fallback. */
export async function sendTwilioWhatsAppReply({
  to,
  from = null,
  body = '',
  useTemplateOnly = false,
  fetchImpl = fetch,
  env = process.env
}) {
  const sid = String(env.TWILIO_ACCOUNT_SID || '').trim();
  const token = String(env.TWILIO_AUTH_TOKEN || '').trim();
  const defaultFrom = String(env.TWILIO_WHATSAPP_FROM || '').trim();
  const contentSid = String(env.TWILIO_CONTENT_SID || '').trim();
  const sender = String(from || defaultFrom).trim();
  const recipient = String(to || '').trim();

  if (!sid || !token || !sender || !recipient) {
    return { ok: false, delivery: 'skipped_unconfigured' };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;

  const postForm = async (paramsObj) => {
    const formBody = new URLSearchParams(paramsObj).toString();
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formBody,
      signal: AbortSignal.timeout(6000)
    });
    return res;
  };

  try {
    if (useTemplateOnly && contentSid) {
      const tRes = await postForm({ To: recipient, From: sender, ContentSid: contentSid });
      if (tRes.ok) return { ok: true, status: tRes.status, delivery: 'template_sent' };
      return { ok: false, status: tRes.status, delivery: 'template_failed' };
    }

    const res = await postForm({ To: recipient, From: sender, Body: String(body || '') });
    if (res.ok) return { ok: true, status: res.status, delivery: 'sent' };

    let errCode = res.status;
    try {
      const errJson = await res.json();
      if (errJson?.code) errCode = `${res.status}/${errJson.code}`;
    } catch { /* ignore */ }
    console.error(`[whatsapp] Twilio REST returned ${errCode}`);

    // 2026 Twilio One Console Trial: freeform Body blocked -> optional ContentSid fallback
    if ((res.status === 400 || res.status === 403) && contentSid) {
      const fbRes = await postForm({ To: recipient, From: sender, ContentSid: contentSid });
      if (fbRes.ok) return { ok: true, status: fbRes.status, delivery: 'template_fallback' };
      return { ok: false, status: fbRes.status, delivery: 'trial_fallback_failed', errorCode: String(errCode) };
    }
    return { ok: false, status: res.status, delivery: 'provider_rejected', errorCode: String(errCode) };
  } catch {
    console.error('[whatsapp] Twilio REST network/timeout error');
    return { ok: false, status: 503, delivery: 'provider_network_error' };
  }
}
