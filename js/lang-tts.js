/**
 * Spray Sathi — Lightweight Language-Selection Audio Cue (`js/lang-tts.js`).
 *
 * Used on secondary pages (/whatsapp, /about, /demo-labels) so tapping a
 * language pill speaks confirmation in all available languages (`hi`, `hinglish`, `en`).
 */
import { buildTtsCacheKey } from '../lib/tts-normalizer.js';

export const LANG_SELECTED_SAY = {
  bn: 'বাংলা নির্বাচিত হয়েছে। আপনার ফসল, ওষুধ ও ট্যাংকের মাপ বলুন।',
  hi: 'हिंदी चुनी गई है। अपनी फसल और दवा का नाम बोलें।',
  hinglish: 'Hinglish set ho gayi hai. Ab apni fasal aur dawa ka naam bolein.',
  en: 'English is selected. Tell me your crop, medicine, and tank size.'
};

let activeAudio = null;
let manifestPromise = null;

function loadManifest() {
  if (typeof fetch === 'undefined') return Promise.resolve(null);
  if (!manifestPromise) {
    manifestPromise = fetch('./data/offline-audio-manifest.json', { cache: 'force-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export async function speakLanguageSelection(lang) {
  const safeLang = LANG_SELECTED_SAY[lang] ? lang : 'en';
  const phrase = LANG_SELECTED_SAY[safeLang];
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = '';
    } catch { /* ignore */ }
    activeAudio = null;
  }

  const meta = buildTtsCacheKey({ lang: safeLang, gender: 'female', speed: 0.96, text: phrase });
  let audioSrc = '';

  try {
    const manifest = await loadManifest();
    const hit = manifest?.entries?.find((e) => e.normalizedTextHash === meta.normalizedTextHash);
    if (hit?.url) audioSrc = hit.url;
  } catch { /* ignore */ }

  if (!audioSrc && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const q = new URLSearchParams({
      text: meta.spokenText,
      lang: safeLang,
      gender: 'female',
      speed: '0.96'
    });
    audioSrc = `./api/tts?${q.toString()}`;
  }

  if (!audioSrc) return false;
  try {
    const audio = new Audio(audioSrc);
    activeAudio = audio;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}
