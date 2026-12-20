/**
 * Spray Sathi — Multi-Tier Indian Voice I/O (`js/voice.js`).
 *
 * Tier 1: Cloud Sarvam Bulbul v4 Flash TTS & Saaras v4 STT via same-origin `/api/*`
 *         with Voice Gender (female/male) and "Speak Slowly" (0.85x) controls.
 * Tier 2: Browser Web Speech API (`SpeechRecognition` + `speechSynthesis`) fallback.
 * Tier 3: Visual tap-to-speak sample chips / crop-medicine picker in `app.js`.
 */

import { installAudioUnlock, unlockAudioNow, getSharedAudioElement, getSharedAudioContext } from './audio-unlock.js';
import { playChime, triggerHaptic } from './audio-fx.js';
import { formatTextForSpeech, buildTtsCacheKey, normalizeSpeechLang } from '../lib/tts-normalizer.js';
import { parseYesNo, parseTank, parseUtterance } from '../lib/matcher.js';
import { routeIntent, INTENTS, extractMixProducts } from '../lib/intent-router.js';

export const TTS_CACHE_NAME = 'spray-sathi-tts-v2';
const CLOUD_TIMEOUT_MS = 4500;
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let cachedVoices = [];
let cloud = { tts: false, stt: false };
let voicePrefs = { gender: 'female', slow: false };
let speechObserver = null;
let voiceLoadingObserver = null;
let ttsErrorObserver = null;
let globalStopHook = null;
let activeAudio = null;
let activeAudioUrl = null;
let activeAbort = null;
let speakSeq = 0;
let healthPending = null;
let manifestPromise = null;

export { playChime, triggerHaptic, formatTextForSpeech, buildTtsCacheKey };

if (typeof document !== 'undefined') installAudioUnlock();

export function setCloudCapabilities(next = {}) {
  cloud = { tts: Boolean(next.tts), stt: Boolean(next.stt) };
}

export function setHealthPromise(promise) {
  healthPending = promise || null;
}

export function onVoiceLoadingChange(callback) {
  voiceLoadingObserver = typeof callback === 'function' ? callback : null;
}

export function onTtsError(callback) {
  ttsErrorObserver = typeof callback === 'function' ? callback : null;
}

function notifyTtsError(diagnostic) {
  const msg = String(diagnostic || '').trim();
  if (!msg) return;
  try {
    console.error(msg);
    ttsErrorObserver?.(msg);
  } catch {
    /* ignore */
  }
}

function notifyVoiceLoading(loading) {
  try {
    voiceLoadingObserver?.(Boolean(loading));
  } catch {
    /* best effort */
  }
}

export function cloudCapabilities() {
  return { ...cloud };
}

export function setVoicePreferences(next = {}) {
  voicePrefs = {
    gender: next.gender === 'male' ? 'male' : 'female',
    slow: Boolean(next.slow)
  };
  return { ...voicePrefs };
}

export function getVoicePreferences() {
  return { ...voicePrefs };
}

export function onSpeechStateChange(callback) {
  speechObserver = typeof callback === 'function' ? callback : null;
}

function notifySpeaking(active) {
  try {
    speechObserver?.(Boolean(active));
  } catch {
    /* observer must not break audio playback */
  }
}

export function initVoices(onReady) {
  if (!synth) return;
  const load = () => {
    cachedVoices = synth.getVoices() || [];
    if (onReady) onReady(cachedVoices);
  };
  load();
  try {
    synth.addEventListener('voiceschanged', load);
  } catch {
    synth.onvoiceschanged = load;
  }
}

export function hasIndicScript(text) {
  return /[\u0900-\u097F\u0980-\u09FF\u0B80-\u0BFF\u0C00-\u0C7F]/.test(String(text || ''));
}

