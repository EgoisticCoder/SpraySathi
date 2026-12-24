/**
 * Spray Sathi v3 — Pluggable `LabelParser` Contract, Rule 19(1) QR Parser,
 * QR-vs-OCR Mismatch Detector & Remote VLM Adapter (`lib/label-parser.js`).
 *
 * Pure ESM (shared across server.js, React/TS frontend, and Node/Vitest tests).
 * Strict safety boundary: NEVER calculates mL/g doses, bottle caps, waiting periods,
 * or legal ban verdicts. Outputs structured label facts or UNREADABLE / REFUSE only.
 */

export const LABEL_PARSER_STATUSES = Object.freeze(['OK', 'PARTIAL', 'UNREADABLE', 'REFUSE']);
export const TOXICITY_TRIANGLES = Object.freeze(['RED', 'YELLOW', 'BLUE', 'GREEN']);
export const LABEL_PARSER_PROVIDERS = Object.freeze(['qr_ocr_local', 'remote_vlm']);

const DATE_RE = /^\d{4}-\d{2}(?:-\d{2})?$/;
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

/**
 * Normalizes Indian printed / QR date strings to strict `YYYY-MM-DD` or `YYYY-MM` or null.
 */
export function normalizeIsoDate(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  if (DATE_RE.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    if (m < 1 || m > 12) return null;
    if (d != null && (d < 1 || d > 31)) return null;
    return s;
  }

  // DD MON YYYY / DD-MON-YY
  let m = /^(\d{1,2})[\s./-]+([a-z]{3,9})[\s./-]+(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_NAME_MAP[m[2].toLowerCase()];
    const y = expandYear(m[3]);
    if (mo && d >= 1 && d <= 31 && y) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // MON YYYY / MON-YY
  m = /^([a-z]{3,9})[\s./-]+(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const mo = MONTH_NAME_MAP[m[1].toLowerCase()];
    const y = expandYear(m[2]);
    if (mo && y) return `${y}-${String(mo).padStart(2, '0')}`;
  }

  // YYYY/MM/DD
  m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // YYYY/MM
  m = /^(\d{4})[-/](\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12) return `${y}-${String(mo).padStart(2, '0')}`;
  }

  // MM/YYYY or MM/YY
  m = /^(\d{1,2})[-/](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const mo = Number(m[1]);
    const y = expandYear(m[2]);
    if (mo >= 1 && mo <= 12 && y) return `${y}-${String(mo).padStart(2, '0')}`;
  }

  return null;
}

function safeHttpUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
  } catch {
    return null;
  }
  return null;
}

function cleanStr(value, maxLen = 160) {
  if (value == null) return null;
  const s = String(value).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, maxLen) : null;
}

/**
 * Validates and normalizes any `LabelParser` output into the strict v3 contract.
 * Strips forbidden keys (dosage, caps, advice) so no remote model can inject math.
 */
export function sanitizeLabelParseResult(raw, defaultProvider = 'qr_ocr_local') {
  const input = raw && typeof raw === 'object' ? raw : {};
  const rawStatus = String(input.status || '').toUpperCase();
  const status = LABEL_PARSER_STATUSES.includes(rawStatus) ? rawStatus : 'UNREADABLE';
  const rawTriangle = String(input.toxicity_triangle || '').toUpperCase();
  const toxicity_triangle = TOXICITY_TRIANGLES.includes(rawTriangle) ? rawTriangle : null;
  const provider = LABEL_PARSER_PROVIDERS.includes(input.provider) ? input.provider : defaultProvider;
  const confNum = Number(input.confidence);
  const confidence = Number.isFinite(confNum) ? Math.max(0, Math.min(1, Math.round(confNum * 1000) / 1000)) : 0;

  const unreadable_fields = Array.isArray(input.unreadable_fields)
    ? [...new Set(input.unreadable_fields.map((f) => cleanStr(f, 48)).filter(Boolean))]
    : [];

  return {
    status,
    brand_name: status === 'UNREADABLE' || status === 'REFUSE' ? null : cleanStr(input.brand_name, 120),
    active_ingredient: status === 'UNREADABLE' || status === 'REFUSE' ? null : cleanStr(input.active_ingredient, 160),
    formulation: status === 'UNREADABLE' || status === 'REFUSE' ? null : cleanStr(input.formulation, 24)?.toUpperCase() || null,
    cir_reg_no: status === 'UNREADABLE' || status === 'REFUSE' ? null : cleanStr(input.cir_reg_no, 80),
    batch_no: status === 'UNREADABLE' || status === 'REFUSE' ? null : cleanStr(input.batch_no, 80),
    mfg_date: status === 'UNREADABLE' || status === 'REFUSE' ? null : normalizeIsoDate(input.mfg_date),
    expiry_date: status === 'UNREADABLE' || status === 'REFUSE' ? null : normalizeIsoDate(input.expiry_date),
    net_content: status === 'UNREADABLE' || status === 'REFUSE' ? null : cleanStr(input.net_content, 48),
    toxicity_triangle: status === 'UNREADABLE' || status === 'REFUSE' ? null : toxicity_triangle,
    qr_url: safeHttpUrl(input.qr_url),
    unreadable_fields,
    confidence,
    provider
  };
}

