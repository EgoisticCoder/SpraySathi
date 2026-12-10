import React from 'react';
import { TOKENS } from '../lib/tokens';
import type { ToxicityColor } from '../lib/verified-data';

const META: Record<ToxicityColor, { fill: string; bg: string; stroke: string; word: string; label: string }> = {
  red: { fill: TOKENS.toxRed, bg: TOKENS.toxRedBg, stroke: '#8E1717', word: 'POISON', label: 'Extremely Toxic (RED)' },
  yellow: { fill: TOKENS.toxYellow, bg: TOKENS.toxYellowBg, stroke: '#8F5B00', word: 'POISON', label: 'Highly Toxic (YELLOW)' },
  blue: { fill: TOKENS.toxBlue, bg: TOKENS.toxBlueBg, stroke: '#0D47A1', word: 'DANGER', label: 'Moderately Toxic (BLUE)' },
  green: { fill: TOKENS.toxGreen, bg: TOKENS.toxGreenBg, stroke: '#1B5E20', word: 'CAUTION', label: 'Slightly Toxic (GREEN)' },
};

export const ToxicityDiamond: React.FC<{
  color: ToxicityColor;
  size?: number;
  rawLabel?: string;
  compact?: boolean;
}> = ({ color, size = 124, rawLabel, compact = false }) => {
  const m = META[color] || META.yellow;

  const svg = (
    <svg viewBox="0 0 80 80" width={size} height={size} style={{ flexShrink: 0 }}>
      <g transform="rotate(45 40 40)">
        <rect x="14" y="14" width="52" height="52" rx="2.5" fill="#FFFFFF" stroke={TOKENS.inkPrimary} strokeWidth="3.5" />
      </g>
      <polygon points="8,40 72,40 40,73" fill={m.fill} stroke={m.stroke} strokeWidth="1.2" />
      <line x1="8" y1="40" x2="72" y2="40" stroke={TOKENS.inkPrimary} strokeWidth="2.2" />
      <polygon points="40,4 76,40 40,76 4,40" fill="none" stroke={TOKENS.inkPrimary} strokeWidth="3.5" />
      <text
        x="40"
        y="33.5"
        textAnchor="middle"
        fontSize="9.5"
        fontWeight="900"
        letterSpacing="0.4"
        fill={TOKENS.inkPrimary}
        fontFamily="system-ui, sans-serif"
      >
        {m.word}
      </text>
      {color === 'red' && (
        <>
          <circle cx="40" cy="52" r="5" fill="#FFFFFF" />
          <path d="M33.5 60.5 L46.5 53.5 M33.5 53.5 L46.5 60.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );

  if (compact) return svg;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 20,
        padding: '16px 24px',
        borderRadius: 24,
        border: `3px solid ${m.fill}`,
        backgroundColor: m.bg,
      }}
    >
      {svg}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 22, fontWeight: 900, color: TOKENS.inkSecondary, letterSpacing: '0.06em' }}>
          CIBRC STATUTORY CLASS · {m.word}
        </span>
        <span style={{ fontSize: 30, fontWeight: 900, color: TOKENS.inkPrimary }}>
          {rawLabel || m.label}
        </span>
      </div>
    </div>
  );
};
