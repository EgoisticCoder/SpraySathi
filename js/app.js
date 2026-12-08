/**
 * Spray Sathi — voice-first spray assistant for Indian smallholder farmers.
 *
 * Design rules encoded here:
 *  - No text inputs. Speech, or a giant button, is the only input.
 *  - Doses come only from data/pesticides.json, never from a language model.
 *  - Voice slots are preserved through wind / engine noise.
 *  - A wrong or banned chemical is treated as a safety event, not a result page.
 */

import { LANGS, STRINGS, getLang, fmt } from './i18n.js';
import {
  parseUtterance,
  mergeSlots,
  parseYesNo,
  recommendProducts,
  computeDose,
  formatNumber,
  safeHarvestDate
} from './nlu.js';
import * as S from './speech.js';
import * as N from './notifications.js';
import { decodeQr, parseSprayQr, expiryStatus } from './scanner.js';
import { resistanceRisk } from './diary.js';
import { weatherAdvisory } from './weather-advisory.js';
import { emergencyCard } from './sos.js';
import { shareResult } from './share-card.js';
import { shelfMarkup } from './shelf.js';
import { installXray, showXray } from './xray.js';
import './avatar.js';

const KCC_DIAL = '18001801551';
const KCC_DISPLAY = '1800-180-1551';
const DIARY_KEY = 'spraysathi.diary.v2';
const LANG_KEY = 'spraysathi.lang.v1';

const WIND_UTTERANCE = 'Aalur jhulsa roger jonyo pandra liter tank';

const DEMOS = [
  { id: 'clear', icon: '✅', label: 'demo1', utterance: 'Dada, aalur jhulsa roger jonyo Dithane 15 liter tank-e koto debo?' },
  { id: 'ambiguous', icon: '📷', label: 'demo2', utterance: 'Aalur jhulsa roger jonyo holud oshudh, pandra liter tank e koto debo?' },
  { id: 'banned', icon: '🚨', label: 'demo3', utterance: 'Aalu mein blight ke liye lal dawa 15 liter pump mein kitna daalna hai?' },
  { id: 'diary', icon: '🔊', label: 'demo4' }
];

const stageEl = document.getElementById('stage');
const overlayEl = document.getElementById('overlay');
const toastEl = document.getElementById('toast');
const demoEl = document.getElementById('demo');

const state = {
  lang: 'en',
  phase: 'idle',
  products: [],
  referenceProducts: [],
  units: { cap_ml: 10, cap_g: 10, scoop_g: 15 },
  slots: emptySlots(),
  ambiguous: [],
  result: null,
  entry: null,
  question: null,
  interim: '',
  youSaid: '',
  diary: [],
  isDemo: false,
  demoVision: false,
  demoAutoPending: false,
  demoOpen: false,
  micSupported: S.recognitionSupported() || S.captureSupported(),
  greeted: false,
  session: 0,
  cameraState: 'idle',
  cameraBlockedByOrigin: false,
  scanState: 'idle',
  scanSource: '',
  scanInspection: null,
  expiryOverride: false,
  visionBusy: false,
  thinkingText: '',
  stream: null,
  meter: null,
  qrTimer: 0,
  capture: null,
  ynCapture: null,
  sirenStop: null,
  autoDialed: false,
  callStatus: '',
  server: { tts: false, stt: false, vision: false },
  voicePrefs: { gender: 'female', slow: false },
  farmerGender: 'female',
  dangerStop: false,
  sheet: null,
  installPrompt: null,
  notifPermission: N.permission()
};

const timers = { yn: 0, scan: 0, auto: 0, call: 0, think: 0, toast: 0 };
let xrayUpdate;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function emptySlots() {
  return { crop: null, tank: null, product: null, pest: null };
}

function pack() {
  return STRINGS[state.lang] || STRINGS.en;
}

function hasSecureBrowserContext() {
  return window.isSecureContext === true || location.protocol === 'https:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function unitLabel(unit) {
  return pack().units?.[unit] || unit;
}

function cropLabel(crop) {
  if (!crop) return '—';
  return pack().crops?.[crop] || crop;
}

function productLabel(product) {
  if (!product) return '';
  return product.localNames?.[state.lang] || product.localNames?.en || product.brand;
}

function clearTimer(name) {
  if (timers[name]) {
    clearTimeout(timers[name]);
    timers[name] = 0;
  }
}

function clearFlowTimers() {
  ['yn', 'scan', 'auto', 'call', 'think'].forEach(clearTimer);
}

function invalidate() {
  state.session += 1;
}

function stopMeter() {
  if (!state.meter) return;
  try {
    state.meter.stop();
  } catch {
    /* noop */
  }
  state.meter = null;
}

function stopCapture() {
  for (const key of ['capture', 'ynCapture']) {
    if (!state[key]) continue;
    try {
      state[key].stop();
    } catch {
      /* noop */
    }
    state[key] = null;
  }
}

function stopAudioInput() {
  stopMeter();
  stopCapture();
  S.stopRecognition();
  S.stopSpeech();
  clearFlowTimers();
  if (state.sirenStop) {
    try {
      state.sirenStop();
    } catch {
      /* noop */
    }
    state.sirenStop = null;
  }
  S.stopSiren();
}

function showToast(text, ms = 3400) {
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimer('toast');
  timers.toast = setTimeout(() => {
    toastEl.classList.remove('show');
  }, ms);
}

function setWaveLevel(level) {
  document.querySelector('kisan-avatar')?.setAttribute('level',String(level));
  const orb = stageEl.querySelector('.orb');
  if (orb) orb.style.setProperty('--lvl', String(Math.max(0.12, Math.min(1, level))));
}

function hello(text, opts = {}) {
  const avatar=document.querySelector('kisan-avatar');if(avatar)avatar.setAttribute('state','speaking');
  return S.speak(text, getLang(state.lang), { rate: state.voicePrefs.slow ? 0.85 : 0.95, pitch: state.voicePrefs.gender === 'male' ? 0.85 : 1.05, ...opts }).finally(()=>{if(avatar)avatar.setAttribute('state',state.dangerStop||state.phase==='banned'?'danger':state.phase==='thinking'?'thinking':state.phase==='listening'?'listening':'idle');});
}

function updateConnectivity() { const el=document.getElementById('connectivity'); if(el) el.textContent=navigator.onLine?'Online • Local safety math':'Offline Ready • 100% Local Safety Math'; }

function dateLabel(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(getLang(state.lang).locale, {
      day: 'numeric', month: 'short', year: 'numeric'
    });
  } catch {
    return '';
  }
}

function totalLabel(entry) {
  if (entry?.total == null) return '—';
  return `${formatNumber(entry.total)} ${unitLabel(entry.unit)}`;
}

function capsPhrase(dose) {
  const t = pack();
  const caps = dose?.caps;
  if (!caps) return '';
  if (caps.rounded != null) return `${t.nearly} ${caps.rounded} ${t.capsUnit}`;
  return `≈ ${caps.quarterText} ${t.capsUnit}`;
}

function doseLine(dose) {
  return `${formatNumber(dose.perLiter)} ${unitLabel(dose.unit)} × ${formatNumber(dose.tank)} L = ${formatNumber(dose.total)} ${unitLabel(dose.unit)}`;
}

function doseSpeech(dose, product, tank) {
  const t = pack();
  const spokenCaps = dose.caps ? (dose.caps.rounded ?? dose.caps.quarterText) : '';
  return fmt(t.speakDose, {
    product: productLabel(product),
    dose: formatNumber(dose.total),
    unit: unitLabel(dose.unit),
    tank: formatNumber(tank),
    caps: spokenCaps,
    phi: product.phiDays
  });
}

function confirmSentence(product, { scanned = false } = {}) {
  const t = pack();
  const crop = cropLabel(state.slots.crop);
  const tank = formatNumber(state.slots.tank);
  const prefix = scanned ? `${t.scanDone}. ` : '';
  const pest = state.slots.pest ? `, ${state.slots.pest}` : '';
  return `${prefix}${t.heard} ${productLabel(product)}, ${product.chemical}, ${crop}${pest}, ${tank} ${t.literWord}. ${t.confirmTail}`;
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

function loadPrefs() {
  try { state.voicePrefs = { ...state.voicePrefs, ...JSON.parse(localStorage.getItem('spraysathi.voice.v1') || '{}') }; } catch {}
  try { state.farmerGender=localStorage.getItem('spraysathi.farmer-gender.v1')||'female'; } catch {}
  window.addEventListener('online', updateConnectivity); window.addEventListener('offline', updateConnectivity);
  try {
    const lang = localStorage.getItem(LANG_KEY);
    if (lang && STRINGS[lang]) state.lang = lang;
  } catch {
    /* storage can be blocked */
  }
  try {
    const raw = localStorage.getItem(DIARY_KEY);
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) state.diary = parsed.slice(0, 30);
  } catch {
    state.diary = [];
  }
}

function persistDiary() {
  try {
    localStorage.setItem(DIARY_KEY, JSON.stringify(state.diary.slice(0, 30)));
  } catch {
    /* noop */
  }
}

function persistLang() {
  try {
    localStorage.setItem(LANG_KEY, state.lang);
  } catch {
    /* noop */
  }
}

function addDiary(entry) {
  state.diary = [entry, ...state.diary.filter((e) => e.id !== entry.id)].slice(0, 30);
  persistDiary();
  updateDiaryBadge();
  updateNotifyBadge();
}

function updateDiaryBadge() {
  const badge = document.getElementById('diaryCount');
  if (!badge) return;
  badge.textContent = String(state.diary.length);
  badge.hidden = state.diary.length === 0;
}

function updateNotifyBadge() {
  const badge = document.getElementById('notifyCount');
  const button = document.querySelector('.notify-btn');
  const due = N.dueReminders(state.diary).length;
  if (badge) {
    badge.textContent = String(due);
    badge.hidden = due === 0;
  }
  if (button) {
    const t = pack();
    button.setAttribute('aria-label', due ? `${t.reminders} · ${due}` : t.reminders);
    button.title = t.reminders;
  }
}

function checkDueReminders() {
  if (N.permission() !== 'granted' || !N.isEnabled()) return;
  const seen = N.seenIds();
  const fresh = N.upcomingReminders(state.diary, new Date(), 1).filter((entry) => !seen.has(entry.id));
  if (!fresh.length) return;
  const t = pack();
  const first = fresh[0];
  N.markSeen(fresh.map((entry) => entry.id));
  N.show(t.notifyTitle, {
    body: `${cropLabel(first.crop)} · ${first.product} — ${N.daysUntil(first.safeDateISO) === 1 ? 'Waiting period ends tomorrow' : t.dueToday}`,
    tag: `harvest-${first.id}`
  });
  if (!document.hidden) hello(`${cropLabel(first.crop)}. Your waiting period ends tomorrow. Harvest only when the printed label's waiting period has passed.`);
}