/**
 * Extracts the 5 Rule 19(1) (Insecticides Rules, 1971 / G.S.R. 368(E)) QR fields
 * safely without ever executing URLs or rendering raw HTML.
 */
export function parseRule19Qr(rawText) {
  const raw = String(rawText || '').trim().slice(0, 800);
  if (!raw) return null;

  let gtin_or_uid = null;
  let batch_no = null;
  let mfg_date = null;
  let expiry_date = null;
  let manufacturer_url = null;
  let product_hint = null;
  let format = 'raw';

  // 1. Structured Spray Sathi SS1 payload
  if (/^SS1\|/i.test(raw)) {
    format = 'SS1';
    for (const seg of raw.split('|').slice(1)) {
      const eq = seg.indexOf('=');
      if (eq === -1) continue;
      const k = seg.slice(0, eq).trim().toLowerCase();
      const v = seg.slice(eq + 1).trim();
      if (!v) continue;
      if (k === 'id' || k === 'pid' || k === 'product') product_hint = v;
      else if (k === 'gtin' || k === 'uid') gtin_or_uid = v.slice(0, 64);
      else if (k === 'batch' || k === 'lot') batch_no = v.slice(0, 80);
      else if (k === 'mfg') mfg_date = normalizeIsoDate(v);
      else if (k === 'exp' || k === 'expiry') expiry_date = normalizeIsoDate(v);
      else if (k === 'url') manufacturer_url = safeHttpUrl(v);
    }
  }

  // 2. GS1 element strings: (01) GTIN, (10) Batch, (11) Mfg, (17) Expiry
  const gs1Gtin = /(?:\(01\)|(?:^|\u001d)01)(\d{14})/.exec(raw);
  if (gs1Gtin) {
    gtin_or_uid ||= gs1Gtin[1];
    if (format === 'raw') format = 'GS1';
  }
  const gs1Batch = /(?:\(10\)|(?:^|\u001d)10)([A-Z0-9-]{3,24}?)(?=\u001d|\(1[17]\)|1[17]\d{6}|$)/i.exec(raw);
  if (gs1Batch) {
    batch_no ||= gs1Batch[1];
    if (format === 'raw') format = 'GS1';
  }
  const gs1Mfg = /(?:\(11\)|(?:^|\u001d)11)(\d{6})/.exec(raw);
  if (gs1Mfg) {
    const code = gs1Mfg[1];
    const y = Number(code.slice(0, 2)) < 50 ? 2000 + Number(code.slice(0, 2)) : 1900 + Number(code.slice(0, 2));
    const m = code.slice(2, 4);
    const d = code.slice(4, 6);
    mfg_date ||= normalizeIsoDate(d === '00' ? `${y}-${m}` : `${y}-${m}-${d}`);
    if (format === 'raw') format = 'GS1';
  }
  const gs1Exp = /(?:\(17\)|(?:^|\u001d)17)(\d{6})/.exec(raw);
  if (gs1Exp) {
    const code = gs1Exp[1];
    const y = Number(code.slice(0, 2)) < 50 ? 2000 + Number(code.slice(0, 2)) : 1900 + Number(code.slice(0, 2));
    const m = code.slice(2, 4);
    const d = code.slice(4, 6);
    expiry_date ||= normalizeIsoDate(d === '00' ? `${y}-${m}` : `${y}-${m}-${d}`);
    if (format === 'raw') format = 'GS1';
  }

  // 3. JSON payload
  if (raw.startsWith('{')) {
    try {
      const obj = JSON.parse(raw);
      format = 'JSON';
      gtin_or_uid ||= cleanStr(obj.gtin_or_uid || obj.gtin || obj.uid, 64);
      batch_no ||= cleanStr(obj.batch_no || obj.batch || obj.batchNumber || obj.lot, 80);
      mfg_date ||= normalizeIsoDate(obj.mfg_date || obj.mfg || obj.mfgDate);
      expiry_date ||= normalizeIsoDate(obj.expiry_date || obj.expiryDate || obj.expiry || obj.exp);
      manufacturer_url ||= safeHttpUrl(obj.manufacturer_url || obj.qr_url || obj.url);
      product_hint ||= cleanStr(obj.productId || obj.id || obj.brand || obj.product, 120);
    } catch {
      /* invalid JSON ignored */
    }
  }

  // 4. URL payload
  if (/^https?:\/\//i.test(raw)) {
    const safeUrl = safeHttpUrl(raw);
    if (safeUrl) {
      format = 'URL';
      manufacturer_url = safeUrl;
      const url = new URL(safeUrl);
      const segs = url.pathname.split('/').filter(Boolean);
      for (let i = 0; i < segs.length - 1; i += 1) {
        if (segs[i] === '01') gtin_or_uid ||= segs[i + 1].slice(0, 64);
        if (segs[i] === '10') batch_no ||= segs[i + 1].slice(0, 80);
        if (segs[i] === '11' && /^\d{6}$/.test(segs[i + 1])) {
          const c = segs[i + 1];
          const y = Number(c.slice(0, 2)) < 50 ? 2000 + Number(c.slice(0, 2)) : 1900 + Number(c.slice(0, 2));
          mfg_date ||= normalizeIsoDate(c.slice(4, 6) === '00' ? `${y}-${c.slice(2, 4)}` : `${y}-${c.slice(2, 4)}-${c.slice(4, 6)}`);
        }
        if (segs[i] === '17' && /^\d{6}$/.test(segs[i + 1])) {
          const c = segs[i + 1];
          const y = Number(c.slice(0, 2)) < 50 ? 2000 + Number(c.slice(0, 2)) : 1900 + Number(c.slice(0, 2));
          expiry_date ||= normalizeIsoDate(c.slice(4, 6) === '00' ? `${y}-${c.slice(2, 4)}` : `${y}-${c.slice(2, 4)}-${c.slice(4, 6)}`);
        }
      }
      gtin_or_uid ||= cleanStr(url.searchParams.get('gtin') || url.searchParams.get('uid'), 64);
      batch_no ||= cleanStr(url.searchParams.get('batch') || url.searchParams.get('lot'), 80);
      mfg_date ||= normalizeIsoDate(url.searchParams.get('mfg'));
      expiry_date ||= normalizeIsoDate(url.searchParams.get('exp') || url.searchParams.get('expiry'));
      product_hint ||= cleanStr(
        url.searchParams.get('id') || url.searchParams.get('product') || url.searchParams.get('brand'),
        120
      );
    }
  }

  // 5. Fallback key extraction on plain text
  if (!expiry_date) {
    const m = /(?:exp(?:iry|\.)?|use\s*before|best\s*before)\s*[:=\s.-]*(\d{1,2}[\s./-]+[a-z]{3,9}[\s./-]+\d{2,4}|[a-z]{3,9}[\s./-]+\d{2,4}|\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}[-/]\d{2,4})/i.exec(raw);
    if (m) expiry_date = normalizeIsoDate(m[1]);
  }
  if (!mfg_date) {
    const m = /(?:mfg|mfd|manufactured)\s*[:=\s.-]*(\d{1,2}[\s./-]+[a-z]{3,9}[\s./-]+\d{2,4}|[a-z]{3,9}[\s./-]+\d{2,4}|\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}[-/]\d{2,4})/i.exec(raw);
    if (m) mfg_date = normalizeIsoDate(m[1]);
  }
  if (!batch_no) {
    const m = /(?:batch(?:\s*no\.?)?|lot(?:\s*no\.?)?|b\.?\s*no\.?)\s*[:=\s.-]*([A-Z0-9-]{3,24})/i.exec(raw);
    if (m) batch_no = m[1];
  }

  return {
    format,
    gtin_or_uid,
    batch_no,
    mfg_date,
    expiry_date,
    manufacturer_url,
    product_hint,
    raw
  };
}

