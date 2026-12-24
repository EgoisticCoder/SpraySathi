import type { LangCode, SprayDiaryEntry, ThemeMode, WeatherPayload } from '../types/spray';

const DB_NAME = 'spray_sathi_v3';
const DB_VERSION = 1;
const DIARY_STORE = 'diary';
const KV_STORE = 'kv';

const LS_DIARY = 'spray_sathi_v3_diary';
const LS_WEATHER = 'spray_sathi_last_weather';
const LS_LANG = 'spray_sathi_lang';
const LS_LANG_CHOSEN = 'spray_sathi_lang_chosen';
const LS_THEME = 'spray_sathi_theme';
const LS_DISTRICT = 'spray_sathi_selected_district';
const LS_GENDER = 'spray_sathi_avatar_gender';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DIARY_STORE)) {
          db.createObjectStore(DIARY_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(KV_STORE)) {
          db.createObjectStore(KV_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function readLang(): LangCode {
  try {
    const raw = localStorage.getItem(LS_LANG);
    if (raw === 'bn' || raw === 'hi' || raw === 'en') return raw;
  } catch {
    /* ignore */
  }
  return 'en';
}

export function saveLang(lang: LangCode): void {
  try {
    localStorage.setItem(LS_LANG, lang);
  } catch {
    /* ignore */
  }
}

export function readLangChosen(): boolean {
  try {
    return localStorage.getItem(LS_LANG_CHOSEN) === '1';
  } catch {
    return false;
  }
}

export function markLangChosen(): void {
  try {
    localStorage.setItem(LS_LANG_CHOSEN, '1');
  } catch {
    /* ignore */
  }
}

export function readTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(LS_THEME);
    if (raw === 'dark' || raw === 'light') return raw;
  } catch {
    /* ignore */
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(LS_THEME, theme);
  } catch {
    /* ignore */
  }
}

export function readDistrictId(): string | null {
  try {
    return localStorage.getItem(LS_DISTRICT);
  } catch {
    return null;
  }
}

export function saveDistrictId(id: string | null): void {
  try {
    if (!id) localStorage.removeItem(LS_DISTRICT);
    else localStorage.setItem(LS_DISTRICT, id);
  } catch {
    /* ignore */
  }
}

export function readAvatarGender(): 'female' | 'male' {
  try {
    const raw = localStorage.getItem(LS_GENDER);
    if (raw === 'male' || raw === 'female') return raw;
  } catch {
    /* ignore */
  }
  return 'female';
}

export function saveAvatarGender(gender: 'female' | 'male'): void {
  try {
    localStorage.setItem(LS_GENDER, gender);
  } catch {
    /* ignore */
  }
}

export async function loadDiaryEntries(): Promise<SprayDiaryEntry[]> {
  const db = await openDb();
  if (db) {
    try {
      const items = await new Promise<SprayDiaryEntry[]>((resolve, reject) => {
        const tx = db.transaction(DIARY_STORE, 'readonly');
        const req = tx.objectStore(DIARY_STORE).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
      if (items.length > 0) {
        return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
    } catch {
      /* fallback to localStorage */
    }
  }
  try {
    const raw = localStorage.getItem(LS_DIARY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) : [];
  } catch {
    return [];
  }
}

export async function saveDiaryEntry(entry: SprayDiaryEntry): Promise<SprayDiaryEntry[]> {
  const existing = await loadDiaryEntries();
  const next = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, 500);
  try {
    localStorage.setItem(LS_DIARY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DIARY_STORE, 'readwrite');
        tx.objectStore(DIARY_STORE).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      /* localStorage already updated */
    }
  }
  return next;
}

export async function deleteDiaryEntry(id: string): Promise<SprayDiaryEntry[]> {
  const existing = await loadDiaryEntries();
  const next = existing.filter((e) => e.id !== id);
  try {
    localStorage.setItem(LS_DIARY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DIARY_STORE, 'readwrite');
        tx.objectStore(DIARY_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      /* ignore */
    }
  }
  return next;
}

export async function saveWeatherCache(payload: WeatherPayload): Promise<void> {
  try {
    localStorage.setItem(LS_WEATHER, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(KV_STORE, 'readwrite');
        tx.objectStore(KV_STORE).put(payload, 'last_weather');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      /* ignore */
    }
  }
}

export async function loadWeatherCache(): Promise<WeatherPayload | null> {
  const db = await openDb();
  if (db) {
    try {
      const hit = await new Promise<WeatherPayload | undefined>((resolve, reject) => {
        const tx = db.transaction(KV_STORE, 'readonly');
        const req = tx.objectStore(KV_STORE).get('last_weather');
        req.onsuccess = () => resolve(req.result as WeatherPayload | undefined);
        req.onerror = () => reject(req.error);
      });
      if (hit?.ok && hit.current) return hit;
    } catch {
      /* fallback */
    }
  }
  try {
    const raw = localStorage.getItem(LS_WEATHER);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherPayload;
    return parsed?.ok && parsed.current ? parsed : null;
  } catch {
    return null;
  }
}

export function formatDiaryCsv(entries: SprayDiaryEntry[]): string {
  const headers = [
    'id',
    'date',
    'crop',
    'pest',
    'brand',
    'active_ingredient',
    'tank_liters',
    'tanks_sprayed',
    'dose_per_tank',
    'dose_unit',
    'phi_days',
    'safe_harvest_date',
    'batch_no',
    'expiry_date',
    'spend_inr',
    'note',
    'status'
  ];
  const escCsv = (val: unknown) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const rows = entries.map((e) =>
    [
      e.id,
      e.createdAt,
      e.crop,
      e.pest || '',
      e.productBrand,
      e.activeIngredient,
      e.tankLiters,
      e.tanksSprayed,
      e.doseTotal,
      e.doseUnit,
      e.phiDays ?? '',
      e.safeHarvestISO ?? '',
      e.batchNo ?? '',
      e.expiryDate ?? '',
      e.spendInr ?? '',
      e.note ?? '',
      e.status
    ]
      .map(escCsv)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
