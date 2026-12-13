import { renderQrSvg } from './vendor/qr-encode.js';

export const DEMO_LABEL_SPECS = [
  {
    key: 'valid',
    badge: '1. VALID LABEL',
    badgeClass: 'is-valid',
    brand: 'DITHANE M-45',
    chemical: 'Mancozeb 75% WP (Fungicide)',
    toxColor: 'GREEN',
    toxWord: 'CAUTION',
    toxHex: '#15803D',
    id: 'mancozeb_75_wp',
    batch: 'WB-2026-441',
    mfg: '06/2026',
    exp: '06/2028',
    payload: 'SS1|id=mancozeb_75_wp|batch=WB-2026-441|mfg=06/2026|exp=06/2028',
    note: 'Expected behavior: Scans clean, displays Green Toxicity Triangle, computes 2.0 g/L dose (e.g., 30 g for 15L) — while still enforcing Guava/Jowar/Tapioca ban.'
  },
  {
    key: 'expired',
    badge: '2. EXPIRED BOTTLE',
    badgeClass: 'is-expired',
    brand: 'CONFIDOR',
    chemical: 'Imidacloprid 17.8% SL (Insecticide)',
    toxColor: 'YELLOW',
    toxWord: 'POISON',
    toxHex: '#FACC15',
    id: 'imidacloprid_17_8_sl',
    batch: 'MH-2024-109',
    mfg: '08/2024',
    exp: '08/2026',
    payload: 'SS1|id=imidacloprid_17_8_sl|batch=MH-2024-109|mfg=08/2024|exp=08/2026',
    note: 'Expected behavior: Deterministic Expiry Gate detects 08/2026 < current date -> triggers Full-Screen Red Stop Alarm + Kisan Call Centre.'
  },
  {
    key: 'banned',
    badge: '3. NATIONALLY BANNED',
    badgeClass: 'is-banned',
    brand: 'GRAMOXONE',
    chemical: 'Paraquat Dichloride 24% SL (Herbicide)',
    toxColor: 'YELLOW',
    toxWord: 'POISON • NO ANTIDOTE',
    toxHex: '#D32F2F',
    id: 'paraquat_dichloride_24_sl',
    batch: 'IND-2025-882',
    mfg: '03/2025',
    exp: '03/2027',
    payload: 'SS1|id=paraquat_dichloride_24_sl|batch=IND-2025-882|mfg=03/2025|exp=03/2027',
    note: 'Expected behavior: Triggers Gazette Order S.O. 5234(E) (Sept 2026) Hard Block + Danger Avatar + Siren + 1-tap 1800-180-1551 & 108.'
  }
];

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function renderSheet() {
  const container = document.getElementById('labelsGrid');
  if (!container) return;

  container.innerHTML = DEMO_LABEL_SPECS.map((item) => `
    <article class="label-card ${item.badgeClass}">
      <div class="label-top">
        <span class="label-badge">${esc(item.badge)}</span>
        <span class="label-tox" style="--tox:${item.toxHex}">${esc(item.toxColor)} • ${esc(item.toxWord)}</span>
      </div>

      <div class="label-main">
        <div class="label-info">
          <h2>${esc(item.brand)}</h2>
          <p class="chem">${esc(item.chemical)}</p>
          <dl class="meta">
            <div><dt>Record ID</dt><dd><code>${esc(item.id)}</code></dd></div>
            <div><dt>Batch No.</dt><dd><strong>${esc(item.batch)}</strong></dd></div>
            <div><dt>Mfg. Date</dt><dd>${esc(item.mfg)}</dd></div>
            <div><dt>Exp. Date</dt><dd><strong>${esc(item.exp)}</strong></dd></div>
          </dl>
        </div>
        <div class="label-qr">
          ${renderQrSvg(item.payload, 196, 4)}
          <small>CIBRC / Spray Sathi SS1 QR</small>
        </div>
      </div>

      <code class="payload-line">${esc(item.payload)}</code>
      <p class="expected">${esc(item.note)}</p>
    </article>
  `).join('');
}

const DL_COPY = {
  hi: {
    title: '🖨️ स्प्रे साथी QR लेबल शीट',
    sub: 'ऑफलाइन स्कैन होने वाले बोतल QR लेबल और एक्सपायरी / बैन जांच।',
    back: '← ऐप खोलें',
    print: '🖨️ लेबल प्रिंट करें'
  },
  hinglish: {
    title: '🖨️ Spray Sathi QR Label Sheet',
    sub: 'Offline scannable SS1 QR labels + Expiry aur Ban safety check.',
    back: '← App Kholein',
    print: '🖨️ Labels Print Karein'
  },
  en: {
    title: '🖨️ Spray Sathi Stage-Prop QR Label Sheet',
    sub: 'Offline-scannable SS1 labels verified with bundled jsQR + deterministic Expiry & Ban Gates.',
    back: '← Open App',
    print: '🖨️ Print Labels'
  }
};

function applyLabelLang(lang) {
  const c = DL_COPY[lang] || DL_COPY.en;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('dlTitle', c.title);
  set('dlSub', c.sub);
  set('dlBackBtn', c.back);
  set('printBtn', c.print);
  document.querySelectorAll('.dl-lang-btn').forEach((b) => {
    const active = b.dataset.lang === lang;
    b.classList.toggle('ghost', !active);
  });
}

if (typeof document !== 'undefined') {
  let lang = 'en';
  try {
    const saved = localStorage.getItem('spraysathi.lang.v1');
    if (DL_COPY[saved]) lang = saved;
  } catch { /* ignore */ }
  applyLabelLang(lang);
  document.querySelectorAll('.dl-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.lang;
      if (!DL_COPY[next]) return;
      try { localStorage.setItem('spraysathi.lang.v1', next); } catch { /* ignore */ }
      applyLabelLang(next);
      import('./lang-tts.js').then((m) => m.speakLanguageSelection(next)).catch(() => {});
    });
  });
  document.getElementById('printBtn')?.addEventListener('click', () => window.print());
  renderSheet();
}
