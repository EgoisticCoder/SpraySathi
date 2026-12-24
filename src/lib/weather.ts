import { DEFAULT_WEATHER_COORDS, WEATHER_DISTRICTS } from '@lib/weather-service.js';
import type { WeatherPayload } from '../types/spray';
import { loadWeatherCache, readDistrictId, saveDistrictId, saveWeatherCache } from './storage';

export { DEFAULT_WEATHER_COORDS, WEATHER_DISTRICTS };

export function computeCacheAgeHours(updatedAt: string | undefined): number {
  if (!updatedAt) return 0;
  const ms = new Date(updatedAt).getTime();
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.round(((Date.now() - ms) / 3600000) * 10) / 10);
}

export function formatCacheAgeBadge(hours: number): string {
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `Cached ${mins}m ago`;
  }
  if (hours < 48) return `Cached ${hours.toFixed(1)} hrs ago`;
  return `Cached ${Math.round(hours / 24)}d ago (stale — reconnect)`;
}

function getGpsCoords(timeoutMs = 4000): Promise<{ lat: number; lon: number; label: string } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs + 250);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ lat: coords.latitude, lon: coords.longitude, label: 'My GPS Location' });
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600000 }
    );
  });
}

export async function fetchWeatherForecast({
  districtId,
  forceGps = false,
  lang = 'en'
}: {
  districtId?: string | null;
  forceGps?: boolean;
  lang?: string;
} = {}): Promise<WeatherPayload | null> {
  let coords = { ...DEFAULT_WEATHER_COORDS };

  if (districtId && districtId !== 'gps') {
    const found = WEATHER_DISTRICTS.find((d: { id: string }) => d.id === districtId);
    if (found) {
      saveDistrictId(found.id);
      coords = found;
    }
  } else if (forceGps) {
    saveDistrictId('gps');
    const gps = await getGpsCoords(4000);
    if (gps) coords = { lat: gps.lat, lon: gps.lon, locationLabel: gps.label };
  } else {
    const saved = readDistrictId();
    if (saved && saved !== 'gps') {
      const found = WEATHER_DISTRICTS.find((d: { id: string }) => d.id === saved);
      if (found) coords = found;
    }
  }

  const cached = await loadWeatherCache();
  const qs = new URLSearchParams({
    lat: String(coords.lat),
    lon: String(coords.lon),
    label: coords.locationLabel,
    lang
  });

  try {
    const res = await fetch(`/api/weather?${qs.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10500)
    });
    if (!res.ok) throw new Error(`weather_${res.status}`);
    const payload = (await res.json()) as WeatherPayload;
    if (!payload?.ok) throw new Error('invalid_weather');
    await saveWeatherCache(payload);
    return { ...payload, offline: false, cacheAgeHours: 0 };
  } catch {
    if (cached) {
      return { ...cached, offline: true, cacheAgeHours: computeCacheAgeHours(cached.updatedAt) };
    }
    return null;
  }
}
