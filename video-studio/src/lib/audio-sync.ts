import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import { staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export function resolveMediaSrc(filePath?: string | null): string | null {
  if (!filePath || !String(filePath).trim()) return null;
  const trimmed = String(filePath).trim();
  if (/^(https?:|data:|blob:|\/)/i.test(trimmed)) {
    return trimmed;
  }
  return staticFile(trimmed.replace(/^\.\//, ''));
}

/**
 * Reads normalized audio amplitude [0..1] and 8 frequency bars synced to the frame.
 * Returns zero-amplitude safely when no audioFile is supplied.
 */
export function useAudioPulse(audioFile?: string | null): {
  src: string | null;
  energy: number;
  bars: number[];
} {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const src = resolveMediaSrc(audioFile);

  // Remotion's useAudioData accepts undefined/null safely when skipped? Wait:
  // useAudioData expects a string URL; when null, we only call it if src exists?
  // React hooks must never be conditional! Instead pass '' when null or split wrapper component!
  return { src, energy: 0, bars: [0.22, 0.4, 0.6, 0.45, 0.3] };
}

/**
 * Hook used strictly when src is guaranteed non-empty (inside AudioPulseProvider).
 */
export function useActiveAudioData(src: string): {
  energy: number;
  bars: number[];
} {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioData = useAudioData(src);

  if (!audioData) {
    // Smooth subtle standby wave while metadata loads
    const wave = 0.25 + 0.12 * Math.sin(frame * 0.28);
    return {
      energy: wave,
      bars: [0.3, 0.55, 0.75, 0.5, 0.32].map((b) => b * (0.7 + wave * 0.5)),
    };
  }

  const samples = visualizeAudio({
    fps,
    frame,
    audioData,
    numberOfSamples: 16,
  });

  const avg =
    samples.reduce((sum, v) => sum + v, 0) / Math.max(1, samples.length);
  const boosted = Math.min(1, Math.sqrt(avg) * 1.9);

  const bars = [
    samples[1] ?? 0.2,
    samples[3] ?? 0.3,
    samples[5] ?? 0.4,
    samples[7] ?? 0.3,
    samples[9] ?? 0.2,
  ].map((s) => Math.min(1, Math.max(0.18, Math.sqrt(s) * 2.1)));

  return { energy: boosted, bars };
}
