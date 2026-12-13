/**
 * Spray Sathi — Universal QR + Vision Bottle Scanner & Deterministic Expiry/Ban Gate.
 *
 * Pure parsing and deterministic validation run without DOM so Node tests can verify
 * SS1 structured QR payloads, GS1/JSON/URL/manufacturer QR payloads, expiry checks,
 * and banned-chemical hard blocks.
 *
 * Browser QR decoding uses BarcodeDetector first and falls back universally to
 * bundled `jsQR` (works offline on iOS Safari, Firefox, and Android Chrome).
 */

import { checkCropRestriction, findProducts, isProductBannedGlobally, isProductPcoRestricted, normalize } from '../lib/matcher.js';
import {
  LEAF_TRIAGE_SCHEMA_KEYS,
  ZONES,
  evaluateLeafTriage,
  parseLeafTriageResult
} from '../lib/safety-guard.js';

export { LEAF_TRIAGE_SCHEMA_KEYS, ZONES };

export function sanitizeLeafTriage(raw) {
  return parseLeafTriageResult(raw);
}

export function evaluateLeafTriageSafety(rawTriage, products = [], { lang = 'en', cropHint = '' } = {}) {
  return evaluateLeafTriage({ triage: rawTriage, products, lang, cropHint });
}

const LEGACY_ID_MAP = {
  'dithane-m45': 'mancozeb_75_wp',
  'ridomil-gold': 'metalaxyl_m_4_mancozeb_64_wp',
  coragen: 'chlorantraniliprole_18_5_sc',
  confidor: 'imidacloprid_17_8_sl',
  'sulphur-80': 'sulphur_80_wg',
  'monocrotophos-36': 'monocrotophos_36_sl'
};

const MONTH_NAME_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

function expandYear(yy) {
  const n = Number(yy);
  if (!Number.isFinite(n)) return null;
  if (yy.length === 4) return n;
  return n < 80 ? 2000 + n : 1900 + n;
}

export function parseFlexibleDate(value) {
  const s = String(value || '').trim();
  if (!s) return { day: null, month: null };

  // DD MON YYYY or DD-MON-YY (e.g., 15 OCT 2027, 06-Jun-28)
  let m = /^(\d{1,2})[\s./-]+([a-z]{3,9})[\s./-]+(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_NAME_MAP[m[2].toLowerCase()];
    const y = expandYear(m[3]);
    if (mo && d >= 1 && d <= 31 && y) {
      return { day: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, month: null };
    }
  }

  // MON YYYY or MON-YY or MON/YYYY (e.g., JUN 2028, AUG/26)
  m = /^([a-z]{3,9})[\s./-]+(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const mo = MONTH_NAME_MAP[m[1].toLowerCase()];
    const y = expandYear(m[2]);
    if (mo && y) {
      return { day: null, month: `${y}-${String(mo).padStart(2, '0')}` };
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { day: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, month: null };
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { day: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, month: null };
    }
  }

  // YYYY-MM or YYYY/MM
  m = /^(\d{4})[-/](\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12) {
      return { day: null, month: `${y}-${String(mo).padStart(2, '0')}` };
    }
  }

  // MM/YYYY, MM-YYYY, MM/YY, or MM-YY
  m = /^(\d{1,2})[-/](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const mo = Number(m[1]);
    const y = expandYear(m[2]);
    if (mo >= 1 && mo <= 12 && y) {
      return { day: null, month: `${y}-${String(mo).padStart(2, '0')}` };
    }
  }

  return { day: null, month: null };
}

export function resolveScannedProduct(idOrText, products = []) {
  if (!idOrText || !products.length) return null;
  const raw = String(idOrText).trim();
  const mappedId = LEGACY_ID_MAP[raw.toLowerCase()] || raw;
  const exact = products.find((p) => p.id === mappedId || p.id.toLowerCase() === mappedId.toLowerCase());
  if (exact) return exact;

  const matched = findProducts(raw, products);
  if (matched.product) return matched.product;
  if (matched.candidates.length === 1) return matched.candidates[0];
  return null;
}

/**
 * Parses structured SS1 (`SS1|id=...|batch=...|mfg=...|exp=...`), GS1, JSON,
 * URL, and arbitrary manufacturer QR strings deterministically.
 */
