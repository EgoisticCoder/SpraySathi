/**
 * Spray Sathi — Lightweight Inline SVG Visual Components (`js/visuals.js`).
 *
 * Pure deterministic visual helpers:
 *  - Dynamic SVG Bottle-Cap Counter (full / 3/4 / 1/2 / 1/4 fills)
 *  - Amber Syringe / Dropper SVG warning when total < 2 ml/g
 *  - 3 PPE Safety Icon Tiles (Gloves, Mask, Spray with Wind)
 *  - Crisp Crop Icons & Action Icons
 */

import { formatNumber } from '../lib/matcher.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

/**
 * Single measuring bottle-cap SVG filled to `fillRatio` (0.25 .. 1.0).
 * Shows ribbed pesticide bottle cap silhouette + emerald fluid fill inside.
 */
function capIconSvg(fillRatio = 1, uid = 'cap0') {
  const clamped = Math.max(0.15, Math.min(1, Number(fillRatio) || 1));
  const innerTop = 7;
  const innerBottom = 26;
  const innerHeight = innerBottom - innerTop;
  const fillHeight = Math.round(innerHeight * clamped * 10) / 10;
  const fillY = innerBottom - fillHeight;

  return `
    <svg class="cap-svg ${clamped < 0.99 ? 'is-partial' : 'is-full'}" viewBox="0 0 28 32" width="26" height="30" aria-hidden="true">
      <defs>
        <clipPath id="${esc(uid)}">
          <rect x="6" y="7" width="16" height="19" rx="2"/>
        </clipPath>
      </defs>
      <!-- Outer bottle-cap cup with flared base -->
      <path d="M5 6.5 C5 4.8 6.3 3.5 8 3.5 H20 C21.7 3.5 23 4.8 23 6.5 V26 H25 V29 H3 V26 H5 Z"
            fill="#EAE6DC" stroke="#141A16" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Liquid / powder measure fill inside cap -->
      <rect x="6" y="${fillY}" width="16" height="${fillHeight}" fill="#0F6D3F" clip-path="url(#${esc(uid)})"/>
      <!-- Subtle horizontal gauge marks -->
      <line x1="7" y1="16.5" x2="11" y2="16.5" stroke="#141A16" stroke-width="1.2" opacity="0.5"/>
      <line x1="7" y1="11.5" x2="10" y2="11.5" stroke="#141A16" stroke-width="1.2" opacity="0.4"/>
      <!-- Top cap ribs -->
      <line x1="9" y1="5" x2="9" y2="7" stroke="#434E46" stroke-width="1.2"/>
      <line x1="14" y1="5" x2="14" y2="7" stroke="#434E46" stroke-width="1.2"/>
      <line x1="19" y1="5" x2="19" y2="7" stroke="#434E46" stroke-width="1.2"/>
    </svg>
  `;
}

/**
 * Amber graduated 5ml Syringe / Dropper SVG for micro-doses (< 2 ml/g).
 */
function syringeSvg(total = 1.5) {
  const ratio = Math.max(0.1, Math.min(1, Number(total) / 5));
  const fillW = Math.round(28 * ratio);
  return `
    <svg class="syringe-svg" viewBox="0 0 64 28" width="56" height="24" aria-hidden="true">
      <!-- Plunger stem -->
      <line x1="3" y1="14" x2="14" y2="14" stroke="#8F5B00" stroke-width="3" stroke-linecap="round"/>
      <line x1="3" y1="8" x2="3" y2="20" stroke="#8F5B00" stroke-width="3" stroke-linecap="round"/>
      <!-- Barrel -->
      <rect x="14" y="7" width="32" height="14" rx="2.5" fill="#FFFFFF" stroke="#141A16" stroke-width="2"/>
      <!-- Measured amber fluid -->
      <rect x="16" y="9" width="${fillW}" height="10" rx="1" fill="#E69A00"/>
      <!-- Graduation ticks -->
      <line x1="21" y1="7" x2="21" y2="11" stroke="#141A16" stroke-width="1.4"/>
      <line x1="27" y1="7" x2="27" y2="12" stroke="#141A16" stroke-width="1.4"/>
      <line x1="33" y1="7" x2="33" y2="11" stroke="#141A16" stroke-width="1.4"/>
      <line x1="39" y1="7" x2="39" y2="12" stroke="#141A16" stroke-width="1.4"/>
      <!-- Tip / dropper nozzle -->
      <path d="M46 11 H54 L59 14 L54 17 H46 Z" fill="#EAE6DC" stroke="#141A16" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>
  `;
}

