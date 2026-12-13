/**
 * Spray Sathi — Visual Crop-to-Medicine Catalogue (`js/shelf.js`).
 *
 * Zero-typing fallback tab with illustrated crop tiles plus searchable,
 * sortable visual medicine cards (strictly verified approved medicines,
 * never globally banned items), leading with popular Indian brand names first.
 */
import { normalize, recommendVerifiedProducts } from '../lib/matcher.js';

export const SHELF_CROPS = [
  { id: 'Potato', icon: '🥔', bi: 'Potato / आलू' },
  { id: 'Tomato', icon: '🍅', bi: 'Tomato / टमाटर' },
  { id: 'Chilli', icon: '🌶️', bi: 'Chilli / मिर्च' },
  { id: 'Brinjal', icon: '🍆', bi: 'Brinjal / बैंगन' },
  { id: 'Okra', icon: '🫛', bi: 'Okra / भिंडी' },
  { id: 'Cabbage', icon: '🥬', bi: 'Cabbage / गोभी' },
  { id: 'Onion', icon: '🧅', bi: 'Onion / प्याज' },
  { id: 'Paddy', icon: '🌾', bi: 'Paddy / धान' },
  { id: 'Wheat', icon: '🌿', bi: 'Wheat / गेहूँ', secondary: true },
  { id: 'Cotton', icon: '☁️', bi: 'Cotton / कपास', secondary: true },
  { id: 'Mustard', icon: '🌼', bi: 'Mustard / सरसों', secondary: true }
];

const TOX_ORDER = { green: 0, blue: 1, yellow: 2, red: 3 };

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function formatCatalogueBrandTitle(product, productLabelFn = (p) => p?.brand || '') {
  if (!product) return '';
  const localized = String(productLabelFn ? productLabelFn(product) : product.brand || '').split(' (')[0].trim();
  const primary = localized || String(product.brand || '').trim();
  const rivals = Array.isArray(product.popular_brands) ? product.popular_brands : [];
  const rival = rivals.find((b) => {
    const clean = String(b || '').trim();
    return clean && clean.toLowerCase() !== String(product.brand || '').toLowerCase() && clean.toLowerCase() !== primary.toLowerCase() && clean.length <= 16;
  });
  return rival ? `${primary} / ${rival}` : primary;
}

function resolveProductRule(product, activeCrop, scopeAll) {
  const rules = Array.isArray(product?.approved_crops) ? product.approved_crops : [];
  if (!rules.length) return null;
  if (!scopeAll && activeCrop) {
    const exact = rules.find((r) => normalize(r.crop) === normalize(activeCrop));
    if (exact) return exact;
  }
  const byCrop = activeCrop ? rules.find((r) => normalize(r.crop) === normalize(activeCrop)) : null;
  return byCrop || rules[0];
}

function searchableHaystack(product) {
  const aliases = product.local_aliases || {};
  const parts = [
    product.brand,
    ...(product.popular_brands || []),
    product.active_ingredient,
    product.chemical,
    ...Object.values(product.localNames || {}),
    ...(aliases.hindi_hinglish || []),
    ...(aliases.bengali || []),
    ...(aliases.extra || []),
    ...(product.approved_crops || []).flatMap((r) => [r.crop, ...(r.target_pests || [])])
  ];
  return normalize(parts.filter(Boolean).join(' '));
}

export function filterAndSortShelfProducts({
  products = [],
  activeCrop = 'Potato',
  searchQuery = '',
  sortBy = 'recommended',
  scopeAll = false
} = {}) {
  const approvedOnly = scopeAll
    ? (Array.isArray(products) ? products : []).filter(
        (p) => !p.is_banned && p.status !== 'BANNED' && p.status !== 'RESTRICTED_TO_PCO' && (p.approved_crops || []).length > 0
      )
    : recommendVerifiedProducts(activeCrop, null, products);

  const cleanQ = normalize(searchQuery || '');
  const filtered = cleanQ
    ? approvedOnly.filter((p) => {
        const hay = searchableHaystack(p);
        return cleanQ.split(' ').filter(Boolean).every((tok) => hay.includes(tok));
      })
    : [...approvedOnly];

  const phiFor = (p) => {
    const r = resolveProductRule(p, activeCrop, scopeAll);
    const val = Number(r?.waiting_period_days);
    return Number.isFinite(val) ? val : 999;
  };
  const toxFor = (p) => TOX_ORDER[String(p.toxicity_color || 'yellow').toLowerCase()] ?? 2;

  if (sortBy === 'safest') {
    filtered.sort((a, b) => (toxFor(a) - toxFor(b)) || (phiFor(a) - phiFor(b)) || String(a.brand || '').localeCompare(String(b.brand || '')));
  } else if (sortBy === 'fastest_harvest') {
    filtered.sort((a, b) => (phiFor(a) - phiFor(b)) || (toxFor(a) - toxFor(b)) || String(a.brand || '').localeCompare(String(b.brand || '')));
  } else if (sortBy === 'alpha') {
    filtered.sort((a, b) => String(a.brand || '').localeCompare(String(b.brand || '')));
  } else if (scopeAll) {
    filtered.sort((a, b) => (toxFor(a) - toxFor(b)) || String(a.brand || '').localeCompare(String(b.brand || '')));
  }

  return filtered;
}

