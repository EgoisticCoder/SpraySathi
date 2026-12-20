/**
 * Spray Sathi — Dedicated `/whatsapp` Bot Launcher & Interactive Chat Page.
 */
import { renderQrSvg } from './vendor/qr-encode.js';
import {
  computeVerifiedDose,
  formatNumber,
  isProductBannedGlobally,
  isProductPcoRestricted,
  checkCropRestriction
} from '../lib/matcher.js';
import { INTENTS, routeIntent, answerGeneralAgronomy } from '../lib/intent-router.js';
import { checkTankMix } from '../lib/tank-mix.js';
import { speakLanguageSelection } from './lang-tts.js';

const COPY = {
  bn: {
    back: '← স্প্রে সাথী অ্যাপে ফিরুন',
    title: 'WhatsApp নিরাপদ স্প্রে বট',
    desc: 'সঠিক ঢাকনা মাপ, নিষেধাজ্ঞা সতর্কতা, ট্যাংক মিক্স ও আবহাওয়া পরামর্শ পেতে প্রশ্ন পাঠান।',
    openBtn: 'অফিশিয়াল WhatsApp বট খুলুন →',
    simOpenBtn: 'নিচে লাইভ বটে জিজ্ঞাসা করুন ↓',
    configuredHint: 'WhatsApp বট চালু আছে:',
    offlineHint: 'অফলাইনেও নিচের বট সিমুলেটর ব্যবহার করুন।',
    simTitle: 'এখানেই জিজ্ঞাসা করুন',
    placeholder: 'লিখুন: Paddy Beam 15L, Paraquat, বা আবহাওয়া...',
    send: 'পাঠান',
    welcome: '🙏 নমস্কার! যেকোনো ফসল, ওষুধ, মিক্স বা আবহাওয়ার প্রশ্ন নিচে লিখুন।'
  },
  hi: {
    back: '← ऐप पर वापस जाएं',
    title: 'WhatsApp सुरक्षित छिड़काव बॉट',
    desc: 'WhatsApp पर टेक्स्ट, वॉइस नोट या बोतल की फोटो भेजें और सही ढक्कन माप, प्रतिबंध रोक, टैंक मिक्स व मौसम सलाह पाएं।',
    openBtn: 'WhatsApp पर आधिकारिक बॉट खोलें →',
    simOpenBtn: 'नीचे लाइव बॉट से पूछें ↓',
    configuredHint: 'WhatsApp बॉट सक्रिय है — क्लिक करें या QR स्कैन करें:',
    offlineHint: 'अभी सीधी टेस्टिंग के लिए नीचे बॉट सिम्युलेटर का उपयोग करें (ऑफ़लाइन भी काम करता है)।',
    simTitle: 'यहीं पूछकर देखें (ऐप जैसी सभी जांच)',
    placeholder: 'लिखें: Aloo Dithane 15L, Paraquat, या मौसम...',
    send: 'भेजें',
    welcome: '🙏 नमस्ते! कोई भी फसल, दवा, टैंक मिक्स, या मौसम का सवाल नीचे लिखें या ऊपर के बटन दबाएं।'
  },
  hinglish: {
    back: '← App par waapas jayein',
    title: 'WhatsApp Surakshit Chhidkav Bot',
    desc: 'WhatsApp par text, voice note ya bottle photo bhejein aur exact dhakkan measure, ban alert, tank mix aur mausam salah paayein.',
    openBtn: 'WhatsApp Par Bot Kholein →',
    simOpenBtn: 'Neeche Live Bot se Poochein ↓',
    configuredHint: 'WhatsApp Bot active hai — button dabayein ya QR scan karein:',
    offlineHint: 'Abhi seedhe check karne ke liye neeche Bot Simulator chalayein (100% offline/safe).',
    simTitle: 'Yahien Poochhkar Dekhein (Full App Parity)',
    placeholder: 'Likhein: Aloo Dithane 15L, Paraquat, ya Weather...',
    send: 'Bhejein',
    welcome: '🙏 Namaste! Koi bhi fasal, dawa, tank mix, ya weather sawal neeche likhein ya upar chip tap karein.'
  },
  en: {
    back: '← Back to Spray Sathi App',
    title: 'WhatsApp Safe Spray Bot',
    desc: 'Send a text, voice note, or bottle photo on WhatsApp to get cap-first dosing, ban stops, tank-mix WALES order, and weather advice.',
    openBtn: 'Open Chat on Official WhatsApp →',
    simOpenBtn: 'Try Full-Parity Bot Below ↓',
    configuredHint: 'WhatsApp Bot is active — tap above or scan the QR code:',
    offlineHint: 'Use the full-parity bot below (works even when offline or without WhatsApp).',
    simTitle: 'Interactive WhatsApp Bot (Full App Parity)',
    placeholder: 'Ask: Aloo Dithane 15L, Paraquat, Mix Dithane Confidor, Weather...',
    send: 'Send',
    welcome: '🙏 Namaste! Send any crop + medicine, ban check, tank-mix, or spray weather query below.'
  }
};

let currentLang = 'bn';
try {
  const saved = localStorage.getItem('spraysathi.lang.v1');
  if (COPY[saved]) currentLang = saved;
} catch { /* ignore */ }

