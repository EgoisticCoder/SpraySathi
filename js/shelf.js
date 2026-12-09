/**
 * Spray Sathi — Visual Crop-to-Medicine Shelf (`js/shelf.js`).
 *
 * Zero-typing fallback tab with large illustrated crop tiles (Potato, Tomato,
 * Chilli, Brinjal, Okra, Cabbage, Onion, Paddy, plus Wheat, Cotton, Mustard).
 * Tapping a crop lists ONLY its verified approved medicines (never banned items)
 * with toxicity triangle dot, MoA group, and target pests.
 */
import { normalize, recommendVerifiedProducts } from '../lib/matcher.js';

export const SHELF_CROPS = [
  { id: 'Potato', icon: '🥔' },
  { id: 'Tomato', icon: '🍅' },
  { id: 'Chilli', icon: '🌶️' },
  { id: 'Brinjal', icon: '🍆' },
  { id: 'Okra', icon: '🫛' },
  { id: 'Cabbage', icon: '🥬' },
  { id: 'Onion', icon: '🧅' },
  { id: 'Paddy', icon: '🌾' },
  { id: 'Wheat', icon: '🌿' },
  { id: 'Cotton', icon: '☁️' },
  { id: 'Mustard', icon: '🌼' }
];

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function renderShelfView({
  products = [],
  activeCrop = 'Potato',
  strings = {},
  cropLabel = (c) => c,
  productLabel = (p) => p.brand
}) {
  const t = strings;
  const approvedList = recommendVerifiedProducts(activeCrop, null, products);

  const countTitle = (t.verifiedLabelsCount || '{crop} — Verified Labels ({count})')
    .replace('{crop}', cropLabel(activeCrop))
    .replace('{count}', String(approvedList.length));

  return `
    <section class="crops-page" aria-label="${esc(t.cropShelfTitle || 'Crop Medicine Shelf')}">
      <div class="page-head">
        <h2>🌾 ${esc(t.cropShelfTitle || 'Visual Crop & Medicine Shelf')}</h2>
        <button class="icon-btn" data-act="new" aria-label="${esc(t.close || 'Close')}" type="button">✕</button>
      </div>

      <div class="crop-shelf-grid" role="group" aria-label="${esc(t.navCrops || 'Select crop')}">
        ${SHELF_CROPS.map((c) => `
          <button class="crop-tile ${activeCrop === c.id ? 'active' : ''}" data-act="pickShelfCrop" data-crop="${c.id}" type="button" aria-pressed="${activeCrop === c.id}">
            <span aria-hidden="true">${c.icon}</span>
            <strong>${esc(cropLabel(c.id))}</strong>
          </button>
        `).join('')}
      </div>

      <h3 class="shelf-sub">${esc(countTitle)}</h3>

      <div class="shelf-products">
        ${approvedList.map((p) => {
          const rule = (p.approved_crops || []).find((r) => normalize(r.crop) === normalize(activeCrop));
          const pests = (rule?.target_pests || []).slice(0, 2).join(', ');
          const unitStr = rule ? (t.units?.[rule.unit] || rule.unit) : '';
          return `
            <button class="shelf-product-card" data-act="pickShelfProduct" data-id="${esc(p.id)}" data-crop="${esc(activeCrop)}" type="button">
              <span class="tri-dot ${esc(p.toxicity_color || 'yellow')}" title="${esc(p.toxicity_triangle || '')}" aria-hidden="true"></span>
              <div>
                <strong>${esc(productLabel(p))}</strong>
                <small>${esc(p.active_ingredient)} · ${esc(p.moa_group)} · ${rule ? `${rule.dose_per_liter} ${esc(unitStr)}/${esc(t.literShort || 'L')} · PHI ${rule.waiting_period_days} ${esc(t.days || 'd')}` : ''}</small>
                ${pests ? `<span class="shelf-pests">🎯 ${esc(pests)}</span>` : ''}
              </div>
              <span aria-hidden="true">→</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="agronomy-shelf">
        <h3>🌿 ${esc(t.agronomyTitle || 'Safe Spray Q&A')}</h3>
        <div class="sample-chips">
          <button class="sample-chip" data-act="askAgro" data-q="What is the best time to spray?" type="button">${esc(t.agroChipTime || '⏰ Best time to spray')}</button>
          <button class="sample-chip" data-act="askAgro" data-q="How to wear PPE?" type="button">${esc(t.agroChipPpe || '🧤 How to wear PPE')}</button>
          <button class="sample-chip" data-act="askAgro" data-q="How to do jar test?" type="button">${esc(t.agroChipJar || '🧪 Jar test guide')}</button>
          <button class="sample-chip" data-act="askAgro" data-q="What is waiting period PHI?" type="button">${esc(t.agroChipPhi || '📅 What is PHI?')}</button>
        </div>
      </div>
    </section>
  `;
}
