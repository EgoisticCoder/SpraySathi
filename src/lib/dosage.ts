/**
 * Deterministic Dosage, Expiry, Ban & Pilot Metadata Engine (`src/lib/dosage.ts`).
 * Wraps the battle-tested `lib/matcher.js` & `lib/resistance.js` kernels with strict TypeScript.
 * ZERO LLM math anywhere in this module.
 */
import {
  checkCropRestriction,
  computeVerifiedDose,
  describeCaps,
  findProducts,
  formatNumber,
  isProductBannedGlobally,
  isProductPcoRestricted,
  normalize,
  parseCrop,
  parsePest,
  parseTank,
  parseUtterance,
  safeHarvestDate
} from '@lib/matcher.js';
import { checkResistanceRotation } from '@lib/resistance.js';
import type { DoseCalculation, Product, SprayDiaryEntry } from '../types/spray';

export {
  describeCaps,
  findProducts,
  formatNumber,
  isProductBannedGlobally,
  isProductPcoRestricted,
  normalize,
  parseCrop,
  parsePest,
  parseTank,
  parseUtterance,
  safeHarvestDate
};

export interface SafetyEvaluation {
  blocked: boolean;
  reason: 'banned' | 'restricted_pco' | 'crop_banned' | 'expired' | 'invalid_tank' | 'no_crop_rule' | null;
  message: string;
  order?: string;
  expired: boolean;
  banned: boolean;
  dose: DoseCalculation | null;
  safeHarvestISO: string | null;
}

export function extractAsOnDate(product: Product): string {
  if (product.as_on_date) return product.as_on_date;
  const cite = String(product.source_citation || '');
  const ddmmyyyy = /\b(\d{2}\.\d{2}\.\d{4})\b/.exec(cite);
  if (ddmmyyyy) return ddmmyyyy[1];
  const monthYr = /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/i.exec(cite);
  if (monthYr) return monthYr[1];
  if (/4294\(E\)/i.test(cite)) return 'Oct 2023';
  if (/5234\(E\)/i.test(cite)) return '22.09.2026';
  return '30.09.2026 (pilot ref)';
}

export function getVerificationTier(product: Product): 'VERIFIED_PILOT' | 'NEEDS_AUDIT' | 'BANNED' {
  if (isProductBannedGlobally(product) || isProductPcoRestricted(product) || product.status === 'BANNED_ON_MAJOR_VEGETABLES') {
    return 'BANNED';
  }
  if (product.verification_tier) return product.verification_tier;
  const hasCite = Boolean(product.source_citation && product.source_citation.trim().length > 8);
  const hasCrops = Array.isArray(product.approved_crops) && product.approved_crops.length > 0;
  return hasCite && hasCrops ? 'VERIFIED_PILOT' : 'NEEDS_AUDIT';
}

export function isExpiryDatePassed(expiryDate: string | null | undefined, today = new Date()): boolean {
  if (!expiryDate) return false;
  const s = String(expiryDate).trim();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);

  let d: Date | null = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, day] = s.split('-').map(Number);
    d = new Date(y, m - 1, day, 23, 59, 59, 999);
  } else if (/^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split('-').map(Number);
    d = new Date(y, m, 0, 23, 59, 59, 999);
  }
  if (!d || !Number.isFinite(d.getTime())) return false;
  return d.getTime() < startOfToday.getTime();
}