function normBatch(val) {
  return String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normMonth(isoDate) {
  const norm = normalizeIsoDate(isoDate);
  return norm ? norm.slice(0, 7) : null;
}

/**
 * Rule 19(1) QR-vs-Printed-Label integrity cross-check.
 * Flags batch, manufacturing date, or expiry month discrepancies as tampering/old-stock warnings.
 */
export function detectQrOcrMismatch(qrFields, ocrFields) {
  const qr = qrFields || {};
  const ocr = ocrFields || {};
  const mismatches = [];

  const qrBatch = normBatch(qr.batch_no);
  const ocrBatch = normBatch(ocr.batch_no);
  if (qrBatch && ocrBatch && qrBatch !== ocrBatch) {
    mismatches.push({
      field: 'batch_no',
      qrValue: qr.batch_no,
      ocrValue: ocr.batch_no,
      message: 'QR batch code and printed batch code do not match — inspect for old stock or tampering.'
    });
  }

  const qrExpMonth = normMonth(qr.expiry_date);
  const ocrExpMonth = normMonth(ocr.expiry_date);
  if (qrExpMonth && ocrExpMonth && qrExpMonth !== ocrExpMonth) {
    mismatches.push({
      field: 'expiry_date',
      qrValue: qr.expiry_date,
      ocrValue: ocr.expiry_date,
      message: 'QR and printed expiry date do not match — inspect for old stock or tampering.'
    });
  }

  const qrMfgMonth = normMonth(qr.mfg_date);
  const ocrMfgMonth = normMonth(ocr.mfg_date);
  if (qrMfgMonth && ocrMfgMonth && qrMfgMonth !== ocrMfgMonth) {
    mismatches.push({
      field: 'mfg_date',
      qrValue: qr.mfg_date,
      ocrValue: ocr.mfg_date,
      message: 'QR and printed manufacturing date do not match — inspect bottle seal carefully.'
    });
  }

  return {
    hasMismatch: mismatches.length > 0,
    warningTitle: mismatches.length > 0 ? 'QR and printed date do not match — inspect for old stock or tampering' : null,
    mismatches
  };
}

/**
 * Calls optional remote fine-tuned VLM endpoint (`POST ${MODEL_PARSER_URL}/parse-label`).
 * Returns `null` on unset URL, timeout, HTTP failure, or invalid JSON so callers
 * fall back cleanly to `qr_ocr_local`.
 */
export async function callRemoteLabelParser({
  imageDataUrl,
  qrText = '',
  modelParserUrl = '',
  timeoutMs = 8000,
  fetchImpl = fetch
} = {}) {
  const baseUrl = String(modelParserUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return null;
  let endpoint;
  try {
    const parsed = new URL(`${baseUrl}/parse-label`);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    endpoint = parsed.toString();
  } catch {
    return null;
  }

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(Math.max(1000, Math.min(20000, Number(timeoutMs) || 8000))),
      body: JSON.stringify({ image: imageDataUrl || null, qr_text: qrText || '' })
    });
    if (!res.ok) return null;
    const json = await res.json();
    return sanitizeLabelParseResult({ ...json, provider: 'remote_vlm' }, 'remote_vlm');
  } catch {
    return null;
  }
}

