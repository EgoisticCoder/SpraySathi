/**
 * Spray Sathi — Offline-First Hybrid Storage (IndexedDB + localStorage).
 *
 * Reads synchronously from localStorage for instant zero-flicker boot,
 * and mirrors preferences + spray diary to IndexedDB so data survives
 * browser storage eviction during field use.
 */

const DB_NAME = 'spraysathi-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

export const KEYS = {
  LANG: 'spraysathi.lang.v1',
  WELCOME: 'spraysathi.welcome.v1',
  ONBOARDING: 'spraysathi.onboarding.v2',
  VOICE_PREFS: 'spraysathi.voice.v2',
  DIARY: 'spraysathi.diary.v2',
  REMINDERS: 'spraysathi.reminders.v1',
  NOTIFY_PROMPTED: 'spraysathi.notify.prompted.v1',
  FARMER_ID: 'spraysathi.farmer.id.v1',
  MEMORY_CONSENT: 'spraysathi.memory.consent.v1',
  PLOT_PROFILE: 'spraysathi.plot.v1'
};

function generateAnonId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch { /* fallback below */ }
  return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateFarmerId() {
  const existing = readLocal(KEYS.FARMER_ID, null);
  if (typeof existing === 'string' && existing.trim().length >= 4) return existing.trim();
  const id = generateAnonId();
  writeLocal(KEYS.FARMER_ID, id);
  return id;
}

export function rotateFarmerId(customPrefix = 'demo') {
  const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
  const next = `${customPrefix}-${suffix}`;
  writeLocal(KEYS.FARMER_ID, next);
  return next;
}

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function readLocal(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  } catch {
    return fallback;
  }
}

export function writeLocal(key, value) {
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    localStorage.setItem(key, serialized);
  } catch {
    /* Private browsing or full quota must not crash the field UI. */
  }
}

export async function idbGet(key) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet(key, value) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function savePref(key, value) {
  writeLocal(key, value);
  idbSet(key, value).catch(() => {});
}

export function defaultOnboarding() {
  return {
    completed: false,
    language: 'bn',
    farmerGender: 'female',
    primaryCrops: ['Paddy', 'Potato'],
    defaultTankLiters: 15
  };
}

export function loadOnboardingSync() {
  const stored = readLocal(KEYS.ONBOARDING, null);
  const legacyWelcome = readLocal(KEYS.WELCOME, null);
  const legacyLang = readLocal(KEYS.LANG, null);
  if (stored && typeof stored === 'object') {
    return {
      completed: Boolean(stored.completed),
      language: stored.language || (typeof legacyLang === 'string' ? legacyLang : 'bn'),
      farmerGender: stored.farmerGender === 'male' ? 'male' : 'female',
      primaryCrops: Array.isArray(stored.primaryCrops) && stored.primaryCrops.length ? stored.primaryCrops : ['Paddy', 'Potato'],
      defaultTankLiters: Number(stored.defaultTankLiters) || 15
    };
  }
  if (legacyWelcome) {
    return {
      completed: true,
      language: typeof legacyLang === 'string' ? legacyLang : 'bn',
      farmerGender: 'female',
      primaryCrops: ['Paddy', 'Potato'],
      defaultTankLiters: 15
    };
  }
  return defaultOnboarding();
}

export function saveOnboarding(profile) {
  const clean = {
    completed: Boolean(profile.completed),
    language: String(profile.language || 'bn'),
    farmerGender: profile.farmerGender === 'male' ? 'male' : 'female',
    primaryCrops: Array.isArray(profile.primaryCrops) && profile.primaryCrops.length ? profile.primaryCrops.slice(0, 11) : ['Paddy', 'Potato'],
    defaultTankLiters: Math.min(200, Math.max(1, Number(profile.defaultTankLiters) || 15))
  };
  savePref(KEYS.ONBOARDING, clean);
  savePref(KEYS.LANG, clean.language);
  if (clean.completed) savePref(KEYS.WELCOME, '1');
  return clean;
}

export function loadVoicePrefsSync() {
  const stored = readLocal(KEYS.VOICE_PREFS, null);
  if (stored && typeof stored === 'object') {
    return {
      gender: stored.gender === 'male' ? 'male' : 'female',
      slow: Boolean(stored.slow)
    };
  }
  return { gender: loadOnboardingSync().farmerGender || 'female', slow: false };
}

export function saveVoicePrefs(prefs) {
  const clean = {
    gender: prefs?.gender === 'male' ? 'male' : 'female',
    slow: Boolean(prefs?.slow)
  };
  savePref(KEYS.VOICE_PREFS, clean);
  return clean;
}

export function loadDiarySync() {
  const raw = readLocal(KEYS.DIARY, []);
  return Array.isArray(raw) ? raw.slice(0, 40) : [];
}

export function saveDiary(entries) {
  const clean = (Array.isArray(entries) ? entries : []).slice(0, 40);
  savePref(KEYS.DIARY, clean);
  return clean;
}

