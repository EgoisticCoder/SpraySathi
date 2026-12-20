/**
 * Spray Sathi — Spray Diary & IRAC/FRAC Resistance Rotation View (`js/diary.js`).
 */
import { checkResistanceRotation } from '../lib/resistance.js';
import { describeCaps, formatNumber } from '../lib/matcher.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function formatPhysicalCapHeadline(doseOrEntry, strings = {}) {
  const total = Number(doseOrEntry?.total);
  if (!Number.isFinite(total) || total <= 0) return '';
  if (doseOrEntry?.useSyringeWarning || total < 2) {
    return strings.syringeHeadline || 'Measure with 5ml syringe — under 1/5 cap';
  }
  const caps = doseOrEntry?.caps || describeCaps(total / 10);
  if (!caps) return '';
  const exactCaps = Number(caps.exact ?? caps.caps ?? total / 10);
  if (exactCaps >= 0.24 && exactCaps < 0.42) {
    return strings.capApproxThirdSpoon || 'About 1/3 cap (1 small spoon)';
  }
  if (Math.abs(exactCaps - 0.5) < 0.08) {
    return strings.capHalf || 'Half Cap (1/2 cap)';
  }
  if (Math.abs(exactCaps - 0.75) < 0.08) {
    return strings.capThreeQuarter || 'Three-Quarter Cap (3/4 cap)';
  }
  const countText = caps.quarterText || formatNumber(exactCaps);
  const word = exactCaps <= 1.25 ? (strings.capWordSingular || 'Cap') : (strings.capWordPlural || 'Caps');
  return `${countText} ${word}`;
}

export function analyzeEntryResistance({ product, crop, diary, products, currentEntryId = null, now = new Date() }) {
  return checkResistanceRotation({
    product,
    crop,
    diary,
    products,
    currentEntryId,
    windowDays: 21,
    now
  });
}