/**
 * Extracts structured label fields purely from OCR text + optional QR text (local fallback).
 */
export function parseLabelLocallyFromText(ocrText = '', qrText = '') {
  const qr = parseRule19Qr(qrText);
  const text = `${qrText || ''}\n${ocrText || ''}`;

  const cirMatch = /(?:cir(?:\s*reg\.?\s*no\.?)?|reg\.?\s*no\.?)\s*[:=\s.-]*(CIR[-\s]?[A-Z0-9/-]{4,32})/i.exec(text);
  const netMatch = /(?:net\s*(?:wt\.?|vol\.?|content|qty\.?)?)\s*[:=\s.-]*(\d+(?:\.\d+)?\s*(?:ml|l|ltr|g|gm|kg))/i.exec(text);
  const formMatch = /\b(\d+(?:\.\d+)?\s*%?\s*(?:WP|WG|WDG|SG|SC|SL|EC|CG|CS|EW|OD|SP))\b/i.exec(text);
  const formCodeMatch = formMatch ? /(WP|WG|WDG|SG|SC|SL|EC|CG|CS|EW|OD|SP)/i.exec(formMatch[1]) : null;
  const batchMatch = /(?:batch(?:\s*no\.?)?|lot(?:\s*no\.?)?|b\.?\s*no\.?)\s*[:=\s.-]*([A-Z0-9-]{3,24})/i.exec(ocrText || '');
  const expMatch = /(?:exp(?:iry|\.)?|use\s*before|best\s*before)\s*[:=\s.-]*(\d{1,2}[\s./-]+[a-z]{3,9}[\s./-]+\d{2,4}|[a-z]{3,9}[\s./-]+\d{2,4}|\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}[-/]\d{2,4})/i.exec(ocrText || '');
  const mfgMatch = /(?:mfg|mfd|manufactured)\s*[:=\s.-]*(\d{1,2}[\s./-]+[a-z]{3,9}[\s./-]+\d{2,4}|[a-z]{3,9}[\s./-]+\d{2,4}|\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}[-/]\d{2,4})/i.exec(ocrText || '');

  const ocrFields = {
    batch_no: batchMatch ? batchMatch[1] : null,
    mfg_date: mfgMatch ? normalizeIsoDate(mfgMatch[1]) : null,
    expiry_date: expMatch ? normalizeIsoDate(expMatch[1]) : null
  };
  const mismatch = detectQrOcrMismatch(qr, ocrFields);

  const batch_no = qr?.batch_no || ocrFields.batch_no || null;
  const mfg_date = qr?.mfg_date || ocrFields.mfg_date || null;
  const expiry_date = qr?.expiry_date || ocrFields.expiry_date || null;
  const cir_reg_no = cirMatch ? cirMatch[1].replace(/\s+/g, ' ').trim() : null;
  const net_content = netMatch ? netMatch[1].replace(/\s+/g, ' ').trim() : null;
  const formulation = formCodeMatch ? formCodeMatch[1].toUpperCase() : null;

  const unreadable_fields = [];
  if (!batch_no) unreadable_fields.push('batch_no');
  if (!expiry_date) unreadable_fields.push('expiry_date');
  if (!mfg_date) unreadable_fields.push('mfg_date');
  if (!cir_reg_no) unreadable_fields.push('cir_reg_no');

  const populatedCount = [batch_no, mfg_date, expiry_date, cir_reg_no, net_content, formulation, qr?.product_hint].filter(Boolean).length;
  const status = populatedCount === 0
    ? 'UNREADABLE'
    : populatedCount >= 3
      ? 'OK'
      : 'PARTIAL';

  const result = sanitizeLabelParseResult({
    status,
    brand_name: qr?.product_hint || null,
    active_ingredient: null,
    formulation,
    cir_reg_no,
    batch_no,
    mfg_date,
    expiry_date,
    net_content,
    toxicity_triangle: null,
    qr_url: qr?.manufacturer_url || null,
    unreadable_fields,
    confidence: status === 'OK' ? 0.85 : status === 'PARTIAL' ? 0.55 : 0.1,
    provider: 'qr_ocr_local'
  }, 'qr_ocr_local');

  return { parsed: result, qrFields: qr, mismatch };
}
