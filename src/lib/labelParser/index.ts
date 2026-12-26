/**
 * Pluggable `LabelParser` Adapter (`src/lib/labelParser/index.ts`).
 *
 * - Default local provider (`qr_ocr_local`): Rule 19(1) QR decoding (`jsQR` + `BarcodeDetector`)
 *   + glare/blur assessment + lazy client-side `tesseract.js` OCR + fuzzy catalog matching.
 * - Optional remote fine-tuned VLM (`remote_vlm`): calls `POST /api/parse-label` which proxies
 *   to `MODEL_PARSER_URL/parse-label` (never exposing endpoint credentials to client).
 *   Validates strictly against Zod `LabelParserOutputSchema` and falls back to `qr_ocr_local`.
 */
import {
  detectQrOcrMismatch,
  parseLabelLocallyFromText,
  parseRule19Qr,
  sanitizeLabelParseResult
} from '@lib/label-parser.js';
import {
  LabelParserOutputSchema,
  type LabelParserOutput,
  type Product,
  type QrOcrMismatch,
  type Rule19QrFields
} from '../../types/spray';
import { findProducts } from '../dosage';

export { detectQrOcrMismatch, parseLabelLocallyFromText, parseRule19Qr };

export interface LabelParseBundle {
  parsed: LabelParserOutput;
  qrFields: Rule19QrFields | null;
  mismatch: QrOcrMismatch;
  matchedProduct: Product | null;
  fallbackUsed: boolean;
  ocrText: string;
}

export interface LabelImageQuality {
  brightness: number;
  glareRatio: number;
  sharpness: number;
  warning: string | null;
}

export interface LabelParserProvider {
  name: 'qr_ocr_local' | 'remote_vlm';
  parse(input: {
    imageDataUrl?: string;
    qrText?: string;
    ocrText?: string;
    products: Product[];
  }): Promise<LabelParseBundle>;
}

/**
 * Assesses brightness, blown-out sunlight glare, and Laplacian-style blur score on a canvas frame.
 */
export function assessImageQuality(canvas: HTMLCanvasElement): LabelImageQuality {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { brightness: 128, glareRatio: 0, sharpness: 100, warning: null };
  const sampleW = Math.min(160, canvas.width);
  const sampleH = Math.min(160, canvas.height);
  if (sampleW < 10 || sampleH < 10) return { brightness: 128, glareRatio: 0, sharpness: 100, warning: null };

  const tmp = document.createElement('canvas');
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tctx = tmp.getContext('2d');
  if (!tctx) return { brightness: 128, glareRatio: 0, sharpness: 100, warning: null };
  tctx.drawImage(canvas, 0, 0, sampleW, sampleH);
  const { data } = tctx.getImageData(0, 0, sampleW, sampleH);

  let sumLum = 0;
  let blownCount = 0;
  const totalPixels = sampleW * sampleH;
  const lum = new Float32Array(totalPixels);

  for (let i = 0; i < totalPixels; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = l;
    sumLum += l;
    if (l >= 245) blownCount += 1;
  }

  let edgeSum = 0;
  let edgeCount = 0;
  for (let y = 1; y < sampleH - 1; y += 2) {
    for (let x = 1; x < sampleW - 1; x += 2) {
      const idx = y * sampleW + x;
      const lap = Math.abs(4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - sampleW] - lum[idx + sampleW]);
      edgeSum += lap;
      edgeCount += 1;
    }
  }

  const brightness = Math.round(sumLum / totalPixels);
  const glareRatio = Math.round((blownCount / totalPixels) * 1000) / 1000;
  const sharpness = Math.round(edgeSum / Math.max(1, edgeCount));

  let warning: string | null = null;
  if (glareRatio > 0.18) {
    warning = 'Harsh glare detected — tilt bottle into shade so the label is clear.';
  } else if (brightness < 55) {
    warning = 'Photo is too dark — move bottle into daylight or shade (avoid deep shadow).';
  } else if (sharpness < 14) {
    warning = 'Label looks blurry — hold phone steady about 15–20 cm away.';
  }

  return { brightness, glareRatio, sharpness, warning };
}

