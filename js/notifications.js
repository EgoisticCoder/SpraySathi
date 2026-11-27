/**
 * Gentle harvest reminders. Notifications are opt-in, never used for ads,
 * and every reminder is derived from the local spray diary.
 */

const PREF_KEY = 'spraysathi.notify.v1';
const SEEN_KEY = 'spraysathi.notify.seen.v1';
const ICON = './icons/spray-sathi-192.png';

function readJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value == null ? fallback : value;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private mode or a full quota must not break the spray flow. */
  }
}

export function supported() {
  if (typeof window === 'undefined') return false;
  const secure = window.isSecureContext === true || window.location?.protocol === 'https:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location?.hostname);
  return secure && 'Notification' in window;
}

export function permission() {
  if (typeof window !== 'undefined' && !supported()) {
    const secure = window.isSecureContext === true || window.location?.protocol === 'https:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(window.location?.hostname);
    if (!secure) return 'insecure';
  }
  return supported() ? Notification.permission : 'unsupported';
}

export function isEnabled() {
  if (permission() !== 'granted') return false;
  const stored = readJson(PREF_KEY, null);
  return stored === null ? true : stored === true;
}

export function setEnabled(value) {
  writeJson(PREF_KEY, Boolean(value));
}

export async function enable() {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'granted') {
    setEnabled(true);
    return 'granted';
  }
  if (Notification.permission === 'denied') return 'denied';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') setEnabled(true);
    return result;
  } catch {
    return 'error';
  }
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function validDate(value) {
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

export function daysUntil(iso, now = new Date()) {
  const target = validDate(iso);
  if (!target) return null;
  return Math.round((startOfDay(target) - startOfDay(now)) / 86400000);
}

function safeEntries(diary) {
  return (Array.isArray(diary) ? diary : []).filter(
    (entry) => entry && entry.status !== 'banned' && validDate(entry.safeDateISO) && entry.id
  );
}

/** Harvest dates that have arrived and need one nudge per date. */
export function dueReminders(diary, now = new Date()) {
  const seen = new Set();
  return safeEntries(diary)
    .filter((entry) => {
      const days = daysUntil(entry.safeDateISO, now);
      return days != null && days <= 0;
    })
    .sort((a, b) => new Date(a.safeDateISO) - new Date(b.safeDateISO))
    .filter((entry) => {
      const key = String(entry.safeDateISO).slice(0, 10);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Next 45 days, including due reminders, de-duplicated by harvest date. */
export function upcomingReminders(diary, now = new Date(), horizon = 45) {
  const seen = new Set();
  return safeEntries(diary)
    .filter((entry) => {
      const days = daysUntil(entry.safeDateISO, now);
      return days != null && days <= horizon;
    })
    .sort((a, b) => new Date(a.safeDateISO) - new Date(b.safeDateISO))
    .filter((entry) => {
      const key = String(entry.safeDateISO).slice(0, 10);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function seenIds() {
  const ids = readJson(SEEN_KEY, []);
  return new Set(Array.isArray(ids) ? ids : []);
}

export function markSeen(ids) {
  const merged = new Set([...seenIds(), ...ids]);
  writeJson(SEEN_KEY, [...merged].slice(-120));
}

export async function show(title, options = {}) {
  if (permission() !== 'granted' || !isEnabled()) return false;
  const payload = {
    icon: ICON,
    badge: ICON,
    lang: 'en-IN',
    ...options
  };
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.showNotification) {
        await registration.showNotification(title, payload);
        return true;
      }
    }
    new Notification(title, payload);
    return true;
  } catch {
    return false;
  }
}

export function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true
  );
}