export function pickBestBrowserVoice(voices = [], lang = 'en-IN', gender = 'female') {
  if (!Array.isArray(voices) || !voices.length) return null;
  const target = String(lang || 'en-IN').toLowerCase();
  const prefix = target.split('-')[0];
  const isIndicTarget = ['hi', 'bn', 'mr', 'ta', 'te'].includes(prefix);
  const genderMatch = gender === 'male'
    ? /\b(male|man|rishi|prabhat|madhur|gokul|hemant|shubh|arjun|neeraj|valluvar)\b/i
    : /\b(female|woman|lekha|kalpana|swara|heera|priya|aditi|raveena|shruti|tanishaa|neerja)\b/i;

  const isNatural = (v) => /natural|google|online|enhanced|neural/i.test(String(v?.name || ''));

  // Browser voices have no standard gender metadata. Only use a voice whose
  // name identifies the selected gender; otherwise fail closed to avoid a
  // male avatar speaking with a female system default (or vice versa).
  const pickFrom = (list) => (
    list.find((v) => genderMatch.test(v.name) && isNatural(v)) ||
    list.find((v) => genderMatch.test(v.name)) ||
    null
  );

  // Prefer natural en-IN voices strongly for English
  if (prefix === 'en') {
    const enIn = voices.filter((v) => String(v.lang || '').toLowerCase() === 'en-in');
    if (enIn.length) return pickFrom(enIn);
    const anyEn = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith('en'));
    return anyEn.length ? pickFrom(anyEn) : null;
  }

  // For Indic targets, strictly require a matching Indic voice — never fall back to English voices
  const exact = voices.filter((v) => String(v.lang || '').toLowerCase() === target);
  if (exact.length) return pickFrom(exact);

  const sameLanguage = voices.filter((v) => {
    const vl = String(v.lang || '').toLowerCase();
    return vl.startsWith(prefix) && (!isIndicTarget || !vl.startsWith('en'));
  });
  return sameLanguage.length ? pickFrom(sameLanguage) : null;
}

export function canSpeakBrowserSafely(text, speechLang = 'en-IN', voices = []) {
  const prefix = String(speechLang || 'en-IN').toLowerCase().split('-')[0];
  const needsIndicVoice = hasIndicScript(text) || ['hi', 'bn', 'mr', 'ta', 'te'].includes(prefix);
  if (!needsIndicVoice) return true;
  const list = Array.isArray(voices) && voices.length
    ? voices
    : (cachedVoices.length ? cachedVoices : (synth?.getVoices?.() || []));
  return list.some((voice) => {
    const voiceLang = String(voice?.lang || '').toLowerCase();
    return voiceLang === String(speechLang || '').toLowerCase() ||
      (!['hi', 'bn', 'mr', 'ta', 'te'].includes(prefix) && voiceLang.startsWith(`${prefix}-`));
  });
}

function pickVoice(lang, gender = 'female') {
  const voices = cachedVoices.length ? cachedVoices : (synth?.getVoices?.() || []);
  return pickBestBrowserVoice(voices, lang, gender);
}

export function registerStopHook(callback) {
  globalStopHook = typeof callback === 'function' ? callback : null;
}

export function stopSpeech() {
  speakSeq += 1;
  try {
    activeAbort?.abort();
  } catch {
    /* noop */
  }
  activeAbort = null;
  notifyVoiceLoading(false);
  stopActiveAudio();
  notifySpeaking(false);
  if (!synth) return;
  try {
    synth.cancel();
  } catch {
    /* noop */
  }
}

/**
 * Global speech/audio guard — stops TTS, cloud requests, recognition, sirens,
 * and active capture hooks so two voices never talk over each other.
 */
export function stopAllSpeech() {
  stopSpeech();
  stopRecognition();
  stopSiren();
  try {
    globalStopHook?.();
  } catch {
    /* noop */
  }
}

function stopActiveAudio() {
  if (activeAudio) {
    try {
      activeAudio.onplaying = null;
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.removeAttribute?.('src');
      activeAudio.load?.();
    } catch {
      /* noop */
    }
    activeAudio = null;
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      /* noop */
    }
    activeAudioUrl = null;
  }
}

export function isSpeaking() {
  return Boolean(activeAudio) || !!synth?.speaking;
}

function normalizeLang(lang) {
  if (lang && typeof lang === 'object') {
    return {
      speech: lang.speech || 'hi-IN',
      cloud: lang.sarvam || (lang.speech ? lang.speech.split('-')[0] : 'hi')
    };
  }
  const speech = String(lang || 'hi-IN');
  return { speech, cloud: speech.split('-')[0] || 'hi' };
}

