/**
 * Spray Sathi — 20-Second Voice-First First-Run Onboarding (3 quick choices).
 *
 * Step 1: Language (Hindi, Bengali, Hinglish, English, Marathi, Telugu)
 * Step 2: Primary Crops (Visual Crop Cards)
 * Step 3: Default Sprayer Tank Size (15L / 16L / 20L)
 */

export const ONBOARDING_LANGS = [
  { code: 'hi', native: 'हिन्दी', english: 'Hindi' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali' },
  { code: 'hinglish', native: 'Hinglish', english: 'Hinglish' },
  { code: 'en', native: 'English', english: 'English' },
  { code: 'mr', native: 'मराठी', english: 'Marathi' },
  { code: 'te', native: 'తెలుగు', english: 'Telugu' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil' }
];

export const CROP_CARDS = [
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

export const QUICK_GATE_LANGS = [
  { code: 'hi', native: 'हिंदी', sub: 'Hindi' },
  { code: 'bn', native: 'বাংলা', sub: 'Bengali' },
  { code: 'mr', native: 'मराठी', sub: 'Marathi' },
  { code: 'te', native: 'తెలుగు', sub: 'Telugu' },
  { code: 'hinglish', native: 'Hinglish', sub: 'Hindi + English' },
  { code: 'en', native: 'English', sub: 'English' },
  { code: 'ta', native: 'தமிழ்', sub: 'Tamil' }
];

export const TANK_PRESETS = [15, 16, 20];

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

/**
 * Zero-Friction First-Open Gate:
 * Single clean screen of large native-script language buttons.
 * One tap sets the language, sets default 15L tank, and lands immediately on Home Voice Stage.
 */
export function renderFirstOpenLanguageGate(selectedLang = '') {
  const buttons = QUICK_GATE_LANGS.map((l, idx) => `
    <button class="lang-gate-btn ${selectedLang === l.code ? 'selected' : ''} ${idx === QUICK_GATE_LANGS.length - 1 && QUICK_GATE_LANGS.length % 2 === 1 ? 'is-wide' : ''}"
      data-act="quickPickLang" data-lang="${l.code}" type="button">
      <strong>${esc(l.native)}</strong>
      <span>${esc(l.sub)}</span>
    </button>
  `).join('');

  return `
    <div class="welcome-card welcome-gate" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
      <div class="gate-brand">
        <img class="gate-avatar" src="./brand/avatar/female-idle.webp" alt="" width="64" height="64">
        <div>
          <span class="gate-eyebrow">SPRAY SATHI · स्प्रे साथी</span>
          <h2 id="welcomeTitle">अपनी भाषा चुनें · Choose Language</h2>
        </div>
      </div>
      <div class="lang-gate-grid">${buttons}</div>
      <p class="gate-foot">100% Offline • Zero Login • 15L Default Tank</p>
    </div>
  `;
}

export function renderOnboardingModal({ step, draft, strings, cropLabelFn, micSupported }) {
  const t = strings;
  const langOptions = ONBOARDING_LANGS.map((l) => `
    <button class="ob-choice ob-lang ${draft.language === l.code ? 'selected' : ''}"
      data-act="obLang" data-lang="${l.code}" type="button" aria-pressed="${draft.language === l.code}">
      <strong>${esc(l.native)}</strong>
      <span>${esc(l.english)}</span>
    </button>
  `).join('');

  const cropOptions = CROP_CARDS.map((c) => {
    const selected = (draft.primaryCrops || []).includes(c.id);
    return `
      <button class="ob-choice ob-crop ${selected ? 'selected' : ''}"
        data-act="obCrop" data-crop="${c.id}" type="button" aria-pressed="${selected}">
        <span class="ob-ico" aria-hidden="true">${c.icon}</span>
        <strong>${esc(cropLabelFn(c.id))}</strong>
      </button>
    `;
  }).join('');

  const tankDesc = {
    10: t.tankSmallDesc || 'Small Tank',
    15: t.tankStdDesc || 'Standard Knapsack',
    16: t.tankBatteryDesc || 'Battery / Power',
    20: t.tankLargeDesc || 'Large Backpack'
  };

  const tankOptions = [10, 15, 16, 20].map((liters) => `
    <button class="ob-choice ob-tank ${Number(draft.defaultTankLiters) === liters ? 'selected' : ''}"
      data-act="obTank" data-tank="${liters}" type="button" aria-pressed="${Number(draft.defaultTankLiters) === liters}">
      <strong>${liters} ${esc(t.literShort || 'L')}</strong>
      <span>${esc(tankDesc[liters])}</span>
    </button>
  `).join('');

  return `
    <div class="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
      <div class="ob-top">
        <p class="eyebrow">🌾 ${esc(t.onboardTitle)}</p>
        <button class="ob-skip" data-act="obSkip" type="button">${esc(t.onboardSkip)}</button>
      </div>

      <div class="ob-progress" aria-hidden="true">
        <span class="${step >= 1 ? 'active' : ''}"></span>
        <span class="${step >= 2 ? 'active' : ''}"></span>
        <span class="${step >= 3 ? 'active' : ''}"></span>
      </div>

      ${step === 1 ? `
        <h2 id="welcomeTitle">${esc(t.onboardStep1)}</h2>
        <div class="ob-grid ob-grid-2">${langOptions}</div>
        <p class="ob-sub-label">👤 ${esc(t.mascotTitle || 'Companion Mascot (Character & Voice)')}</p>
        <div class="ob-grid ob-grid-2">
          <button class="ob-choice ob-gender ${draft.farmerGender !== 'male' ? 'selected' : ''}" data-act="obGender" data-gender="female" type="button" aria-pressed="${draft.farmerGender !== 'male'}">
            <img class="ob-avatar-thumb" src="./brand/avatar/female-idle.webp" alt="" width="44" height="44">
            <strong>👩 ${esc(t.mascotFemale || t.voiceFemale || 'Female Farmer')}</strong>
          </button>
          <button class="ob-choice ob-gender ${draft.farmerGender === 'male' ? 'selected' : ''}" data-act="obGender" data-gender="male" type="button" aria-pressed="${draft.farmerGender === 'male'}">
            <img class="ob-avatar-thumb" src="./brand/avatar/male-idle.webp" alt="" width="44" height="44">
            <strong>👨 ${esc(t.mascotMale || t.voiceMale || 'Male Farmer')}</strong>
          </button>
        </div>
      ` : step === 2 ? `
        <h2 id="welcomeTitle">${esc(t.onboardStep2)}</h2>
        <div class="ob-grid ob-grid-3">${cropOptions}</div>
      ` : `
        <h2 id="welcomeTitle">${esc(t.onboardStep3)}</h2>
        <div class="ob-grid ob-grid-2">${tankOptions}</div>
      `}

      <div class="ob-actions">
        ${micSupported ? `<button class="btn ghost ob-voice-btn" data-act="obSpeak" type="button">🎤 ${esc(t.speakBtn)}</button>` : ''}
        ${step > 1 ? `<button class="btn ghost" data-act="obBack" type="button">←</button>` : ''}
        ${step < 3
          ? `<button class="btn primary ob-next" data-act="obNext" type="button">${esc(t.onboardNext)}</button>`
          : `<button class="btn primary ob-next" data-act="obSave" type="button">${esc(t.onboardDone)}</button>`}
      </div>
    </div>
  `;
}
