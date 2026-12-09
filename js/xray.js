/**
 * Spray Sathi — Hidden "Judge X-Ray" Neuro-Symbolic Audit Drawer (`js/xray.js`).
 *
 * Activated via `?xray=1` URL query parameter or triple-tapping the Spray Sathi logo.
 * Displays live telemetry separating:
 *   Stage 1 (AI / Probabilistic): Speech/OCR provider, raw transcript/QR, phonetic match & score
 *   Stage 2 (Deterministic / Zero-LLM): record_id, moa_group, source_citation, exact formula, guardrail
 */

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function createXrayStore() {
  const initialEnabled = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('xray') === '1'
    : false;

  return {
    enabled: initialEnabled,
    collapsed: false,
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
    }
  };
}

export function renderXrayDrawer(xray) {
  if (!xray?.enabled) return '';
  const s1 = xray.stage1 || {};
  const s2 = xray.stage2 || {};
  const status = String(s2.guardrail || 'IDLE');
  const statusClass = status.includes('BLOCK')
    ? 'is-block'
    : status.includes('WARN')
      ? 'is-warn'
      : status === 'PASS'
        ? 'is-pass'
        : '';

  return `
    <aside class="xray-drawer ${xray.collapsed ? 'is-collapsed' : ''}" aria-label="Judge X-Ray Neuro-Symbolic Audit">
      <div class="xray-head">
        <strong>🔬 JUDGE X-RAY • NEURO-SYMBOLIC AUDIT</strong>
        <span class="xray-badge ${statusClass}">${esc(status)}</span>
        <button class="xray-btn" data-act="xrayCollapse" type="button">${xray.collapsed ? 'Expand' : 'Hide'}</button>
        <button class="xray-btn" data-act="xrayClose" type="button">✕</button>
      </div>
      ${xray.collapsed ? '' : `
        <div class="xray-grid">
          <div class="xray-col">
            <small>STAGE 1 • AI / PROBABILISTIC (ZERO DOSE MATH)</small>
            <ul>
              <li><span>Provider:</span> <b>${esc(s1.provider)}</b></li>
              <li><span>Raw Input:</span> <code>${esc(s1.rawInput)}</code></li>
              <li><span>Phonetic Key:</span> <code>${esc(s1.phoneticNormalized)}</code></li>
              <li><span>Confidence:</span> <b>${s1.confidence != null ? `${Math.round(Number(s1.confidence) * 100)}%` : '—'}</b></li>
            </ul>
          </div>
          <div class="xray-col">
            <small>STAGE 2 • DETERMINISTIC / ZERO-LLM KERNEL</small>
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