export function renderResistanceAlert(resistance, lang = 'en', cropLabelFn = (c) => c, strings = {}) {
  if (!resistance?.risk) return '';
  const msg = resistance.farmerWarning?.[lang] || resistance.farmerWarning?.en || resistance.warning?.[lang] || resistance.warning?.en || '';
  const alts = resistance.alternatives || [];
  const headText = strings.resistanceAlertTitle || "Same chemical group — don't waste money repeating it; switch class";
  const altHint = strings.resistanceTryAlternatives || 'Verified alternative options (tap to switch):';

  return `
    <aside class="resistance-alert" role="alert">
      <div class="res-head">
        <strong>⚠️ ${esc(headText)}</strong>
      </div>
      <p>${esc(msg)}</p>
      ${alts.length ? `
        <div class="res-alts">
          <small>${esc(altHint)}</small>
          <div class="sample-chips">
            ${alts.map((alt) => `
              <button class="sample-chip alt-chip" data-act="switchAlternative" data-id="${esc(alt.id)}" type="button">
                🔄 ${esc(alt.popular_brands?.length >= 2 && alt.popular_brands[1].toLowerCase() !== String(alt.brand || '').toLowerCase() ? `${alt.brand} / ${alt.popular_brands[1]}` : alt.brand)}
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </aside>
  `;
}

export function renderDiaryEntryCard(entry, { strings, cropLabel, dateLabel, totalLabel }) {
  const t = strings;
  const date = dateLabel(entry.safeDateISO);
  const isBanned = entry.status === 'banned';
  const isCancelled = entry.status === 'cancelled';
  const physical = !isBanned && !isCancelled ? (entry.capHeadline || formatPhysicalCapHeadline(entry, t)) : '';
  const detail = isBanned
    ? t.blockedLog
    : isCancelled
      ? (entry.cancelReason || t.diaryCancelReason || 'Cancelled — weather/plan changed')
      : `${totalLabel(entry)} · ${t.safeHarvest}: ${date}`;
  const syncLabel = entry.memorySynced === true
    ? (t.memorySyncedBadge || 'Synced to Farm Memory')
    : (t.memorySavedLocalBadge || 'Saved Locally');

  return `
    <article class="diary-entry ${isBanned ? 'is-banned' : ''} ${isCancelled ? 'is-cancelled' : ''}">
      <button class="spk" data-act="replayEntry" data-id="${esc(entry.id)}" aria-label="${esc(t.replay)}" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Zm12.5-1.5a6 6 0 0 1 0 9m2.5-11.5a10 10 0 0 1 0 14"/></svg></button>
      <div>
        <div class="diary-entry-meta-top">
          <small>${esc(dateLabel(entry.createdAt))}</small>
          ${!isBanned ? `<span class="memory-sync-pill ${entry.memorySynced === true ? 'is-synced' : 'is-local'}">${esc(syncLabel)}</span>` : ''}
        </div>
        <strong class="diary-brand-title">${esc(entry.product)}</strong>
        ${!isBanned ? `<small>${esc(cropLabel(entry.crop))}</small>` : ''}
        ${entry.chemical ? `<small class="diary-chem-sub">${esc(entry.chemical)}</small>` : ''}
        ${physical ? `<span class="diary-cap-primary">🥄 ${esc(physical)}</span>` : ''}
        <span class="diary-metric-sub">${esc(detail)}</span>
        ${!isBanned ? `
          <details class="diary-correct-details">
            <summary class="diary-correct-toggle">${esc(t.diaryCorrectToggle || 'Update / Correct Entry')}</summary>
            <div class="diary-correct-actions">
              ${!isCancelled ? `<button class="diary-mini-action" data-act="cancelDiaryEntry" data-id="${esc(entry.id)}" type="button">${esc(t.diaryCancelRainBtn || 'Mark Cancelled (Rain)')}</button>` : ''}
              <button class="diary-mini-action" data-act="changeDiaryCrop" data-id="${esc(entry.id)}" type="button">${esc(t.diaryChangeCropBtn || 'Change Crop / Season')}</button>
            </div>
          </details>
        ` : ''}
      </div>
      <button class="btn ghost diary-sos-mini" data-act="openSosEntry" data-id="${esc(entry.id)}" title="${esc(t.showDoctorTitle || 'Show Doctor SOS')}" aria-label="${esc(t.showDoctorTitle || 'Show Doctor SOS')}" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-4.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.5-8 11-8 11Z"/><path d="M12 9v6M9 12h6"/></svg></button>
    </article>`;
}

export function renderDiaryRemindersSection({
  reminders = [],
  notifPermission = 'default',
  notifEnabled = false,
  strings = {},
  cropLabel = (c) => c,
  dateLabel = (d) => d,
  dateTimeLabel = dateLabel,
  now = new Date()
} = {}) {
  const t = strings;
  const list = Array.isArray(reminders) ? reminders : [];
  const nowMs = now.getTime();
  const dueItems = [];
  const upcomingItems = [];

  for (const item of list) {
    if (!item?.dueAtISO) continue;
    const dueMs = new Date(item.dueAtISO).getTime();
    if (!Number.isFinite(dueMs)) continue;
    const isDue = dueMs <= nowMs;
    if (isDue) dueItems.push(item);
    else upcomingItems.push(item);
  }

  const ordered = [...dueItems, ...upcomingItems].slice(0, 4);
  const canPrompt = notifPermission !== 'denied' && notifPermission !== 'unsupported' && notifPermission !== 'insecure';

  return `
    <aside class="diary-reminders-box" aria-label="${esc(t.reminders || 'Harvest & Re-Entry Reminders')}">
      <div class="diary-rem-head">
        <strong>${esc(t.reminders || 'Harvest & Re-Entry Reminders')}</strong>
        ${!notifEnabled && canPrompt ? `
          <button class="btn ghost diary-rem-btn" data-act="enableHarvestReminder" type="button">
            ${esc(t.setHarvestReminderBtn || '🔔 Set Harvest Reminder')}
          </button>
        ` : `<span class="pill ${notifEnabled ? 'green' : 'amber'}">${esc(notifEnabled ? (t.remindersActiveLbl || 'Alerts Active') : (t.remindersLocalLbl || 'In-App'))}</span>`}
      </div>
      ${ordered.length ? `
        <div class="diary-rem-list">
          ${ordered.map((r) => {
            const isDue = dueItems.includes(r);
            const tag = r.type === 'REI' ? 'REI' : 'PHI';
            const msg = r.type === 'REI'
              ? (isDue
                ? (t.reiCompleteMsg || '{hours}-hour field re-entry wait complete for {crop}').replace('{hours}', r.reiHours || 24).replace('{crop}', cropLabel(r.crop))
                : `${t.reiLabel || 'Field Re-Entry (REI)'}: ${r.reiHours || 24}h · ${dateTimeLabel(r.dueAtISO)}`)
              : (isDue
                ? (t.phiCompleteMsg || 'Safe to harvest {crop} today — {days}-day waiting period complete').replace('{crop}', cropLabel(r.crop)).replace('{days}', r.phiDays ?? 7)
                : `${t.safeHarvest || 'Safe Harvest'}: ${dateTimeLabel(r.dueAtISO)}`);
            return `
              <div class="reminder-pill-card ${isDue ? 'is-due' : ''}">
                <span class="rem-tag">${esc(tag)}</span>
                <div class="rem-copy">
                  <strong>${esc(cropLabel(r.crop))} · ${esc(r.product || '')}</strong>
                  <span>${esc(msg)}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </aside>
  `;
}

export function renderDiaryView({
  diary,
  reminders = [],
  notifPermission = 'default',
  notifEnabled = false,
  memoryConfigured = false,
  memoryOnline = true,
  memoryConsent = false,
  memoryContext = null,
  strings,
  cropLabel,
  dateLabel,
  dateTimeLabel = dateLabel,
  totalLabel,
  now = new Date()
}) {
  const t = strings;
  const hasSynced = diary.some((e) => e.memorySynced === true);
  const syncBadgeText = memoryOnline && (memoryConfigured || hasSynced)
    ? (t.memorySyncedBadge || 'Synced to Farm Memory')
    : (t.memorySavedLocalBadge || 'Saved Locally');
  const contextText = memoryContext?.context || '';
  const contextRid = memoryContext?.requestId || '';
  return `
    <section class="diary-page">
      <div class="diary-head">
        <h2>${esc(t.diaryTitle)}</h2>
        <span class="memory-sync-pill ${memoryOnline && (memoryConfigured || hasSynced) ? 'is-synced' : 'is-local'}">${esc(syncBadgeText)}</span>
        <button class="icon-btn" data-act="notifyPanel" aria-label="${esc(t.reminders)}" title="${esc(t.reminders)}" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/></svg></button>
        <button class="icon-btn" data-act="new" aria-label="${esc(t.close)}" type="button">✕</button>
      </div>

      <aside class="memory-controls-card" aria-label="${esc(t.consentLabel || 'Memory Consent')}">
        <div class="memory-consent-row">
          <div>
            <strong>${esc(t.consentLabel || 'Remember my farm & sprays (test data only)')}</strong>
            <small>${esc(memoryConsent ? (t.consentOnNote || 'ON — user-reported farm facts only.') : (t.consentOffNote || 'OFF — nothing is sent to the server.'))}</small>
          </div>
          <button class="switch" data-act="toggleMemoryConsent" role="switch" aria-checked="${memoryConsent}" aria-label="${esc(t.consentShort || 'Memory Consent')}" type="button"><span></span></button>
        </div>
        <div class="memory-action-row">
          <button class="btn ghost memory-action-btn" data-act="showMemoryContext" type="button">🧠 ${esc(t.whatRememberBtn || 'What do you remember?')}</button>
          <button class="btn ghost memory-action-btn is-forget" data-act="forgetMemory" type="button">🗑️ ${esc(t.forgetMeBtn || 'Forget me')}</button>
        </div>
        ${memoryContext ? `
          <div class="memory-context-box" role="status">
            <div class="memory-context-head">
              <strong>${esc(t.rememberTitle || 'What do you remember?')}</strong>
              ${contextRid ? `<code>X-Request-ID: ${esc(contextRid)}</code>` : ''}
            </div>
            <p>${esc(contextText || (t.rememberEmpty || 'Nothing is known about this user yet.'))}</p>
          </div>
        ` : ''}
      </aside>

      ${(reminders.length || diary.length) ? renderDiaryRemindersSection({
        reminders,
        notifPermission,
        notifEnabled,
        strings: t,
        cropLabel,
        dateLabel,
        dateTimeLabel,
        now
      }) : ''}
      ${diary.length
        ? `<div class="diary-list">${diary.map((e) => renderDiaryEntryCard(e, { strings: t, cropLabel, dateLabel, totalLabel })).join('')}</div>`
        : `<div class="empty"><p>${esc(t.diaryEmpty)}</p></div>`}
      <div class="row-actions">
        <button class="btn primary" data-act="new" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>${esc(t.newSpray)}</button>
      </div>
    </section>`;
}