export function renderShelfResultsHtml({
  products = [],
  activeCrop = 'Potato',
  searchQuery = '',
  sortBy = 'recommended',
  scopeAll = false,
  strings = {},
  cropLabel = (c) => c,
  productLabel = (p) => p.brand,
  brandHeadline = null,
  tankLiters = 15
} = {}) {
  const t = strings;
  const list = filterAndSortShelfProducts({ products, activeCrop, searchQuery, sortBy, scopeAll });

  if (!list.length) {
    return `
      <div class="shelf-empty-card">
        <p>${esc(t.shelfNoMatches || 'No verified medicines match your search.')}</p>
        ${searchQuery ? `<button class="btn ghost" data-act="clearShelfSearch" type="button">${esc(t.shelfClearSearch || 'Clear Search')}</button>` : ''}
      </div>
    `;
  }

  const tank = Number(tankLiters) || 15;
  return list.map((p) => {
    const rule = resolveProductRule(p, activeCrop, scopeAll);
    const pests = (rule?.target_pests || []).slice(0, 2).join(', ');
    const unitStr = rule ? (t.units?.[rule.unit] || rule.unit) : '';
    const tankTotal = rule ? Math.round(Number(rule.dose_per_liter || 0) * tank * 10) / 10 : null;
    const toxColor = String(p.toxicity_color || 'yellow').toLowerCase();
    const title = brandHeadline ? brandHeadline(p) : formatCatalogueBrandTitle(p, productLabel);
    const cropTarget = rule?.crop || activeCrop;
    return `
      <button class="shelf-product-card shelf-med-card is-tox-${esc(toxColor)}" data-act="pickShelfProduct" data-id="${esc(p.id)}" data-crop="${esc(cropTarget)}" type="button">
        <span class="shelf-tox-stripe ${esc(toxColor)}" aria-hidden="true"></span>
        <span class="shelf-tox-diamond ${esc(toxColor)}" title="${esc(p.toxicity_triangle || '')}" aria-hidden="true"></span>
        <div class="shelf-med-body">
          <div class="shelf-med-head">
            <strong class="shelf-med-title">${esc(title)}</strong>
            ${scopeAll && rule?.crop ? `<span class="shelf-crop-tag">🌱 ${esc(cropLabel(rule.crop))}</span>` : ''}
          </div>
          <small class="shelf-med-chem">${esc(p.active_ingredient || p.chemical || '')}</small>
          <div class="shelf-med-meta">
            ${rule ? `<span class="shelf-meta-pill is-dose">${rule.dose_per_liter} ${esc(unitStr)}/${esc(t.literShort || 'L')} · ${tankTotal}${esc(unitStr)}/${tank}${esc(t.literShort || 'L')}</span>` : ''}
            ${rule ? `<span class="shelf-meta-pill is-wait">⏳ ${esc(t.waitWord || 'Wait')} ${rule.waiting_period_days} ${esc(t.days || 'd')}</span>` : ''}
            ${p.bee_toxic ? `<span class="shelf-meta-pill is-bee">🐝 ${esc(t.eveningWord || 'Evening')}</span>` : ''}
          </div>
          ${pests ? `<span class="shelf-pests">🎯 ${esc(pests)}</span>` : ''}
        </div>
        <span class="shelf-arrow" aria-hidden="true">→</span>
      </button>
    `;
  }).join('');
}

