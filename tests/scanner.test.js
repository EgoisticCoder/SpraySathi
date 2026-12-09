import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import {
  parseQrPayload,
  parseFlexibleDate,
  enrichInspectionFromVisibleText,
  enhanceContrastRgba,
  validateExpiryAndBan
} from '../js/scanner.js';
import { DEMO_LABEL_SPECS } from '../js/demo-labels.js';
import { renderQrRgba } from '../js/vendor/qr-encode.js';

const jsQrCode = await readFile(new URL('../js/vendor/jsQR.js', import.meta.url), 'utf8');
const qrSandbox = { window: null, self: null };
qrSandbox.window = qrSandbox;
qrSandbox.self = qrSandbox;
vm.runInNewContext(jsQrCode, qrSandbox);
const jsQR = qrSandbox.jsQR;

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const products = db.products;
const byId = (id) => products.find((p) => p.id === id);

test('parses structured SS1 Spray Sathi QR payload', () => {
  const qr = parseQrPayload('SS1|id=mancozeb_75_wp|batch=WB26A14|mfg=2026-01-15|exp=2028-01-14', products);
  assert.equal(qr.format, 'SS1');
  assert.equal(qr.productId, 'mancozeb_75_wp');
  assert.equal(qr.batchCode, 'WB26A14');
  assert.equal(qr.mfgDate, '2026-01-15');
  assert.equal(qr.expiryDate, '2028-01-14');
});

test('parses GS1, JSON, URL, and arbitrary manufacturer QR strings', () => {
  const gs1 = parseQrPayload('(10)BATCH99(17)250131', products);
  assert.equal(gs1.batchCode, 'BATCH99');
  assert.equal(gs1.expiryDate, '2025-01-31');

  const mfg = parseQrPayload('Syngenta Ridomil Gold Batch: RG-88 EXP: 08/2027', products);
  assert.equal(mfg.productId, 'metalaxyl_m_4_mancozeb_64_wp');
  assert.equal(mfg.batchCode, 'RG-88');
  assert.equal(mfg.expiryMonth, '2027-08');
});

test('deterministic expiry & ban gate triggers Red Stop Alarm on expired or banned bottles', () => {
  const today = new Date('2026-12-09T10:00:00Z');

  // Valid future expiry
  const validQr = parseQrPayload('SS1|id=mancozeb_75_wp|batch=OK1|mfg=2026-01-01|exp=2028-01-01', products);
  const okGate = validateExpiryAndBan(validQr, byId('mancozeb_75_wp'), today, 'Potato');
  assert.equal(okGate.blocked, false);
  assert.equal(okGate.expired, false);

  // Expired bottle -> hard Red Stop block
  const expQr = parseQrPayload('SS1|id=mancozeb_75_wp|batch=OLD1|mfg=2022-01-01|exp=2025-06-30', products);
  const expGate = validateExpiryAndBan(expQr, byId('mancozeb_75_wp'), today, 'Potato');
  assert.equal(expGate.blocked, true);
  assert.equal(expGate.expired, true);
  assert.equal(expGate.reason, 'expired');
  assert.equal(expGate.severity, 'danger_stop');

  // Banned Monocrotophos even if unexpired -> hard Red Stop block
  const bannedQr = parseQrPayload('SS1|id=monocrotophos_36_sl|batch=RED1|mfg=2026-01-01|exp=2029-01-01', products);
  const bannedGate = validateExpiryAndBan(bannedQr, byId('monocrotophos_36_sl'), today, 'Brinjal');
  assert.equal(bannedGate.blocked, true);
  assert.equal(bannedGate.banned, true);
  assert.equal(bannedGate.reason, 'banned');
  assert.equal(bannedGate.severity, 'danger_stop');
});