/**
 * Decodes QR code using native `BarcodeDetector` first, falling back universally to bundled `jsQR`.
 */
export async function decodeQrFromCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  const win = window as unknown as {
    BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (el: HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>> };
    jsQR?: (data: Uint8ClampedArray, width: number, height: number) => { data?: string } | null;
  };

  if (typeof win.BarcodeDetector === 'function') {
    try {
      const detector = new win.BarcodeDetector({ formats: ['qr_code'] });
      const hits = await detector.detect(canvas);
      if (hits?.[0]?.rawValue) return String(hits[0].rawValue).trim();
    } catch {
      /* fallback to jsQR */
    }
  }

  if (typeof win.jsQR === 'function') {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hit = win.jsQR(img.data, canvas.width, canvas.height);
      if (hit?.data) return String(hit.data).trim();
    }
  }

  return null;
}

/**
 * Client-side OCR fallback using dynamically imported `tesseract.js` (keeps initial bundle lean).
 */
export async function runLocalOcr(imageDataUrl: string): Promise<string> {
  try {
    const tesseract = await import('tesseract.js');
    const worker = await tesseract.createWorker('eng');
    try {
      const res = await worker.recognize(imageDataUrl);
      return String(res?.data?.text || '').trim();
    } finally {
      await worker.terminate();
    }
  } catch {
    return '';
  }
}

function matchProductFromParsed(parsed: LabelParserOutput, ocrText: string, qrText: string, products: Product[]): Product | null {
  const hints = [parsed.brand_name, parsed.active_ingredient, ocrText, qrText].filter(Boolean) as string[];
  for (const h of hints) {
    const clean = String(h).trim();
    if (!clean) continue;
    const direct = products.find((p) => p.id.toLowerCase() === clean.toLowerCase());
    if (direct) return direct;
    const matched = findProducts(clean, products);
    if (matched?.product) return matched.product as Product;
  }
  return null;
}

/**
 * Unified pluggable parser entry point: calls `/api/parse-label` (which routes to
 * `MODEL_PARSER_URL` if configured), validates strictly via Zod, and falls back
 * cleanly to `qr_ocr_local` on offline, timeout, or schema failure.
 */