function ttsUrl(text, lang, rate, gender) {
  const params = new URLSearchParams({
    text,
    lang: lang.cloud,
    pace: String(rate),
    gender: gender === 'male' ? 'male' : 'female'
  });
  return `/api/tts?${params.toString()}`;
}

export function ttsCacheKeyRequest({ lang, gender, speed, normalizedTextHash }) {
  const params = new URLSearchParams({
    lang: normalizeSpeechLang(lang),
    gender: gender === 'male' ? 'male' : 'female',
    speed: String(speed),
    hash: String(normalizedTextHash || '')
  });
  return `/__tts_cache__/v1?${params.toString()}`;
}

export function loadOfflineTtsManifest() {
  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return Promise.resolve(null);
  }
  if (!manifestPromise) {
    manifestPromise = fetch('./data/offline-audio-manifest.json', { cache: 'force-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
  }
  return manifestPromise;
}

async function manifestAssetResponse(cacheMeta) {
  if (!cacheMeta || typeof caches === 'undefined') return null;
  try {
    const manifest = await loadOfflineTtsManifest();
    const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
    const match = entries.find((e) => e.lang === cacheMeta.lang && e.gender === cacheMeta.gender && e.normalizedTextHash === cacheMeta.normalizedTextHash);
    if (!match?.url) return null;
    const assetHit = await caches.match(match.url) || await fetch(match.url).catch(() => null);
    return assetHit?.ok ? assetHit : null;
  } catch {
    return null;
  }
}

async function cachedResponse(url, cacheMeta = null) {
  if (typeof caches === 'undefined') return null;
  try {
    // 1. Check bundled pre-warmed offline-audio-manifest.json MP3 FIRST (0ms offline & online)
    if (cacheMeta) {
      const bundledHit = await manifestAssetResponse(cacheMeta);
      if (bundledHit?.ok) return bundledHit;
    }

    // 2. Check runtime CacheStorage (`spray-sathi-tts-v2`) from previous online `/api/tts` calls
    const cache = await caches.open(TTS_CACHE_NAME);
    if (cacheMeta) {
      const keyHit = await cache.match(ttsCacheKeyRequest(cacheMeta));
      if (keyHit?.ok) return keyHit;
    }
    const directHit = await cache.match(url) || await caches.match(url);
    if (directHit?.ok) return directHit;
    return null;
  } catch {
    return null;
  }
}

async function putCachedResponse(url, response, cacheMeta = null) {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(TTS_CACHE_NAME);
    if (cacheMeta) {
      await cache.put(ttsCacheKeyRequest(cacheMeta), response.clone());
    }
    await cache.put(url, response);
  } catch {
    /* Cache quota is best-effort. */
  }
}