let cachedProducts = null;
const sessionKey = `web-${Date.now()}`;
const threadEl = document.getElementById('waThread');

async function getProductsOffline() {
  if (cachedProducts) return cachedProducts;
  try {
    const res = await fetch('./data/verified-pesticides.json');
    const json = await res.json();
    cachedProducts = json.products || [];
  } catch {
    cachedProducts = [];
  }
  return cachedProducts;
}

function appendBubble(role, text) {
  if (!threadEl) return;
  const div = document.createElement('div');
  div.className = `wa-bubble ${role}`;
  div.textContent = text;
  threadEl.append(div);
  threadEl.scrollTop = threadEl.scrollHeight;
}

async function runOfflineFallback(text) {
  const products = await getProductsOffline();
  const routed = routeIntent(text, products);
  if (routed.intent === INTENTS.TANK_MIX_CHECK && routed.mixProducts?.length === 2) {
    const mix = checkTankMix(routed.mixProducts[0], routed.mixProducts[1], { lang: currentLang });
    return `${mix.summary}\n${mix.detail}`;
  }
  if (routed.intent === INTENTS.GENERAL_AGRONOMY) {
    return answerGeneralAgronomy(text, currentLang, products).text;
  }
  const prod = routed.parsed?.product;
  if (!prod) {
    return 'Outside verified CIBRC register — refusing to guess. Call Kisan Call Centre: 1800-180-1551.';
  }
  if (isProductBannedGlobally(prod) || isProductPcoRestricted(prod)) {
    return `🛑 STOP — DO NOT SPRAY ${prod.brand} (${prod.restriction_order}). Call 1800-180-1551.`;
  }
  const crop = routed.parsed?.crop || prod.approved_crops?.[0]?.crop || 'Potato';
  const rest = checkCropRestriction(prod, crop);
  if (rest.blocked) return `🛑 STOP on ${crop}: ${rest.order || rest.message}. Call 1800-180-1551.`;
  const dose = computeVerifiedDose(prod, crop, routed.parsed?.tank || 15);
  return dose.blocked
    ? 'Could not verify crop combination. Call 1800-180-1551.'
    : `✅ ${prod.brand} on ${dose.crop}: ${formatNumber(dose.total)} ${dose.unit} in ${dose.tank}L (${dose.caps?.quarterText || ''} caps). Wait ${dose.phiDays} days before harvest.`;
}

async function askBot(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  appendBubble('user', clean);
  try {
    const res = await fetch('./api/whatsapp/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, langHint: currentLang, sessionKey })
    });
    if (res.ok) {
      const json = await res.json();
      appendBubble('bot', json.replyText || 'OK');
      return;
    }
  } catch { /* fall through to offline local engine */ }
  appendBubble('bot', await runOfflineFallback(clean));
}

function applyCopy(waInfo = null) {
  const c = COPY[currentLang] || COPY.hi;
  document.documentElement.lang = currentLang === 'hinglish' ? 'en' : currentLang;
  document.getElementById('waBackLink').textContent = c.back;
  document.getElementById('waHeroTitle').textContent = c.title;
  document.getElementById('waHeroDesc').textContent = c.desc;
  document.getElementById('waSimTitle').textContent = c.simTitle;
  document.getElementById('waInput').placeholder = c.placeholder;
  document.getElementById('waSendBtn').textContent = c.send;

  document.querySelectorAll('.wa-lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === currentLang);
  });

  const openLink = document.getElementById('waOpenLink');
  const openText = document.getElementById('waOpenText');
  const statusHint = document.getElementById('waStatusHint');
  const qrBox = document.getElementById('waQrBox');

  if (waInfo?.whatsappLink) {
    openLink.href = waInfo.whatsappLink;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.classList.remove('is-secondary');
    openText.textContent = c.openBtn;
    statusHint.textContent = `${c.configuredHint} ${waInfo.whatsappDisplay || ''}`;
    qrBox.hidden = false;
    document.getElementById('waQrSvg').innerHTML = renderQrSvg(waInfo.whatsappLink, 112, 2);
    document.getElementById('waQrCaption').textContent = waInfo.whatsappDisplay || 'WhatsApp';
  } else {
    openLink.href = '#waSimulator';
    openLink.removeAttribute('target');
    openLink.classList.add('is-secondary');
    openText.textContent = c.simOpenBtn;
    statusHint.textContent = c.offlineHint;
    qrBox.hidden = true;
  }

  if (threadEl && !threadEl.children.length) {
    appendBubble('bot', c.welcome);
  }
}

let loadedInfo = null;
fetch('./api/whatsapp/info', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((info) => {
    loadedInfo = info;
    applyCopy(loadedInfo);
  })
  .catch(() => applyCopy(null));

applyCopy(null);

document.querySelectorAll('.wa-lang-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.lang;
    if (!COPY[next]) return;
    currentLang = next;
    try { localStorage.setItem('spraysathi.lang.v1', next); } catch { /* ignore */ }
    applyCopy(loadedInfo);
    speakLanguageSelection(next);
  });
});

document.getElementById('waSampleRow')?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-q]');
  if (!chip) return;
  askBot(chip.dataset.q);
});

document.getElementById('waForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('waInput');
  const val = input.value.trim();
  if (!val) return;
  input.value = '';
  askBot(val);
});
