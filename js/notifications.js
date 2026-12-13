/**
 * Spray Sathi — Daylight In-App Banners & Permission-Safe PHI/REI Reminders (`js/notifications.js`).
 *
 * - Notifications are strictly opt-in (never prompted on page load).
 * - Info banners auto-dismiss after 4 seconds; safety alerts persist until dismissed.
 * - Scheduled PHI & REI reminders mirror across localStorage & IndexedDB via `storage.js`.
 */

import * as Store from './storage.js';

const PREF_KEY = 'spraysathi.notify.v1';
const SEEN_KEY = 'spraysathi.notify.seen.v1';
const ICON = './icons/spray-sathi-192.png';

export const BANNER_PRESETS = {
  offline: {
    kind: 'offline',
    tone: 'warn',
    persistent: false,
    durationMs: 4000,
    title: 'Offline Mode'
  },
  saved: {
    kind: 'saved',
    tone: 'success',
    persistent: false,
    durationMs: 4000,
    title: 'Saved to Spray Diary'
  },
  phi_set: {
    kind: 'phi_set',
    tone: 'info',
    persistent: false,
    durationMs: 4000,
    title: 'PHI Harvest Reminder Set'
  },
  resistance: {
    kind: 'resistance',
    tone: 'danger',
    persistent: true,
    durationMs: 0,
    title: 'Same Chemical Group Warning — Switch Medicine'
  },
  due_reminder: {
    kind: 'due_reminder',
    tone: 'success',
    persistent: true,
    durationMs: 0,
    title: 'Harvest / Re-Entry Ready'
  }
};

