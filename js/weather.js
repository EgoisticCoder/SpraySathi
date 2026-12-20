/**
 * Spray Sathi — Bulletproof Frontend Weather Service (`js/weather.js`).
 *
 * Fallback Chain:
 *  1. Saved district in localStorage (`spray_sathi_selected_district`) -> fetch immediately.
 *  2. Else browser GPS with strict 4000ms timeout (`maximumAge: 600000`).
 *  3. Else Hooghly (WB) default coordinates immediately (zero stuck spinner, zero red error screen).
 *  4. Offline Cache (`spray_sathi_last_weather`) -> shows last real forecast clearly tagged Offline.
 */
import { WEATHER_DISTRICTS, DEFAULT_WEATHER_COORDS } from '../lib/weather-service.js';

export const WEATHER_CACHE_KEY = 'spray_sathi_last_weather';
export const WEATHER_DISTRICT_KEY = 'spray_sathi_selected_district';

export { WEATHER_DISTRICTS, DEFAULT_WEATHER_COORDS };

export function readCachedWeather() {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.ok && parsed.current) return parsed;
  } catch { /* ignore */ }
  return null;
}

export function writeCachedWeather(payload) {
  try {
    if (payload && payload.ok && payload.current) {
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(payload));
    }
  } catch { /* ignore */ }
}

export function readSelectedDistrict() {
  try {
    const id = localStorage.getItem(WEATHER_DISTRICT_KEY);
    if (!id) return null;
    if (id === 'gps') return { id: 'gps' };
    return WEATHER_DISTRICTS.find((d) => d.id === id) || null;
  } catch {
    return null;
  }
}

export function saveSelectedDistrict(districtId) {
  try {
    if (!districtId) localStorage.removeItem(WEATHER_DISTRICT_KEY);
    else localStorage.setItem(WEATHER_DISTRICT_KEY, String(districtId));
  } catch { /* ignore */ }
}

export function formatOfflineWeatherTime(iso) {
  try {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function toAdvisoryFromServerWeather(payload, offlineTag = '', lang = 'bn') {
  if (!payload || !payload.ok) return null;
  const isCyclone = Boolean(payload.cycloneRisk || payload.verdict === 'CYCLONE WARNING');
  const light = payload.verdictLevel === 'red' || isCyclone ? 'RED' : payload.verdictLevel === 'amber' ? 'AMBER' : 'GREEN';
  const cur = payload.current || {};
  const isWind = /wind|drift/i.test(String(payload.reason || ''));
  const isRain = /rain|wash/i.test(String(payload.reason || ''));
  const reasonCode = isCyclone
    ? 'cyclone_storm_warning'
    : light === 'RED'
      ? (isWind ? 'wind_drift_hazard' : isRain ? 'rain_wash_off' : 'weather_block')
      : payload.beeWarning
        ? 'bee_pollinator_protection'
        : light === 'AMBER'
          ? 'heat_evaporation'
          : 'clear_window';
  const binaryDecision = light === 'RED' ? 'DO_NOT_SPRAY' : light === 'AMBER' ? 'CAUTION' : 'SPRAY_NOW';
  const detailText = lang === 'bn' && payload.reasonBn ? payload.reasonBn : (payload.reason || payload.reasonBn || '');
  return {
    light,
    status: payload.verdict || binaryDecision,
    headline: `${payload.verdict || binaryDecision}${offlineTag ? ` · ${offlineTag}` : ''}`,
    detail: detailText,
    spokenAdvisory: isCyclone && payload.reasonBn ? payload.reasonBn : `${payload.verdict || binaryDecision}. ${detailText}`,
    reasonCode,
    cycloneRisk: isCyclone,
    binaryDecision,
    beeToxic: Boolean(payload.beeWarning),
    rainProb: Number(cur.rainProbNext4h || 0),
    rainMm: Number(cur.rainMm || 0),
    wind: Number(cur.windKmh || 0),
    gusts: Number(cur.windGustsKmh || 0),
    tempC: cur.tempC ?? null,
    humidity: cur.humidity ?? null,
    nextStep: payload.nextStep || null,
    updatedAt: payload.updatedAt || null
  };
}

export function getGpsCoords(timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    let settled = false;
    const guard = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs + 250);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        resolve({ lat: coords.latitude, lon: coords.longitude, locationLabel: 'My GPS Location' });
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        resolve(null);
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600000 }
    );
  });
}

export async function fetchServerWeather({ lat, lon, locationLabel = '' } = {}) {
  const cached = readCachedWeather();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (cached) {
      const t = formatOfflineWeatherTime(cached.updatedAt);
      return { ...cached, offline: true, offlineTag: t ? `Last updated ${t} (Offline)` : 'Offline' };
    }
    return { ok: false, offline: true };
  }

  const params = new URLSearchParams();
  if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
    params.set('lat', String(lat));
    params.set('lon', String(lon));
  }
  if (locationLabel) params.set('label', locationLabel);

  try {
    const res = await fetch(`./api/weather?${params.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5500)
    });
    if (!res.ok) throw new Error(`weather_http_${res.status}`);
    const json = await res.json();
    if (!json?.ok) throw new Error('weather_bad_payload');
    writeCachedWeather(json);
    return { ...json, offline: false, offlineTag: '' };
  } catch {
    if (cached) {
      const t = formatOfflineWeatherTime(cached.updatedAt);
      return { ...cached, offline: true, offlineTag: t ? `Last updated ${t} (Offline)` : 'Offline' };
    }
    return { ok: false, offline: true };
  }
}

/**
 * Resolves weather automatically with zero stuck spinners:
 * Saved district -> GPS (4s) -> Default Hooghly (WB) -> Offline cache.
 */
export async function loadSprayWeather({ forceGps = false, districtId = null } = {}) {
  if (districtId && districtId !== 'gps') {
    const found = WEATHER_DISTRICTS.find((d) => d.id === districtId);
    if (found) {
      saveSelectedDistrict(found.id);
      return fetchServerWeather({ lat: found.lat, lon: found.lon, locationLabel: found.locationLabel });
    }
  }

  if (forceGps) {
    saveSelectedDistrict('gps');
    const gps = await getGpsCoords(4000);
    if (gps) return fetchServerWeather(gps);
    return fetchServerWeather({
      lat: DEFAULT_WEATHER_COORDS.lat,
      lon: DEFAULT_WEATHER_COORDS.lon,
      locationLabel: `${DEFAULT_WEATHER_COORDS.locationLabel} (Default)`
    });
  }

  const saved = readSelectedDistrict();
  if (saved && saved.id !== 'gps') {
    return fetchServerWeather({ lat: saved.lat, lon: saved.lon, locationLabel: saved.locationLabel });
  }

  const gps = await getGpsCoords(4000);
  if (gps) return fetchServerWeather(gps);
  return fetchServerWeather({
    lat: DEFAULT_WEATHER_COORDS.lat,
    lon: DEFAULT_WEATHER_COORDS.lon,
    locationLabel: `${DEFAULT_WEATHER_COORDS.locationLabel} (Default)`
  });
}