async function playBlob(blob, seq, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (seq === speakSeq) {
        stopActiveAudio();
        notifySpeaking(false);
      }
      resolve(ok);
    };

    const url = URL.createObjectURL(blob);
    const shared = getSharedAudioElement();
    const audio = shared || new Audio();
    activeAudio = audio;
    activeAudioUrl = url;
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    audio.volume = 1;
    audio.preload = 'auto';
    audio.src = url;
    audio.onplaying = () => {
      if (seq === speakSeq) notifySpeaking(true);
    };
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    timer = setTimeout(() => finish(false), Math.max(5000, timeoutMs));

    notifySpeaking(true);
    try {
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

async function speakCloud(rawText, spokenText, lang, rate, gender, seq) {
  const cacheMeta = buildTtsCacheKey({ lang: lang.cloud, gender, speed: rate, text: rawText });
  const url = ttsUrl(spokenText, lang, rate, gender);
  let response = null;
  // Prefer a fresh Sarvam voice while online; retain bundled/runtime audio for offline or failed requests.
  if (cloud.tts && (typeof navigator === 'undefined' || navigator.onLine !== false) && url.length <= 7000) {
    const controller = new AbortController();
    activeAbort = controller;
    // Strict 4.5s client timeout so slow field Wi-Fi fails cleanly with loud diagnostics
    const timer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
    notifyVoiceLoading(true);
    try {
      response = await fetch(url, { signal: controller.signal, headers: { Accept: 'audio/mpeg' } });
    } catch (err) {
      notifyTtsError(`[TTS ERROR: network ${err?.name || 'timeout'}]`);
    } finally {
      clearTimeout(timer);
      notifyVoiceLoading(false);
      if (activeAbort === controller) activeAbort = null;
    }
    if (response?.ok) {
      putCachedResponse(url, response.clone(), cacheMeta);
    } else if (response) {
      let diag = response?.headers?.get?.('X-TTS-Diagnostic') || '';
      if (!diag) {
        try {
          const body = await response.clone().json();
          diag = body?.diagnostic || body?.message || '';
        } catch {
          /* ignore */
        }
      }
      notifyTtsError(diag || `[TTS ERROR: HTTP ${response?.status || 'unknown'}]`);
    }
  }

  if (!response?.ok) response = await cachedResponse(url, cacheMeta);
  if (!response?.ok) return false;

  const blob = await response.blob();
  if (!blob.size || seq !== speakSeq) return false;
  return playBlob(blob, seq, 6500 + spokenText.length * 110);
}

let activeUtterance = null;

function speakBrowser(text, speechLang, rate, pitch, gender, seq) {
  return new Promise((resolve) => {
    if (!synth || seq !== speakSeq) return resolve(false);

    const availableVoices = cachedVoices.length ? cachedVoices : (synth.getVoices?.() || []);
    // Smart speechSynthesis Guard: never feed Devanagari/Bengali text to an English browser voice
    if (!canSpeakBrowserSafely(text, speechLang, availableVoices)) {
      playChime('mic_lock');
      notifySpeaking(false);
      return resolve(false);
    }

    const wasActive = Boolean(synth.speaking || synth.pending);
    try {
      synth.cancel();
    } catch {
      /* noop */
    }

    let settled = false;
    let started = false;
    let startGuard = 0;
    let watchdog = 0;
    let delayTimer = 0;
    const finish = (ok = true) => {
      if (settled) return;
      settled = true;
      clearTimeout(startGuard);
      clearTimeout(watchdog);
      clearTimeout(delayTimer);
      activeUtterance = null;
      if (seq === speakSeq) notifySpeaking(false);
      resolve(ok && seq === speakSeq);
    };

    const launch = () => {
      if (settled || seq !== speakSeq) return finish(false);
      try {
        synth.resume?.();
      } catch {
        /* noop */
      }

      const utter = new SpeechSynthesisUtterance(String(text));
      activeUtterance = utter;
      const voice = pickVoice(speechLang, gender);
      if (!voice) return finish(false);
      utter.voice = voice;
      utter.lang = speechLang;
      utter.rate = rate;
      utter.pitch = pitch ?? (gender === 'male' ? 0.9 : 1.02);
      utter.volume = 1;

      utter.onstart = () => {
        started = true;
        clearTimeout(startGuard);
        if (seq === speakSeq) notifySpeaking(true);
      };
      utter.onend = () => finish(true);
      utter.onerror = () => {
        finish(false);
      };

      clearTimeout(startGuard);
      startGuard = setTimeout(() => {
        if (!started && !settled) finish(false);
      }, 1300);

      try {
        notifySpeaking(true);
        synth.speak(utter);
      } catch {
        finish(false);
      }
    };

    watchdog = setTimeout(() => finish(true), Math.min(45000, 5500 + String(text).length * 130));
    // Yield briefly after synth.cancel() so Blink/WebKit does not cancel the newly queued utterance
    if (wasActive) {
      delayTimer = setTimeout(() => launch(true), 65);
    } else {
      launch();
    }
  });
}

/**
 * Multi-tier speech output:
 * 1. Online Sarvam Bulbul v4 Flash
 * 2. Bundled/runtime cached audio
 * 3. Browser speechSynthesis with a matching gender voice
 */
export async function speak(text, lang = 'hi-IN', opts = {}) {
  if (!text) return false;
  unlockAudioNow();
  const seq = ++speakSeq;
  stopActiveAudio();
  try {
    activeAbort?.abort();
  } catch {
    /* noop */
  }
  activeAbort = null;
  if (synth) {
    try {
      synth.cancel();
    } catch {
      /* noop */
    }
  }

  const gender = opts.gender || voicePrefs.gender || 'female';
  const isSlow = opts.slow != null ? Boolean(opts.slow) : voicePrefs.slow;
  const effectiveRate = isSlow ? 0.85 : Math.min(1.15, Math.max(0.75, Number(opts.rate) || 0.96));
  const pitch = opts.pitch;
  const normalized = normalizeLang(lang);
  const spokenText = formatTextForSpeech(String(text), normalized.cloud) || String(text);

  // If health probe is still in-flight during boot, wait briefly so Sarvam priority is respected
  if (!cloud.tts && healthPending) {
    try {
      await Promise.race([healthPending, new Promise((r) => setTimeout(r, 2500))]);
    } catch {
      /* ignore */
    }
    if (seq !== speakSeq) return false;
  }

  try {
    if (await speakCloud(String(text), spokenText, normalized, effectiveRate, gender, seq)) return true;
  } catch (err) {
    notifyVoiceLoading(false);
    notifyTtsError(`[TTS ERROR: ${err?.message || 'playback-failed'}]`);
  }
  if (seq !== speakSeq) return false;

  // Step 4: Last-resort browser speechSynthesis ONLY for English (en-IN) — NEVER Devanagari/Hindi
  if (normalized.cloud !== 'en' || hasIndicScript(spokenText)) {
    playChime('mic_lock');
    notifySpeaking(false);
    return false;
  }
  return speakBrowser(spokenText, 'en-IN', effectiveRate, pitch, gender, seq);
}

export function configureForSpeech(rate = 0.85) {
  return { rate, pitch: voicePrefs.gender === 'male' ? 0.9 : 1 };
}

/* ------------------------------------------------------------------ */
/* Tier 2: Web Speech API recognition fallback                         */
/* ------------------------------------------------------------------ */

const Recognition = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : null;

export function recognitionSupported() {
  return !!Recognition;
}

let activeRecognition = null;

export function stopRecognition() {
  if (!activeRecognition) return;
  try {
    activeRecognition.onresult = null;
    activeRecognition.onerror = null;
    activeRecognition.onend = null;
    activeRecognition.stop();
  } catch {
    /* noop */
  }
  activeRecognition = null;
}

export function startRecognition({ lang = 'en-IN', onInterim, onFinal, onError, onEnd } = {}) {
  if (!Recognition) {
    onError?.('unsupported');
    return false;
  }
  stopRecognition();

  let rec;
  try {
    rec = new Recognition();
  } catch {
    onError?.('unsupported');
    return false;
  }
  activeRecognition = rec;
  rec.lang = lang;
  rec.interimResults = false;
  rec.continuous = false;
  rec.maxAlternatives = 5;

  let finalText = '';
  let delivered = false;
  let errored = false;

  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const piece = result[0]?.transcript || '';
      if (result.isFinal) finalText += ` ${piece}`;
      else interim += ` ${piece}`;
    }
    if (interim.trim() && onInterim) onInterim(interim.trim());
    if (finalText.trim() && !delivered) {
      delivered = true;
      const text = finalText.trim();
      const alternatives = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result.isFinal) continue;
        for (let j = 0; j < result.length; j += 1) {
          const candidate = String(result[j]?.transcript || '').trim();
          if (candidate && !alternatives.some((item) => item.text === candidate)) {
            alternatives.push({ text: candidate, confidence: Number(result[j]?.confidence) || 0 });
          }
        }
      }
      try {
        rec.stop();
      } catch {
        /* noop */
      }
      onFinal?.(text, alternatives);
    }
  };

  rec.onerror = (event) => {
    const code = event?.error || 'unknown';
    if (code === 'no-speech' || code === 'aborted') {
      if (!delivered && onEnd) onEnd(code);
      return;
    }
    errored = true;
    onError?.(code);
  };

  rec.onend = () => {
    if (activeRecognition === rec) activeRecognition = null;
    if (!delivered && !errored) onEnd?.();
  };

  try {
    rec.start();
    return true;
  } catch {
    activeRecognition = null;
    onError?.('start-failed');
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Live WebAudio Mic Waveform Meter (feeds 2D Avatar ring)             */
/* ------------------------------------------------------------------ */

export async function startMeter(onLevel) {
  const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  if (!navigator?.mediaDevices?.getUserMedia || !Ctx) return null;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null;
  }
  let audioContext;
  try {
    audioContext = new Ctx();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    let stopped = false;

    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }
      onLevel?.(Math.min(1, Math.sqrt(sum / data.length) * 4.5));
      raf = requestAnimationFrame(tick);
    };
    tick();

    return {
      stop() {
        stopped = true;
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((track) => track.stop());
        audioContext.close().catch(() => {});
      }
    };
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Tier 1: Cloud Sarvam STT capture                                    */
/* ------------------------------------------------------------------ */

function pickAudioMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/ogg;codecs=opus'
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      /* keep trying */
    }
  }
  return '';
}

function extensionForAudioMime(mime = '') {
  const clean = String(mime || '').split(';')[0].trim().toLowerCase();
  if (clean.includes('mp4')) return 'mp4';
  if (clean.includes('m4a')) return 'm4a';
  if (clean.includes('webm')) return 'webm';
  if (clean.includes('ogg')) return 'ogg';
  if (clean.includes('wav')) return 'wav';
  if (clean.includes('aac')) return 'aac';
  return 'webm';
}

export function captureSupported() {
  return Boolean(navigator?.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined');
}

export async function startCapture({
  onLevel,
  maxMs = 12000,
  silenceMs = 1250,
  noSpeechMs = 7000
} = {}) {
  if (!captureSupported()) throw new Error('unsupported');

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  });

  const mimeType = pickAudioMime();
  let recorder;
  try {
    recorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType, audioBitsPerSecond: 24000 } : undefined
    );
  } catch {
    recorder = new MediaRecorder(stream);
  }

  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data?.size) chunks.push(event.data);
  };

  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  let finished = false;
  let cancelled = false;
  let speechStartedAt = 0;
  let lastVoiceAt = performance.now();
  let noiseFloor = 0.006;
  let voicedFrames = 0;
  const startedAt = performance.now();
  let raf = 0;
  let safety = 0;
  let audioContext = null;

  const cleanup = () => {
    cancelAnimationFrame(raf);
    clearTimeout(safety);
    try {
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      /* noop */
    }
    if (audioContext) audioContext.close().catch(() => {});
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    cleanup();
    let blob = null;
    try {
      blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
    } catch {
      blob = null;
    }
    resolveDone({
      blob,
      mime: recorder.mimeType || mimeType || blob?.type || 'audio/webm',
      empty: !speechStartedAt || !blob || blob.size < 900,
      cancelled,
      durationMs: Math.round(performance.now() - startedAt)
    });
  };

  const stop = (isCancel = false) => {
    if (finished) return;
    cancelled = cancelled || isCancel;
    try {
      if (recorder.state !== 'inactive') recorder.stop();
      else finish();
    } catch {
      finish();
    }
  };

  recorder.onstop = finish;
  recorder.onerror = finish;

  try {
    recorder.start(250);
  } catch {
    cleanup();
    throw new Error('recorder-start-failed');
  }

  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioContext = new Ctx();
    await audioContext.resume?.();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (finished) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }
      const rms = Math.sqrt(sum / data.length);
      const level = Math.min(1, rms * 4.5);
      onLevel?.(level);
      const now = performance.now();
      if (!speechStartedAt && now - startedAt < 650) {
        noiseFloor = noiseFloor * 0.88 + rms * 0.12;
      }
      const voiceThreshold = Math.max(0.014, Math.min(0.16, noiseFloor * 2.25));
      if (rms > voiceThreshold) {
        voicedFrames += 1;
      } else {
        voicedFrames = Math.max(0, voicedFrames - 1);
      }
      if (voicedFrames >= 2) {
        if (!speechStartedAt) speechStartedAt = now;
        lastVoiceAt = now;
      }
      if (speechStartedAt && now - lastVoiceAt > silenceMs) {
        stop(false);
        return;
      }
      if (!speechStartedAt && now - startedAt > noSpeechMs) {
        stop(false);
        return;
      }
      if (now - startedAt > maxMs) {
        stop(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    // Recording still works with CSS animation
  }

  safety = setTimeout(() => stop(false), maxMs + 1000);

  return { done, stop: () => stop(true), mimeType: recorder.mimeType || mimeType };
}

