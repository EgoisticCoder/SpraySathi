/**
 * Spray Sathi — Live "Judge X-Ray" Neuro-Symbolic Audit Store & Drawer (`js/xray.js`).
 *
 * Separates every interaction into explicit safety Zones and 2 observable stages:
 *   Zone: ZONE_1_DETERMINISTIC | ZONE_2_BOUNDED_FIELD_QA | ZONE_3_HARD_REFUSAL
 *   Stage 1 (AI / Input): Speech/QR/OCR provider, raw transcript/QR, phonetic match & confidence
 *   Stage 2 (Deterministic / Zero-LLM): record_id, moa_group, source_citation, exact formula, guardrail
 */

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function formatZoneBadge(zone = 'IDLE') {
  switch (zone) {
    case 'ZONE_1_DETERMINISTIC':
      return { code: 'ZONE_1_DETERMINISTIC', short: 'ZONE 1 · DETERMINISTIC CHEMISTRY', cls: 'is-zone1' };
    case 'ZONE_2_BOUNDED_FIELD_QA':
      return { code: 'ZONE_2_BOUNDED_FIELD_QA', short: 'ZONE 2 · BOUNDED FIELD Q&A', cls: 'is-zone2' };
    case 'ZONE_2_VISUAL_TRIAGE_CLUE':
      return { code: 'ZONE_2_VISUAL_TRIAGE_CLUE', short: 'ZONE 2 · VISUAL TRIAGE CLUE (NO DOSE)', cls: 'is-zone2' };
    case 'ZONE_3_HARD_REFUSAL':
      return { code: 'ZONE_3_HARD_REFUSAL', short: 'ZONE 3 · HARD SAFETY REFUSAL', cls: 'is-zone3' };
    default:
      return { code: 'IDLE', short: 'READY · ZERO-LLM KERNEL', cls: '' };
  }
}

export function createXrayStore() {
  const initialEnabled = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('xray') === '1'
    : false;

  return {
    enabled: initialEnabled,
    collapsed: false,
    zone: 'IDLE',
    stage1: {
      provider: 'Ready',
      rawInput: '—',
      phoneticNormalized: '—',
      confidence: null
    },
    stage2: {
      recordId: '—',
      moaGroup: '—',
      citation: '—',
      formula: '—',
      guardrail: 'IDLE'
    },
    events: []
  };
}

export function renderXrayDrawer(xray) {
  if (!xray?.enabled) return '';
  const s1 = xray.stage1 || {};
  const s2 = xray.stage2 || {};
  const zoneMeta = formatZoneBadge(xray.zone);
  const status = String(s2.guardrail || 'IDLE');
  const statusClass = status.includes('BLOCK') || status.includes('REFUSAL')
    ? 'is-danger'
    : status.includes('WARN') || status.includes('STRIP')
      ? 'is-warn'
      : status === 'PASS'
        ? 'is-pass'
        : '';

  return `
    <aside class="xray-drawer ${xray.collapsed ? 'is-collapsed' : ''}" aria-label="Judge X-Ray Neuro-Symbolic Audit">
      <div class="xray-head">
        <strong>🔬 JUDGE X-RAY • ${esc(zoneMeta.short)}</strong>
        <span class="xray-badge ${statusClass}">${esc(status)}</span>
        <button class="xray-btn" data-act="xrayCollapse" type="button">${xray.collapsed ? 'Expand' : 'Hide'}</button>
        <button class="xray-btn" data-act="xrayClose" type="button">✕</button>
      </div>
      ${xray.collapsed ? '' : `
        <div class="xray-zone-bar ${zoneMeta.cls}">Active Zone: <code>${esc(xray.zone || 'IDLE')}</code></div>
        <div class="xray-grid">
          <div class="xray-col">
            <h4>STAGE 1 • AI / INPUT (ZERO DOSE MATH)</h4>
            <ul>
              <li><span>Provider:</span> <b>${esc(s1.provider)}</b></li>
              <li><span>Raw Input:</span> <code>${esc(s1.rawInput)}</code></li>
              <li><span>Phonetic Key:</span> <code>${esc(s1.phoneticNormalized)}</code></li>
              <li><span>Confidence:</span> <b>${s1.confidence != null ? `${Math.round(Number(s1.confidence) * 100)}%` : '—'}</b></li>
            </ul>
          </div>
          <div class="xray-col">
            <h4>STAGE 2 • DETERMINISTIC / ZERO-LLM KERNEL</h4>
            <ul>
              <li><span>Record ID:</span> <code>${esc(s2.recordId)}</code></li>
              <li><span>MoA Group:</span> <b>${esc(s2.moaGroup)}</b></li>
              <li><span>Citation:</span> <b>${esc(s2.citation)}</b></li>
              <li><span>Formula:</span> <code>${esc(s2.formula)}</code></li>
              <li><span>Guardrail:</span> <b class="xray-badge ${statusClass}">${esc(status)}</b></li>
            </ul>
          </div>
        </div>
      `}
    </aside>
  `;
}
