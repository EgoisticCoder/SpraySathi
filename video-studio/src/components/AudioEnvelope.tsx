import React from 'react';
import { Audio, useCurrentFrame } from 'remotion';
import { resolveMediaSrc, useActiveAudioData } from '../lib/audio-sync';

export interface AudioPulseValues {
  energy: number;
  bars: number[];
}

const ActiveAudioReader: React.FC<{
  src: string;
  children: (pulse: AudioPulseValues) => React.ReactNode;
}> = ({ src, children }) => {
  const pulse = useActiveAudioData(src);
  return (
    <>
      <Audio src={src} />
      {children(pulse)}
    </>
  );
};

/**
 * Provides real audio amplitude (via Remotion `useAudioData` + `visualizeAudio`)
 * when `audioFile` is supplied, and smoothly falls back to gentle deterministic
 * motion when no MP3 is provided.
 */
export const AudioPulseProvider: React.FC<{
  audioFile?: string | null;
  children: (pulse: AudioPulseValues) => React.ReactNode;
}> = ({ audioFile, children }) => {
  const frame = useCurrentFrame();
  const src = resolveMediaSrc(audioFile);

  if (src) {
    return <ActiveAudioReader src={src}>{children}</ActiveAudioReader>;
  }

  const wave = 0.25 + 0.18 * Math.sin(frame * 0.28);
  const bars = [0.3, 0.55, 0.8, 0.52, 0.35].map((b, idx) =>
    Math.min(1, Math.max(0.18, b * (0.65 + 0.45 * Math.sin(frame * 0.35 + idx * 0.9))))
  );
  return <>{children({ energy: wave, bars })}</>;
};