export function parseQrPayload(value, products = []) {
  const raw = String(value || '').trim().slice(0, 600);
  if (!raw) return null;

  let productId = null;
  let batchCode = null;
  let mfgDate = null;
  let expiryDate = null;
  let expiryMonth = null;
  let format = 'raw';

  // 1. Structured Spray Sathi QR payload: SS1|id=...|batch=...|mfg=...|exp=...
  if (/^SS1\|/i.test(raw)) {
    format = 'SS1';
    const segments = raw.split('|').slice(1);
    for (const seg of segments) {
      const eq = seg.indexOf('=');
      if (eq === -1) continue;
      const k = seg.slice(0, eq).trim().toLowerCase();
      const v = seg.slice(eq + 1).trim();
      if (!v) continue;
      if (k === 'id' || k === 'pid' || k === 'product') {
        const resolved = resolveScannedProduct(v, products);
        productId = resolved ? resolved.id : (LEGACY_ID_MAP[v.toLowerCase()] || v);
      } else if (k === 'batch' || k === 'lot') {
        batchCode = v.slice(0, 80);
      } else if (k === 'mfg') {
        mfgDate = v.slice(0, 32);
      } else if (k === 'exp' || k === 'expiry') {
        const parsed = parseFlexibleDate(v);
        expiryDate ||= parsed.day;
        expiryMonth ||= parsed.month;
      }
    }
  }

  // 2. GS1 element strings: AI 10 is batch/lot; AI 17 is expiry YYMMDD.
  const gs1Batch = /(?:\(10\)|(?:^|\u001d)10)([A-Z0-9-]{3,24}?)(?=\u001d|\(17\)|17\d{6}|$)/i.exec(raw);
  if (gs1Batch) {
    batchCode ||= gs1Batch[1];
    if (format === 'raw') format = 'GS1';
  }
  const gs1Exp = /(?:\(17\)|(?:^|\u001d)17)(\d{6})/.exec(raw);
  if (gs1Exp) {
    const [, yymmdd] = gs1Exp;
    const yearPart = Number(yymmdd.slice(0, 2));
    const year = yearPart < 50 ? 2000 + yearPart : 1900 + yearPart;
    const month = Number(yymmdd.slice(2, 4));
    const day = Number(yymmdd.slice(4, 6));
    if (month >= 1 && month <= 12) {
      if (day) expiryDate ||= `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      else expiryMonth ||= `${year}-${String(month).padStart(2, '0')}`;
      if (format === 'raw') format = 'GS1';
    }
  }

  // 3. JSON QR payload
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      format = 'JSON';
      const candidateId = parsed.productId || parsed.id || parsed.product || parsed.brand;
      if (candidateId && !productId) {
        const resolved = resolveScannedProduct(String(candidateId), products);
        productId = resolved ? resolved.id : String(candidateId).slice(0, 80);
      }
      batchCode ||= String(parsed.batch || parsed.batchNumber || parsed.lot || '').slice(0, 80) || null;
      mfgDate ||= String(parsed.mfg || parsed.mfgDate || '').slice(0, 32) || null;
      const dateStr = String(parsed.expiryDate || parsed.expiry || parsed.exp || '');
      const d = parseFlexibleDate(dateStr);
      expiryDate ||= d.day;
      expiryMonth ||= d.month;
    } catch {
      /* Not valid JSON */
    }
  }

  // 4. URL QR payload (2025 G.S.R. 368(E) manufacturer URLs & GS1 paths)
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      format = 'URL';
      const segments = url.pathname.split('/').filter(Boolean);
      for (let i = 0; i < segments.length - 1; i += 1) {
        if (segments[i] === '10') batchCode ||= segments[i + 1].slice(0, 80);
        if (segments[i] === '17' && /^\d{6}$/.test(segments[i + 1])) {
          const code = segments[i + 1];
          const yy = Number(code.slice(0, 2));
          const year = yy < 50 ? 2000 + yy : 1900 + yy;
          const month = Number(code.slice(2, 4));
          const day = Number(code.slice(4, 6));
          if (month >= 1 && month <= 12) {
            if (day) expiryDate ||= `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            else expiryMonth ||= `${year}-${String(month).padStart(2, '0')}`;
          }
        }
      }
      const qProd = url.searchParams.get('id') || url.searchParams.get('product') ||
        url.searchParams.get('p') || url.searchParams.get('brand') ||
        url.searchParams.get('chem') || url.searchParams.get('chemical') ||
        url.searchParams.get('ai') || url.searchParams.get('name');
      if (qProd && !productId) {
        const resolved = resolveScannedProduct(qProd, products);
        productId = resolved ? resolved.id : null;
      }
      if (!productId && products.length) {
        const noiseTokens = new Set(['http', 'https', 'www', 'com', 'org', 'net', 'gov', 'in', 'co', 'qr', 'scan', 'verify', 'check', 'crop', 'agro', 'agri', 'india', 'label', 'product', 'batch', 'lot', 'exp', 'mfg', 'info']);
        const rawTokens = `${url.hostname} ${url.pathname} ${url.search}`
          .replace(/[^a-z0-9.%+_-]+/gi, ' ')
          .split(/[\s_/=?&+-]+/)
          .map((tok) => tok.trim())
          .filter((tok) => tok.length >= 3 && !noiseTokens.has(tok.toLowerCase()));
        if (rawTokens.length) {
          const resolvedUrl = resolveScannedProduct(rawTokens.join(' '), products);
          if (resolvedUrl) productId = resolvedUrl.id;
        }
      }
      batchCode ||= url.searchParams.get('batch') || url.searchParams.get('lot') || null;
      mfgDate ||= url.searchParams.get('mfg') || null;
      const d = parseFlexibleDate(url.searchParams.get('expiry') || url.searchParams.get('exp'));
      expiryDate ||= d.day;
      expiryMonth ||= d.month;
    } catch {
      /* Not a valid URL */
    }
  }

  // 5. Arbitrary manufacturer QR or OCR text fallback (regex for EXP / BATCH / product brand)
  if (!expiryDate && !expiryMonth) {
    const expMatch = /(?:exp(?:iry|\.)?|use\s*before|best\s*before|valid\s*till|v\/t)\s*[:=\s.-]*(\d{1,2}[\s./-]+[a-z]{3,9}[\s./-]+\d{2,4}|[a-z]{3,9}[\s./-]+\d{2,4}|\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}[-/]\d{2,4})/i.exec(raw);
    if (expMatch) {
      const d = parseFlexibleDate(expMatch[1]);
      expiryDate = d.day;
      expiryMonth = d.month;
    }
  }
  if (!batchCode) {
    const batchMatch = /(?:batch(?:\s*no\.?)?|lot(?:\s*no\.?)?|b\.?\s*no\.?)\s*[:=\s.-]*([A-Z0-9-]{3,24})/i.exec(raw);
    if (batchMatch) batchCode = batchMatch[1];
  }
  if (!productId && products.length && format !== 'URL') {
    const resolved = resolveScannedProduct(raw, products);
    if (resolved) productId = resolved.id;
  }

  const manufacturerQr = format === 'URL' || format === 'GS1' || (Boolean(productId) && format !== 'SS1');
  const opaqueUrl = format === 'URL' && !productId;
  const needsLabelPhoto = (format === 'URL' || format === 'GS1') && !productId;

  return {
    productId,
    confidence: productId ? 0.99 : 0,
    visibleText: raw.slice(0, 240),
    expiryDate,
    expiryMonth,
    mfgDate,
    batchCode,
    qrText: raw,
    format,
    manufacturerQr,
    opaqueUrl,
    needsLabelPhoto,
    localQr: true
  };
}

