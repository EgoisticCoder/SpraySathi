import React from 'react';
import { Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { TOKENS } from '../lib/tokens';
import type { AvatarGender } from '../lib/verified-data';

export type AvatarPose = 'idle' | 'listening' | 'thinking' | 'speaking' | 'danger';

export const AvatarStage: React.FC<{
  gender: AvatarGender;
  pose: AvatarPose;
  audioEnergy?: number;
  audioBars?: number[];
  size?: number;
  statusText?: string;
  dangerShake?: boolean;
}> = ({
  gender,
  pose,
  audioEnergy = 0,
  audioBars = [0.28, 0.52, 0.78, 0.56, 0.34],
  size = 340,
  statusText,
  dangerShake = false,
}) => {
  const frame = useCurrentFrame();
  const safeGender = gender === 'male' ? 'male' : 'female';
  const imgSrc = staticFile(`avatar/${safeGender}-${pose}.webp`);

  const breath = 1 + 0.02 * Math.sin(frame * 0.14);
  const voiceScale = pose === 'speaking' || pose === 'listening' ? 1 + audioEnergy * 0.09 : breath;
  const shakeX =
    dangerShake && pose === 'danger' && frame < 24
      ? Math.sin(frame * 1.4) * interpolate(frame, [0, 24], [14, 0], { extrapolateRight: 'clamp' })
      : 0;

  const isDanger = pose === 'danger';
  const ringColor = isDanger ? TOKENS.toxRed : TOKENS.actionPrimary;
  const ringBg = isDanger ? TOKENS.toxRedBg : TOKENS.actionSoft;
  const pillTextColor = isDanger ? TOKENS.inkInverse : TOKENS.actionPrimaryPress;
  const pillBg = isDanger ? TOKENS.toxRed : TOKENS.actionSoft;

  const showWave = pose === 'listening' || pose === 'speaking';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
      <div
        style={{
          position: 'relative',
          width: size,
          height: size,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translateX(${shakeX}px) scale(${voiceScale})`,
        }}
      >
        {/* Outer reactive emerald/crimson aura */}
        <div
          style={{
            position: 'absolute',
            inset: -18,
            borderRadius: '50%',
            border: `5px solid ${ringColor}`,
            opacity: showWave ? 0.25 + audioEnergy * 0.55 : isDanger ? 0.5 + 0.35 * Math.sin(frame * 0.3) : 0.22,
            transform: `scale(${1 + audioEnergy * 0.08})`,
          }}
        />

        {/* Circular Avatar Portrait */}
        <div
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            overflow: 'hidden',
            backgroundColor: ringBg,
            border: `10px solid ${ringColor}`,
            boxShadow: `0 18px 42px rgba(20, 26, 22, 0.18), 0 0 0 8px ${TOKENS.bgSurface}`,
          }}
        >
          <Img src={imgSrc} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>

        {/* Live Audio Waveform Bars */}
        {showWave && (
          <div
            style={{
              position: 'absolute',
              bottom: -16,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 22px',
              borderRadius: 999,
              backgroundColor: TOKENS.actionPrimaryPress,
              border: `4px solid ${TOKENS.bgSurface}`,
            }}
          >
            {audioBars.map((val, i) => {
              const barH = Math.round(14 + val * 30);
              return (
                <div
                  key={i}
                  style={{
                    width: 8,
                    height: barH,
                    borderRadius: 999,
                    backgroundColor: '#A7F3D0',
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      {statusText && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 26px',
            borderRadius: 999,
            backgroundColor: pillBg,
            border: `3px solid ${ringColor}`,
            color: pillTextColor,
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              backgroundColor: 'currentColor',
            }}
          />
          <span>{statusText}</span>
        </div>
      )}
    </div>
  );
};
