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
  const physical = !isBanned ? (entry.capHeadline || formatPhysicalCapHeadline(entry, t)) : '';
  const detail = isBanned
    ? t.blockedLog
    : `${totalLabel(entry)} · ${t.safeHarvest}: ${date}`;

  return `
    <article class="diary-entry ${isBanned ? 'is-banned' : ''}">
      <button class="spk" data-act="replayEntry" data-id="${esc(entry.id)}" aria-label="${esc(t.replay)}" type="button">🔊</button>
      <div>
        <small>${esc(dateLabel(entry.createdAt))}</small>
        <strong class="diary-brand-title">${isBanned ? esc(entry.product) : `${esc(cropLabel(entry.crop))} · ${esc(entry.product)}`}</strong>
        ${entry.chemical ? `<small class="diary-chem-sub">${esc(entry.chemical)}</small>` : ''}
        ${physical ? `<span class="diary-cap-primary">🥄 ${esc(physical)}</span>` : ''}
        <span class="diary-metric-sub">${esc(detail)}</span>
      </div>
      <button class="btn ghost diary-sos-mini" data-act="openSosEntry" data-id="${esc(entry.id)}" title="${esc(t.showDoctorTitle || 'Show Doctor SOS')}" aria-label="${esc(t.showDoctorTitle || 'Show Doctor SOS')}" type="button">🏥</button>
    </article>`;
}

export function renderDiaryRemindersSection({
  reminders = [],
  notifPermission = 'default',
  notifEnabled = false,
  strings = {},
  cropLabel = (c) => c,
  dateLabel = (d) => d,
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
    const isDue = item.type === 'REI'
      ? dueMs <= nowMs
      : (() => {
          const d0 = new Date(item.dueAtISO);
          d0.setHours(0, 0, 0, 0);
          const n0 = new Date(now);
          n0.setHours(0, 0, 0, 0);
          return d0.getTime() <= n0.getTime();
        })();
    if (isDue) dueItems.push(item);
    else upcomingItems.push(item);
  }

  const ordered = [...dueItems, ...upcomingItems].slice(0, 4);
  const canPrompt = notifPermission !== 'denied' && notifPermission !== 'unsupported' && notifPermission !== 'insecure';

  return `
    <aside class="diary-reminders-box" aria-label="${esc(t.reminders || 'Harvest & Re-Entry Reminders')}">
      <div class="diary-rem-head">
        <strong>🔔 ${esc(t.reminders || 'Harvest & Re-Entry Reminders')}</strong>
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
                : `${t.reiLabel || 'Field Re-Entry (REI)'}: ${r.reiHours || 24}h · ${dateLabel(r.dueAtISO)}`)
              : (isDue
                ? (t.phiCompleteMsg || 'Safe to harvest {crop} today — {days}-day waiting period complete').replace('{crop}', cropLabel(r.crop)).replace('{days}', r.phiDays ?? 7)
                : `${t.safeHarvest || 'Safe Harvest'}: ${dateLabel(r.dueAtISO)}`);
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
  strings,
  cropLabel,
  dateLabel,
  totalLabel,
  now = new Date()
}) {
  const t = strings;
  return `
    <section class="diary-page">
      <div class="diary-head">
        <h2>📒 ${esc(t.diaryTitle)}</h2>
        <button class="icon-btn" data-act="notifyPanel" aria-label="${esc(t.reminders)}" title="${esc(t.reminders)}" type="button">🔔</button>
        <button class="icon-btn" data-act="new" aria-label="${esc(t.close)}" type="button">✕</button>
      </div>
      ${(reminders.length || diary.length) ? renderDiaryRemindersSection({
        reminders,
        notifPermission,
        notifEnabled,
        strings: t,
        cropLabel,
        dateLabel,
        now
      }) : ''}
      ${diary.length
        ? `<div class="diary-list">${diary.map((e) => renderDiaryEntryCard(e, { strings: t, cropLabel, dateLabel, totalLabel })).join('')}</div>`
        : `<div class="empty"><span aria-hidden="true">📭</span><p>${esc(t.diaryEmpty)}</p></div>`}
      <div class="row-actions">
        <button class="btn primary" data-act="new" type="button">🎤 ${esc(t.newSpray)}</button>
      </div>
    </section>`;
}