/** Merge OCR chemicalComposition + visibleText findings through deterministic CIBRC matcher. */
export function enrichInspectionFromVisibleText(inspection, products = []) {
  if (!inspection || typeof inspection !== 'object') return inspection;
  const composition = String(inspection.chemicalComposition || '').trim();
  const brandName = String(inspection.brandName || '').trim();
  const text = `${composition} ${brandName} ${inspection.qrText || ''} ${inspection.visibleText || ''}`.trim();
  if (!text) return inspection;

  let deterministicProduct = null;
  if (composition) {
    deterministicProduct = resolveScannedProduct(composition, products);
  }
  if (!deterministicProduct && brandName) {
    deterministicProduct = resolveScannedProduct(brandName, products);
  }
  const fallback = parseQrPayload(text, products) || {};

  return {
    ...inspection,
    chemicalComposition: composition || inspection.chemicalComposition || null,
    brandName: brandName || inspection.brandName || null,
    mfgDate: inspection.mfgDate || fallback.mfgDate || null,
    productId: deterministicProduct?.id || inspection.productId || fallback.productId || null,
    expiryDate: inspection.expiryDate || fallback.expiryDate || null,
    expiryMonth: inspection.expiryMonth || fallback.expiryMonth || null,
    batchCode: inspection.batchCode || fallback.batchCode || null
  };
}