export function evaluateSafeDose({
  product,
  crop,
  pest = null,
  tankLiters,
  expiryDate = null,
  today = new Date()
}: {
  product: Product;
  crop: string;
  pest?: string | null;
  tankLiters: number;
  expiryDate?: string | null;
  today?: Date;
}): SafetyEvaluation {
  const expired = isExpiryDatePassed(expiryDate, today);
  if (expired) {
    return {
      blocked: true,
      reason: 'expired',
      expired: true,
      banned: false,
      message: `Bottle expired (${expiryDate}). Do not spray.`,
      dose: null,
      safeHarvestISO: null
    };
  }

  if (isProductBannedGlobally(product)) {
    return {
      blocked: true,
      reason: 'banned',
      expired: false,
      banned: true,
      message: `${product.brand} (${product.active_ingredient}) is banned for agricultural use.`,
      order: product.restriction_order,
      dose: null,
      safeHarvestISO: null
    };
  }

  if (isProductPcoRestricted(product)) {
    return {
      blocked: true,
      reason: 'restricted_pco',
      expired: false,
      banned: true,
      message: `${product.brand} is restricted to licensed Pest Control Operators only.`,
      order: product.restriction_order,
      dose: null,
      safeHarvestISO: null
    };
  }

  const cropCheck = checkCropRestriction(product, crop);
  if (cropCheck?.blocked) {
    return {
      blocked: true,
      reason: cropCheck.reason === 'banned' ? 'banned' : 'crop_banned',
      expired: false,
      banned: true,
      message: cropCheck.message || `${product.brand} is not allowed on ${crop}.`,
      order: cropCheck.order,
      dose: null,
      safeHarvestISO: null
    };
  }

  if (!Number.isFinite(tankLiters) || tankLiters <= 0 || tankLiters > 200) {
    return {
      blocked: true,
      reason: 'invalid_tank',
      expired: false,
      banned: false,
      message: 'Tank size must be between 1 and 200 liters.',
      dose: null,
      safeHarvestISO: null
    };
  }

  const rawDose = computeVerifiedDose(product, crop, tankLiters);
  if (!rawDose || rawDose.blocked || !Number.isFinite(rawDose.total) || rawDose.total <= 0) {
    return {
      blocked: true,
      reason: 'no_crop_rule',
      expired: false,
      banned: false,
      message: `No verified dose found for ${product.brand} on ${crop}. Consult Kisan Call Centre 1800-180-1551.`,
      dose: null,
      safeHarvestISO: null
    };
  }

  const phiDays = rawDose.phiDays ?? rawDose.cropRule?.waiting_period_days ?? null;
  const safeHarvest = phiDays != null && phiDays >= 0 ? safeHarvestDate(phiDays, today) : null;

  return {
    blocked: false,
    reason: null,
    expired: false,
    banned: false,
    message: 'Verified label calculation complete.',
    dose: {
      total: Number(rawDose.total),
      perLiter: Number(rawDose.perLiter),
      unit: rawDose.unit || 'g',
      tank: Number(rawDose.tank || tankLiters),
      rawCaps: Number(rawDose.rawCaps ?? rawDose.total / 10),
      caps: rawDose.caps,
      useSyringeWarning: Boolean(rawDose.useSyringeWarning || rawDose.total < 2),
      phiDays: phiDays != null ? Number(phiDays) : null,
      crop,
      pest
    },
    safeHarvestISO: safeHarvest ? (typeof safeHarvest === 'string' ? safeHarvest : safeHarvest.toISOString()) : null
  };
}

export function checkRepeatChemicalRisk(
  product: Product,
  crop: string,
  diary: SprayDiaryEntry[],
  allProducts: Product[],
  now = new Date()
) {
  const mappedDiary = diary
    .filter((e) => e.status === 'sprayed')
    .map((e) => ({
      id: e.id,
      productId: e.productId,
      chemical: e.activeIngredient,
      moaGroup: e.moaGroup,
      crop: e.crop,
      createdAt: e.createdAt,
      status: 'sprayed'
    }));

  return checkResistanceRotation({
    product,
    crop,
    diary: mappedDiary,
    products: allProducts,
    windowDays: 21,
    now
  });
}

export function getPilotCatalogSlice(products: Product[]): Product[] {
  return products;
}

export function formatToxicityColor(color?: string): 'RED' | 'YELLOW' | 'BLUE' | 'GREEN' {
  const c = String(color || '').toLowerCase();
  if (c.includes('red')) return 'RED';
  if (c.includes('blue')) return 'BLUE';
  if (c.includes('green')) return 'GREEN';
  return 'YELLOW';
}