export function renderShelfView({
  products = [],
  activeCrop = 'Potato',
  searchQuery = '',
  sortBy = 'recommended',
  scopeAll = false,
  strings = {},
  cropLabel = (c) => c,
  productLabel = (p) => p.brand,
  brandHeadline = null,
  tankLiters = 15
}) {
  const t = strings;
  const filteredList = filterAndSortShelfProducts({ products, activeCrop, searchQuery, sortBy, scopeAll });
  const primaryCrops = SHELF_CROPS.filter((c) => !c.secondary);
  const secondaryCrops = SHELF_CROPS.filter((c) => c.secondary);

  const countTitle = scopeAll
    ? (t.verifiedCatalogueCount || 'All Verified Medicines ({count})').replace('{count}', String(filteredList.length))
    : (t.verifiedLabelsCount || '{crop} — Verified Labels ({count})')
        .replace('{crop}', cropLabel(activeCrop))
        .replace('{count}', String(filteredList.length));

  const sorts = [
    { id: 'recommended', label: t.shelfSortRecommended || 'Recommended' },
    { id: 'safest', label: t.shelfSortSafest || 'Safest First' },
    { id: 'fastest_harvest', label: t.shelfSortFastestHarvest || 'Fastest Harvest' },
    { id: 'alpha', label: t.shelfSortAlpha || 'A–Z Brand' }
  ];

  return `
    <section class="crops-page" aria-label="${esc(t.cropShelfTitle || 'Crop Medicine Shelf')}">
      <div class="page-head">
        <h2>🌱 ${esc(t.cropShelfTitle || 'Visual Crop & Medicine Shelf')}</h2>
        <button class="icon-btn" data-act="new" aria-label="${esc(t.close || 'Close')}" type="button">✕</button>
      </div>

      <div class="crop-shelf-grid crop-grid-2col" role="group" aria-label="${esc(t.navCrops || 'Select crop')}">
        ${primaryCrops.map((c) => `
          <button class="crop-tile ${!scopeAll && activeCrop === c.id ? 'active' : ''}" data-act="pickShelfCrop" data-crop="${c.id}" type="button" aria-pressed="${!scopeAll && activeCrop === c.id}">
            <span class="crop-ico-badge" aria-hidden="true">${c.icon}</span>
            <span class="crop-tile-labels">
              <strong>${esc(cropLabel(c.id))}</strong>
              <small>${esc(c.bi)}</small>
            </span>
          </button>
        `).join('')}
      </div>

      ${secondaryCrops.length ? `
        <div class="crop-more-row" aria-label="${esc(t.moreCropsLabel || 'More Crops')}">
          ${secondaryCrops.map((c) => `
            <button class="crop-chip-mini ${!scopeAll && activeCrop === c.id ? 'active' : ''}" data-act="pickShelfCrop" data-crop="${c.id}" type="button" aria-pressed="${!scopeAll && activeCrop === c.id}">
              <span aria-hidden="true">${c.icon}</span>
              <span>${esc(cropLabel(c.id))}</span>
            </button>
          `).join('')}
        </div>
      ` : ''}

      <div class="shelf-catalogue-tools">
        <div class="shelf-search-wrap">
          <span class="shelf-search-ico" aria-hidden="true">🔍</span>
          <input
            id="shelfSearchInput"
            class="shelf-search-input"
            type="search"
            value="${esc(searchQuery)}"
            placeholder="${esc(t.shelfSearchPlaceholder || 'Search brand, rival brand, pest, or chemical…')}"
            aria-label="${esc(t.shelfSearchPlaceholder || 'Search medicines')}"
            autocomplete="off"
          >
          <button id="shelfClearBtn" class="shelf-clear-btn" data-act="clearShelfSearch" type="button" ${searchQuery ? '' : 'hidden'} aria-label="${esc(t.shelfClearSearch || 'Clear Search')}">✕</button>
        </div>

        <div class="shelf-controls-row">
          <div class="shelf-scope-pills" role="group">
            <button class="shelf-ctrl-pill ${!scopeAll ? 'active' : ''}" data-act="setShelfScope" data-scope="crop" type="button">${esc(t.shelfScopeCrop || 'This Crop')}</button>
            <button class="shelf-ctrl-pill ${scopeAll ? 'active' : ''}" data-act="setShelfScope" data-scope="all" type="button">${esc(t.shelfScopeAll || 'All Medicines')}</button>
          </div>
          <div class="shelf-sort-pills" role="group">
            ${sorts.map((s) => `
              <button class="shelf-ctrl-pill ${sortBy === s.id ? 'active' : ''}" data-act="setShelfSort" data-sort="${s.id}" type="button">${esc(s.label)}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <h3 class="shelf-sub" id="shelfCountHeading">${esc(countTitle)}</h3>

      <div class="shelf-products" id="shelfResultsHost">
        ${renderShelfResultsHtml({ products, activeCrop, searchQuery, sortBy, scopeAll, strings: t, cropLabel, productLabel, brandHeadline, tankLiters })}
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
