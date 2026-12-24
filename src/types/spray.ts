import { z } from 'zod';

export type LangCode = 'bn' | 'hi' | 'en';
export type ThemeMode = 'light' | 'dark';
export type NavTab = 'home' | 'weather' | 'catalog' | 'diary' | 'scan';

export interface CropRule {
  crop: string;
  target_pests?: string[];
  dose_per_liter_value?: number | null;
  dose_per_liter_unit?: 'g' | 'ml' | string | null;
  dose_label?: string | null;
  water_dilution_l_per_ha?: string | number | null;
  waiting_period_days?: number | null;
  spray_interval_days?: number | null;
  max_sprays_per_season?: number | null;
  notes?: string | null;
}

export interface Product {
  id: string;
  status:
    | 'APPROVED'
    | 'APPROVED_WITH_CROP_RESTRICTIONS'
    | 'BANNED_DANGER'
    | 'BANNED_ON_POTATO_AND_GROUNDNUT'
    | 'BANNED_ON_MAJOR_VEGETABLES'
    | 'RESTRICTED_PCO'
    | string;
  brand: string;
  popular_brands?: string[];
  active_ingredient: string;
  chemical: string;
  category?: string;
  formulation_type?: string;
  moa_group?: string;
  rei_hours?: number;
  bee_toxic?: boolean;
  source_citation?: string;
  source_url?: string;
  as_on_date?: string;
  verification_tier?: 'VERIFIED_PILOT' | 'NEEDS_AUDIT' | 'BANNED';
  restriction_order?: string;
  toxicity_triangle?: string;
  toxicity_color?: 'red' | 'yellow' | 'blue' | 'green' | string;
  is_banned?: boolean;
  localNames?: Record<string, string>;
  local_aliases?: Record<string, string[]>;
  aliases?: string[];
  packet?: {
    color?: string;
    band?: string;
    shape?: string;
    hints?: Record<string, string>;
  };
  approved_crops?: CropRule[];
  restricted_crops?: Array<{ crop?: string; reason?: string; order?: string } | string>;
  visual_identification?: {
    formulation_appearance?: string;
    common_packaging?: string;
    toxicity_triangle_color?: string;
    reference_image_path?: string;
  };
  safety_notes?: string[];
}

export interface VerifiedDatabase {
  metadata: {
    database_name: string;
    version: string;
    compiled_from?: string;
    total_products: number;
    total_crop_combinations: number;
    regulatory_sources?: string[];
    pilot_note?: string;
    units?: {
      cap_ml: number;
      cap_g: number;
      scoop_g: number;
      syringe_threshold_ml: number;
      standard_tank_sizes_l: number[];
    };
    emergency_contacts?: {
      kisan_call_centre: string;
      national_ambulance: string;
      national_poisons_info_centre_aiims?: string;
    };
  };
  products: Product[];
}

export interface DoseCalculation {
  total: number;
  perLiter: number;
  unit: 'g' | 'ml' | string;
  tank: number;
  rawCaps: number;
  caps?: {
    exact: number;
    quarterText?: string;
    whole?: number;
    fraction?: number;
  };
  useSyringeWarning?: boolean;
  phiDays?: number | null;
  crop?: string;
  pest?: string | null;
  rule?: CropRule;
}

export const LabelParserOutputSchema = z.object({
  status: z.enum(['OK', 'PARTIAL', 'UNREADABLE', 'REFUSE']),
  brand_name: z.string().nullable(),
  active_ingredient: z.string().nullable(),
  formulation: z.string().nullable(),
  cir_reg_no: z.string().nullable(),
  batch_no: z.string().nullable(),
  mfg_date: z.string().regex(/^\d{4}-\d{2}(?:-\d{2})?$/).nullable(),
  expiry_date: z.string().regex(/^\d{4}-\d{2}(?:-\d{2})?$/).nullable(),
  net_content: z.string().nullable(),
  toxicity_triangle: z.enum(['RED', 'YELLOW', 'BLUE', 'GREEN']).nullable(),
  qr_url: z.string().url().nullable().or(z.literal(null)),
  unreadable_fields: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  provider: z.enum(['qr_ocr_local', 'remote_vlm'])
});

export type LabelParserOutput = z.infer<typeof LabelParserOutputSchema>;

export interface Rule19QrFields {
  format: string;
  gtin_or_uid: string | null;
  batch_no: string | null;
  mfg_date: string | null;
  expiry_date: string | null;
  manufacturer_url: string | null;
  product_hint: string | null;
  raw: string;
}

export interface QrOcrMismatch {
  hasMismatch: boolean;
  warningTitle: string | null;
  mismatches: Array<{
    field: string;
    qrValue: string;
    ocrValue: string;
    message: string;
  }>;
}

export interface HourlyWeatherSlot {
  time: string;
  hour: number;
  hourLabel: string;
  rainProb: number;
  rainMm: number;
  windKmh: number;
  windGustsKmh: number;
  windDirDeg: number | null;
  windCompass: string;
  tempC: number;
  humidity: number;
  dewPointC: number | null;
  deltaT: number | null;
  status: 'SAFE' | 'WAIT' | 'STOP';
  reason: string;
}

export interface DayMatrixEntry {
  date: string;
  label: string;
  morning: { status: 'SAFE' | 'WAIT' | 'STOP'; reason: string; windKmh: number; rainProb: number; tempC: number | null };
  evening: { status: 'SAFE' | 'WAIT' | 'STOP'; reason: string; windKmh: number; rainProb: number; tempC: number | null };
  minTempC: number | null;
  maxTempC: number | null;
  maxRainProb: number;
  maxWindKmh: number;
}

export interface WeatherPayload {
  ok: boolean;
  locationLabel: string;
  verdict: 'SPRAY NOW' | 'CAUTION' | 'WAIT FOR EVENING' | 'DO NOT SPRAY' | 'CYCLONE WARNING' | string;
  verdictLevel: 'green' | 'amber' | 'red';
  cycloneRisk?: boolean;
  reason: string;
  reasonBn?: string;
  beeWarning?: boolean;
  gridNotice?: string;
  current: {
    tempC: number | null;
    windKmh: number;
    windGustsKmh: number;
    windDirDeg?: number | null;
    windCompass?: string;
    rainMm: number;
    humidity: number | null;
    dewPointC?: number | null;
    deltaT?: number | null;
    rainProbNext4h: number;
  };
  hourly24h?: HourlyWeatherSlot[];
  nextSuitableWindow?: {
    label: string;
    startTime: string;
    endTime: string;
    windKmh: number;
    rainProb: number;
    tempC: number;
  } | null;
  dailyMatrix?: DayMatrixEntry[];
  updatedAt: string;
  offline?: boolean;
  cacheAgeHours?: number;
}

export interface SprayDiaryEntry {
  id: string;
  createdAt: string;
  productId: string;
  productBrand: string;
  activeIngredient: string;
  moaGroup?: string;
  crop: string;
  pest?: string | null;
  tankLiters: number;
  tanksSprayed: number;
  doseTotal: number;
  doseUnit: string;
  phiDays: number | null;
  safeHarvestISO: string | null;
  batchNo?: string | null;
  expiryDate?: string | null;
  spendInr?: number | null;
  note?: string;
  source?: 'voice' | 'scan' | 'catalog' | 'manual';
  status: 'sprayed' | 'blocked';
}
