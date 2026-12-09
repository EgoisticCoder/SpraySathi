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

import { checkCropRestriction, findProducts, isProductBannedGlobally, normalize } from '../lib/matcher.js';

const LEGACY_ID_MAP = {
  'dithane-m45': 'mancozeb_75_wp',
  'ridomil-gold': 'metalaxyl_m_4_mancozeb_64_wp',
  coragen: 'chlorantraniliprole_18_5_sc',
  confidor: 'imidacloprid_17_8_sl',
  'sulphur-80': 'sulphur_80_wg',
  'monocrotophos-36': 'monocrotophos_36_sl'
};

export function parseFlexibleDate(value) {
  const s = String(value || '').trim();
  if (!s) return { day: null, month: null };

  // YYYY-MM-DD or YYYY/MM/DD
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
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

  // MM/YYYY or MM-YYYY
  m = /^(\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) {
    const mo = Number(m[1]);
    const y = Number(m[2]);
    if (mo >= 1 && mo <= 12) {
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

  // 4. URL QR payload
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
      const qProd = url.searchParams.get('id') || url.searchParams.get('product');
      if (qProd && !productId) {
        const resolved = resolveScannedProduct(qProd, products);
        productId = resolved ? resolved.id : null;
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

  // 5. Arbitrary manufacturer QR text fallback (regex for EXP / BATCH / product brand)
  if (!expiryDate && !expiryMonth) {
    const expMatch = /(?:exp(?:iry)?|use\s*before|best\s*before)\s*[:=\s-]?\s*(\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}[-/]\d{4})/i.exec(raw);
    if (expMatch) {
      const d = parseFlexibleDate(expMatch[1]);
      expiryDate = d.day;
      expiryMonth = d.month;
    }
  }
  if (!batchCode) {
    const batchMatch = /(?:batch|lot|b\.?\s*no\.?)\s*[:=\s-]?\s*([A-Z0-9-]{3,24})/i.exec(raw);
    if (batchMatch) batchCode = batchMatch[1];
  }
  if (!productId && products.length) {
    const resolved = resolveScannedProduct(raw, products);
    if (resolved) productId = resolved.id;
  }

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
    localQr: true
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
 * Decodes QR code from a live HTMLVideoElement using BarcodeDetector first,
 * falling back seamlessly to bundled `jsQR` offline on any browser.
 */
export async function decodeQrFromVideo(video) {
  if (!video || !video.videoWidth || !video.videoHeight) return null;

  if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(video);
      const raw = codes?.find((c) => c?.rawValue)?.rawValue?.slice(0, 600);
      if (raw) return { rawValue: raw, decoder: 'BarcodeDetector' };
    } catch {
      /* Fall through to universal jsQR canvas decoder */
    }
  }

  const jsQR = typeof globalThis !== 'undefined' ? globalThis.jsQR : null;
  if (typeof jsQR !== 'function') return null;

  const maxW = 640;
  const scale = Math.min(1, maxW / video.videoWidth);
  const w = Math.max(64, Math.round(video.videoWidth * scale));
  const h = Math.max(64, Math.round(video.videoHeight * scale));
  const canvas = getScanCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
  if (decoded?.data) {
    return { rawValue: String(decoded.data).slice(0, 600), decoder: 'jsQR' };
  }
  return null;
}

/**
 * Decodes QR code and base64 JPEG from an uploaded/captured image File
 * for devices without live camera stream support.
 */
export async function inspectImageFile(file) {
  if (!file || typeof document === 'undefined') return { image: null, qrText: null };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const maxW = 720;
    const scale = Math.min(1, maxW / (img.naturalWidth || 720));
    const w = Math.round((img.naturalWidth || 720) * scale);
    const h = Math.round((img.naturalHeight || 720) * scale);
    const canvas = getScanCanvas(w, h);
    if (!canvas) return { image: null, qrText: null };
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    let qrText = null;
    const jsQR = globalThis.jsQR;
    if (typeof jsQR === 'function') {
      const data = ctx.getImageData(0, 0, w, h);
      const found = jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (found?.data) qrText = String(found.data).slice(0, 600);
    }
    const image = canvas.toDataURL('image/jpeg', 0.78);
    return { image, qrText };
  } finally {
    URL.revokeObjectURL(url);
  }
}
