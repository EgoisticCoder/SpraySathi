/**
 * Spray Sathi — Zero-Dependency <kisan-avatar> Web Component & Toxicity Triangle Renderer.
 *
 * Uses the 5 static 2D WebP mascot portraits in `brand/avatar/` for both
 * male and female farmers (`{gender}-{state}.webp`), smoothly crossfading (150ms)
 * with pure CSS + WebAudio dynamics:
 *  - idle: gentle 3s breathing scale
 *  - listening: live mic-volume-reactive emerald ripple rings (--lvl)
 *  - thinking: rotating dashed green arc
 *  - speaking: subtle TTS-synced mouth/scale bounce + soundwave bars
 *  - danger: urgent pulsing crimson border + one-shot initial shake
 */

const AVATAR_STATES = ['idle', 'listening', 'thinking', 'speaking', 'danger'];
const preloaded = new Set();

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function normalizeAvatarState(raw) {
  const s = String(raw || 'idle').toLowerCase();
  if (s === 'danger_stop' || s === 'danger') return 'danger';
  return AVATAR_STATES.includes(s) ? s : 'idle';
}

export function normalizeGender(raw) {
  return String(raw || '').toLowerCase() === 'male' ? 'male' : 'female';
}

export function preloadAvatarSet(gender = 'female') {
  if (typeof Image === 'undefined') return;
  const g = normalizeGender(gender);
  for (const state of AVATAR_STATES) {
    const src = `./brand/avatar/${g}-${state}.webp`;
    if (preloaded.has(src)) continue;
    preloaded.add(src);
    const img = new Image();
    img.src = src;
  }
}

const BaseHtmlElement = typeof HTMLElement === 'function' ? HTMLElement : class {};

export class KisanAvatar extends BaseHtmlElement {
  static get observedAttributes() {
    return ['state', 'gender', 'label', 'level'];
  }

  constructor() {
    super();
    this._built = false;
    this._lastGender = '';
    this._lastState = '';
  }

  connectedCallback() {
    this._render();
  }

  attributeChangedCallback() {
    this._render();
  }

