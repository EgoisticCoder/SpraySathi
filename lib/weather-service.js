/**
 * Spray Sathi — Server-Side Open-Meteo Weather & Deterministic Spray-Window Verdict.
 *
 * Pure deterministic verdict logic (zero LLM math, zero API key required).
 */
import { CYCLONE_WARNING_BN, buildTimedNextStep } from './next-step.js';

export const DEFAULT_WEATHER_COORDS = {
  lat: 22.90,
  lon: 88.39,
  locationLabel: 'Hooghly, West Bengal'
};

export const WEATHER_DISTRICTS = [
  { id: 'hooghly', label: 'Hooghly (WB)', locationLabel: 'Hooghly, West Bengal', lat: 22.90, lon: 88.39 },
  { id: 'sundarbans', label: 'Sundarbans (WB)', locationLabel: 'Sundarbans, West Bengal', lat: 21.95, lon: 88.85 },
  { id: 'medinipur', label: 'Medinipur (WB)', locationLabel: 'Medinipur, West Bengal', lat: 22.43, lon: 87.32 },
  { id: 'bardhaman', label: 'Bardhaman (WB)', locationLabel: 'Bardhaman, West Bengal', lat: 23.24, lon: 87.86 },
  { id: 'south_24_parganas', label: 'South 24 Parganas (WB)', locationLabel: 'South 24 Parganas, West Bengal', lat: 22.16, lon: 88.43 },
  { id: 'kolkata', label: 'Kolkata (WB)', locationLabel: 'Kolkata, West Bengal', lat: 22.5726, lon: 88.3639 },
  { id: 'hyderabad', label: 'Hyderabad (TS)', locationLabel: 'Hyderabad, Telangana', lat: 17.3850, lon: 78.4867 },
  { id: 'nashik', label: 'Nashik (MH)', locationLabel: 'Nashik, Maharashtra', lat: 19.9975, lon: 73.7898 },
  { id: 'patna', label: 'Patna (BR)', locationLabel: 'Patna, Bihar', lat: 25.5941, lon: 85.1376 },
  { id: 'indore', label: 'Indore (MP)', locationLabel: 'Indore, Madhya Pradesh', lat: 22.7196, lon: 75.8577 }
];

export function resolveWeatherCoords(latParam, lonParam, labelParam = '') {
  const lat = Number(latParam);
  const lon = Number(lonParam);
  const valid =
    latParam !== null && latParam !== '' &&
    lonParam !== null && lonParam !== '' &&
    Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;

  if (!valid) return { ...DEFAULT_WEATHER_COORDS };

  const cleanLabel = String(labelParam || '').trim().slice(0, 80);
  const nearest = WEATHER_DISTRICTS.find(
    (d) => Math.abs(d.lat - lat) < 0.08 && Math.abs(d.lon - lon) < 0.08
  );
  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    locationLabel: cleanLabel || nearest?.locationLabel || `GPS (${lat.toFixed(2)}, ${lon.toFixed(2)})`
  };
}

/**
 * Deterministic Spray-Window Verdict from current + next 4h conditions.
 *  - RED (`CYCLONE WARNING`): windGustsKmh >= 35 OR rainMm >= 20 OR maxRainProb >= 70
 *  - RED (`DO NOT SPRAY`): maxRainProb >= 40% OR windKmh >= 15
 *  - AMBER (`CAUTION`): localHour in [10..16] (bee protection) OR tempC >= 35
 *  - GREEN (`SPRAY NOW`): low wind, low rain risk, safe temperature window
 */