export async function parseBottleLabel({
  imageDataUrl,
  qrText = '',
  ocrText = '',
  products = [],
  useLocalOcr = true
}: {
  imageDataUrl?: string;
  qrText?: string;
  ocrText?: string;
  products: Product[];
  useLocalOcr?: boolean;
}): Promise<LabelParseBundle> {
  let effectiveOcr = ocrText;

  // Use the same Groq vision endpoint as the legacy scanner when an image is
  // available. This path is optional: missing credentials, timeout, or an
  // unreadable result all continue through the local QR/OCR parser below.
  if (imageDataUrl && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const candidates = products.slice(0, 45).map((product) => ({
        id: product.id,
        brand: product.brand,
        chemical: product.active_ingredient || product.chemical || '',
        aliases: product.popular_brands || [],
        packet: product.toxicity_triangle || ''
      }));
      const res = await fetch('/api/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ image: imageDataUrl, candidates, qrText })
      });
      if (res.ok) {
        const vision = await res.json();
        const visionProduct = products.find((product) => product.id === vision?.productId) || null;
        const brand = String(vision?.brandName || visionProduct?.brand || '').trim();
        const active = String(vision?.chemicalComposition || visionProduct?.active_ingredient || visionProduct?.chemical || '').trim();
        const visible = String(vision?.visibleText || '').trim();
        const batch = String(vision?.batchCode || '').trim() || null;
        const mfg = String(vision?.mfgDate || '').trim() || null;
        const expiry = String(vision?.expiryDate || vision?.expiryMonth || '').trim() || null;
        const qrFields = parseRule19Qr(qrText);
        const hasVisionData = Boolean(brand || active || visible || batch || mfg || expiry || vision?.productId);
        if (hasVisionData) {
          const status = (brand || active || visible || batch || mfg || expiry) ? 'PARTIAL' : 'UNREADABLE';
          const raw = {
            status,
            brand_name: brand || visible || null,
            active_ingredient: active || null,
            formulation: /\b(WP|WG|WDG|SG|SC|SL|EC|CG|CS|EW|OD|SP)\b/i.exec(active)?.[1] || null,
            cir_reg_no: null,
            batch_no: batch,
            mfg_date: mfg,
            expiry_date: expiry,
            net_content: null,
            toxicity_triangle: null,
            qr_url: null,
            unreadable_fields: ['cir_reg_no', 'net_content'],
            confidence: Number(vision?.confidence) || 0,
            provider: 'remote_vlm'
          };
          const parsedCheck = LabelParserOutputSchema.safeParse(sanitizeLabelParseResult(raw, 'remote_vlm'));
          if (parsedCheck.success) {
            const mismatch = detectQrOcrMismatch(qrFields, {
              batch_no: parsedCheck.data.batch_no,
              mfg_date: parsedCheck.data.mfg_date,
              expiry_date: parsedCheck.data.expiry_date
            });
            return {
              parsed: parsedCheck.data,
              qrFields,
              mismatch,
              matchedProduct: matchProductFromParsed(parsedCheck.data, effectiveOcr, qrText, products),
              fallbackUsed: false,
              ocrText: effectiveOcr
            };
          }
        }
      }
    } catch {
      // Offline, no provider key, or timeout: continue to local QR/OCR.
    }
  }

  // Attempt server proxy (which invokes MODEL_PARSER_URL if configured, else local text parser)
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const res = await fetch('/api/parse-label', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9500),
        body: JSON.stringify({ image: imageDataUrl || null, qrText, ocrText: effectiveOcr })
      });
      if (res.ok) {
        const json = await res.json();
        const sanitized = sanitizeLabelParseResult(json, json.provider === 'remote_vlm' ? 'remote_vlm' : 'qr_ocr_local');
        const zodCheck = LabelParserOutputSchema.safeParse(sanitized);
        if (zodCheck.success && zodCheck.data.provider === 'remote_vlm') {
          const qrFields = parseRule19Qr(qrText);
          const mismatch = detectQrOcrMismatch(qrFields, {
            batch_no: zodCheck.data.batch_no,
            mfg_date: zodCheck.data.mfg_date,
            expiry_date: zodCheck.data.expiry_date
          });
          return {
            parsed: zodCheck.data,
            qrFields,
            mismatch,
            matchedProduct: matchProductFromParsed(zodCheck.data, effectiveOcr, qrText, products),
            fallbackUsed: Boolean(json.fallbackUsed),
            ocrText: effectiveOcr
          };
        }
      }
    } catch {
      /* offline or timeout — fall back to qr_ocr_local */
    }
  }

  // Local OCR fallback when image is present and no OCR text supplied yet
  if (imageDataUrl && useLocalOcr && !effectiveOcr) {
    effectiveOcr = await runLocalOcr(imageDataUrl);
  }

  const local = parseLabelLocallyFromText(effectiveOcr, qrText);
  const zodLocal = LabelParserOutputSchema.safeParse(sanitizeLabelParseResult(local.parsed, 'qr_ocr_local'));
  const parsed: LabelParserOutput = zodLocal.success
    ? zodLocal.data
    : {
        status: 'UNREADABLE',
        brand_name: null,
        active_ingredient: null,
        formulation: null,
        cir_reg_no: null,
        batch_no: null,
        mfg_date: null,
        expiry_date: null,
        net_content: null,
        toxicity_triangle: null,
        qr_url: null,
        unreadable_fields: ['brand_name', 'batch_no', 'expiry_date'],
        confidence: 0,
        provider: 'qr_ocr_local'
      };

  return {
    parsed,
    qrFields: local.qrFields,
    mismatch: local.mismatch,
    matchedProduct: matchProductFromParsed(parsed, effectiveOcr, qrText, products),
    fallbackUsed: true,
    ocrText: effectiveOcr
  };
}