function latestChemical() {
  const entry = state.diary.find((item) => item.status !== 'banned');
  if (!entry) return 'No product recorded in the spray diary';
  const product = state.products.find((item) => item.id === entry.productId);
  return `${entry.product || product?.brand || 'Unknown product'}; active ingredient ${entry.chemical || product?.chemical || 'not recorded'}`;
}

async function poisonHelp() {
  const message = `Poison emergency. Move away from the spray and get help now. For eye exposure, rinse gently with clean running water for at least 15 minutes and remove contact lenses. For skin, remove contaminated clothes and wash with soap and plenty of water. If swallowed, rinse the mouth; do not induce vomiting and do not give anything to an unconscious person. For breathing trouble, collapse, or seizures, call emergency services now. Take the bottle label to a doctor. Last diary chemical: ${latestChemical()}.`;
  showToast(message, 14000);
  await hello(message, { rate: 0.84 });
}

function weatherCheck() {
  if (!navigator.geolocation) return showToast('Location is unavailable. Check a local forecast before spraying.', 6500);
  showToast('Checking the local 4-hour forecast…', 3000);
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    try {
      const query = new URLSearchParams({ latitude: String(coords.latitude), longitude: String(coords.longitude), hourly: 'precipitation_probability,wind_speed_10m', forecast_days: '1', timezone: 'auto' });
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`);
      if (!response.ok) throw new Error('forecast');
      const data = await response.json();
      const hours = data.hourly?.time || [];
      const now = Date.now();
      const indices = hours.map((time, i) => ({ at: new Date(time).getTime(), i })).filter((x) => x.at >= now && x.at <= now + 4 * 3600000);
      const rain = indices.reduce((max, x) => Math.max(max, Number(data.hourly.precipitation_probability?.[x.i] || 0)), 0);
      const wind = indices.reduce((max, x) => Math.max(max, Number(data.hourly.wind_speed_10m?.[x.i] || 0)), 0);
      const advisory=weatherAdvisory({rainProbability:rain,windKph:wind,beeToxic:Boolean(state.slots.product?.beeToxic)});
      const message = `${advisory.state}: ${advisory.reason}`;
      showToast(message, 9000);
      hello(message);
    } catch {
      const message = 'Weather forecast could not be reached. Do not rely on this check; look at the sky or local forecast.';
      showToast(message, 7500);
      hello(message);
    }
  }, () => showToast('Location permission was not granted. Check your local forecast before spraying.', 6500), { enableHighAccuracy: false, timeout: 10000, maximumAge: 900000 });
}

function checkTankMix() {
  const first = state.products.find((p) => p.id === document.getElementById('mixProductA')?.value);
  const second = state.products.find((p) => p.id === document.getElementById('mixProductB')?.value);
  if (!first || !second) return showToast('Choose both bottles before checking.', 4500);
  const same = String(first.chemical || '').trim().toLowerCase() === String(second.chemical || '').trim().toLowerCase();
  const message = same
    ? `Warning: both products list the same active ingredient, ${first.chemical}. Do not combine them; this duplicates the chemical. Ask an agriculture officer about resistance management.`
    : `Compatibility is unknown for ${first.brand} and ${second.brand}; this app has no verified rule for this pair. Do not tank-mix unless both printed labels explicitly allow it. Ask an agriculture officer.`;
  showToast(message, 11000);
  hello(message);
}

/* ------------------------------------------------------------------ */
/* Boot + rendering                                                    */
/* ------------------------------------------------------------------ */

async function loadProducts() {
  try {
    const response = await fetch('./data/pesticides.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    state.products = Array.isArray(data.products) ? data.products : [];
    state.units = { ...state.units, ...(data.meta?.units || {}) };
    render();
  } catch (error) {
    console.error('Label database failed to load', error);
    showToast('Could not load the label database. Start the app with "npm start".', 9000);
  }
}

async function loadProductReferences() {
  try {
    const response = await fetch('./data/product-identification.json');
    if (!response.ok) return;
    const data = await response.json();
    state.referenceProducts = Array.isArray(data.products) ? data.products : [];
  } catch {
    state.referenceProducts = [];
  }
}

const visualWords = {
  bn: { title: 'প্যাকেটের দৃশ্যমান পরিচয়', toxicity: 'বিষাক্ততার ত্রিভুজ', formulation: 'ধরন', green: 'সবুজ', blue: 'নীল', yellow: 'হলুদ', red: 'লাল' },
  hi: { title: 'पैकेट की दिखने वाली पहचान', toxicity: 'विषाक्तता त्रिकोण', formulation: 'बनावट', green: 'हरा', blue: 'नीला', yellow: 'पीला', red: 'लाल' },
  hinglish: { title: 'Packet par dikhti pehchaan', toxicity: 'Toxicity triangle', formulation: 'Type', green: 'Green', blue: 'Blue', yellow: 'Yellow', red: 'Red' },
  en: { title: 'Packet appearance check', toxicity: 'Toxicity triangle', formulation: 'Form', green: 'Green', blue: 'Blue', yellow: 'Yellow', red: 'Red' }
};

function identificationCard(product) {
  const key = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const productKey = key(product.chemical);
  const brandKey = key(product.brand);
  const record = state.referenceProducts.find((item) =>
    (productKey && key(item.active_ingredient) === productKey) ||
    (brandKey && (item.popular_brands || []).some((brand) => key(brand) === brandKey))
  );
  const visual = record?.visual_identification;
  if (!visual) return '';
  const lang = visualWords[state.lang] || visualWords.en;
  const triangle = String(visual.toxicity_triangle_color || '').match(/green|blue|yellow|red/i)?.[0]?.toLowerCase();
  const appearance = String(visual.formulation_appearance || record.active_ingredient || '');
  const formCode = appearance.match(/\bWP\b|wettable powder/i) ? 'WP' : appearance.match(/\bSC\b|suspension concentrate/i) ? 'SC' : appearance.match(/\bGR\b|granules/i) ? 'GR' : '';
  const formIcon = formCode === 'WP' ? '🛍️' : formCode === 'SC' ? '🧴' : formCode === 'GR' ? '🌾' : '📦';
  const formNames = { WP: { en: 'Powder', hi: 'पाउडर', bn: 'গুঁড়ো', hinglish: 'Powder' }, SC: { en: 'Liquid', hi: 'तरल', bn: 'তরল', hinglish: 'Liquid' }, GR: { en: 'Granules', hi: 'दाने', bn: 'দানা', hinglish: 'Granules' } };
  const formName = formNames[formCode]?.[state.lang] || appearance;
  const check = {bn:'প্যাকেটের সঙ্গে মিলিয়ে নিন',hi:'पैकेट से मिलाएँ',hinglish:'Packet par dekhkar confirm karo',en:'Check against the printed packet'}[state.lang] || 'Check against the printed packet';
  return `<aside class="visual-identity" aria-label="${esc(lang.title)}"><strong>${esc(lang.title)}</strong><div class="visual-chips"><span class="visual-chip">${formIcon} ${esc(lang.formulation)}: ${esc(formName)}</span>${triangle ? `<span class="visual-chip"><i class="toxicity-dot ${triangle}" aria-hidden="true"></i>${esc(lang.toxicity)}: ${esc(lang[triangle])}</span>` : ''}</div><small>${esc(check)}</small></aside>`;
}

async function loadHealth() {
  try {
    const response = await fetch('./api/health', { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    state.server = {
      tts: Boolean(data?.providers?.tts),
      stt: Boolean(data?.providers?.stt),
      vision: Boolean(data?.providers?.vision)
    };
    S.setCloudCapabilities(state.server);
    return data;
  } catch {
    state.server = { tts: false, stt: false, vision: false };
    S.setCloudCapabilities(state.server);
    return null;
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!secure) return;
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* Cached app files are optional; the app also runs as a regular website. */
  });
}

function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installPrompt = event;
    if (state.sheet) renderSheet();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    if (state.sheet) renderSheet();
  });
}

async function boot() {
  window.addEventListener('error',event=>{console.error('Spray Sathi runtime error',event.error||event.message);showBootFallback();});
  window.addEventListener('unhandledrejection',event=>{console.error('Spray Sathi rejected startup task',event.reason);});
  loadPrefs();
  bindEvents();
  buildLangBar();
  render();
  setupInstallPrompt();
  registerServiceWorker();
  S.initVoices();
  xrayUpdate=installXray();

  await Promise.all([loadProducts(), loadProductReferences(), loadHealth()]);
  render();
  checkDueReminders();
  updateNotifyBadge();

  setTimeout(() => {
    if (state.greeted || state.phase !== 'idle') return;
    state.greeted = true;
    hello(pack().greeting, { rate: 0.92 });
  }, 900);
}

function showBootFallback(){if(!stageEl)return;stageEl.innerHTML='<section class="hero boot-fallback"><h1>Spray Sathi</h1><p>The full screen could not start. Voice and bottle scan controls are available below.</p><button class="orb" data-act="talk" aria-label="Speak to Spray Sathi">🎙️<strong>Tap to speak</strong></button><button class="btn ghost" data-act="scanFromHome">📷 Open camera</button><button class="btn danger" data-act="poisonHelp">🆘 Poison help</button></section>';}

function buildLangBar() {
  const bar = document.getElementById('langs');
  if (!bar) return;
  bar.innerHTML = LANGS.map((lang) => `
    <button class="lang-chip${lang.code === state.lang ? ' active' : ''}"
      data-act="lang" data-lang="${lang.code}"
      aria-pressed="${lang.code === state.lang}" title="${esc(lang.english)}">
      ${esc(lang.name)}
    </button>
  `).join('');

  const active = bar.querySelector('.lang-chip.active');
  if (active) {
    bar.scrollLeft = Math.max(0, active.offsetLeft - bar.clientWidth / 2 + active.clientWidth / 2);
  }
}

function syncDemoUI() {
  if (!demoEl) return;
  demoEl.classList.toggle('open', state.demoOpen);
  const handle = demoEl.querySelector('.demo-handle');
  if (handle) handle.setAttribute('aria-expanded', String(state.demoOpen));
  document.body.classList.toggle('demo-open', state.demoOpen);
}

function render() {
  const t = pack();
  document.documentElement.lang = state.lang === 'hinglish' ? 'en' : state.lang;
  document.body.dataset.phase = state.phase;
  document.title = `Spray Sathi — ${t.tagline}`;

  const tagline = document.getElementById('tagline');
  if (tagline) tagline.textContent = t.tagline;
  const demoTitle = document.getElementById('demoTitle');
  if (demoTitle) demoTitle.textContent = t.demoTitle;
  const demoHint = document.getElementById('demoHint');
  if (demoHint) demoHint.textContent = t.demoHint;
  const windLabel = document.getElementById('windLabel');
  if (windLabel) windLabel.textContent = t.demoWind;
  const diaryBtn = document.querySelector('.diary-btn');
  if (diaryBtn) diaryBtn.setAttribute('aria-label', t.diaryTitle);

  const grid = document.getElementById('demoGrid');
  if (grid) {
    grid.innerHTML = DEMOS.map((demo) => `
      <button class="demo-btn" data-act="demo" data-demo="${demo.id}">
        <span class="demo-ico" aria-hidden="true">${demo.icon}</span>
        <span>${esc(t[demo.label])}</span>
      </button>
    `).join('');
  }

  updateDiaryBadge();
  updateNotifyBadge();
  syncDemoUI();
  if (state.sheet) renderSheet();
  stageEl.innerHTML = viewFor(state.phase);
  stageEl.querySelectorAll('button.orb[data-act="talk"]').forEach(button=>{
    button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();showToast('Opening microphone…',1800);try{startListening({question:state.question});}catch(error){console.error('Microphone start failed',error);showToast('Could not start the microphone. Check browser microphone permission, or tap a sample request.',7000);}});
  });
  const avatar=document.getElementById('kisanAvatar');if(avatar){avatar.setAttribute('gender',state.farmerGender||'female');avatar.setAttribute('state',state.dangerStop||state.phase==='banned'?'danger':['thinking','confirm'].includes(state.phase)?'thinking':state.phase==='listening'?'listening':'idle');}
  updateConnectivity();

  if (state.phase === 'vision') {
    overlayEl.hidden = false;
    overlayEl.innerHTML = cameraView();
    attachCamera();
  } else if (!overlayEl.hidden) {
    overlayEl.hidden = true;
    overlayEl.innerHTML = '';
  }
}

function viewFor(phase) {
  switch (phase) {
    case 'listening': return listeningView();
    case 'ask': return askView();
    case 'confirm': return confirmView();
    case 'thinking': return thinkingView();
    case 'safe': return safeView();
    case 'banned': return bannedView();
    case 'diary': return diaryView();
    case 'shelf': return `<section class="hero">${shelfMarkup(state.products,state.shelfCrop||null)}</section>`;
    case 'vision': return visionBackdropView();
    default: return idleView();
  }
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

const MIC_SVG = `
  <svg class="mic-svg" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3.2a3.1 3.1 0 0 1 3.1 3.1v5.6a3.1 3.1 0 0 1-6.2 0V6.3A3.1 3.1 0 0 1 12 3.2Z" fill="currentColor"/>
    <path d="M5.2 11.3a6.8 6.8 0 0 0 13.6 0M12 18.1v3M8.9 21.1h6.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

const waveHtml = `<span class="wave" aria-hidden="true">${Array.from({ length: 11 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>`;

function orbMarkup(visual, act, label, inner, extraClass = '') {
  return `
    <button class="orb ${extraClass}" data-state="${visual}" ${act ? `data-act="${act}"` : ''} aria-label="${esc(label)}">
      <span class="orb-halo" aria-hidden="true"></span>
      <span class="orb-halo h2" aria-hidden="true"></span>
      <span class="orb-face" aria-hidden="true">${inner}</span>
    </button>`;
}

function miniOrb(kind, glyph) {
  return `<div class="mini-orb" data-state="${kind}" aria-hidden="true"><span>${glyph}</span></div>`;
}

function recentCard() {
  const t = pack();
  const entry = state.diary.find((item) => item.status === 'safe');
  if (!entry) return '';
  const detail = entry.total != null
    ? `${totalLabel(entry)} · ${t.safeHarvest}: ${dateLabel(entry.safeDateISO)}`
    : t.blockedLog;
  return `
    <article class="recent-card">
      <div class="recent-head">
        <span>🧾 ${esc(t.recentSpray)}</span>
        <button class="mini-link" data-act="diary">${esc(t.viewDiary)} →</button>
      </div>
      <div class="recent-body">
        <strong>${esc(cropLabel(entry.crop))} · ${esc(entry.product)}</strong>
        <span>${esc(detail)}</span>
      </div>
    </article>`;
}

function idleView() {
  const t = pack();
  const options = state.products.filter((p) => p.status === 'approved').map((p) => `<option value="${esc(p.id)}">${esc(p.brand)}</option>`).join('');
  return `
    <section class="hero hero-idle">
      <div class="hero-copy">
        <p class="eyebrow">SPRAY SATHI</p>
        <p class="greeting">${esc(t.greeting)}</p>
      </div>
      ${orbMarkup('idle', 'talk', t.tap, `${MIC_SVG}${waveHtml}`)}
      <div class="sample-picker" aria-label="Tap a sample request"><strong>Can’t speak? Tap a sample</strong><button data-act="sampleRequest" data-sample="potato">🥔 Potato · blight</button><button data-act="sampleRequest" data-sample="tomato">🍅 Tomato · leaf spots</button><button data-act="sampleRequest" data-sample="chilli">🌶️ Chilli · pests</button></div>
      <div class="home-actions"><button class="btn ghost" data-act="scanFromHome">📷 Scan Bottle / QR</button><button class="btn ghost" data-act="mixCheck">🧪 Mix Check</button></div>
      <p class="tap-hint">${esc(t.tap)}</p>
      <button class="btn ghost camera-shortcut" data-act="scanFromHome">📷 ${esc(t.openCamera)}</button>
      <div class="field-tools" aria-label="Spray-time checks">
        <button class="btn ghost" data-act="weatherCheck">🌦️ Check next 4 hours</button>
        <button class="btn danger" data-act="poisonHelp">🆘 Poison first aid</button>
      </div>
      <details class="mix-check"><summary>🧪 Check two tank products</summary>
        <label>First bottle<select id="mixProductA"><option value="">Choose product</option>${options}</select></label>
        <label>Second bottle<select id="mixProductB"><option value="">Choose product</option>${options}</select></label>
        <button class="btn ghost" data-act="mixCheck">Check compatibility</button>
        <p>Only verified pair rules can clear a mix. If no rule is available, keep products separate and follow both labels.</p>
      </details>
      ${!hasSecureBrowserContext() ? `<p class="warn-box">🔒 ${esc(t.secureContextHint)}</p>` : ''}
      <p class="example">💡 ${esc(t.example)}</p>
      <p class="trust-row">
        <span class="trust-item"><span class="status-dot" aria-hidden="true"></span>${esc(state.server.tts ? t.naturalVoice : t.phoneVoice)}</span>
        <span class="trust-item">📶 ${esc(t.featureAvailability)}</span>
        <span class="trust-item">🛡️ ${esc(t.labelVerified)}</span>
      </p>
      <nav class="farmer-tabs" aria-label="Field tools"><button data-act="diary">📒<small>Diary</small></button><button data-act="openShelf">🌱<small>Crops</small></button><button data-act="weatherCheck">☀️<small>Weather</small></button></nav>
      ${!state.micSupported && hasSecureBrowserContext() ? `<p class="warn-box">🎤 ${esc(t.voiceUnsupported)}</p>` : ''}
      ${recentCard()}
    </section>`;
}

function listeningView() {
  const t = pack();
  const isDemo = state.isDemo;
  return `
    <section class="hero hero-listen">
      <span class="pill ${isDemo ? 'amber' : 'blue'}">
        <span class="live-dot" aria-hidden="true"></span>
        ${isDemo ? 'DEMO VOICE' : esc(t.listening)}
      </span>
      ${state.question ? `<p class="ask-text">${esc(state.question)}</p>` : `<p class="ask-text small">${esc(t.speakNow)}</p>`}
      ${orbMarkup('listening', 'stopListen', t.listening, `${waveHtml}<span class="orb-caption">${esc(t.speakNow)}</span>`)}
      <div class="live-transcript ${state.interim ? 'has-text' : ''}" id="liveTranscript" role="status">
        ${esc(state.interim || t.speakNow)}
      </div>
      <p class="example">💡 ${esc(t.example)}</p>
      <button class="btn ghost" data-act="stopListen">✕ ${esc(t.cancel)}</button>
    </section>`;
}

function askView() {
  const t = pack();
  const suggestions = recommendProducts(state.slots.crop, state.slots.pest, state.products);
  return `
    <section class="hero hero-ask">
      <div class="ask-bubble"><span aria-hidden="true">🌬️</span>
        <p>${esc(state.question || t.missingAll)}</p>
      </div>
      ${orbMarkup('ask', 'talk', t.tap, `<span class="orb-glyph">🎤</span>${waveHtml}`, 'compact')}
      <p class="tap-hint">${esc(t.tap)}</p>
      ${suggestions.length ? `<p class="suggestion-note">${esc(t.savedMatches)}</p><div class="suggestion-list">${suggestions.map((p) => `<button class="btn suggestion" data-act="suggestProduct" data-id="${esc(p.id)}">${esc(productLabel(p))}<small>${esc(p.chemical)}</small></button>`).join('')}</div>` : ''}
      <button class="btn ghost" data-act="new">↺ ${esc(t.newSpray)}</button>
    </section>`;
}

function thinkingView() {
  const t = pack();
  const label = state.thinkingText || t.thinking;
  return `
    <section class="hero hero-think">
      ${orbMarkup('thinking', '', label, `<span class="spinner" aria-hidden="true"></span><span class="orb-caption">${esc(label)}</span>`, 'compact')}
      <p class="ask-text">${esc(label)}…</p>
      <p class="example">🧾 ${esc(t.labelRule)}</p>
    </section>`;
}

function confirmView() {
  const t = pack();
  const { product, crop, tank, pest } = state.slots;
  if (!product) return idleView();
  return `
    <section class="confirm">
      ${orbMarkup('confirm', '', t.confirmStep, `${MIC_SVG}${waveHtml}`, 'compact')}
      <span class="pill amber">${esc(t.confirmStep)}</span>
      <h2 class="section-title">${esc(t.heard)}…</h2>

      <article class="match-card">
        <span class="match-icon" aria-hidden="true">🧪</span>
        <div>
          <small>${esc(t.chemical)}</small>
          <strong>${esc(productLabel(product))}</strong>
          <span>${esc(product.chemical)}${pest ? ` · ${esc(pest)}` : ''}</span>
        </div>
      </article>
      ${inspectionCard(state.scanInspection)}
      ${scannedExpiryExpired() && !state.expiryOverride ? '<button class="btn ghost" data-act="confirmExpiry">I checked the printed date; the scan was wrong</button>' : ''}

      ${identificationCard(product)}

      <div class="slots">
        <div class="slot">
          <span class="slot-ico" aria-hidden="true">🥔</span>
          <div><small>${esc(t.crop)}</small><strong>${esc(cropLabel(crop))}</strong></div>
        </div>
        <div class="slot">
          <span class="slot-ico" aria-hidden="true">🛢️</span>
          <div><small>${esc(t.tank)}</small><strong>${formatNumber(tank)} L</strong></div>
        </div>
      </div>

      <p class="confirm-tail">${esc(t.confirmTail)}</p>

      <div class="yesno">
        <button class="yn yes" data-act="yes"><span aria-hidden="true">👍</span><span>${esc(t.yes)}</span></button>
        <button class="yn no" data-act="no"><span aria-hidden="true">👎</span><span>${esc(t.no)}</span></button>
      </div>

      <div class="yn-live" id="ynLive" role="status" hidden></div>
      ${state.demoAutoPending ? `<p class="demo-auto">${esc(t.demoAuto)}</p>` : ''}

      <button class="btn ghost listen-yn" data-act="listenYesNo">🎤 ${esc(t.sayYesNo)}</button>

      ${state.youSaid ? `<p class="you-said"><span>${esc(t.youSaid)}</span> “${esc(state.youSaid)}”</p>` : ''}
      <button class="btn ghost" data-act="replay">🔊 ${esc(t.speakAgain)}</button>
    </section>`;
}

function safeView() {
  const t = pack();
  const result = state.result;
  if (!result?.dose) return idleView();
  const { product, crop, dose, entry } = result;
  const total = formatNumber(dose.total);
  const unit = unitLabel(dose.unit);
  const date = dateLabel(entry?.safeDateISO);
  const risk=resistanceRisk({...product,crop},state.diary,state.products);
  const repeatWarning = risk ? `${risk.message} Recent spray: ${dateLabel(risk.previous.createdAt)}. Verified different-group options: ${risk.alternatives.join(', ')||'Ask your local agriculture officer.'}` : '';
  const scoops = dose.scoops
    ? `${formatNumber(dose.scoops.exact)} ${t.scoopsUnit}`
    : '';
  return `
    <section class="result safe">
      <div class="result-head">
        ${miniOrb('safe', '✓')}
        <div class="result-title">
          <span class="pill green">✓ ${esc(t.labelVerified)}</span>
          <h2>${esc(productLabel(product))}</h2>
          <p class="sub">${esc(product.chemical)} · ${esc(cropLabel(crop))} · ${formatNumber(dose.tank)} L</p>
        </div>
      </div>

      <p class="rule-line">🧾 ${esc(t.labelRule)} · ${esc(doseLine(dose))}</p>
      ${repeatWarning ? `<p class="warn-box">⚠️ ${esc(repeatWarning)}</p>` : ''}

      <div class="cards">
        <article class="card dose">
          <span class="ico" aria-hidden="true">🧪</span>
          <small>${esc(t.doseTitle)}</small>
          <strong class="big">${total}<em>${esc(unit)}</em></strong>
          <span class="caps">${esc(capsPhrase(dose))}</span>
          <span class="math">${esc(doseLine(dose))}</span>
          ${scoops ? `<span class="math">≈ ${esc(scoops)}</span>` : ''}
        </article>

        <article class="card phi">
          <span class="ico" aria-hidden="true">📅</span>
          <small>${esc(t.phiTitle)}</small>
          <strong class="big">${product.phiDays}<em>${esc(t.days)}</em></strong>
          <span class="caps">${esc(t.safeHarvest)}:<br><b>${esc(date)}</b></span>
        </article>

        <article class="card safety">
          <span class="ico" aria-hidden="true">🧤</span>
          <small>${esc(t.safetyTitle)}</small>
          <ul>
            <li>${esc(t.safety1)}</li>
            <li>${esc(t.safety2)}</li>
            <li>${esc(t.safety3)}</li>
          </ul>
        </article>
      </div>

      <p class="cost">💰 ${esc(t.costLine)}</p>

      <div class="diary-card">
        <div class="diary-copy">
          <small>${esc(t.diaryTitle)}</small>
          <strong>${esc(cropLabel(crop))} · ${esc(productLabel(product))} · ${total} ${esc(unit)}</strong>
          <span>${esc(t.safeHarvest)}: ${esc(date)}</span>
        </div>
        <button class="spk" data-act="replay" aria-label="${esc(t.replay)}">🔊</button>
      </div>

      <div class="row-actions">
        <button class="btn ghost" data-act="showSOS">🆘 108 SOS</button><button class="btn ghost" data-act="shareCard">📲 Share card</button>
        <button class="btn ghost" data-act="replay">🔊 ${esc(t.speakAgain)}</button>
        <button class="btn primary" data-act="new">＋ ${esc(t.newSpray)}</button>
      </div>
    </section>`;
}

function bannedView() {
  const t = pack();
  const result = state.result;
  if (!result?.product) return idleView();
  const { product } = result;
  return `
    <section class="result banned">
      <div class="result-head">
        ${miniOrb('banned', '🚨')}
        <div class="result-title">
          <span class="pill red">${esc(t.bannedTag)}</span>
          <h2>${esc(t.bannedTitle)}</h2>
          <p class="sub">${esc(productLabel(product))} · ${esc(product.chemical)}</p>
        </div>
      </div>

      <p class="danger-text">${esc(t.bannedReason)}</p>

      <div class="call-card">
        <small>${esc(t.callKcc)}</small>
        <strong>${KCC_DISPLAY}</strong>
        <span>${esc(t.tollFree)}</span>
        <button class="btn danger" data-act="call">📞 ${esc(t.callKcc)}</button>
        <span class="calling" id="callStatus">${esc(state.callStatus)}</span>
      </div>

      <div class="row-actions">
        <button class="btn ghost" data-act="replay">🔊 ${esc(t.speakAgain)}</button>
        <button class="btn primary" data-act="new">＋ ${esc(t.newSpray)}</button>
      </div>
      <button class="btn ghost muted-btn" data-act="stopSiren" aria-label="Mute siren">🔇</button>
    </section>`;
}

function entryCard(entry) {
  const t = pack();
  const date = dateLabel(entry.safeDateISO);
  const detail = entry.status === 'banned'
    ? t.blockedLog
    : `${totalLabel(entry)} · ${t.safeHarvest}: ${date}`;
  return `
    <article class="diary-entry ${entry.status === 'banned' ? 'is-banned' : ''}">
      <button class="spk" data-act="replayEntry" data-id="${esc(entry.id)}" aria-label="${esc(t.replay)}">🔊</button>
      <div>
        <small>${esc(dateLabel(entry.createdAt))}</small>
        <strong>${entry.status === 'banned' ? esc(entry.product) : `${esc(cropLabel(entry.crop))} · ${esc(entry.product)}`}</strong>
        <span>${esc(detail)}</span>
      </div>
    </article>`;
}

function diaryView() {
  const t = pack();
  return `
    <section class="diary-page">
      <div class="diary-head">
        <h2>🔊 ${esc(t.diaryTitle)}</h2>
        <button class="icon-btn" data-act="notifyPanel" aria-label="${esc(t.reminders)}" title="${esc(t.reminders)}">🔔</button>
        <button class="icon-btn" data-act="new" aria-label="${esc(t.close)}">✕</button>
      </div>
      ${state.diary.length
        ? `<div class="diary-list">${state.diary.map(entryCard).join('')}</div>`
        : `<div class="empty"><span aria-hidden="true">📭</span><p>${esc(t.diaryEmpty)}</p></div>`}
      <div class="row-actions">
        <button class="btn primary" data-act="new">🎤 ${esc(t.newSpray)}</button>
      </div>
    </section>`;
}

function visionBackdropView() {
  const t = pack();
  return `
    <section class="hero hero-think">
      ${orbMarkup('vision', '', t.scanning, `<span class="spinner" aria-hidden="true"></span><span class="orb-caption">${esc(t.scanning)}</span>`, 'compact')}
      <p class="ask-text">${esc(t.ambiguousTitle)}</p>
      <p class="example">${esc(t.cameraHint)}</p>
    </section>`;
}

function scanStatusText() {
  const t = pack();
  if (state.scanState === 'scanning') return t.scanning;
  if (state.scanState === 'done') return state.scanSource === 'ai' ? t.scanDoneAI : t.scanDone;
  if (state.scanState === 'fallback') return t.scanFallback;
  return t.cameraHint;
}

function packetCard(product) {
  const hint = product.packet?.hints?.[state.lang] || product.packet?.hints?.en || '';
  return `
    <button class="packet" data-act="packet" data-id="${esc(product.id)}" data-color="${esc(product.packet?.color || 'yellow')}">
      <span class="swatch" aria-hidden="true"></span>
      <strong>${esc(productLabel(product))}</strong>
      <small>${esc(hint)}</small>
    </button>`;
}

function inspectionCard(scan) {
  if (!scan) return '';
  const date = validExpiry(scan.expiryDate, scan.expiryMonth);
  const expired = date && date < new Date(new Date().toDateString());
  const dateText = date ? date.toLocaleDateString(getLang(state.lang).locale, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Expiry date not clearly read';
  const batch = scan.batchCode ? `Batch: ${scan.batchCode}` : 'Batch code not clearly read';
  const qr = scan.qrText ? `QR data read: ${scan.qrText.slice(0, 140)}` : 'QR data not read';
  return `<aside class="scan-inspection ${expired ? 'is-expired' : ''}" aria-live="polite">
    <strong>${expired ? '⛔ Scanned expiry appears to have passed' : '🔎 Bottle text scan'}</strong>
    <span>Expiry: ${esc(dateText)}${scan.expiryMonth && !scan.expiryDate ? ' (month label)' : ''}</span>
    <span>${esc(batch)}</span><span>${esc(qr)}</span>
    <small>${scan.qrText ? 'QR contents were read but not authenticated. A readable code does not prove the product is genuine.' : 'No official batch/QR registry connection is configured; authenticity is not verified.'} Check the printed label. OCR can be wrong.</small>
  </aside>`;
}

function validExpiry(day, month) {
  if (day) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!match) return null;
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return d.getFullYear() === Number(match[1]) && d.getMonth() === Number(match[2]) - 1 && d.getDate() === Number(match[3]) ? d : null;
  }
  if (month) {
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]), 0, 23, 59, 59);
  }
  return null;
}