async function asSarvamWav16k(blob) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AudioCtx || !Offline) return null;
  let context;
  try {
    context = new AudioCtx();
    const source = await context.decodeAudioData(await blob.arrayBuffer());
    const frames = Math.ceil(source.duration * 16000);
    if (!frames || frames > 16000 * 30) return null;
    const offline = new Offline(1, frames, 16000);
    const input = offline.createBufferSource();
    input.buffer = source;
    input.connect(offline.destination);
    input.start(0);
    const audio = await offline.startRendering();
    const samples = audio.getChannelData(0);
    const wav = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(wav);
    const write = (offset, value) => {
      for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
    };
    write(0, 'RIFF');
    view.setUint32(4, wav.byteLength - 8, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true);
    view.setUint32(28, 32000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i += 1) {
      const sample = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    }
    return new Blob([wav], { type: 'audio/wav' });
  } catch {
    return null;
  } finally {
    try {
      await context?.close();
    } catch {
      /* best-effort cleanup */
    }
  }
}

export async function transcribe(blob, mime, language = 'en') {
  if (!blob?.size) throw new Error('empty-audio');
  const rawMime = String(mime || blob.type || '').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const isSafariMp4 = rawMime.includes('mp4') || rawMime.includes('m4a') || rawMime.includes('aac');
  const normalized = isSafariMp4 ? null : await asSarvamWav16k(blob);
  const audio = normalized || blob;
  const uploadMime = normalized ? 'audio/wav' : rawMime;
  const ext = extensionForAudioMime(uploadMime);
  const langHeader = {
    bn: 'bn-IN',
    hi: 'hi-IN',
    en: 'en-IN',
    hinglish: 'hinglish'
  }[language] || 'unknown';

  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
  let response;
  try {
    response = await fetch('/api/stt', {
      method: 'POST',
      headers: {
        'Content-Type': uploadMime,
        'X-Audio-Filename': `speech.${ext}`,
        'X-Speech-Language': langHeader
      },
      body: audio,
      signal: controller.signal
    });
  } catch {
    throw new Error('network');
  } finally {
    clearTimeout(abortTimer);
  }

  if (!response.ok) throw new Error(`stt-${response.status}`);
  const payload = await response.json();
  return {
    text: String(payload?.transcript || payload?.text || '').trim(),
    language: payload?.language || null
  };
}