/**
 * Dynamic inline SVG Bottle-Cap Counter or Syringe Micro-Dose Indicator.
 */
export function renderBottleCapCounter(dose, strings = {}) {
  if (!dose) return '';
  if (dose.useSyringeWarning) {
    const badge = strings.syringeBadge || 'Use syringe — less than 1/5 cap!';
    return `
      <div class="cap-counter is-syringe" role="status">
        <div class="syringe-visual-row">
          ${syringeSvg(dose.total)}
        </div>
        <span class="syringe-badge-txt">${esc(badge)}</span>
      </div>
    `;
  }

  const exact = Number(dose.caps?.exact ?? dose.rawCaps ?? 1);
  const whole = Math.floor(exact);
  const frac = Math.round((exact - whole) * 100) / 100;
  const icons = [];
  const capUidBase = `c${Math.round(exact * 100)}_${dose.tank || 15}`;

  if (whole <= 4 && (whole + (frac >= 0.2 ? 1 : 0)) <= 5) {
    for (let i = 0; i < whole; i += 1) {
      icons.push(capIconSvg(1, `${capUidBase}_f${i}`));
    }
    if (frac >= 0.2) {
      icons.push(capIconSvg(frac, `${capUidBase}_p`));
    }
    if (!icons.length) {
      icons.push(capIconSvg(0.25, `${capUidBase}_min`));
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      icons.push(capIconSvg(1, `${capUidBase}_m${i}`));
    }
    icons.push(`<span class="cap-overflow-pill">+${esc(formatNumber(exact - 3))}</span>`);
  }

  const countText = dose.caps?.quarterText || formatNumber(dose.rawCaps);
  const word = exact <= 1.25
    ? (strings.capWordSingular || 'cap')
    : (strings.capWordPlural || 'caps');

  return `
    <div class="cap-counter" aria-label="${esc(countText)} ${esc(word)}">
      <div class="cap-icons-row">${icons.join('')}</div>
      <span class="cap-count-label">${esc(countText)} ${esc(word)} <small>(10${esc(dose.unit || 'ml')})</small></span>
    </div>
  `;
}

/**
 * 3 Clean PPE Icon Tiles (Gloves, Mask, Spray with Wind).
 */
export function renderPpeTiles(strings = {}) {
  return `
    <div class="ppe-tiles" role="list" aria-label="${esc(strings.safetyTitle || 'Safety')}">
      <div class="ppe-tile" role="listitem">
        <span class="ppe-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V5a2 2 0 0 0-4 0v9"/>
            <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.4L3.3 16.8a2 2 0 0 1 2.8-2.8L8 16"/>
          </svg>
        </span>
        <span>${esc(strings.ppeGloves || 'Gloves')}</span>
      </div>
      <div class="ppe-tile" role="listitem">
        <span class="ppe-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 10c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v3a7 7 0 0 1-14 0v-3Z"/>
            <path d="M5 10H3a1 1 0 0 0-1 1v2a2 2 0 0 0 2 2h1.5"/>
            <path d="M19 10h2a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2h-1.5"/>
            <path d="M9 12h6M10 15h4"/>
          </svg>
        </span>
        <span>${esc(strings.ppeMask || 'Mask')}</span>
      </div>
      <div class="ppe-tile" role="listitem">
        <span class="ppe-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/>
            <path d="M9.6 4.6A2 2 0 1 1 11 8H2"/>
            <path d="M12.6 19.4A2 2 0 1 0 14 16H2"/>
          </svg>
        </span>
        <span>${esc(strings.ppeWind || 'With Wind')}</span>
      </div>
    </div>
  `;
}
