/**
 * Spray Sathi — Multi-Tier Indian Voice I/O (`js/voice.js`).
 *
 * Tier 1: Cloud Sarvam Bulbul v4 Flash TTS & Saaras v4 STT via same-origin `/api/*`
 *         with Voice Gender (female/male) and "Speak Slowly" (0.85x) controls.
 * Tier 2: Browser Web Speech API (`SpeechRecognition` + `speechSynthesis`) fallback.
 * Tier 3: Visual tap-to-speak sample chips / crop-medicine picker in `app.js`.
 */

import { installAudioUnlock, unlockAudioNow, getSharedAudioElement, getSharedAudioContext } from './audio-unlock.js';

const CLOUD_TIMEOUT_MS = 4500;
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let cachedVoices = [];
let cloud = { tts: false, stt: false };
let voicePrefs = { gender: 'female', slow: false };
let speechObserver = null;
let voiceLoadingObserver = null;
let activeAudio = null;
let activeAudioUrl = null;
let activeAbort = null;
let speakSeq = 0;
let healthPending = null;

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

function pickVoice(lang, gender = 'female') {
  const voices = cachedVoices.length ? cachedVoices : (synth?.getVoices?.() || []);
  if (!voices.length) return null;
  const target = String(lang || 'en-IN').toLowerCase();
  const prefix = target.split('-')[0];
  const genderMatch = gender === 'male'
    ? /\b(male|man|rishi|prabhat|madhur|gokul|hemant|shubh|arjun|neeraj|valluvar)\b/i
    : /\b(female|woman|lekha|kalpana|swara|heera|priya|aditi|raveena|shruti|tanishaa)\b/i;

  const exact = voices.filter((v) => String(v.lang || '').toLowerCase() === target);
  if (exact.length) {
    return (
      exact.find((v) => genderMatch.test(v.name) && /natural|google|online/i.test(v.name)) ||
      exact.find((v) => genderMatch.test(v.name)) ||
      exact.find((v) => /natural|google|online/i.test(v.name)) ||
      exact[0]
    );
  }
  const sameLanguage = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith(prefix));
  if (sameLanguage.length) {
    return sameLanguage.find((v) => genderMatch.test(v.name)) || sameLanguage[0];
  }
  return null;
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

async function cachedResponse(url) {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.match(url);
  } catch {
    return null;
  }
}

async function putCachedResponse(url, response) {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open('spray-sathi-tts-v1');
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

async function speakCloud(text, lang, rate, gender, seq) {
  if (!cloud.tts) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    // Allow cached TTS clips even offline, otherwise fail fast to browser TTS.
    const url = ttsUrl(text, lang, rate, gender);
    const hit = await cachedResponse(url);
    if (!hit?.ok) return false;
    const blob = await hit.blob();
    if (!blob.size || seq !== speakSeq) return false;
    return playBlob(blob, seq, 4500 + text.length * 100);
  }

  const url = ttsUrl(text, lang, rate, gender);
  if (url.length > 7000) return false;

  let response = await cachedResponse(url);
  if (!response?.ok) {
    const controller = new AbortController();
    activeAbort = controller;
    // Strict 4.5s client timeout so slow conference Wi-Fi or zero API credit falls back seamlessly
    const timer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
    notifyVoiceLoading(true);
    try {
      response = await fetch(url, { signal: controller.signal, headers: { Accept: 'audio/mpeg' } });
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
      notifyVoiceLoading(false);
      if (activeAbort === controller) activeAbort = null;
    }
    if (!response?.ok) return false;
    putCachedResponse(url, response.clone());
  }

  const blob = await response.blob();
  if (!blob.size || seq !== speakSeq) return false;
  return playBlob(blob, seq, 6500 + text.length * 110);
}

let activeUtterance = null;

function speakBrowser(text, speechLang, rate, pitch, gender, seq) {
  return new Promise((resolve) => {
    if (!synth || seq !== speakSeq) return resolve(false);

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

    const launch = (usePickedVoice = true) => {
      if (settled || seq !== speakSeq) return finish(false);
      try {
        synth.resume?.();
      } catch {
        /* noop */
      }

      const utter = new SpeechSynthesisUtterance(String(text));
      activeUtterance = utter;
      if (usePickedVoice) {
        const voice = pickVoice(speechLang, gender);
        if (voice) utter.voice = voice;
      }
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
        if (!started && usePickedVoice) {
          try { synth.cancel(); } catch {}
          setTimeout(() => launch(false), 60);
          return;
        }
        finish(false);
      };

      clearTimeout(startGuard);
      startGuard = setTimeout(() => {
        // Retry without forcing a specific OS voice if Chrome/Safari stalled on it
        if (!started && !settled && seq === speakSeq && usePickedVoice) {
          try { synth.cancel(); } catch {}
          setTimeout(() => launch(false), 60);
        }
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
      launch(true);
    }
  });
}

/**
 * Multi-tier speech output:
 * 1. Sarvam Bulbul v4 Flash (/api/tts with gender & pace)
 * 2. Browser speechSynthesis fallback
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
  const effectiveRate = isSlow ? 0.85 : Math.min(1.15, Math.max(0.75, Number(opts.rate) || 0.95));
  const pitch = opts.pitch;
  const normalized = normalizeLang(lang);

  // If health probe is still in-flight during boot, wait briefly so Sarvam priority is respected
  if (!cloud.tts && healthPending) {
    try {
      await Promise.race([healthPending, new Promise((r) => setTimeout(r, 2500))]);
    } catch {
      /* ignore */
    }
    if (seq !== speakSeq) return false;
  }

  if (cloud.tts) {
    try {
      if (await speakCloud(String(text), normalized, effectiveRate, gender, seq)) return true;
    } catch {
      notifyVoiceLoading(false);
      /* Fall through seamlessly to browser speechSynthesis */
    }
    if (seq !== speakSeq) return false;
  }

  return speakBrowser(String(text), normalized.speech, effectiveRate, pitch, gender, seq);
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
  const candidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      /* keep trying */
    }
  }
  return '';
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
  const normalized = await asSarvamWav16k(blob);
  const audio = normalized || blob;
  const langHeader = {
    hi: 'hi-IN',
    bn: 'bn-IN',
    en: 'en-IN',
    mr: 'mr-IN',
    ta: 'ta-IN',
    te: 'te-IN',
    hinglish: 'hinglish'
  }[language] || 'unknown';

  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
  let response;
  try {
    response = await fetch('/api/stt', {
      method: 'POST',
      headers: {
        'Content-Type': normalized ? 'audio/wav' : mime || blob.type || 'application/octet-stream',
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
  const url = ttsUrl(text, normalized, rate, gender);
  const existing = await cachedResponse(url);
  if (existing?.ok) return { cached: true };
  const response = await fetch(url);
  if (!response.ok) return { cached: false, error: response.status };
  putCachedResponse(url, response.clone());
  return { cached: false, bytes: (await response.blob()).size };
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
  const ctx = getSharedAudioContext() || (() => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    return Ctx ? new Ctx() : null;
  })();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume?.().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = kind === 'ok' ? 880 : kind === 'warn' ? 320 : 620;
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    /* noop */
  }
}