  _render() {
    const state = normalizeAvatarState(this.getAttribute('state'));
    const gender = normalizeGender(this.getAttribute('gender'));
    const label = this.getAttribute('label') || 'Kisan Sathi';
    const level = this.getAttribute('level');

    if (level != null) {
      this.style.setProperty('--lvl', String(level));
    }

    preloadAvatarSet(gender);

    if (!this._built) {
      this._built = true;
      this.classList.add('kisan-avatar-wrap');
      this.innerHTML = `
        <div class="avatar-stage">
          <div class="avatar-ring r1" aria-hidden="true"></div>
          <div class="avatar-ring r2" aria-hidden="true"></div>
          <div class="avatar-wave-ring" aria-hidden="true"></div>
          <svg class="avatar-think-arc" viewBox="0 0 184 184" aria-hidden="true">
            <circle cx="92" cy="92" r="88" fill="none" stroke="#16A34A" stroke-width="4" stroke-dasharray="14 10" stroke-linecap="round"/>
          </svg>
          <div class="avatar-frame" role="img" aria-label="${esc(label)}">
            ${AVATAR_STATES.map((st) => `
              <img class="ka-img" data-ka-state="${st}" src="./brand/avatar/${gender}-${st}.webp" alt="" width="352" height="352" decoding="async">
            `).join('')}
          </div>
          <div class="avatar-speak-bars" aria-hidden="true">
            <i></i><i></i><i></i><i></i><i></i>
          </div>
          <span class="avatar-badge" aria-hidden="true">🌿</span>
        </div>
        <div class="avatar-status-pill" data-state="${state}">
          <span class="avatar-dot" aria-hidden="true"></span>
          <span class="avatar-pill-label">${esc(label)}</span>
        </div>
      `;
    } else if (this._lastGender !== gender) {
      this.querySelectorAll('.ka-img').forEach((img) => {
        const st = img.getAttribute('data-ka-state');
        if (st) img.setAttribute('src', `./brand/avatar/${gender}-${st}.webp`);
      });
    }

    this._lastGender = gender;
    this.setAttribute('data-avatar-state', state);

    // One-shot shake replay whenever entering danger state
    if (state === 'danger' && this._lastState !== 'danger') {
      const frame = this.querySelector('.avatar-frame');
      if (frame) {
        frame.classList.remove('danger-shake');
        void frame.offsetWidth;
        frame.classList.add('danger-shake');
      }
    }
    this._lastState = state;

    this.querySelectorAll('.ka-img').forEach((img) => {
      img.classList.toggle('is-active', img.getAttribute('data-ka-state') === state);
    });

    const frame = this.querySelector('.avatar-frame');
    if (frame) frame.setAttribute('aria-label', label);

    const pill = this.querySelector('.avatar-status-pill');
    if (pill) pill.setAttribute('data-state', state);
    const pillLbl = this.querySelector('.avatar-pill-label');
    if (pillLbl) pillLbl.textContent = label;

    const badge = this.querySelector('.avatar-badge');
    if (badge) {
      badge.textContent = state === 'listening'
        ? '🎤'
        : state === 'thinking'
          ? '🔍'
          : state === 'speaking'
            ? '🔊'
            : state === 'danger'
              ? '✋'
              : '🌿';
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('kisan-avatar')) {
  customElements.define('kisan-avatar', KisanAvatar);
}

export function renderAvatar(state = 'idle', statusLabel = 'Kisan Sathi', gender = 'female') {
  const safeState = normalizeAvatarState(state);
  const safeGender = normalizeGender(gender);
  return `<kisan-avatar state="${safeState}" gender="${safeGender}" label="${esc(statusLabel)}"></kisan-avatar>`;
}

const TRIANGLE_META = {
  red: {
    fill: '#D32F2F',
    stroke: '#7F1D1D',
    word: 'POISON',
    tier: 'Extremely Toxic (WHO Class Ia/Ib)',
    hi: 'अत्यंत विषैला (लाल)',
    bn: 'অত্যন্ত বিষাক্ত (লাল)',
    mr: 'अत्यंत विषारी (लाल)',
    te: 'అత్యంత విషపూరితం (ఎరుపు)',
    ta: 'மிக அதிக நச்சு (சிவப்பு)',
    en: 'Extremely Toxic (RED)'
  },
  yellow: {
    fill: '#FACC15',
    stroke: '#854D0E',
    word: 'POISON',
    tier: 'Highly Toxic (WHO Class II)',
    hi: 'अधिक विषैला (पीला)',
    bn: 'অত্যধিক বিষাক্ত (হলুদ)',
    mr: 'अती विषारी (पिवळा)',
    te: 'అధిక విషపూరితం (పసుపు)',
    ta: 'அதிக நச்சு (மஞ்சள்)',
    en: 'Highly Toxic (YELLOW)'
  },
  blue: {
    fill: '#1D4ED8',
    stroke: '#1E3A8A',
    word: 'DANGER',
    tier: 'Moderately Toxic (WHO Class III)',
    hi: 'मध्यम विषैला (नीला)',
    bn: 'মাঝারি বিষাক্ত (নীল)',
    mr: 'मध्यम विषारी (निळा)',
    te: 'మధ్యస్థ విషపూరితం (నీలం)',
    ta: 'மிதமான நச்சு (நீலம்)',
    en: 'Moderately Toxic (BLUE)'
  },
  green: {
    fill: '#15803D',
    stroke: '#064E3B',
    word: 'CAUTION',
    tier: 'Slightly Toxic (Class IV)',
    hi: 'कम विषैला (हरा)',
    bn: 'সামান্য বিষাক্ত (সবুজ)',
    mr: 'सौम्य विषारी (हिरवा)',
    te: 'తక్కువ విషపూరితం (ఆకుపచ్చ)',
    ta: 'குறைந்த நச்சு (பச்சை)',
    en: 'Slightly Toxic (GREEN)'
  }
};

export function getToxicityMeta(color = 'yellow') {
  const key = String(color || '').match(/\b(red|yellow|blue|green)\b/i)?.[1]?.toLowerCase() || 'yellow';
  return { key, ...(TRIANGLE_META[key] || TRIANGLE_META.yellow) };
}

/**
 * Official Indian Insecticides Rules color-coded Toxicity Triangle SVG + label card.
 */
export function renderToxicityTriangle(color = 'yellow', lang = 'en', rawLabel = '') {
  const meta = getToxicityMeta(color);
  const localizedTier = meta[lang] || meta.en;

  return `
    <div class="toxicity-banner" data-toxicity="${meta.key}" role="status" aria-label="${esc(localizedTier)}">
      <svg class="toxicity-diamond-svg" viewBox="0 0 80 80" width="60" height="60" aria-hidden="true">
        <polygon points="40,4 76,40 40,76 4,40" fill="#FFFFFF" stroke="#0F172A" stroke-width="3.5"/>
        <polygon points="8,40 72,40 40,73" fill="${meta.fill}" stroke="${meta.stroke}" stroke-width="1.5"/>
        <text x="40" y="34" text-anchor="middle" font-size="10.5" font-weight="900" fill="#0F172A" font-family="sans-serif">${esc(meta.word)}</text>
        ${meta.key === 'red' ? '<circle cx="40" cy="52" r="5" fill="#FFF"/><path d="M34 60 L46 53 M34 53 L46 60" stroke="#FFF" stroke-width="2"/>' : ''}
      </svg>
      <div class="toxicity-copy">
        <small>${esc(meta.word)} · ${esc(rawLabel || meta.tier)}</small>
        <strong>${esc(localizedTier)}</strong>
      </div>
    </div>
  `;
}