export function loadRemindersSync() {
  const raw = readLocal(KEYS.REMINDERS, []);
  return Array.isArray(raw) ? raw.slice(0, 80) : [];
}

export function saveReminders(reminders) {
  const clean = (Array.isArray(reminders) ? reminders : []).slice(0, 80);
  savePref(KEYS.REMINDERS, clean);
  return clean;
}

export function defaultPlotProfile() {
  return {
    plotName: 'জমি ১',
    plotSize: '১ বিঘা',
    crop: 'Paddy',
    sownDaysAgo: 40,
    cycloneHistory: '',
    updatedAt: null
  };
}

export function loadMemoryConsentSync() {
  return readLocal(KEYS.MEMORY_CONSENT, false) === true;
}

export function saveMemoryConsent(enabled) {
  const next = Boolean(enabled);
  savePref(KEYS.MEMORY_CONSENT, next);
  return next;
}

export function loadPlotProfileSync() {
  const raw = readLocal(KEYS.PLOT_PROFILE, null);
  if (raw && typeof raw === 'object') {
    return {
      plotName: String(raw.plotName || 'জমি ১').slice(0, 60),
      plotSize: String(raw.plotSize || '১ বিঘা').slice(0, 40),
      crop: String(raw.crop || 'Paddy').slice(0, 40),
      sownDaysAgo: Number.isFinite(Number(raw.sownDaysAgo)) && Number(raw.sownDaysAgo) >= 0 ? Math.round(Number(raw.sownDaysAgo)) : 40,
      cycloneHistory: String(raw.cycloneHistory || '').slice(0, 140),
      updatedAt: raw.updatedAt || null
    };
  }
  return defaultPlotProfile();
}

export function savePlotProfile(profile) {
  const base = defaultPlotProfile();
  const clean = {
    plotName: String(profile?.plotName ?? base.plotName).trim().slice(0, 60) || base.plotName,
    plotSize: String(profile?.plotSize ?? base.plotSize).trim().slice(0, 40) || base.plotSize,
    crop: String(profile?.crop ?? base.crop).trim().slice(0, 40) || base.crop,
    sownDaysAgo: Number.isFinite(Number(profile?.sownDaysAgo)) && Number(profile.sownDaysAgo) >= 0 ? Math.round(Number(profile.sownDaysAgo)) : base.sownDaysAgo,
    cycloneHistory: String(profile?.cycloneHistory ?? '').trim().slice(0, 140),
    updatedAt: new Date().toISOString()
  };
  savePref(KEYS.PLOT_PROFILE, clean);
  return clean;
}

export function clearLocalFarmMemory() {
  saveDiary([]);
  saveReminders([]);
  savePref(KEYS.PLOT_PROFILE, defaultPlotProfile());
}

/**
 * Hydrate from IndexedDB if localStorage was cleared while IndexedDB survived.
 */
export async function hydrateStorage() {
  const [idbOnboard, idbVoice, idbDiary, idbReminders, idbConsent, idbPlot] = await Promise.all([
    idbGet(KEYS.ONBOARDING),
    idbGet(KEYS.VOICE_PREFS),
    idbGet(KEYS.DIARY),
    idbGet(KEYS.REMINDERS),
    idbGet(KEYS.MEMORY_CONSENT),
    idbGet(KEYS.PLOT_PROFILE)
  ]);

  if (idbOnboard && !readLocal(KEYS.ONBOARDING, null)) {
    writeLocal(KEYS.ONBOARDING, idbOnboard);
    if (idbOnboard.language) writeLocal(KEYS.LANG, idbOnboard.language);
    if (idbOnboard.completed) writeLocal(KEYS.WELCOME, '1');
  }
  if (idbVoice && !readLocal(KEYS.VOICE_PREFS, null)) {
    writeLocal(KEYS.VOICE_PREFS, idbVoice);
  }
  if (Array.isArray(idbDiary) && idbDiary.length && !loadDiarySync().length) {
    writeLocal(KEYS.DIARY, idbDiary);
  }
  if (Array.isArray(idbReminders) && idbReminders.length && !loadRemindersSync().length) {
    writeLocal(KEYS.REMINDERS, idbReminders);
  }
  if (typeof idbConsent === 'boolean' && readLocal(KEYS.MEMORY_CONSENT, null) === null) {
    writeLocal(KEYS.MEMORY_CONSENT, idbConsent);
  }
  if (idbPlot && !readLocal(KEYS.PLOT_PROFILE, null)) {
    writeLocal(KEYS.PLOT_PROFILE, idbPlot);
  }

  return {
    onboarding: loadOnboardingSync(),
    voicePrefs: loadVoicePrefsSync(),
    diary: loadDiarySync(),
    reminders: loadRemindersSync(),
    memoryConsent: loadMemoryConsentSync(),
    plotProfile: loadPlotProfileSync()
  };
}