export function validExpiry(day, month) {
  if (day) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!match) return null;
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
    return d.getFullYear() === Number(match[1]) &&
      d.getMonth() === Number(match[2]) - 1 &&
      d.getDate() === Number(match[3])
      ? d
      : null;
  }
  if (month) {
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]), 0, 23, 59, 59, 999);
  }
  return null;
}

/**
 * Deterministic Expiry & Ban Gate.
 * Any expired bottle OR banned chemical immediately triggers a full-screen Red Stop Alarm.
 */
export function validateExpiryAndBan(inspection, product = null, today = new Date(), crop = null) {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
  const expiryDateObj = inspection ? validExpiry(inspection.expiryDate, inspection.expiryMonth) : null;
  const expired = Boolean(expiryDateObj && expiryDateObj.getTime() < startOfToday.getTime());

  let banned = false;
  let banReason = null;
  let order = '';

  if (product) {
    if (isProductBannedGlobally(product)) {
      banned = true;
      banReason = 'banned';
      order = product.restriction_order || 'Banned in India.';
    } else if (isProductPcoRestricted(product)) {
      banned = true;
      banReason = 'restricted_pco';
      order = product.restriction_order || 'Restricted to licensed Pest Control Operators (PCOs) only under Gazette S.O. 4994(E).';
    } else if (crop || product.status === 'BANNED_ON_MAJOR_VEGETABLES') {
      const check = checkCropRestriction(product, crop);
      if (check.blocked && (check.reason === 'crop_banned' || check.reason === 'banned')) {
        banned = true;
        banReason = check.reason;
        order = check.order || check.message;
      }
    }
  }

  if (banned) {
    return {
      blocked: true,
      severity: 'danger_stop',
      reason: banReason,
      expired,
      banned: true,
      expiryDateObj,
      order,
      message: order || `${product?.brand || 'This chemical'} is BANNED in India. Do not open or spray. Call Kisan Call Centre 1800-180-1551.`
    };
  }

  if (expired) {
    const formatted = expiryDateObj.toISOString().slice(0, 10);
    return {
      blocked: true,
      severity: 'danger_stop',
      reason: 'expired',
      expired: true,
      banned: false,
      expiryDateObj,
      order: '',
      message: `EXPIRED BOTTLE DETECTED (${formatted}). Do NOT spray expired pesticides — they lose effectiveness and form toxic breakdown chemicals. Call Kisan Call Centre 1800-180-1551.`
    };
  }

  return {
    blocked: false,
    severity: 'ok',
    reason: null,
    expired: false,
    banned: false,
    expiryDateObj,
    order: '',
    message: ''
  };
}

let scanCanvas = null;

function getScanCanvas(width, height) {
  if (typeof document === 'undefined') return null;
  if (!scanCanvas) scanCanvas = document.createElement('canvas');
  scanCanvas.width = width;
  scanCanvas.height = height;
  return scanCanvas;
}

/**
 * Builds a high-contrast grayscale RGBA copy from an RGBA pixel buffer to
 * rescue faint or glare-washed QR codes printed on glossy bottles.
 */
export function enhanceContrastRgba(data, width, height) {
  const out = new Uint8ClampedArray(data.length);
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const range = Math.max(24, maxL - minL);
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    const stretched = Math.max(0, Math.min(255, Math.round(((lum - minL) * 255) / range)));
    out[i] = stretched;
    out[i + 1] = stretched;
    out[i + 2] = stretched;
    out[i + 3] = 255;
  }
  return out;
}

function tryJsQrDecode(jsQR, imageData, w, h) {
  const direct = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
  if (direct?.data) return String(direct.data).slice(0, 600);
  const stretched = enhanceContrastRgba(imageData.data, w, h);
  const recovered = jsQR(stretched, w, h, { inversionAttempts: 'attemptBoth' });
  if (recovered?.data) return String(recovered.data).slice(0, 600);
  return null;
}

let cachedDetector = null;

