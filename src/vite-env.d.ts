/// <reference types="vite/client" />

declare module '@lib/matcher.js' {
  export function normalize(raw: unknown): string;
  export function parseCrop(raw: string): string | null;
  export function parsePest(raw: string): string | null;
  export function parseTank(raw: string, products?: any[]): number | null;
  export function parseUtterance(raw: string, products?: any[]): {
    product?: any | null;
    candidates?: any[];
    crop?: string | null;
    pest?: string | null;
    tank?: number | null;
  };
  export function findProducts(raw: string, products: any[], crop?: string | null): {
    product?: any | null;
    candidates: any[];
  };
  export function isProductBannedGlobally(product: any): boolean;
  export function isProductPcoRestricted(product: any): boolean;
  export function checkCropRestriction(product: any, crop?: string | null): {
    blocked: boolean;
    reason?: string;
    message?: string;
    order?: string;
  };
  export function computeVerifiedDose(product: any, crop: string, tankLiters: number, units?: { cap_ml?: number; cap_g?: number; scoop_g?: number; syringe_threshold_ml?: number }): any;
  export function describeCaps(caps: number): any;
  export function formatNumber(value: number, maxDecimals?: number): string;
  export function safeHarvestDate(phiDays: number, from?: Date): Date | string;
}

declare module '@lib/resistance.js' {
  export function checkResistanceRotation(args: {
    product: any;
    crop: string;
    diary: any[];
    products: any[];
    windowDays?: number;
    now?: Date;
  }): {
    risk: boolean;
    severity: string;
    sharedGroups: string[];
    alternatives: any[];
    warning: Record<string, string> | null;
  };
}

declare module '@lib/weather-service.js' {
  export const DEFAULT_WEATHER_COORDS: { lat: number; lon: number; locationLabel: string };
  export const WEATHER_DISTRICTS: Array<{ id: string; label: string; locationLabel: string; lat: number; lon: number }>;
  export function computeDeltaT(tempC: number, humidity: number): number | null;
  export function windCompassLabel(deg: number): string;
  export function findNextSuitableWindow(hourlySlots: any[], startIdx?: number): any;
  export function buildSevenDayMatrix(hourlySlots: any[]): any[];
}

declare module '@lib/label-parser.js' {
  export const LABEL_PARSER_STATUSES: readonly string[];
  export const TOXICITY_TRIANGLES: readonly string[];
  export function normalizeIsoDate(value: unknown): string | null;
  export function sanitizeLabelParseResult(raw: unknown, defaultProvider?: string): any;
  export function parseRule19Qr(rawText: string): any;
  export function detectQrOcrMismatch(qrFields: any, ocrFields: any): {
    hasMismatch: boolean;
    warningTitle: string | null;
    mismatches: Array<{ field: string; qrValue: string; ocrValue: string; message: string }>;
  };
  export function parseLabelLocallyFromText(ocrText?: string, qrText?: string): {
    parsed: any;
    qrFields: any;
    mismatch: any;
  };
}