test('stage-prop DEMO_LABEL_SPECS round-trip through qr-encode -> jsQR -> Expiry & Ban Gate', () => {
  const today = new Date('2026-12-09T10:00:00Z');
  assert.equal(DEMO_LABEL_SPECS.length, 3);

  const byKey = Object.fromEntries(DEMO_LABEL_SPECS.map((item) => [item.key, item]));

  for (const spec of DEMO_LABEL_SPECS) {
    const rgba = renderQrRgba(spec.payload, 6, 4);
    const decoded = jsQR(rgba.data, rgba.width, rgba.height);
    assert.ok(decoded, `Expected jsQR to decode stage-prop QR for ${spec.key}`);
    assert.equal(decoded.data, spec.payload);

    const parsed = parseQrPayload(decoded.data, products);
    assert.equal(parsed.format, 'SS1');
    assert.equal(parsed.productId, spec.id);
    assert.equal(parsed.batchCode, spec.batch);
  }

  // 1. VALID: Dithane M-45 (Exp 06/2028)
  const validQr = parseQrPayload(byKey.valid.payload, products);
  const validGate = validateExpiryAndBan(validQr, byId(byKey.valid.id), today, 'Potato');
  assert.equal(validGate.blocked, false);
  assert.equal(validGate.expired, false);
  assert.equal(validGate.banned, false);

  // 2. EXPIRED: Confidor (Exp 08/2026 relative to 2026-12-09)
  const expQr = parseQrPayload(byKey.expired.payload, products);
  const expGate = validateExpiryAndBan(expQr, byId(byKey.expired.id), today, 'Chilli');
  assert.equal(expGate.blocked, true);
  assert.equal(expGate.expired, true);
  assert.equal(expGate.reason, 'expired');
  assert.equal(expGate.severity, 'danger_stop');

  // 3. BANNED: Gramoxone (Paraquat S.O. 5234(E) Sept 2026 hard block despite Exp 03/2027)
  const bannedQr = parseQrPayload(byKey.banned.payload, products);
  const bannedGate = validateExpiryAndBan(bannedQr, byId(byKey.banned.id), today, 'Potato');
  assert.equal(bannedGate.blocked, true);
  assert.equal(bannedGate.banned, true);
  assert.equal(bannedGate.reason, 'banned');
  assert.equal(bannedGate.severity, 'danger_stop');
  assert.match(bannedGate.order, /5234|banned/i);
});

test('parses printed Indian bottle month-name & 2-digit dates and enriches OCR visibleText', () => {
  assert.deepEqual(parseFlexibleDate('JUN 2028'), { day: null, month: '2028-06' });
  assert.deepEqual(parseFlexibleDate('08/26'), { day: null, month: '2026-08' });
  assert.deepEqual(parseFlexibleDate('15 OCT 2027'), { day: '2027-10-15', month: null });
  assert.deepEqual(parseFlexibleDate('AUG/26'), { day: null, month: '2026-08' });

  const enriched = enrichInspectionFromVisibleText(
    { productId: null, expiryMonth: null, batchCode: null, visibleText: 'Bayer Confidor B.No: MH992 EXP AUG 2026' },
    products
  );
  assert.equal(enriched.productId, 'imidacloprid_17_8_sl');
  assert.equal(enriched.batchCode, 'MH992');
  assert.equal(enriched.expiryMonth, '2026-08');
});

test('contrast enhancer rescues faint washed-out QR pixels for jsQR decoding', () => {
  const payload = 'SS1|id=mancozeb_75_wp|batch=LOWC1|exp=06/2028';
  const rgba = renderQrRgba(payload, 6, 4);
  // Compress dynamic range heavily into faint gray [110..135] simulating glare
  const faint = new Uint8ClampedArray(rgba.data.length);
  for (let i = 0; i < rgba.data.length; i += 4) {
    const v = rgba.data[i] === 0 ? 112 : 134;
    faint[i] = v;
    faint[i + 1] = v;
    faint[i + 2] = v;
    faint[i + 3] = 255;
  }
  const rescued = enhanceContrastRgba(faint, rgba.width, rgba.height);
  const decoded = jsQR(rescued, rgba.width, rgba.height);
  assert.ok(decoded);
  assert.equal(decoded.data, payload);
});