async function getBarcodeDetector() {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  if (cachedDetector) return cachedDetector;
  try {
    let formats = ['qr_code'];
    if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const wanted = ['qr_code', 'data_matrix', 'aztec', 'ean_13', 'code_128', 'upc_a'].filter((f) => supported.includes(f));
      if (wanted.length) formats = wanted;
    }
    cachedDetector = new window.BarcodeDetector({ formats });
    return cachedDetector;
  } catch {
    return null;
  }
}

/**
 * Decodes QR/barcodes from a live HTMLVideoElement using native BarcodeDetector
 * first, then high-density center ROI + full-frame bundled `jsQR` with contrast rescue.
 */
export async function decodeQrFromVideo(video) {
  if (!video || !video.videoWidth || !video.videoHeight) return null;

  const detector = await getBarcodeDetector();
  if (detector) {
    try {
      const codes = await detector.detect(video);
      const raw = codes?.find((c) => c?.rawValue)?.rawValue?.slice(0, 600);
      if (raw) return { rawValue: raw, decoder: 'BarcodeDetector' };
    } catch {
      /* Fall through to universal jsQR canvas decoder */
    }
  }

  const jsQR = typeof globalThis !== 'undefined' ? globalThis.jsQR : null;
  if (typeof jsQR !== 'function') return null;

  // 1. Center 68% square crop matching the on-screen viewfinder box (sharper small QR modules)
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const cropSide = Math.round(Math.min(vw, vh) * 0.68);
  if (cropSide >= 96) {
    const sx = Math.round((vw - cropSide) / 2);
    const sy = Math.round((vh - cropSide) / 2);
    const roiDim = Math.min(640, cropSide);
    const roiCanvas = getScanCanvas(roiDim, roiDim);
    const roiCtx = roiCanvas?.getContext('2d', { willReadFrequently: true });
    if (roiCtx) {
      roiCtx.drawImage(video, sx, sy, cropSide, cropSide, 0, 0, roiDim, roiDim);
      const roiRaw = tryJsQrDecode(jsQR, roiCtx.getImageData(0, 0, roiDim, roiDim), roiDim, roiDim);
      if (roiRaw) return { rawValue: roiRaw, decoder: 'jsQR-ROI' };
    }
  }

  // 2. Full-frame pass up to 960px wide
  const maxW = 960;
  const scale = Math.min(1, maxW / vw);
  const w = Math.max(64, Math.round(vw * scale));
  const h = Math.max(64, Math.round(vh * scale));
  const canvas = getScanCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const raw = tryJsQrDecode(jsQR, ctx.getImageData(0, 0, w, h), w, h);
  if (raw) return { rawValue: raw, decoder: 'jsQR' };
  return null;
}

/**
 * Decodes QR/barcode and crisp high-res JPEG from an uploaded/captured image File.
 */
export async function inspectImageFile(file, { decodeQr = true } = {}) {
  if (!file || typeof document === 'undefined') return { image: null, qrText: null };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });

    if (decodeQr) {
      const detector = await getBarcodeDetector();
      if (detector) {
        try {
          const codes = await detector.detect(img);
          const found = codes?.find((c) => c?.rawValue)?.rawValue?.slice(0, 600);
          if (found) {
            const maxW = 1024;
            const scale = Math.min(1, maxW / (img.naturalWidth || 1024));
            const w = Math.round((img.naturalWidth || 1024) * scale);
            const h = Math.round((img.naturalHeight || 1024) * scale);
            const canvas = getScanCanvas(w, h);
            const ctx = canvas?.getContext('2d');
            ctx?.drawImage(img, 0, 0, w, h);
            return { image: canvas ? canvas.toDataURL('image/jpeg', 0.86) : null, qrText: found };
          }
        } catch {
          /* fallback to jsQR */
        }
      }
    }

    const maxW = 1024;
    const scale = Math.min(1, maxW / (img.naturalWidth || 1024));
    const w = Math.round((img.naturalWidth || 1024) * scale);
    const h = Math.round((img.naturalHeight || 1024) * scale);
    const canvas = getScanCanvas(w, h);
    if (!canvas) return { image: null, qrText: null };
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    let qrText = null;
    if (decodeQr) {
      const jsQR = globalThis.jsQR;
      if (typeof jsQR === 'function') {
        qrText = tryJsQrDecode(jsQR, ctx.getImageData(0, 0, w, h), w, h);
      }
    }
    const image = canvas.toDataURL('image/jpeg', 0.86);
    return { image, qrText };
  } finally {
    URL.revokeObjectURL(url);
  }
}