export function computeSprayVerdict({
  tempC = 28,
  windKmh = 6,
  windGustsKmh = 0,
  rainMm = 0,
  humidity = 60,
  rainProbNext4h = 0,
  localHour = 8,
  locationLabel = DEFAULT_WEATHER_COORDS.locationLabel,
  lang = 'bn',
  updatedAt = new Date().toISOString()
} = {}) {
  const temp = Number.isFinite(Number(tempC)) ? Math.round(Number(tempC) * 10) / 10 : null;
  const wind = Number.isFinite(Number(windKmh)) ? Math.round(Number(windKmh) * 10) / 10 : 0;
  const gusts = Number.isFinite(Number(windGustsKmh)) ? Math.round(Number(windGustsKmh) * 10) / 10 : 0;
  const rainAmt = Number.isFinite(Number(rainMm)) ? Math.round(Number(rainMm) * 10) / 10 : 0;
  const hum = Number.isFinite(Number(humidity)) ? Math.round(Number(humidity)) : null;
  const rainProb = Number.isFinite(Number(rainProbNext4h)) ? Math.round(Number(rainProbNext4h)) : 0;
  const hour = Number.isFinite(Number(localHour)) ? Number(localHour) : 8;
  const isDaytimeBeeHours = hour >= 10 && hour <= 16;

  let verdict = 'SPRAY NOW';
  let verdictLevel = 'green';
  let reason = 'Low wind, low rain risk, and safe temperature window for spraying.';
  let reasonBn = 'বাতাস শান্ত, বৃষ্টির ঝুঁকি কম — এখন স্প্রে করা নিরাপদ।';
  let beeWarning = false;
  let cycloneRisk = false;
  let nextStepKind = 'weather_clear';

  if (gusts >= 35 || rainAmt >= 20 || rainProb >= 70) {
    verdict = 'CYCLONE WARNING';
    verdictLevel = 'red';
    cycloneRisk = true;
    reasonBn = CYCLONE_WARNING_BN;
    reason = 'Cyclone or heavy storm warning — do not spray. Clear field drainage channels before this evening.';
    nextStepKind = 'cyclone';
  } else if (rainProb >= 40) {
    verdict = 'DO NOT SPRAY';
    verdictLevel = 'red';
    reason = 'Rain expected in next 4 hours — spray will wash off';
    reasonBn = 'আগামী ৪ ঘণ্টায় বৃষ্টির সম্ভাবনা — ওষুধ ধুয়ে যাবে, এখন স্প্রে করবেন না।';
    nextStepKind = 'weather_stop';
  } else if (wind >= 15) {
    verdict = 'DO NOT SPRAY';
    verdictLevel = 'red';
    reason = 'High wind — chemical drift risk';
    reasonBn = 'জোরে বাতাস বইছে — ওষুধ উড়ে যাওয়ার ঝুঁকি, এখন স্প্রে করবেন না।';
    nextStepKind = 'weather_stop';
  } else if (isDaytimeBeeHours) {
    verdict = 'CAUTION';
    verdictLevel = 'amber';
    beeWarning = true;
    reason = 'Daytime hours — avoid spraying flowering crops to protect honeybees; spray early morning or evening';
    reasonBn = 'দিনের বেলা — মৌমাছি বাঁচাতে ফুল ফোটা ফসলে এখন স্প্রে করবেন না; সকাল বা সন্ধ্যায় করুন।';
    nextStepKind = 'weather_amber';
  } else if (temp !== null && temp >= 35) {
    verdict = 'CAUTION';
    verdictLevel = 'amber';
    reason = 'High temperature — spray early morning or evening to prevent rapid evaporation and leaf scorch';
    reasonBn = 'কড়া রোদ ও গরম — পাতা পোড়া এড়াতে সকাল ৮টার আগে বা সন্ধ্যা ৬টার পরে স্প্রে করুন।';
    nextStepKind = 'weather_amber';
  }

  return {
    ok: true,
    locationLabel,
    verdict,
    verdictLevel,
    cycloneRisk,
    reason,
    reasonBn,
    beeWarning,
    nextStep: buildTimedNextStep({ kind: nextStepKind, lang, cycloneRisk }),
    current: {
      tempC: temp,
      windKmh: wind,
      windGustsKmh: gusts,
      rainMm: rainAmt,
      humidity: hum,
      rainProbNext4h: rainProb
    },
    updatedAt
  };
}

function parseLocalHourFromIso(isoLocal) {
  const m = /T(\d{2}):/.exec(String(isoLocal || ''));
  return m ? Number(m[1]) : new Date().getHours();
}

export async function fetchOpenMeteoWeather({
  lat,
  lon,
  locationLabel = '',
  lang = 'bn',
  fetchImpl = fetch,
  timeoutMs = 5000
} = {}) {
  const coords = resolveWeatherCoords(lat, lon, locationLabel);
  const query = new URLSearchParams({
    latitude: String(coords.lat),
    longitude: String(coords.lon),
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation',
    hourly: 'precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,temperature_2m',
    forecast_days: '1',
    timezone: 'auto'
  });

  const url = `https://api.open-meteo.com/v1/forecast?${query.toString()}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`open_meteo_http_${res.status}`);
  }
  const data = await res.json();

  const cur = data?.current || {};
  const hourlyTimes = Array.isArray(data?.hourly?.time) ? data.hourly.time : [];
  const hourlyRainProb = Array.isArray(data?.hourly?.precipitation_probability) ? data.hourly.precipitation_probability : [];
  const hourlyRainMm = Array.isArray(data?.hourly?.precipitation) ? data.hourly.precipitation : [];
  const hourlyWind = Array.isArray(data?.hourly?.wind_speed_10m) ? data.hourly.wind_speed_10m : [];
  const hourlyGusts = Array.isArray(data?.hourly?.wind_gusts_10m) ? data.hourly.wind_gusts_10m : [];

  const curTime = String(cur.time || '');
  const curHourPrefix = curTime.slice(0, 13);
  let startIdx = hourlyTimes.findIndex((t) => String(t).slice(0, 13) === curHourPrefix);
  if (startIdx < 0) startIdx = 0;

  const next4 = [0, 1, 2, 3].map((offset) => startIdx + offset).filter((i) => i < hourlyTimes.length);
  const maxRainProb = next4.reduce((max, i) => Math.max(max, Number(hourlyRainProb[i] || 0)), 0);
  const maxRainMm4h = next4.reduce(
    (sum, i) => sum + Number(hourlyRainMm[i] || 0),
    0
  );
  const peakRainMm = Math.max(Number(cur.precipitation || 0), maxRainMm4h);
  const maxWind4h = next4.reduce(
    (max, i) => Math.max(max, Number(hourlyWind[i] || 0)),
    Number(cur.wind_speed_10m || 0)
  );
  const maxGusts4h = next4.reduce(
    (max, i) => Math.max(max, Number(hourlyGusts[i] || 0)),
    Number(cur.wind_gusts_10m || 0)
  );
  const localHour = parseLocalHourFromIso(curTime);

  return computeSprayVerdict({
    tempC: cur.temperature_2m,
    windKmh: maxWind4h,
    windGustsKmh: maxGusts4h,
    rainMm: peakRainMm,
    humidity: cur.relative_humidity_2m,
    rainProbNext4h: maxRainProb,
    localHour,
    locationLabel: coords.locationLabel,
    lang,
    updatedAt: new Date().toISOString()
  });
}
