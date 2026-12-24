/**
 * Spray Sathi — Server-Side Open-Meteo Weather & Deterministic Spray-Window Verdict.
 *
 * Pure deterministic verdict logic (zero LLM math, zero API key required).
 * Upgraded in v3 with:
 *  - 7-day hourly/daily forecast (Morning / Evening Spray Window Matrix)
 *  - 24-hour Suitability Strip + wind direction + dew point / Delta-T evaporation note
 *  - Next suitable 2-hour window search across the next 48 hours
 *  - Transparent gridded-forecast disclaimer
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

export const WEATHER_GRID_NOTICE =
  'Gridded forecast (~10 m wind height, ~5–11 km grid) — actual field conditions override.';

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
 * Stull approximation for Delta-T (dry-bulb minus wet-bulb temperature, °C).
 * Ideal spraying range: 2°C – 8°C. > 10°C risks rapid droplet evaporation.
 */
export function computeDeltaT(tempC, humidity) {
  const T = Number(tempC);
  const RH = Number(humidity);
  if (!Number.isFinite(T) || !Number.isFinite(RH)) return null;
  const rhClamped = Math.max(5, Math.min(100, RH));
  const Tw =
    T * Math.atan(0.151977 * Math.sqrt(rhClamped + 8.313659)) +
    Math.atan(T + rhClamped) -
    Math.atan(rhClamped - 1.676331) +
    0.00391838 * Math.pow(rhClamped, 1.5) * Math.atan(0.023101 * rhClamped) -
    4.686035;
  return Math.round((T - Tw) * 10) / 10;
}