function readJson(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value == null ? fallback : value;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private mode or full quota must not break the spray flow. */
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

/**
 * Requests permission gracefully ONLY on explicit user interaction (save / tap button).
 * Never throws and never prompts repeatedly if already denied or prompted without consent.
 */
export async function requestPermissionGracefully({ forcePrompt = false } = {}) {
  const current = permission();
  if (current === 'granted') {
    setEnabled(true);
    return 'granted';
  }
  if (current === 'denied' || current === 'unsupported' || current === 'insecure') {
    return current;
  }
  if (!forcePrompt && Store.readLocal(Store.KEYS.NOTIFY_PROMPTED, false)) {
    return current;
  }
  Store.writeLocal(Store.KEYS.NOTIFY_PROMPTED, '1');
  return enable();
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

/**
 * Builds structured Pre-Harvest Interval (PHI) and Re-Entry Interval (REI)
 * reminder timestamps for persistence in `localStorage` + `IndexedDB`.
 */
export function buildScheduledRemindersForEntry(entry, { cropName = null, now = new Date() } = {}) {
  if (!entry || !entry.id || entry.status === 'banned') return [];
  const cropDisplay = cropName || entry.crop || 'Crop';
  const items = [];

  if (validDate(entry.safeDateISO)) {
    const phiDays = Number.isFinite(Number(entry.phiDays)) ? Number(entry.phiDays) : 7;
    items.push({
      id: `phi-${entry.id}`,
      entryId: entry.id,
      type: 'PHI',
      crop: entry.crop,
      cropDisplay,
      product: entry.product,
      phiDays,
      dueAtISO: new Date(entry.safeDateISO).toISOString(),
      title: 'PHI Harvest Reminder',
      body: `Safe to harvest ${cropDisplay} today — ${phiDays}-day waiting period complete`
    });
  }

  const reiHours = Number.isFinite(Number(entry.reiHours)) && Number(entry.reiHours) > 0
    ? Number(entry.reiHours)
    : 24;
  const createdMs = validDate(entry.createdAt)?.getTime() ?? now.getTime();
  items.push({
    id: `rei-${entry.id}`,
    entryId: entry.id,
    type: 'REI',
    crop: entry.crop,
    cropDisplay,
    product: entry.product,
    reiHours,
    dueAtISO: new Date(createdMs + reiHours * 3600000).toISOString(),
    title: 'Field Re-Entry Reminder',
    body: `${reiHours}-hour field re-entry wait complete for ${cropDisplay}`
  });

  return items;
}

export function loadScheduledReminders() {
  return Store.loadRemindersSync();
}

export function saveScheduledReminders(reminders) {
  return Store.saveReminders(reminders);
}

export function scheduleSprayReminders(entry, opts = {}) {
  const next = buildScheduledRemindersForEntry(entry, opts);
  if (!next.length) return loadScheduledReminders();
  const existing = loadScheduledReminders().filter((r) => r.entryId !== entry.id);
  return saveScheduledReminders([...next, ...existing]);
}

export function dueScheduledReminders(reminders, now = new Date()) {
  const list = Array.isArray(reminders) ? reminders : [];
  const nowMs = now.getTime();
  return list
    .filter((item) => {
      if (!item || !validDate(item.dueAtISO)) return false;
      if (item.type === 'REI') {
        return new Date(item.dueAtISO).getTime() <= nowMs;
      }
      const days = daysUntil(item.dueAtISO, now);
      return days != null && days <= 0;
    })
    .sort((a, b) => new Date(a.dueAtISO) - new Date(b.dueAtISO));
}

export function upcomingScheduledReminders(reminders, now = new Date(), horizonDays = 45) {
  const list = Array.isArray(reminders) ? reminders : [];
  return list
    .filter((item) => {
      if (!item || !validDate(item.dueAtISO)) return false;
      const days = daysUntil(item.dueAtISO, now);
      return days != null && days <= horizonDays;
    })
    .sort((a, b) => new Date(a.dueAtISO) - new Date(b.dueAtISO));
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
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.showNotification) {
        await registration.showNotification(title, payload);
        return true;
      }
    }
    if (typeof Notification !== 'undefined') {
      new Notification(title, payload);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

/* ------------------------------------------------------------------ */
/* In-App Daylight Toast & Banner System                               */
/* ------------------------------------------------------------------ */

let activeBanners = [];
const bannerTimers = new Map();

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function createBannerRecord(opts = {}) {
  const preset = BANNER_PRESETS[opts.kind] || {};
  const tone = opts.tone || preset.tone || 'info';
  const persistent = opts.persistent != null
    ? Boolean(opts.persistent)
    : preset.persistent != null
      ? Boolean(preset.persistent)
      : tone === 'danger';
  const durationMs = persistent ? 0 : (Number(opts.durationMs) || preset.durationMs || 4000);
  const id = String(opts.id || `${opts.kind || 'info'}-${Date.now()}`);
  return {
    id,
    kind: opts.kind || preset.kind || 'info',
    tone,
    persistent,
    durationMs,
    title: String(opts.title || preset.title || '').trim(),
    message: String(opts.message || '').trim(),
    role: persistent || tone === 'danger' ? 'alert' : 'status'
  };
}

export function getActiveBanners() {
  return [...activeBanners];
}

export function renderBannersHtml(banners = activeBanners) {
  if (!Array.isArray(banners) || !banners.length) return '';
  return banners.map((b) => {
    const icon = b.tone === 'danger' ? '⚠️' : b.tone === 'warn' ? '📡' : b.tone === 'success' ? '✅' : '🔔';
    return `
      <div class="ss-banner is-${esc(b.tone)}" data-banner-id="${esc(b.id)}" role="${esc(b.role)}" aria-live="${b.role === 'alert' ? 'assertive' : 'polite'}">
        <span class="ss-banner-ico" aria-hidden="true">${icon}</span>
        <div class="ss-banner-copy">
          ${b.title ? `<strong>${esc(b.title)}</strong>` : ''}
          ${b.message ? `<span>${esc(b.message)}</span>` : ''}
        </div>
        <button class="ss-banner-close" data-dismiss-banner="${esc(b.id)}" aria-label="Dismiss notification" type="button">✕</button>
      </div>
    `;
  }).join('');
}

function syncBannerDom() {
  if (typeof document === 'undefined') return;
  const host = document.getElementById('bannerHost');
  if (!host) return;
  host.innerHTML = renderBannersHtml(activeBanners);
  host.hidden = activeBanners.length === 0;
}

export function dismissBanner(id) {
  const key = String(id || '');
  if (bannerTimers.has(key)) {
    clearTimeout(bannerTimers.get(key));
    bannerTimers.delete(key);
  }
  activeBanners = activeBanners.filter((b) => b.id !== key);
  syncBannerDom();
}

export function clearBanners({ includePersistent = true } = {}) {
  for (const [id, timer] of bannerTimers.entries()) {
    const item = activeBanners.find((b) => b.id === id);
    if (includePersistent || !item?.persistent) {
      clearTimeout(timer);
      bannerTimers.delete(id);
    }
  }
  activeBanners = includePersistent ? [] : activeBanners.filter((b) => b.persistent);
  syncBannerDom();
}

export function showBanner(opts = {}) {
  const banner = createBannerRecord(opts);
  if (bannerTimers.has(banner.id)) {
    clearTimeout(bannerTimers.get(banner.id));
    bannerTimers.delete(banner.id);
  }
  activeBanners = [banner, ...activeBanners.filter((b) => b.id !== banner.id)].slice(0, 3);
  syncBannerDom();
  if (!banner.persistent && banner.durationMs > 0) {
    const timer = setTimeout(() => dismissBanner(banner.id), banner.durationMs);
    bannerTimers.set(banner.id, timer);
  }
  return banner;
}
