/**
 * Spray Sathi — Spray Diary & IRAC/FRAC Resistance Rotation View (`js/diary.js`).
 */
import { checkResistanceRotation } from '../lib/resistance.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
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
  const msg = resistance.warning?.[lang] || resistance.warning?.en || '';
  const alts = resistance.alternatives || [];
  const groupsStr = resistance.sharedGroups.join(', ');
  const headText = (strings.resistanceAlertTitle || '⚠️ Resistance Risk Alert ({groups})').replace('{groups}', groupsStr);
  const altHint = strings.resistanceTryAlternatives || 'Verified alternative-group options (click to switch):';

  return `
    <aside class="resistance-alert" role="alert">
      <div class="res-head">
        <strong>${esc(headText)}</strong>
      </div>
      <p>${esc(msg)}</p>
      ${alts.length ? `
        <div class="res-alts">
          <small>${esc(altHint)}</small>
          <div class="sample-chips">
            ${alts.map((alt) => `
              <button class="sample-chip alt-chip" data-act="switchAlternative" data-id="${esc(alt.id)}" type="button">
                🔄 ${esc(alt.localNames?.[lang] || alt.brand)} <small>(${esc(alt.moa_group)})</small>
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
  const detail = entry.status === 'banned'
    ? t.blockedLog
    : `${totalLabel(entry)} · ${entry.moaGroup ? `${entry.moaGroup} · ` : ''}${t.safeHarvest}: ${date}`;

  return `
    <article class="diary-entry ${entry.status === 'banned' ? 'is-banned' : ''}">
      <button class="spk" data-act="replayEntry" data-id="${esc(entry.id)}" aria-label="${esc(t.replay)}" type="button">🔊</button>
      <div>
        <small>${esc(dateLabel(entry.createdAt))}</small>
        <strong>${entry.status === 'banned' ? esc(entry.product) : `${esc(cropLabel(entry.crop))} · ${esc(entry.product)}`}</strong>
        <span>${esc(detail)}</span>
      </div>
      <button class="btn ghost diary-sos-mini" data-act="openSosEntry" data-id="${esc(entry.id)}" title="${esc(t.showDoctorTitle || 'Show Doctor SOS')}" aria-label="${esc(t.showDoctorTitle || 'Show Doctor SOS')}" type="button">🏥</button>
    </article>`;
}

export function renderDiaryView({ diary, strings, cropLabel, dateLabel, totalLabel }) {
  const t = strings;
  return `
    <section class="diary-page">
      <div class="diary-head">
        <h2>📒 ${esc(t.diaryTitle)}</h2>
        <button class="icon-btn" data-act="notifyPanel" aria-label="${esc(t.reminders)}" title="${esc(t.reminders)}" type="button">🔔</button>
        <button class="icon-btn" data-act="new" aria-label="${esc(t.close)}" type="button">✕</button>
      </div>
      ${diary.length
        ? `<div class="diary-list">${diary.map((e) => renderDiaryEntryCard(e, { strings: t, cropLabel, dateLabel, totalLabel })).join('')}</div>`
        : `<div class="empty"><span aria-hidden="true">📭</span><p>${esc(t.diaryEmpty)}</p></div>`}
      <div class="row-actions">
        <button class="btn primary" data-act="new" type="button">🎤 ${esc(t.newSpray)}</button>
      </div>
    </section>`;
}
