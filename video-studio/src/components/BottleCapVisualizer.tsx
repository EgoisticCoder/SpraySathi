import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { TOKENS } from '../lib/tokens';
import type { CapBreakdown } from '../lib/verified-data';

const CapIcon: React.FC<{ fillRatio: number; uid: string; scale: number }> = ({ fillRatio, uid, scale }) => {
  const clamped = Math.max(0.18, Math.min(1, fillRatio));
  const innerTop = 7;
  const innerBottom = 26;
  const fillHeight = Math.round((innerBottom - innerTop) * clamped * 10) / 10;
  const fillY = innerBottom - fillHeight;

  return (
    <div style={{ transform: `scale(${scale})`, transformOrigin: 'center' }}>
      <svg viewBox="0 0 28 32" width={104} height={118}>
        <defs>
          <clipPath id={uid}>
            <rect x="6" y="7" width="16" height="19" rx="2" />
          </clipPath>
        </defs>
        <path
          d="M5 6.5 C5 4.8 6.3 3.5 8 3.5 H20 C21.7 3.5 23 4.8 23 6.5 V26 H25 V29 H3 V26 H5 Z"
          fill={TOKENS.bgSubtle}
          stroke={TOKENS.inkPrimary}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <rect x="6" y={fillY} width="16" height={fillHeight} fill={TOKENS.actionPrimary} clipPath={`url(#${uid})`} />
        <line x1="7" y1="16.5" x2="11" y2="16.5" stroke={TOKENS.inkPrimary} strokeWidth="1.2" opacity="0.5" />
        <line x1="7" y1="11.5" x2="10" y2="11.5" stroke={TOKENS.inkPrimary} strokeWidth="1.2" opacity="0.4" />
        <line x1="9" y1="5" x2="9" y2="7" stroke={TOKENS.inkSecondary} strokeWidth="1.2" />
        <line x1="14" y1="5" x2="14" y2="7" stroke={TOKENS.inkSecondary} strokeWidth="1.2" />
        <line x1="19" y1="5" x2="19" y2="7" stroke={TOKENS.inkSecondary} strokeWidth="1.2" />
      </svg>
    </div>
  );
};

export const BottleCapVisualizer: React.FC<{
  caps: CapBreakdown | null;
  rawCaps: number;
  total: number;
  unit: 'g' | 'ml';
  useSyringeWarning: boolean;
  capLabel: string;
  syringeBadge: string;
  startFrame?: number;
}> = ({
  caps,
  rawCaps,
  total,
  unit,
  useSyringeWarning,
  capLabel,
  syringeBadge,
  startFrame = 25,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (useSyringeWarning) {
    const pop = spring({
      frame: Math.max(0, frame - startFrame),
      fps,
      config: { damping: 12, stiffness: 160 },
    });
    const ratio = Math.max(0.12, Math.min(1, total / 5));
    const fillW = Math.round(56 * ratio);

    return (
      <div
        style={{
          transform: `scale(${pop})`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
          padding: '26px 32px',
          borderRadius: 28,
          backgroundColor: TOKENS.toxYellowBg,
          border: `5px solid ${TOKENS.toxYellow}`,
        }}
      >
        <svg viewBox="0 0 120 44" width={260} height={96}>
          <line x1="6" y1="22" x2="26" y2="22" stroke="#8F5B00" strokeWidth="5" strokeLinecap="round" />
          <line x1="6" y1="11" x2="6" y2="33" stroke="#8F5B00" strokeWidth="5" strokeLinecap="round" />
          <rect x="26" y="10" width="64" height="24" rx="4" fill="#FFFFFF" stroke={TOKENS.inkPrimary} strokeWidth="3" />
          <rect x="29" y="13" width={fillW} height="18" rx="2" fill={TOKENS.toxYellow} />
          <line x1="40" y1="10" x2="40" y2="17" stroke={TOKENS.inkPrimary} strokeWidth="2.2" />
          <line x1="52" y1="10" x2="52" y2="19" stroke={TOKENS.inkPrimary} strokeWidth="2.2" />
          <line x1="64" y1="10" x2="64" y2="17" stroke={TOKENS.inkPrimary} strokeWidth="2.2" />
          <line x1="76" y1="10" x2="76" y2="19" stroke={TOKENS.inkPrimary} strokeWidth="2.2" />
          <path d="M90 17 H106 L116 22 L106 27 H90 Z" fill={TOKENS.bgSubtle} stroke={TOKENS.inkPrimary} strokeWidth="3" strokeLinejoin="round" />
        </svg>
        <div style={{ fontSize: 34, fontWeight: 900, color: '#6B4200', textAlign: 'center' }}>
          💉 {syringeBadge}
        </div>
      </div>
    );
  }

  const exact = caps?.exact ?? rawCaps ?? 1;
  const whole = Math.floor(exact);
  const frac = Math.round((exact - whole) * 100) / 100;
  const ratios: number[] = [];

  if (whole <= 5 && whole + (frac >= 0.2 ? 1 : 0) <= 6) {
    for (let i = 0; i < whole; i += 1) ratios.push(1);
    if (frac >= 0.2) ratios.push(frac);
    if (ratios.length === 0) ratios.push(0.25);
  } else {
    ratios.push(1, 1, 1, 1);
  }

  const countText = caps?.quarterText || String(rawCaps);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 18,
        padding: '24px 28px',
        borderRadius: 28,
        backgroundColor: TOKENS.actionSoft,
        border: `4px solid ${TOKENS.actionPrimary}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, flexWrap: 'wrap' }}>
        {ratios.map((ratio, idx) => {
          const capPop = spring({
            frame: Math.max(0, frame - (startFrame + idx * 10)),
            fps,
            config: { damping: 11, stiffness: 170 },
          });
          return <CapIcon key={idx} fillRatio={ratio} uid={`vcap-${idx}-${Math.round(ratio * 100)}`} scale={capPop} />;
        })}
        {whole > 5 && (
          <span
            style={{
              padding: '10px 20px',
              borderRadius: 999,
              backgroundColor: TOKENS.actionPrimary,
              color: TOKENS.inkInverse,
              fontSize: 36,
              fontWeight: 900,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            +{Math.round((exact - 4) * 10) / 10}
          </span>
        )}
      </div>

      <div
        style={{
          fontSize: 38,
          fontWeight: 900,
          color: TOKENS.actionPrimaryPress,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {countText} {capLabel} <span style={{ fontSize: 28, fontWeight: 700, color: TOKENS.inkSecondary }}>(10{unit}/cap)</span>
      </div>
    </div>
  );
};
