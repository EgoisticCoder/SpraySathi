import type { LangCode } from '../types/spray';
import type { AvatarGender } from '../components/KisanAvatar';

interface ManifestEntry {
  id: string;
  lang: string;
  gender: string;
  url: string;
}

let currentAudio: HTMLAudioElement | null = null;
let currentUrl: string | null = null;
let manifestPromise: Promise<Map<string, ManifestEntry>> | null = null;

function loadOfflineManifest(): Promise<Map<string, ManifestEntry>> {
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch('/data/offline-audio-manifest.json')
    .then(async (res) => {
      if (!res.ok) return new Map<string, ManifestEntry>();
      const json = await res.json();
      const map = new Map<string, ManifestEntry>();
      const entries = Array.isArray(json?.entries) ? json.entries : [];
      for (const e of entries) {
        if (e?.id && e?.url) {
          map.set(String(e.id), {
            id: String(e.id),
            lang: String(e.lang || 'en'),
            gender: String(e.gender || 'female'),
            url: String(e.url).replace(/^\.\//, '/')
          });
        }
      }
      return map;
    })
    .catch(() => new Map<string, ManifestEntry>());
  return manifestPromise;
}

export function stopSpeaking(): void {
  try {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.currentTime = 0;
      currentAudio = null;
    }
    if (currentUrl && currentUrl.startsWith('blob:')) {
      URL.revokeObjectURL(currentUrl);
    }
    currentUrl = null;
  } catch {
    /* ignore */
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    /* ignore */
  }
}

async function playAudioUrl(
  url: string,
  { isBlob = false, onStart, onEnd }: { isBlob?: boolean; onStart?: () => void; onEnd?: () => void }
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const audio = new Audio(url);
      currentAudio = audio;
      currentUrl = isBlob ? url : null;
      audio.onended = () => {
        stopSpeaking();
        onEnd?.();
      };
      audio.onerror = () => {
        stopSpeaking();
        onEnd?.();
        resolve(false);
      };
      onStart?.();
      audio
        .play()
        .then(() => resolve(true))
        .catch(() => {
          stopSpeaking();
          onEnd?.();
          resolve(false);
        });
    } catch {
      onEnd?.();
      resolve(false);
    }
  });
}

/**
 * Manifest-first voice playback:
 *  1. Pre-cached offline MP3 (`/assets/offline-tts/*.mp3`) for 0-latency offline reliability
 *  2. Sarvam Cloud TTS (`/api/tts`)
 *  3. Browser `speechSynthesis` fallback
 */
export async function speakAdvisory({
  text,
  lang,
  gender = 'female',
  clipId,
  onStart,
  onEnd
}: {
  text: string;
  lang: LangCode;
  gender?: AvatarGender;
  clipId?: string;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<boolean> {
  stopSpeaking();

  // 1. Offline pre-cached MP3 clip (instant zero-network playback for female default)
  if (clipId) {
    const manifest = await loadOfflineManifest();
    const hit = manifest.get(`${clipId}.${lang}`);
    if (hit && (gender === 'female' || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
      const played = await playAudioUrl(hit.url, { isBlob: false, onStart, onEnd });
      if (played) return true;
    }
  }

  const clean = String(text || '').trim();
  if (!clean) {
    onEnd?.();
    return false;
  }

  // 2. Sarvam Cloud TTS via same-origin server proxy
  try {
    const qs = new URLSearchParams({ text: clean.slice(0, 480), lang, gender, pace: '0.96' });
    const res = await fetch(`/api/tts?${qs.toString()}`, { signal: AbortSignal.timeout(5500) });
    if (res.ok && res.headers.get('content-type')?.includes('audio')) {
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const played = await playAudioUrl(blobUrl, { isBlob: true, onStart, onEnd });
      if (played) return true;
    }
  } catch {
    /* fallback */
  }

  // 3. Offline clip fallback even if male voice failed online
  if (clipId) {
    const manifest = await loadOfflineManifest();
    const hit = manifest.get(`${clipId}.${lang}`);
    if (hit) {
      const played = await playAudioUrl(hit.url, { isBlob: false, onStart, onEnd });
      if (played) return true;
    }
  }

  // 4. Browser speechSynthesis fallback
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = lang === 'bn' ? 'bn-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 0.94;
      utter.onstart = () => onStart?.();
      utter.onend = () => onEnd?.();
      utter.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      onEnd?.();
    }
  }

  onEnd?.();
  return false;
}
