/**
 * Spray Sathi — Safari / iOS Audio & WebAudio Gesture Unlocker (`js/audio-unlock.js`).
 *
 * Safari and iOS WebKit block `HTMLAudioElement.play()` after async fetch/await
 * calls unless both `AudioContext` and a shared `<audio>` element were unlocked
 * synchronously inside an earlier user tap gesture (`pointerdown` / `touchstart` / `click`).
 *
 * Uses a tiny in-memory silent WAV `blob:` URL (compliant with strict `media-src 'self' blob:` CSP).
 */

let sharedAudio = null;
let sharedCtx = null;
let silentBlobUrl = null;
let unlocked = false;
let listenersInstalled = false;

function buildSilentWavBlobUrl() {
  if (silentBlobUrl) return silentBlobUrl;
  if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  const sampleRate = 8000;
  const numSamples = 400; // 50ms of pure digital silence (0x80 for 8-bit unsigned PCM)
  const buf = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buf);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  new Uint8Array(buf, 44).fill(128);
  silentBlobUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentBlobUrl;
}

export function getSharedAudioElement() {
  if (typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.setAttribute?.('playsinline', '');
    sharedAudio.playsInline = true;
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

export function getSharedAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    try {
      sharedCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

export function isAudioUnlocked() {
  return unlocked;
}

/**
 * Call synchronously inside user gesture handlers (`talk`, `demo`, `pointerdown`).
 * Safe no-op in Node.js tests or muted browsers.
 */
export function unlockAudioNow() {
  if (typeof window === 'undefined') return false;
  let progressed = false;

  const ctx = getSharedAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
      progressed = true;
    } catch {
      /* best effort */
    }
  }

  const audio = getSharedAudioElement();
  if (audio && !unlocked) {
    const url = buildSilentWavBlobUrl();
    if (url && !audio.src) {
      try {
        audio.src = url;
        audio.volume = 0.001;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch {
              /* noop */
            }
            audio.volume = 1;
            unlocked = true;
          }).catch(() => {
            audio.volume = 1;
          });
        } else {
          audio.volume = 1;
          unlocked = true;
        }
        progressed = true;
      } catch {
        audio.volume = 1;
      }
    }
  }

  if (ctx?.state === 'running') unlocked = true;
  return unlocked || progressed;
}

export function installAudioUnlock() {
  if (typeof document === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;
  const handler = () => {
    unlockAudioNow();
  };
  for (const evt of ['pointerdown', 'touchstart', 'click', 'keydown']) {
    document.addEventListener(evt, handler, { capture: true, passive: true });
  }
}