export function windCompassLabel(deg) {
  if (!Number.isFinite(Number(deg))) return '—';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((Number(deg) % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

export function classifyHourlySpraySlot({
  rainProb = 0,
  rainMm = 0,
  windKmh = 0,
  windGustsKmh = 0,
  tempC = 26,
  humidity = 65,
  hour = 7,
  formulation = 'SC'
} = {}) {
  const isEc = /\b(?:EC|OIL|OD)\b/i.test(String(formulation || ''));
  const maxSafeTemp = isEc ? 32 : 35;

  if (windGustsKmh >= 35 || rainMm >= 20 || rainProb >= 70) {
    return { status: 'STOP', reason: 'Storm or heavy rain expected — stay off field' };
  }
  if (rainProb >= 40 || rainMm >= 2) {
    return { status: 'STOP', reason: 'Rain expected — risk of wash-off' };
  }
  if (windKmh >= 18) {
    return { status: 'STOP', reason: 'Wind too strong — toxic spray drift hazard' };
  }
  if (tempC >= maxSafeTemp + 2) {
    return { status: 'STOP', reason: `Extreme heat (${Math.round(tempC)}°C) — leaf scorch risk` };
  }
  if (windKmh > 12) {
    return { status: 'WAIT', reason: 'Breezy — spray may drift' };
  }
  if (windKmh < 3 && tempC > 24 && hour >= 18) {
    return { status: 'WAIT', reason: 'Calm air inversion risk — droplets may hang in air' };
  }
  if (rainProb >= 20) {
    return { status: 'WAIT', reason: 'Passing clouds — moderate rain risk' };
  }
  if (tempC >= maxSafeTemp) {
    return { status: 'WAIT', reason: `Warm (${Math.round(tempC)}°C) — wait for cooler hours` };
  }
  if (hour >= 10 && hour <= 16) {
    return { status: 'WAIT', reason: 'Peak daytime — protect honeybees and reduce evaporation' };
  }
  const dt = computeDeltaT(tempC, humidity);
  if (dt != null && dt > 10) {
    return { status: 'WAIT', reason: `Dry air (ΔT ${dt}°C) — droplets evaporate too fast` };
  }
  return { status: 'SAFE', reason: 'Calm wind, dry window, and safe temperature' };
}

function formatHourShort(isoLocal) {
  const m = /T(\d{2}):(\d{2})/.exec(String(isoLocal || ''));
  if (!m) return '—';
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:00 ${suffix}`;
}

function formatDayLabel(isoDate, idx) {
  if (idx === 0) return 'Today';
  if (idx === 1) return 'Tomorrow';
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function findNextSuitableWindow(hourlySlots = [], startIdx = 0) {
  const limit = Math.min(hourlySlots.length - 1, startIdx + 48);
  for (let i = startIdx; i < limit; i += 1) {
    const a = hourlySlots[i];
    const b = hourlySlots[i + 1];
    if (!a || !b) continue;
    if (a.status === 'SAFE' && b.status === 'SAFE') {
      const aDay = String(a.time || '').slice(0, 10);
      const startDay = String(hourlySlots[startIdx]?.time || '').slice(0, 10);
      let dayPrefix = 'Today';
      if (aDay && startDay && aDay !== startDay) {
        const dA = new Date(`${aDay}T00:00:00Z`).getTime();
        const dS = new Date(`${startDay}T00:00:00Z`).getTime();
        const diffDays = Math.round((dA - dS) / 86400000);
        dayPrefix = diffDays === 1 ? 'Tomorrow' : formatDayLabel(aDay, diffDays);
      }
      const endHourIso = hourlySlots[i + 2]?.time || b.time;
      return {
        label: `${dayPrefix} ${formatHourShort(a.time)} – ${formatHourShort(endHourIso)}`,
        startTime: a.time,
        endTime: endHourIso,
        windKmh: Math.round(Math.max(a.windKmh, b.windKmh)),
        rainProb: Math.round(Math.max(a.rainProb, b.rainProb)),
        tempC: Math.round((a.tempC + b.tempC) / 2)
      };
    }
  }
  return null;
}

export function buildSevenDayMatrix(hourlySlots = []) {
  const byDay = new Map();
  for (const slot of hourlySlots) {
    const day = String(slot.time || '').slice(0, 10);
    if (!day) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(slot);
  }
  const rank = { SAFE: 0, WAIT: 1, STOP: 2 };
  const summarize = (slots) => {
    if (!slots.length) return { status: 'WAIT', reason: 'No forecast data', windKmh: 0, rainProb: 0, tempC: null };
    const worst = slots.reduce((acc, s) => (rank[s.status] > rank[acc.status] ? s : acc), slots[0]);
    const avgTemp = slots.reduce((sum, s) => sum + (Number(s.tempC) || 0), 0) / slots.length;
    return {
      status: worst.status,
      reason: worst.reason,
      windKmh: Math.round(Math.max(...slots.map((s) => Number(s.windKmh) || 0))),
      rainProb: Math.round(Math.max(...slots.map((s) => Number(s.rainProb) || 0))),
      tempC: Math.round(avgTemp)
    };
  };

  return [...byDay.entries()].slice(0, 7).map(([date, slots], idx) => {
    const morningSlots = slots.filter((s) => s.hour >= 5 && s.hour <= 9);
    const eveningSlots = slots.filter((s) => s.hour >= 16 && s.hour <= 20);
    const temps = slots.map((s) => Number(s.tempC)).filter(Number.isFinite);
    return {
      date,
      label: formatDayLabel(date, idx),
      morning: summarize(morningSlots),
      evening: summarize(eveningSlots),
      minTempC: temps.length ? Math.round(Math.min(...temps)) : null,
      maxTempC: temps.length ? Math.round(Math.max(...temps)) : null,
      maxRainProb: Math.round(Math.max(...slots.map((s) => Number(s.rainProb) || 0))),
      maxWindKmh: Math.round(Math.max(...slots.map((s) => Number(s.windKmh) || 0)))
    };
  });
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
  windDirDeg = null,
  rainMm = 0,
  humidity = 60,
  dewPointC = null,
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
  const dew = Number.isFinite(Number(dewPointC)) ? Math.round(Number(dewPointC) * 10) / 10 : null;
  const deltaT = temp !== null && hum !== null ? computeDeltaT(temp, hum) : null;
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
    reasonBn = 'জোরে বাতাস বইছে — ওষুধ উড়ে যাওয়ার ঝুঁকি, এখন স্প্রে করবেন না।';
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
    gridNotice: WEATHER_GRID_NOTICE,
    current: {
      tempC: temp,
      windKmh: wind,
      windGustsKmh: gusts,
      windDirDeg: Number.isFinite(Number(windDirDeg)) ? Math.round(Number(windDirDeg)) : null,
      windCompass: windCompassLabel(windDirDeg),
      rainMm: rainAmt,
      humidity: hum,
      dewPointC: dew,
      deltaT,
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
  timeoutMs = 5500
} = {}) {
  const coords = resolveWeatherCoords(lat, lon, locationLabel);
  const query = new URLSearchParams({
    latitude: String(coords.lat),
    longitude: String(coords.lon),
    current: 'temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation',
    hourly: 'precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,relative_humidity_2m,dew_point_2m',
    forecast_days: '7',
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
  const hourlyWindDir = Array.isArray(data?.hourly?.wind_direction_10m) ? data.hourly.wind_direction_10m : [];
  const hourlyTemp = Array.isArray(data?.hourly?.temperature_2m) ? data.hourly.temperature_2m : [];
  const hourlyHum = Array.isArray(data?.hourly?.relative_humidity_2m) ? data.hourly.relative_humidity_2m : [];
  const hourlyDew = Array.isArray(data?.hourly?.dew_point_2m) ? data.hourly.dew_point_2m : [];

  const curTime = String(cur.time || '');
  const curHourPrefix = curTime.slice(0, 13);
  let startIdx = hourlyTimes.findIndex((t) => String(t).slice(0, 13) === curHourPrefix);
  if (startIdx < 0) startIdx = 0;

  const hourlySlots = hourlyTimes.map((time, i) => {
    const hour = parseLocalHourFromIso(time);
    const rainProb = Number(hourlyRainProb[i] || 0);
    const rainMm = Number(hourlyRainMm[i] || 0);
    const windKmh = Number(hourlyWind[i] || 0);
    const windGustsKmh = Number(hourlyGusts[i] || 0);
    const windDirDeg = hourlyWindDir[i] != null ? Number(hourlyWindDir[i]) : null;
    const tempC = hourlyTemp[i] != null ? Number(hourlyTemp[i]) : Number(cur.temperature_2m || 28);
    const humidity = hourlyHum[i] != null ? Number(hourlyHum[i]) : Number(cur.relative_humidity_2m || 65);
    const dewPointC = hourlyDew[i] != null ? Number(hourlyDew[i]) : null;
    const classified = classifyHourlySpraySlot({
      rainProb,
      rainMm,
      windKmh,
      windGustsKmh,
      tempC,
      humidity,
      hour
    });
    return {
      time,
      hour,
      hourLabel: formatHourShort(time),
      rainProb: Math.round(rainProb),
      rainMm: Math.round(rainMm * 10) / 10,
      windKmh: Math.round(windKmh * 10) / 10,
      windGustsKmh: Math.round(windGustsKmh * 10) / 10,
      windDirDeg: windDirDeg != null ? Math.round(windDirDeg) : null,
      windCompass: windCompassLabel(windDirDeg),
      tempC: Math.round(tempC * 10) / 10,
      humidity: Math.round(humidity),
      dewPointC: dewPointC != null ? Math.round(dewPointC * 10) / 10 : null,
      deltaT: computeDeltaT(tempC, humidity),
      status: classified.status,
      reason: classified.reason
    };
  });

  const next4 = [0, 1, 2, 3].map((offset) => startIdx + offset).filter((i) => i < hourlyTimes.length);
  const maxRainProb = next4.reduce((max, i) => Math.max(max, Number(hourlyRainProb[i] || 0)), 0);
  const maxRainMm4h = next4.reduce((sum, i) => sum + Number(hourlyRainMm[i] || 0), 0);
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

  const base = computeSprayVerdict({
    tempC: cur.temperature_2m,
    windKmh: maxWind4h,
    windGustsKmh: maxGusts4h,
    windDirDeg: cur.wind_direction_10m,
    rainMm: peakRainMm,
    humidity: cur.relative_humidity_2m,
    dewPointC: cur.dew_point_2m,
    rainProbNext4h: maxRainProb,
    localHour,
    locationLabel: coords.locationLabel,
    lang,
    updatedAt: new Date().toISOString()
  });

  return {
    ...base,
    hourly24h: hourlySlots.slice(startIdx, startIdx + 24),
    nextSuitableWindow: findNextSuitableWindow(hourlySlots, startIdx),
    dailyMatrix: buildSevenDayMatrix(hourlySlots)
  };
}
