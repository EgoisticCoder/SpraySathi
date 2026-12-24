import { describe, expect, it } from 'vitest';
import verifiedDbJson from '../../data/verified-pesticides.json';
import { evaluateSafeDose, isExpiryDatePassed } from './dosage';
import { detectQrOcrMismatch, parseLabelLocallyFromText, parseRule19Qr } from './labelParser';
import { LabelParserOutputSchema, type Product, type VerifiedDatabase } from '../types/spray';

const verifiedDb = verifiedDbJson as unknown as VerifiedDatabase;

const findById = (id: string): Product => {
  const hit = verifiedDb.products.find((p) => p.id === id);
  if (!hit) throw new Error(`Missing product ${id}`);
  return hit;
};

describe('Deterministic Tank Dosage & Safety Hard Stops', () => {
  it('computes exact 15L and 16L dosage for Dithane M-45 on Potato', () => {
    const dithane = findById('mancozeb_75_wp');
    const res15 = evaluateSafeDose({ product: dithane, crop: 'Potato', tankLiters: 15, today: new Date('2026-12-24') });
    expect(res15.blocked).toBe(false);
    expect(res15.dose?.total).toBeCloseTo(30, 1);
    expect(res15.dose?.unit).toBe('g');

    const res16 = evaluateSafeDose({ product: dithane, crop: 'Potato', tankLiters: 16, today: new Date('2026-12-24') });
    expect(res16.blocked).toBe(false);
    expect(res16.dose?.total).toBeCloseTo(32, 1);
  });

  it('rejects zero and negative tank sizes', () => {
    const dithane = findById('mancozeb_75_wp');
    expect(evaluateSafeDose({ product: dithane, crop: 'Potato', tankLiters: 0 }).blocked).toBe(true);
    expect(evaluateSafeDose({ product: dithane, crop: 'Potato', tankLiters: -5 }).blocked).toBe(true);
    expect(evaluateSafeDose({ product: dithane, crop: 'Potato', tankLiters: 500 }).blocked).toBe(true);
  });

  it('hard-blocks banned chemicals with ZERO dosage math', () => {
    const paraquat = findById('paraquat_dichloride_24_sl');
    const res = evaluateSafeDose({ product: paraquat, crop: 'Potato', tankLiters: 15 });
    expect(res.blocked).toBe(true);
    expect(res.banned).toBe(true);
    expect(res.dose).toBeNull();
  });

  it('hard-blocks expired bottles with ZERO dosage math', () => {
    const dithane = findById('mancozeb_75_wp');
    expect(isExpiryDatePassed('2025-08', new Date('2026-12-24'))).toBe(true);
    expect(isExpiryDatePassed('2028-06', new Date('2026-12-24'))).toBe(false);

    const res = evaluateSafeDose({
      product: dithane,
      crop: 'Potato',
      tankLiters: 15,
      expiryDate: '2025-08',
      today: new Date('2026-12-24')
    });
    expect(res.blocked).toBe(true);
    expect(res.expired).toBe(true);
    expect(res.dose).toBeNull();
  });

  it('parses Rule 19(1) QR fields and flags QR-vs-OCR mismatch', () => {
    const qr = parseRule19Qr(
      'SS1|id=mancozeb_75_wp|gtin=08901234567890|batch=WB-2026-441|mfg=06/2026|exp=06/2028|url=https://example.com/verify'
    );
    expect(qr.gtin_or_uid).toBe('08901234567890');
    expect(qr.batch_no).toBe('WB-2026-441');
    expect(qr.expiry_date).toBe('2028-06');
    expect(qr.manufacturer_url).toBe('https://example.com/verify');

    const mismatch = detectQrOcrMismatch(qr, { batch_no: 'WB-2024-009', expiry_date: '2025-06' });
    expect(mismatch.hasMismatch).toBe(true);
    expect(mismatch.mismatches.length).toBe(2);

    const local = parseLabelLocallyFromText('Batch WB-2026-441 MFG 06/2026 EXP 06/2028 CIR-12345/2024', 'SS1|id=mancozeb_75_wp|batch=WB-2026-441|exp=06/2028');
    expect(LabelParserOutputSchema.safeParse(local.parsed).success).toBe(true);
  });
});
