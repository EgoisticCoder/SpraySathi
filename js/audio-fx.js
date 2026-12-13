/**
 * Spray Sathi — Zero-Dependency WebAudio Chimes & Haptics (`js/audio-fx.js`).
 *
 * Respects `audio-unlock.js` for iOS Safari / WebKit first-tap unlock and
 * safely no-ops in Node.js / SSR tests or devices without WebAudio/Vibration.
 */

import { getSharedAudioContext, unlockAudioNow } from './audio-unlock.js';

export const CHIME_SPECS = {
  mic_open: { durationMs: 75, description: 'Crisp 75ms rising soft sine/triangle tone' },
  mic_lock: { durationMs: 65, description: 'Crisp 65ms gentle confirmation pop' },
  success: { durationMs: 120, description: 'Warm two-note emerald chord (120ms)' },
  danger: { durationMs: 220, description: 'Urgent double low-pulse alert tone (220ms)' }
};

export const HAPTIC_PATTERNS = {
  tap: 18,
  confirm: [25, 40, 25],
  danger: [120, 70, 120, 70, 180]
};

/**
 * Triggers a semantic vibration pattern if `navigator.vibrate` is supported.
 * @param {'tap'|'confirm'|'danger'} kind
 * @returns {boolean}
 */
export function triggerHaptic(kind = 'tap') {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  const pattern = HAPTIC_PATTERNS[kind] ?? HAPTIC_PATTERNS.tap;
  try {
    navigator.vibrate(pattern);
    return true;
  } catch {
    return false;
  }
}

function scheduleTone(ctx, { type = 'sine', startFreq, endFreq, startOffset = 0, duration = 0.075, peakGain = 0.08 }) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  if (endFreq && endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.014, duration * 0.28));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

/**
 * Plays a lightweight synthesized WebAudio chime via the unlocked shared AudioContext.
 * @param {'mic_open'|'mic_lock'|'success'|'danger'} kind
 * @returns {boolean}
 */
export function playChime(kind = 'mic_open') {
  if (typeof window === 'undefined') return false;
  unlockAudioNow();
  const ctx = getSharedAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume?.().catch(() => {});
    }

    switch (kind) {
      case 'mic_open':
        // Crisp 75ms Wispr-style rising soft triangle/sine glide
        scheduleTone(ctx, {
          type: 'triangle',
          startFreq: 520,
          endFreq: 860,
          duration: 0.075,
          peakGain: 0.075
        });
        return true;

      case 'mic_lock':
        // Crisp 65ms gentle confirmation pop
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 740,
          endFreq: 540,
          duration: 0.065,
          peakGain: 0.08
        });
        return true;

      case 'success':
        // Warm two-note emerald chord (C5 + E5 over 120ms)
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 523.25,
          endFreq: 523.25,
          startOffset: 0,
          duration: 0.12,
          peakGain: 0.065
        });
        scheduleTone(ctx, {
          type: 'triangle',
          startFreq: 659.25,
          endFreq: 783.99,
          startOffset: 0.02,
          duration: 0.1,
          peakGain: 0.055
        });
        return true;

      case 'danger':
        // Urgent double low-pulse alert tone (220ms total)
        scheduleTone(ctx, {
          type: 'sawtooth',
          startFreq: 280,
          endFreq: 215,
          startOffset: 0,
          duration: 0.095,
          peakGain: 0.075
        });
        scheduleTone(ctx, {
          type: 'sawtooth',
          startFreq: 265,
          endFreq: 195,
          startOffset: 0.12,
          duration: 0.1,
          peakGain: 0.085
        });
        return true;

      default:
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 620,
          endFreq: 660,
          duration: 0.075,
          peakGain: 0.06
        });
        return true;
    }
  } catch {
    return false;
  }
}