function scannedExpiryExpired() {
  const expiry = validExpiry(state.scanInspection?.expiryDate, state.scanInspection?.expiryMonth);
  return Boolean(expiry && expiry < new Date(new Date().toDateString()));
}

function inspectQrPayload(value) {
  const raw = String(value || '').trim().slice(0, 600);
  if (!raw) return null;
  let batchCode = null;
  let expiryDate = null;
  let expiryMonth = null;
  // GS1 element strings: AI 10 is batch/lot; AI 17 is expiry YYMMDD.
  const gs1 = raw;
  const batch = /(?:\(10\)|(?:^|\u001d)10)([A-Z0-9-]{3,24}?)(?=\u001d|\(17\)|17\d{6}|$)/i.exec(gs1);
  if (batch) batchCode = batch[1];
  const expiry = /(?:\(17\)|(?:^|\u001d)17)(\d{6})/.exec(gs1);
  if (expiry) {
    const [, yymmdd] = expiry;
    const yearPart = Number(yymmdd.slice(0, 2));
    const year = yearPart < 50 ? 2000 + yearPart : 1900 + yearPart;
    const month = Number(yymmdd.slice(2, 4));
    const day = Number(yymmdd.slice(4, 6));
    if (month >= 1 && month <= 12) {
      expiryDate = day ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
      if (!day) expiryMonth = `${year}-${String(month).padStart(2, '0')}`;
    }
  }
  try {
    const parsed = JSON.parse(raw);
    batchCode ||= String(parsed.batch || parsed.batchNumber || '').slice(0, 80) || null;
    const date = String(parsed.expiryDate || parsed.expiry || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) expiryDate ||= date;
    else if (/^\d{4}-\d{2}$/.test(date)) expiryMonth ||= date;
  } catch { /* QR may be a URL or GS1 string. */ }
  try {
    const url = new URL(raw);
    const segments = url.pathname.split('/').filter(Boolean);
    for (let i = 0; i < segments.length - 1; i += 1) {
      if (segments[i] === '10') batchCode ||= segments[i + 1].slice(0, 80);
      if (segments[i] === '17' && /^\d{6}$/.test(segments[i + 1])) {
        const code = segments[i + 1];
        const yy = Number(code.slice(0, 2));
        const year = yy < 50 ? 2000 + yy : 1900 + yy;
        const month = Number(code.slice(2, 4));
        const day = Number(code.slice(4, 6));
        if (month >= 1 && month <= 12) {
          if (day) expiryDate ||= `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          else expiryMonth ||= `${year}-${String(month).padStart(2, '0')}`;
        }
      }
    }
    batchCode ||= url.searchParams.get('batch') || url.searchParams.get('lot') || null;
    const date = url.searchParams.get('expiry') || url.searchParams.get('exp');
    if (/^\d{4}-\d{2}-\d{2}$/.test(date || '')) expiryDate ||= date;
    else if (/^\d{4}-\d{2}$/.test(date || '')) expiryMonth ||= date;
  } catch { /* Not a URL. */ }
  return { productId: null, confidence: 0, visibleText: '', expiryDate, expiryMonth, batchCode, qrText: raw, localQr: true };
}

function cameraView() {
  const t = pack();
  const note = state.demoVision ? t.visionDemo : t.aiVisionNote;
  const cameraError = state.cameraBlockedByOrigin ? t.secureContextHint : t.camDenied;
  return `
    <div class="cam-screen" data-cam="${state.cameraState}" data-scan="${state.scanState}">
      <video id="cam" autoplay playsinline muted></video>
      <div class="cam-fallback" aria-hidden="true"></div>

      <div class="cam-topbar">
        <span class="pill amber">📷 ${esc(t.cameraHint)}</span>
        <button class="icon-btn cam-close" data-act="closeCam" aria-label="${esc(t.close)}">✕</button>
      </div>

      <div class="scan-box" aria-hidden="true"><span class="scan-line"></span></div>

      <div class="cam-sheet">
        <h2>${esc(t.ambiguousTitle)}</h2>
        <p>${esc(t.ambiguousSay)}</p>
        <div class="scan-status" id="scanStatus">${esc(scanStatusText())}</div>
        <div id="scanInspection">${inspectionCard(state.scanInspection)}</div>
        <p class="cam-note" id="camNote" ${state.cameraState === 'denied' ? '' : 'hidden'}>${esc(cameraError)}</p>
        <div class="packets">${state.ambiguous.map(packetCard).join('')}</div>
        <p class="vision-note">${esc(note)}</p>
        <div class="row-actions">
          <button class="btn ghost" data-act="closeCam">✕ ${esc(t.cancel)}</button>
          <button class="btn" id="openCamBtn" data-act="openCam" ${state.cameraState === 'live' || state.cameraState === 'starting' ? 'hidden' : ''}>📷 ${esc(t.openCamera)}</button>
        </div>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ */
/* Language + demo drawer                                              */
/* ------------------------------------------------------------------ */

function setLanguage(code) {
  if (!STRINGS[code] || code === state.lang) return;
  const active = ['listening', 'ask', 'vision', 'thinking'].includes(state.phase);
  S.stopSpeech();
  if (active) {
    invalidate();
    stopAudioInput();
    closeCamera();
    state.phase = 'idle';
    state.question = null;
    state.interim = '';
    state.youSaid = '';
    state.slots = emptySlots();
    state.ambiguous = [];
    state.result = null;
    state.isDemo = false;
  }
  if (state.phase === 'confirm') {
    S.stopRecognition();
    clearTimer('yn');
    state.demoAutoPending = false;
  }
  state.lang = code;
  state.notifPermission = N.permission();
  persistLang();
  buildLangBar();
  render();
}

function openDemo() {
  state.demoOpen = true;
  syncDemoUI();
}

function runDemo(id) {
  const t = pack();
  if (id === 'diary') {
    invalidate();
    stopAudioInput();
    closeCamera();
    seedDiaryIfEmpty();
    state.phase = 'diary';
    state.demoOpen = false;
    syncDemoUI();
    render();
    setTimeout(() => {
      if (state.phase === 'diary' && state.diary[0]) replayDiaryEntry(state.diary[0].id);
    }, 450);
    return;
  }

  if (!state.products.length) {
    showToast('Label database is still loading. Try again in a moment.', 4000);
    return;
  }

  const samples={potato:'Potato Dithane 15 liter tank dose check',tomato:'Tomato Dithane 15 liter tank dose check',chilli:'Chilli Coragen 15 liter tank dose check'};
  const scenario = samples[id] ? {id,utterance:samples[id]} : id === 'wind'
    ? { id: 'wind', utterance: WIND_UTTERANCE }
    : DEMOS.find((demo) => demo.id === id);
  if (!scenario) return;

  invalidate();
  stopAudioInput();
  closeCamera();
  state.slots = emptySlots();
  state.ambiguous = [];
  state.result = null;
  state.entry = null;
  state.question = null;
  state.youSaid = scenario.utterance;
  state.interim = scenario.utterance;
  state.isDemo = true;
  state.demoVision = false;
  state.demoAutoPending = false;
  state.autoDialed = false;
  state.callStatus = '';
  state.demoOpen = false;
  syncDemoUI();
  state.phase = 'listening';
  render();

  const session = state.session;
  timers.think = setTimeout(() => {
    if (session !== state.session) return;
    handleUtterance(scenario.utterance, { fromMic: false, demo: scenario.id });
  }, 850);

  if (scenario.id === 'wind') showToast(t.missingAll, 3000);
}

function seedDiaryIfEmpty() {
  if (state.diary.length) return;
  const product = state.products.find((p) => p.id === 'dithane-m45');
  const phi = product?.phiDays ?? 7;
  const created = new Date(Date.now() - 86400000);
  const harvest = safeHarvestDate(phi, created);
  const entry = {
    id: 'demo-diary-entry',
    createdAt: created.toISOString(),
    crop: 'Potato',
    productId: 'dithane-m45',
    product: product?.brand || 'Dithane M-45',
    tank: 15,
    total: 37.5,
    unit: 'g',
    phiDays: phi,
    safeDateISO: harvest ? harvest.toISOString() : null,
    status: 'safe',
    demo: true
  };
  state.diary = [entry];
  persistDiary();
  updateDiaryBadge();
}

/* ------------------------------------------------------------------ */
/* Voice intake + slot recovery                                        */
/* ------------------------------------------------------------------ */

function startListening(options = {}) {
  const t = pack();
  if (!hasSecureBrowserContext()) {
    showToast(t.secureContextHint, 7000);
    openDemo();
    return;
  }
  if (!state.products.length) {
    showToast('Label database is still loading. Try again in a moment.', 4000);
    return;
  }
  if (!state.micSupported && !S.captureSupported()) {
    showToast(t.voiceUnsupported, 6500);
    openDemo();
    return;
  }
  if (state.server.stt && S.captureSupported()) {
    return startCloudListening(options);
  }
  return startBrowserListening(options);
}

async function startCloudListening({ question = null } = {}) {
  const t = pack();
  invalidate();
  stopAudioInput();
  closeCamera();
  state.phase = 'listening';
  state.question = question;
  state.interim = '';
  state.youSaid = '';
  state.isDemo = false;
  state.thinkingText = '';
  render();
  S.beep('tap');

  const session = state.session;
  let controller;
  try {
    controller = await S.startCapture({
      onLevel(level) {
        if (session === state.session) setWaveLevel(level);
      },
      maxMs: 30000,
      silenceMs: 3000,
      noSpeechMs: 12000
    });
  } catch (error) {
    if (session !== state.session) return;
    const denied = ['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(error?.name);
    if (denied) {
      handleMicError('not-allowed');
      return;
    }
    startBrowserListening({ question });
    return;
  }

  if (session !== state.session) {
    controller.stop();
    return;
  }
  state.capture = controller;
  const capture = await controller.done;
  if (session !== state.session) return;
  state.capture = null;
  if (capture.cancelled) return;

  if (!capture.blob || capture.empty) {
    askQuestion(t.noSpeech, { listen: false });
    return;
  }

  state.phase = 'thinking';
  state.thinkingText = t.understanding;
  render();

  try {
    const result = await S.transcribe(capture.blob, capture.mime, state.lang);
    if (session !== state.session) return;
    if (!result.text) {
      askQuestion(t.noSpeech, { listen: false });
      return;
    }
    handleUtterance(result.text, { fromMic: true });
  } catch {
    if (session !== state.session) return;
    // A cloud STT request can fail after capture if the connection drops.
    // Re-open the browser's on-device recognizer instead of ending the voice flow.
    if (S.recognitionSupported()) {
      showToast(t.cloudError, 3200);
      startBrowserListening({ question });
    } else {
      showToast(t.cloudError, 5000);
      askQuestion(t.cloudError, { listen: false });
    }
  }
}

function startBrowserListening({ question = null } = {}) {
  const t = pack();
  if (!state.micSupported) {
    showToast(t.voiceUnsupported, 6500);
    openDemo();
    return;
  }

  invalidate();
  stopAudioInput();
  closeCamera();
  state.phase = 'listening';
  state.thinkingText = '';
  state.question = question;
  state.interim = '';
  state.youSaid = '';
  state.isDemo = false;
  render();
  S.beep('tap');

  const session = state.session;
  S.startMeter((level) => {
    if (session === state.session) setWaveLevel(level);
  }).then((meter) => {
    if (session !== state.session) {
      meter?.stop();
      return;
    }
    state.meter = meter;
  });

  S.startRecognition({
    lang: getLang(state.lang).speech,
    onInterim(text) {
      if (session !== state.session) return;
      state.interim = text;
      const el = document.getElementById('liveTranscript');
      if (el) {
        el.textContent = text;
        el.classList.add('has-text');
      }
    },
    onFinal(text, alternatives) {
      if (session !== state.session) return;
      stopMeter();
      handleUtterance(chooseSpeechAlternative(alternatives) || text, { fromMic: true });
    },
    onError(code) {
      if (session !== state.session) return;
      handleMicError(code);
    },
    onEnd() {
      if (session !== state.session) return;
      stopMeter();
      if (state.phase === 'listening' && !state.interim) {
        state.phase = 'ask';
        state.question = state.question || t.noSpeech;
        render();
        showToast(t.noSpeech);
      }
    }
  });
}

function handleMicError(code) {
  stopMeter();
  const t = pack();
  if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'unsupported') {
    state.phase = 'ask';
    state.question = state.question || t.micDenied;
    render();
    showToast(t.micDenied, 6500);
    openDemo();
    return;
  }
  if (code === 'network') {
    state.phase = 'ask';
    state.question = state.question || t.noSpeech;
    render();
    showToast('Speech service network error. Use the judge demo bar.', 6000);
    return;
  }
  state.phase = 'ask';
  state.question = state.question || t.notUnderstood;
  render();
  showToast(t.notUnderstood);
}

function chooseSpeechAlternative(alternatives = []) {
  if (!alternatives.length) return '';
  return alternatives.map((item) => {
    const text = typeof item === 'string' ? item : String(item?.text || '');
    const parsed = parseUtterance(text, state.products);
    const score = (parsed.product ? 12 : parsed.candidates?.length > 1 ? 7 : 0)
      + (parsed.crop ? 2 : 0) + (parsed.tank ? 2 : 0) + (parsed.pest ? 1 : 0)
      + (Number(item?.confidence) || 0) * 0.25;
    return { text, score };
  }).sort((a, b) => b.score - a.score)[0]?.text || '';
}

function handleUtterance(text, { fromMic = false, demo = null } = {}) {
  stopMeter();
  const t = pack();
  state.youSaid = text.trim();
  xrayUpdate?.({stage1:{provider:fromMic?(state.server.stt?'Sarvam':'Browser / Offline'):'Sample',rawTranscript:state.youSaid,normalized:state.youSaid},stage2:{record_id:state.slots.product?.id||null,moa_group:state.slots.product?.moaGroup||null,source_citation:state.slots.product?.sourceCitation||null,formula:state.result?.dose?.formula||null,guardrail:state.result?'PASS':'PENDING'}});
  state.interim = '';

  if (/dawa.{0,18}(aankh|aankhon|muh|munh)|medicine.{0,18}(eye|mouth|swallow)|poison.{0,18}(eye|mouth|swallow)|বিষ.{0,12}(চোখ|মুখ)|जहर.{0,12}(आँख|मुंह)/i.test(text)) {
    poisonHelp();
    return;
  }

  const parsed = parseUtterance(text, state.products);

  if (parsed.candidates?.length > 1) {
    const merged = mergeSlots(state.slots, parsed);
    state.slots = { ...merged, product: null };
    state.ambiguous = parsed.candidates;
    startVision(parsed.candidates, { demo: demo === 'ambiguous' });
    return;
  }

  state.slots = mergeSlots(state.slots, parsed);
  const { product, crop, tank } = state.slots;

  if (!product && crop && state.slots.pest) {
    askQuestion(t.savedMatches, { listen: false });
    return;
  }

  if (!product && crop && tank) {
    askQuestion(fmt(t.missingMed, { crop: cropLabel(crop), tank: formatNumber(tank) }), { listen: fromMic });
    return;
  }
  if (!product) {
    askQuestion(t.missingAll, { listen: fromMic });
    return;
  }
  if (!crop) {
    showConfirm(product, { demo: Boolean(demo), demoAuto: demo === 'banned' });
    return;
  }
  if (!tank) {
    showConfirm(product, { demo: Boolean(demo), demoAuto: demo === 'banned' });
    return;
  }
  showConfirm(product, { demo: Boolean(demo), demoAuto: demo === 'banned' });
}

async function askQuestion(question, { listen = true } = {}) {
  invalidate();
  stopAudioInput();
  closeCamera();
  state.phase = 'ask';
  state.question = question;
  state.interim = '';
  render();
  const session = state.session;
  await hello(question, { rate: 0.88 });
  if (session !== state.session || state.phase !== 'ask') return;
  if (listen && state.micSupported) startListening({ question });
}

function handleYesNoText(text) {
  const t = pack();
  const answer = parseYesNo(text);
  if (answer === 'yes') confirmYes();
  else if (answer === 'no') confirmNo();
  else {
    state.youSaid = String(text || '').trim();
    render();
    showToast(t.notUnderstood);
  }
}

function showYnStatus(text) {
  const el = document.getElementById('ynLive');
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = '';
    el.classList.remove('is-loading');
    el.setAttribute('aria-busy', 'false');
    return;
  }
  el.hidden = false;
  el.textContent = text;
  const loading = text === pack().understanding;
  el.classList.toggle('is-loading', loading);
  el.setAttribute('aria-busy', String(loading));
}

function startYesNoListening() {
  if (state.phase !== 'confirm') return;
  if (state.server.stt && S.captureSupported()) {
    startCloudYesNo();
    return;
  }
  startBrowserYesNo();
}

async function startCloudYesNo() {
  if (state.phase !== 'confirm') return;
  const t = pack();
  clearTimer('yn');
  S.stopRecognition();
  S.stopSpeech();
  const session = state.session;
  showYnStatus(`🎤 ${t.listening}`);

  let controller;
  try {
    controller = await S.startCapture({ maxMs: 15000, silenceMs: 2500, noSpeechMs: 10000 });
  } catch {
    showYnStatus('');
    showToast(t.micDenied, 5000);
    return;
  }
  if (session !== state.session || state.phase !== 'confirm') {
    controller.stop();
    return;
  }
  state.ynCapture = controller;
  const capture = await controller.done;
  state.ynCapture = null;
  if (session !== state.session || state.phase !== 'confirm' || capture.cancelled) return;
  if (!capture.blob || capture.empty) {
    showYnStatus('');
    showToast(t.noSpeech);
    return;
  }

  showYnStatus(t.understanding);
  try {
    const result = await S.transcribe(capture.blob, capture.mime, state.lang);
    if (session !== state.session || state.phase !== 'confirm') return;
    showYnStatus('');
    if (!result.text) {
      showToast(t.noSpeech);
      return;
    }
    handleYesNoText(result.text);
  } catch {
    if (session !== state.session) return;
    showYnStatus('');
    if (S.recognitionSupported()) {
      showToast(t.cloudError, 3200);
      startBrowserYesNo();
    } else {
      showToast(t.cloudError, 5000);
    }
  }
}

function startBrowserYesNo() {
  if (state.phase !== 'confirm' || !state.micSupported) return;
  clearTimer('yn');
  S.stopRecognition();
  const t = pack();
  const session = state.session;

  S.startRecognition({
    lang: getLang(state.lang).speech,
    onInterim(text) {
      if (session !== state.session) return;
      const el = document.getElementById('ynLive');
      if (el) {
        el.hidden = false;
        el.textContent = `🎤 ${text}`;
      }
    },
    onFinal(text, alternatives) {
      if (session !== state.session || state.phase !== 'confirm') return;
      const answer = alternatives.map((item) => item.text).find((candidate) => parseYesNo(candidate)) || text;
      handleYesNoText(answer);
    },
    onError(code) {
      if (session !== state.session) return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        showToast(t.micDenied, 5500);
        openDemo();
      }
    }
  });

  timers.yn = setTimeout(() => {
    if (session === state.session) S.stopRecognition();
  }, 8500);
}

async function showConfirm(product, { scanned = false, demo = false, demoAuto = false } = {}) {
  const t = pack();
  invalidate();
  stopAudioInput();
  closeCamera();
  state.phase = 'confirm';
  state.slots.product = product;
  state.ambiguous = [];
  state.question = null;
  state.demoAutoPending = demoAuto;

  if (!state.slots.crop) {
    state.demoAutoPending = false;
    await askQuestion(fmt(t.missingCrop, {
      product: productLabel(product),
      tank: state.slots.tank ? formatNumber(state.slots.tank) : '—'
    }), { listen: !demo });
    return;
  }
  if (!state.slots.tank) {
    state.demoAutoPending = false;
    await askQuestion(fmt(t.missingTank, {
      product: productLabel(product),
      crop: cropLabel(state.slots.crop)
    }), { listen: !demo });
    return;
  }

  render();
  const session = state.session;
  await hello(confirmSentence(product, { scanned }), { rate: 0.9 });
  if (session !== state.session || state.phase !== 'confirm') return;

  if (demoAuto) {
    timers.auto = setTimeout(() => {
      if (state.phase === 'confirm') confirmYes();
    }, 2100);
    return;
  }
  if (!demo && state.micSupported) startYesNoListening();
}

function confirmYes() {
  if (state.phase !== 'confirm') return;
  if (scannedExpiryExpired() && !state.expiryOverride) {
    const message = 'The bottle scan suggests its expiry date has passed. Do not use it unless you check the printed date and confirm the scan was wrong.';
    showToast(message, 9000);
    hello(message);
    return;
  }
  invalidate();
  stopAudioInput();
  state.demoAutoPending = false;
  state.phase = 'thinking';
  render();
  S.beep('ok');
  const session = state.session;
  timers.think = setTimeout(() => {
    if (session === state.session) showResult();
  }, 900);
}

async function confirmNo() {
  if (state.phase !== 'confirm') return;
  invalidate();
  stopAudioInput();
  state.slots.product = null;
  state.demoAutoPending = false;
  S.beep('warn');
  await askQuestion(pack().askAgain, { listen: !state.isDemo });
}

/* ------------------------------------------------------------------ */
/* Deterministic result + safety escalation                           */
/* ------------------------------------------------------------------ */

function showResult() {
  const t = pack();
  const { product, crop, tank } = state.slots;
  if (!product || !crop || !tank) {
    resetFlow();
    return;
  }
  const dose = computeDose(product, tank, state.units);
  if (dose.blocked) {
    showBanned(product, crop, tank);
    return;
  }

  const harvest = safeHarvestDate(product.phiDays);
  const entry = {
    id: `dose-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    crop,
    productId: product.id,
    product: product.brand,
    chemical: product.chemical,
    tank,
    total: dose.total,
    unit: dose.unit,
    phiDays: product.phiDays,
    safeDateISO: harvest ? harvest.toISOString() : null,
    status: 'safe'
  };

  addDiary(entry);
  state.entry = entry;
  state.result = { blocked: false, product, crop, tank, dose, entry };
  state.phase = 'safe';
  render();
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    /* noop */
  }
  hello(doseSpeech(dose, product, tank), { rate: 0.82 });
  showToast(`✅ ${t.saved}`);
}

function showBanned(product, crop, tank) {
  const t = pack();
  const entry = {
    id: `blocked-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    crop,
    productId: product.id,
    product: product.brand,
    tank,
    total: null,
    unit: null,
    phiDays: null,
    safeDateISO: null,
    status: 'banned'
  };
  addDiary(entry);
  state.entry = entry;
  state.result = { blocked: true, product, crop, tank, entry };
  state.phase = 'banned';
  state.autoDialed = false;
  state.callStatus = '';
  render();
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    /* noop */
  }

  state.sirenStop = S.startSiren(9000);
  hello(fmt(t.bannedSay, { product: productLabel(product) }), { rate: 0.86 });
  showToast(`🚨 ${t.bannedTag}`, 5000);

  timers.call = setTimeout(() => {
    if (state.phase === 'banned' && !state.autoDialed) dialKcc(false);
  }, 3200);
}

function dialKcc(manual = true) {
  if (state.phase !== 'banned') return;
  state.autoDialed = true;
  state.callStatus = pack().calling;
  const el = document.getElementById('callStatus');
  if (el) el.textContent = state.callStatus;
  try {
    window.location.href = `tel:${KCC_DIAL}`;
  } catch {
    /* desktop browsers may refuse tel: */
  }
  if (manual) showToast(state.callStatus, 2600);
}

function replayCurrent() {
  const t = pack();
  if (state.phase === 'confirm' && state.slots.product) {
    hello(confirmSentence(state.slots.product), { rate: 0.9 });
    return;
  }
  if (state.phase === 'safe' && state.result?.dose) {
    hello(doseSpeech(state.result.dose, state.result.product, state.result.tank), { rate: 0.82 });
    return;
  }
  if (state.phase === 'banned' && state.result?.product) {
    hello(fmt(t.bannedSay, { product: productLabel(state.result.product) }), { rate: 0.86 });
  }
}

function replayDiaryEntry(id) {
  const entry = state.diary.find((item) => item.id === id);
  if (!entry) return;
  const t = pack();
  if (entry.status === 'banned') {
    hello(fmt(t.bannedSay, { product: entry.product }), { rate: 0.86 });
    return;
  }
  const text = `${cropLabel(entry.crop)}. ${entry.product}. ${totalLabel(entry)}. ${t.safeHarvest}: ${dateLabel(entry.safeDateISO)}.`;
  hello(text, { rate: 0.86 });
}

/* ------------------------------------------------------------------ */
/* Camera fallback                                                     */
/* ------------------------------------------------------------------ */

function scheduleScan(session, demo, ms) {
  clearTimer('scan');
  timers.scan = setTimeout(() => {
    if (session !== state.session || state.phase !== 'vision') return;
    if (state.cameraState === 'starting') {
      scheduleScan(session, demo, 1600);
      return;
    }
    if (state.cameraState !== 'live' && !demo) {
      state.scanState = 'fallback';
      syncVision();
      return;
    }
    finishScan();
  }, ms);
}

async function startVision(candidates, { demo = false } = {}) {
  if (!candidates.length) return;
  invalidate();
  stopAudioInput();
  state.phase = 'vision';
  state.ambiguous = candidates;
  state.cameraState = 'starting';
  state.cameraBlockedByOrigin = false;
  state.scanState = 'scanning';
  state.scanSource = '';
  state.scanInspection = null;
  state.expiryOverride = false;
  state.visionBusy = false;
  state.isDemo = demo || state.isDemo;
  state.demoVision = demo;
  render();
  const session = state.session;
  hello(pack().ambiguousSay, { rate: 0.9 });
  openCamera();
  scheduleScan(session, demo, demo ? 2500 : 3600);
  syncVision();
}

async function openCamera() {
  if (state.phase !== 'vision') return;
  if (state.stream) {
    state.cameraState = 'live';
    syncVision();
    return;
  }
  state.cameraState = 'starting';
  syncVision();

  if (!hasSecureBrowserContext()) {
    state.cameraState = 'denied';
    state.cameraBlockedByOrigin = true;
    if (!state.demoVision) state.scanState = 'fallback';
    syncVision();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    state.cameraState = 'denied';
    if (!state.demoVision) state.scanState = 'fallback';
    syncVision();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    if (state.phase !== 'vision') {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    state.stream = stream;
    state.cameraState = 'live';
    attachCamera();
    if (state.scanState === 'fallback' && !state.demoVision) {
      state.scanState = 'scanning';
      scheduleScan(state.session, false, 2200);
    }
    syncVision();
  } catch (error) {
    state.cameraState = 'denied';
    if (!state.demoVision) state.scanState = 'fallback';
    syncVision();
  }
}

function attachCamera() {
  const video = document.getElementById('cam');
  if (!video || !state.stream) return;
  try {
    if (video.srcObject !== state.stream) video.srcObject = state.stream;
    video.play().catch(() => {});
    if (!state.qrTimer) state.qrTimer=setInterval(async()=>{
      if(state.cameraState!=='live'||!video.videoWidth)return;
      const raw=await decodeQr(video); if(!raw)return; clearInterval(state.qrTimer);state.qrTimer=0;
      const qr=parseSprayQr(raw); const exp=qr.exp||qr.expiry||null;
      if(exp&&expiryStatus(exp)==='EXPIRED'){state.dangerStop=true;state.scanState='expired';state.scanInspection={visibleText:'EXPIRED PRODUCT — DO NOT USE',qrText:raw,localQr:true};syncVision();document.getElementById('kisanAvatar')?.setAttribute('state','danger');hello('Stop. This product appears expired. Do not spray it. Call the Kisan Call Centre on 1800 180 1551.',{rate:0.85});return;}
      const product=state.products.find(p=>p.id===qr.id||[p.brand,...(p.aliases||[])].some(x=>String(raw).toLowerCase().includes(String(x).toLowerCase())));
      if(product&&product.status!=='approved'){state.dangerStop=true;state.scanState='banned';state.scanInspection={productId:product.id,visibleText:'BANNED OR RESTRICTED PRODUCT — DO NOT USE',qrText:raw,localQr:true};syncVision();document.getElementById('kisanAvatar')?.setAttribute('state','danger');hello(`Stop. ${product.brand} is blocked. Do not open or spray it. Call the Kisan Call Centre on 1800 180 1551.`,{rate:0.85});return;}
      state.scanInspection={...(state.scanInspection||{}),visibleText:qr.structured?`Bottle QR: ${qr.id||'unmatched'}; expiry ${exp||'not supplied'}`:'QR detected; confirm product from printed label.',qrText:raw,localQr:true};syncVision();
    },900);
  } catch {
    /* noop */
  }
}

function syncVision() {
  const screen = document.querySelector('.cam-screen');
  if (!screen) return;
  screen.dataset.cam = state.cameraState;
  screen.dataset.scan = state.scanState;
  const status = document.getElementById('scanStatus');
  if (status) status.textContent = scanStatusText();
  const inspection = document.getElementById('scanInspection');
  if (inspection) inspection.innerHTML = inspectionCard(state.scanInspection);
  const note = document.getElementById('camNote');
  if (note) note.hidden = state.cameraState !== 'denied';
  const openBtn = document.getElementById('openCamBtn');
  if (openBtn) openBtn.hidden = state.cameraState === 'live' || state.cameraState === 'starting';
  attachCamera();
}

async function identifyWithAI() {
  if (state.cameraState !== 'live') return null;
  const video = document.getElementById('cam');
  const image = S.captureFrame(video);
  let qrText = null;
  if ('BarcodeDetector' in window) {
    try {
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(video);
      qrText = codes.find((code) => code.rawValue)?.rawValue?.slice(0, 600) || null;
    } catch { /* QR decoding is optional; OCR remains available. */ }
  }
  if (!state.server.vision) return inspectQrPayload(qrText);
  if (!image) return inspectQrPayload(qrText);
  const candidates = state.ambiguous.map((product) => ({
    id: product.id,
    brand: product.brand,
    chemical: product.chemical,
    packet: product.packet?.hints?.en || product.packet?.band || ''
  }));
  try {
    const response = await fetch('./api/vision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, candidates, qrText }),
      signal: AbortSignal.timeout(18000)
    });
    if (!response.ok) return null;
    const result = await response.json();
    return result && typeof result === 'object' ? { ...result, qrText: result.qrText || qrText } : null;
  } catch {
    return null;
  }
}

async function finishScan() {
  if (state.phase !== 'vision' || state.visionBusy) return;
  state.visionBusy = true;
  const t = pack();
  state.scanState = 'scanning';
  syncVision();

  const list = state.ambiguous;
  const demoProduct = state.products.find((p) => p.id === 'dithane-m45') || list[0];
  const ai = state.demoVision ? null : await identifyWithAI();
  if (state.phase !== 'vision') {
    state.visionBusy = false;
    return;
  }

  let chosen = null;
  state.scanInspection = ai;
  if (state.demoVision) {
    chosen = demoProduct;
    state.scanSource = 'demo';
  } else if (ai?.productId) {
    chosen = list.find((product) => product.id === ai.productId) || null;
    state.scanSource = chosen ? 'ai' : '';
  }

  if (!chosen) {
    // Never guess from a blurry or unknown packet: let the farmer tap it.
    state.visionBusy = false;
    state.scanState = 'fallback';
    syncVision();
    showToast(t.scanFallback, 5500);
    return;
  }

  state.visionBusy = false;
  state.scanState = 'done';
  state.callStatus = '';
  syncVision();
  S.beep('ok');
  const session = state.session;
  timers.auto = setTimeout(() => {
    if (session === state.session && state.phase === 'vision') choosePacket(chosen.id);
  }, 600);
}

function choosePacket(id) {
  if (state.phase !== 'vision') return;
  const product = state.ambiguous.find((p) => p.id === id) || state.products.find((p) => p.id === id);
  if (!product) return;
  state.visionBusy = false;
  const demo = state.isDemo;
  const demoAuto = demo && product.status === 'banned';
  invalidate();
  stopAudioInput();
  closeCamera();
  S.beep('ok');
  showConfirm(product, { scanned: true, demo, demoAuto });
}

function closeCamera() {
  clearTimer('scan');
  if (state.stream) {
    try {
      state.stream.getTracks().forEach((track) => track.stop());
    } catch {
      /* noop */
    }
    state.stream = null;
  }
  const video = document.getElementById('cam');
  if (video) {
    try {
      video.srcObject = null;
    } catch {
      /* noop */
    }
  }
  state.cameraState = 'idle';
  state.scanState = 'idle';
  state.visionBusy = false;
}

/* ------------------------------------------------------------------ */
/* Navigation                                                         */
/* ------------------------------------------------------------------ */

function resetFlow() {
  state.dangerStop=false;
  invalidate();
  stopAudioInput();
  closeCamera();
  state.phase = 'idle';
  state.slots = emptySlots();
  state.ambiguous = [];
  state.result = null;
  state.entry = null;
  state.question = null;
  state.interim = '';
  state.youSaid = '';
  state.isDemo = false;
  state.demoVision = false;
  state.demoAutoPending = false;
  state.autoDialed = false;
  state.callStatus = '';
  state.visionBusy = false;
  state.scanSource = '';
  state.thinkingText = '';
  closeSheet();
  render();
}

function cancelListening() {
  invalidate();
  stopAudioInput();
  state.phase = 'idle';
  state.question = null;
  state.interim = '';
  state.youSaid = '';
  state.thinkingText = '';
  render();
}

function cancelVision() {
  clearInterval(state.qrTimer); state.qrTimer=0;
  invalidate();
  stopAudioInput();
  closeCamera();
  state.phase = 'idle';
  state.ambiguous = [];
  state.question = null;
  state.scanSource = '';
  state.visionBusy = false;
  render();
}

function openDiary() {
  invalidate();
  closeSheet();
  stopAudioInput();
  closeCamera();
  state.phase = 'diary';
  state.question = null;
  render();
}

function stopSirenSound() {
  if (state.sirenStop) {
    try {
      state.sirenStop();
    } catch {
      /* noop */
    }
    state.sirenStop = null;
  }
  S.stopSiren();
}

/* ------------------------------------------------------------------ */
/* Reminders + install sheet                                          */
/* ------------------------------------------------------------------ */

function reminderCard(entry) {
  const t = pack();
  const date = new Date(entry.safeDateISO);
  const days = N.daysUntil(entry.safeDateISO);
  const when = days != null && days <= 0 ? t.dueToday : fmt(t.inDays, { days: Math.max(0, days ?? 0) });
  let day = '';
  let month = '';
  try {
    day = date.toLocaleDateString(getLang(state.lang).locale, { day: 'numeric' });
    month = date.toLocaleDateString(getLang(state.lang).locale, { month: 'short' });
  } catch {
    day = String(date.getDate());
    month = '';
  }
  return `
    <div class="reminder ${days != null && days <= 0 ? 'is-due' : ''}">
      <span class="reminder-date"><strong>${esc(day)}</strong>${esc(month)}</span>
      <div>
        <strong>${esc(cropLabel(entry.crop))} · ${esc(entry.product)}</strong>
        <span>${esc(when)} · ${esc(dateLabel(entry.safeDateISO))}</span>
      </div>
      <button class="spk" data-act="replayEntry" data-id="${esc(entry.id)}" aria-label="${esc(t.replay)}">🔊</button>
    </div>`;
}

function notificationsSheet() {
  const t = pack();
  const reminders = N.upcomingReminders(state.diary);
  const reminderList = reminders.length
    ? reminders.map(reminderCard).join('')
    : `<div class="empty"><span aria-hidden="true">🌱</span><p>${esc(t.noReminders)}</p></div>`;

  return `
    <div class="sheet-backdrop" data-act="closeSheet" aria-hidden="true"></div>
    <section class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">
      <div class="sheet-head">
        <div>
          <small>SPRAY SATHI</small>
          <h2 id="sheetTitle">${esc(t.reminders)}</h2>
        </div>
        <button class="icon-btn sheet-close" data-act="closeSheet" aria-label="${esc(t.close)}">✕</button>
      </div>
      <div class="sheet-body">
        <div class="reminder-list">${reminderList}</div>
      </div>
    </section>`;
}

function settingsSheet() {
  const t = pack();
  const permission = N.permission();
  const enabled = N.isEnabled();
  const install = !N.isStandalone();
  let note = t.notifyHint;
  if (permission === 'insecure') note = t.secureContextHint;
  else if (permission === 'denied') note = t.notifyBlocked;
  else if (permission === 'unsupported') note = t.notifyUnsupported;
  return `
    <div class="sheet-backdrop" data-act="closeSheet" aria-hidden="true"></div>
    <section class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">
      <div class="sheet-head">
        <div><small>SPRAY SATHI</small><h2 id="sheetTitle">${esc(t.settingsTitle)}</h2></div>
        <button class="icon-btn sheet-close" data-act="closeSheet" aria-label="${esc(t.close)}">✕</button>
      </div>
      <div class="sheet-body">
        <div class="notify-card">
          <div><strong>${esc(t.notifyTitle)}</strong><p>${esc(note)}</p></div>
          <button class="switch" data-act="toggleNotify" role="switch" aria-checked="${enabled}" aria-label="${esc(t.notifyTitle)}" type="button"><span></span></button>
        </div>
        <div class="voice-status-card">
          <span aria-hidden="true">${state.server.tts ? '🗣️' : '📱'}</span>
          <div>
            <strong>${esc(state.server.tts ? t.naturalVoice : t.phoneVoice)}</strong>
            <small>${esc(state.server.tts ? t.aiVisionNote : t.featureAvailability)}</small>
          </div>
        </div>
        <div class="voice-controls"><strong>Voice & companion</strong><button class="btn ghost" data-act="voiceGender">Voice: ${state.voicePrefs.gender==='female'?'Warm Indian Female':'Warm Indian Male'}</button><button class="btn ghost" data-act="farmerGender">Farmer character: ${state.farmerGender}</button><button class="btn ghost" data-act="voiceSlow">Speak Slowly: ${state.voicePrefs.slow?'On':'Off'}</button></div>

        ${install ? `
          <div class="install-card">
            <span aria-hidden="true">🌾</span>
            <div>
              <strong>${esc(t.installTitle)}</strong>
              <small>${esc(t.installHint)}</small>
            </div>
            ${state.installPrompt ? `<button class="btn" data-act="install">${esc(t.installBtn)}</button>` : ''}
          </div>` : ''}
      </div>
    </section>`;
}

function renderSheet() {
  const host = document.getElementById('sheet');
  if (!host) return;
  if (!state.sheet) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  host.hidden = false;
  host.innerHTML = state.sheet === 'settings' ? settingsSheet() : notificationsSheet();
}

function openSheet(kind = 'notifications') {
  state.lastFocus = document.activeElement;
  state.sheet = kind;
  document.body.classList.add('sheet-open');
  renderSheet();
  requestAnimationFrame(() => {
    const panel = document.querySelector('.sheet-panel');
    panel?.focus?.({ preventScroll: true });
  });
}

function closeSheet() {
  if (!state.sheet) return;
  state.sheet = null;
  document.body.classList.remove('sheet-open');
  renderSheet();
  try {
    state.lastFocus?.focus?.({ preventScroll: true });
  } catch {
    /* noop */
  }
}

async function toggleNotifications() {
  const t = pack();
  const permission = N.permission();
  if (permission === 'denied' || permission === 'unsupported') {
    showToast(permission === 'denied' ? t.notifyBlocked : t.notifyUnsupported, 6000);
    return;
  }
  if (permission === 'insecure') {
    showToast(t.secureContextHint, 7000);
    return;
  }
  if (permission === 'granted') {
    N.setEnabled(!N.isEnabled());
    renderSheet();
    updateNotifyBadge();
    showToast(N.isEnabled() ? t.notifyGranted : t.notifyHint);
    return;
  }
  const result = await N.enable();
  state.notifPermission = N.permission();
  if (result === 'granted') {
    await N.show(t.notifyTitle, { body: t.notifyGranted, tag: 'spray-sathi-welcome' });
    showToast(t.notifyGranted, 5500);
  } else {
    showToast(N.permission() === 'denied' ? t.notifyBlocked : t.notifyUnsupported, 6000);
  }
  renderSheet();
  updateNotifyBadge();
}

async function installApp() {
  if (!state.installPrompt) return;
  try {
    state.installPrompt.prompt();
    await state.installPrompt.userChoice;
  } catch {
    /* The browser can decline the prompt. */
  }
  state.installPrompt = null;
  renderSheet();
}

/* ------------------------------------------------------------------ */
/* Events                                                             */
/* ------------------------------------------------------------------ */

function bindEvents() {
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    if (!act) return;
    event.preventDefault();

    switch (act) {
      case 'talk':
        startListening({ question: state.question });
        break;
      case 'sampleRequest': runDemo(target.dataset.sample); break;
      case 'showSOS': { const e=state.diary[0]||null;const p=state.products.find(x=>x.id===e?.productId)||state.result?.product;overlayEl.hidden=false;overlayEl.innerHTML=emergencyCard(e,p,state.lang);break; }
      case 'shareCard': if(state.result)shareResult({crop:state.result.crop,product:state.result.product,dose:state.result.dose,safeDate:state.result.entry?.safeDateISO});break;
      case 'openShelf': state.shelfCrop=null;state.phase='shelf';render();break;
      case 'shelfCrop': state.shelfCrop=target.dataset.crop;state.phase='shelf';render();break;
      case 'shelfBack': state.shelfCrop=null;state.phase='shelf';render();break;
      case 'shelfProduct': { const p=state.products.find(x=>x.id===target.dataset.id);if(p)showConfirm(p);break; }
      case 'stopListen':
        cancelListening();
        break;
      case 'lang':
        setLanguage(target.dataset.lang);
        break;
      case 'yes':
        confirmYes();
        break;
      case 'no':
        confirmNo();
        break;
      case 'listenYesNo':
        startYesNoListening();
        break;
      case 'replay':
        replayCurrent();
        break;
      case 'new':
        resetFlow();
        break;
      case 'diary':
        closeSheet();
        openDiary();
        break;
      case 'notifyPanel':
        openSheet('notifications');
        break;
      case 'settingsPanel':
        openSheet('settings');
        break;
      case 'xray': showXray(); break;
      case 'closeSheet':
        closeSheet();
        break;
      case 'toggleNotify':
        toggleNotifications();
        break;
      case 'voiceGender': state.voicePrefs.gender=state.voicePrefs.gender==='female'?'male':'female'; localStorage.setItem('spraysathi.voice.v1',JSON.stringify(state.voicePrefs)); renderSheet(); break;
      case 'voiceSlow': state.voicePrefs.slow=!state.voicePrefs.slow; localStorage.setItem('spraysathi.voice.v1',JSON.stringify(state.voicePrefs)); renderSheet(); break;
      case 'farmerGender': state.farmerGender=state.farmerGender==='female'?'male':'female';localStorage.setItem('spraysathi.farmer-gender.v1',state.farmerGender);renderSheet();render();break;
      case 'install':
        installApp();
        break;
      case 'demoToggle':
        state.demoOpen = !state.demoOpen;
        syncDemoUI();
        break;
      case 'demo':
        runDemo(target.dataset.demo);
        break;
      case 'wind':
        runDemo('wind');
        break;
      case 'call':
        dialKcc(true);
        break;
      case 'stopSiren':
        stopSirenSound();
        break;
      case 'closeCam':
        cancelVision();
        break;
      case 'openCam':
        openCamera();
        break;
      case 'scanFromHome':
        if (state.phase === 'idle') startVision(state.products, { demo: false });
        break;
      case 'weatherCheck':
        weatherCheck();
        break;
      case 'poisonHelp':
        poisonHelp();
        break;
      case 'mixCheck':
        checkTankMix();
        break;
      case 'confirmExpiry':
        state.expiryOverride = true;
        render();
        showToast('Expiry warning cleared after your printed-label check.', 4500);
        break;
      case 'packet':
        choosePacket(target.dataset.id);
        break;
      case 'suggestProduct': {
        const product = state.products.find((item) => item.id === target.dataset.id && item.status === 'approved');
        if (product) showConfirm(product);
        break;
      }
      case 'replayEntry':
        replayDiaryEntry(target.dataset.id);
        break;
      case 'close':
        resetFlow();
        break;
      default:
        break;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      S.stopRecognition();
      stopCapture();
      stopMeter();
      stopSirenSound();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!state.sheet) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = document.querySelector('.sheet-panel');
    if (!panel) return;
    const focusables = [...panel.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter((node) => !node.hidden && !node.disabled);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

boot().catch(error=>{console.error('Spray Sathi boot failed',error);showBootFallback();});