export function captureFrame(video, maxWidth = 1024) {
  const width = video?.videoWidth || 0;
  const height = video?.videoHeight || 0;
  if (!width || !height) return null;
  const scale = Math.min(1, maxWidth / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export async function warmVoice(text, lang, rate = 0.9, gender = 'female') {
  const normalized = normalizeLang(lang);
  const spokenText = formatTextForSpeech(String(text), normalized.cloud) || String(text);
  const cacheMeta = buildTtsCacheKey({ lang: normalized.cloud, gender, speed: rate, text: String(text) });
  const url = ttsUrl(spokenText, normalized, rate, gender);
  const existing = await cachedResponse(url, cacheMeta);
  if (existing?.ok) return { cached: true };
  const response = await fetch(url);
  if (!response.ok) return { cached: false, error: response.status };
  putCachedResponse(url, response.clone(), cacheMeta);
  return { cached: false, bytes: (await response.blob()).size };
}

/* ------------------------------------------------------------------ */
/* Hands-Free Voice Loop Parser & Offline STT Classifier               */
/* ------------------------------------------------------------------ */

const REPEAT_SLOW_RE =
  /\b(?:dobara|dubara|dheere|dhire|repeat|slow(?:ly)?|again|abar\s*bolo|abar|phir\s*se)\b|दोबारा|धीरे|फिर\s*से|আবার\s*বলো|আস্তে\s*বলো|ধীরে/i;

export function isOfflineSttError(code, online = true) {
  if (!online) return true;
  const norm = String(code || '').trim().toLowerCase();
  return norm === 'network' || norm === 'service-not-allowed' || norm === 'audio-capture-offline';
}

/**
 * Deterministic parser for hands-free voice commands on the Confirmation Gate
 * and Dose Result Card (`confirm`, `reject`, `resize_tank`, `repeat_slow`, `tank_mix`, `utterance`).
 */
export function parseVoiceLoopCommand(text, { phase = 'safe', products = [], currentProduct = null } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return { action: 'unknown', raw: '' };

  if (phase === 'confirm') {
    const parsed = parseUtterance(raw, products);
    const bareTank = parseTank(raw, products);
    const nextTank = parsed.tank ?? bareTank ?? null;
    const hasSlotChange = Boolean(parsed.crop || parsed.product || parsed.candidates.length > 0 || nextTank != null);
    if (hasSlotChange) {
      if (nextTank != null && !parsed.crop && !parsed.product && parsed.candidates.length === 0) {
        return { action: 'resize_tank', tank: nextTank, raw };
      }
      return {
        action: 'update_slots',
        crop: parsed.crop || null,
        tank: nextTank,
        product: parsed.product || null,
        candidates: parsed.candidates || [],
        raw
      };
    }
    const yn = parseYesNo(raw);
    if (yn === 'yes') return { action: 'confirm', raw };
    if (yn === 'no') return { action: 'reject', raw };
    return { action: 'unknown', raw };
  }

  if (phase === 'safe') {
    if (REPEAT_SLOW_RE.test(raw)) {
      return { action: 'repeat_slow', raw };
    }

    const routed = routeIntent(raw, products);
    if (routed.intent === INTENTS.TANK_MIX_CHECK && (routed.mixProducts?.length >= 2 || extractMixProducts(raw, products, true).length >= 2)) {
      const pair = routed.mixProducts?.length >= 2 ? routed.mixProducts : extractMixProducts(raw, products, true);
      return { action: 'tank_mix', products: pair.slice(0, 2), raw };
    }

    const parsed = routed.parsed || parseUtterance(raw, products);
    const sameProduct = currentProduct && parsed.product?.id === currentProduct.id;
    const bareTank = parseTank(raw, products);
    const nextTank = parsed.tank ?? bareTank ?? null;
    if (nextTank != null && !parsed.crop && (!parsed.product || sameProduct) && parsed.candidates.length === 0) {
      return { action: 'resize_tank', tank: nextTank, raw };
    }
    if (parsed.crop || (parsed.product && !sameProduct) || parsed.candidates.length > 0 || nextTank != null) {
      return {
        action: 'update_slots',
        crop: parsed.crop || null,
        tank: nextTank,
        product: parsed.product && !sameProduct ? parsed.product : null,
        candidates: parsed.candidates || [],
        raw
      };
    }
  }

  return { action: 'utterance', text: raw, raw };
}

/* ------------------------------------------------------------------ */
/* Emergency Siren + UI Beeps                                          */
/* ------------------------------------------------------------------ */

let sirenCtx = null;

export function startSiren(durationMs = 7000) {
  stopSiren();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return () => {};
  try {
    const ctx = new Ctx();
    sirenCtx = ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 660;
    osc.connect(gain);
    osc.start();
    ctx.resume?.();

    gain.gain.exponentialRampToValueAtTime(0.11, ctx.currentTime + 0.08);

    let high = false;
    const interval = setInterval(() => {
      high = !high;
      try {
        osc.frequency.setTargetAtTime(high ? 880 : 620, ctx.currentTime, 0.03);
      } catch {
        /* noop */
      }
    }, 420);

    let stopped = false;
    let stopTimer = 0;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(interval);
      clearTimeout(stopTimer);
      try {
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05);
        osc.stop(ctx.currentTime + 0.08);
      } catch {
        /* noop */
      }
      setTimeout(() => ctx.close().catch(() => {}), 200);
      if (sirenCtx === ctx) sirenCtx = null;
    };
    stopTimer = setTimeout(stop, durationMs);
    ctx.__stop = stop;
    return stop;
  } catch {
    return () => {};
  }
}

export function stopSiren() {
  const ctx = sirenCtx;
  sirenCtx = null;
  if (!ctx?.__stop) return;
  try {
    ctx.__stop();
  } catch {
    /* noop */
  }
}

export function beep(kind = 'tap') {
  if (kind === 'ok') return playChime('success');
  if (kind === 'warn') return playChime('danger');
  return playChime('mic_open');
}
