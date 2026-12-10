import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { TOKENS } from '../lib/tokens';

export const PpeIcons: React.FC<{
  glovesLabel: string;
  maskLabel: string;
  windLabel: string;
  startFrame?: number;
}> = ({ glovesLabel, maskLabel, windLabel, startFrame = 30 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const items = [
    {
      label: glovesLabel,
      delay: 0,
      svg: (
        <svg viewBox="0 0 24 24" width={68} height={68} fill="none" stroke={TOKENS.actionPrimary} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V5a2 2 0 0 0-4 0v9" />
          <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.4L3.3 16.8a2 2 0 0 1 2.8-2.8L8 16" />
        </svg>
      ),
    },
    {
      label: maskLabel,
      delay: 12,
      svg: (
        <svg viewBox="0 0 24 24" width={68} height={68} fill="none" stroke={TOKENS.actionPrimary} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 10c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v3a7 7 0 0 1-14 0v-3Z" />
          <path d="M5 10H3a1 1 0 0 0-1 1v2a2 2 0 0 0 2 2h1.5" />
          <path d="M19 10h2a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2h-1.5" />
          <path d="M9 12h6M10 15h4" />
        </svg>
      ),
    },
    {
      label: windLabel,
      delay: 24,
      svg: (
        <svg viewBox="0 0 24 24" width={68} height={68} fill="none" stroke={TOKENS.actionPrimary} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
          <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
          <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
        </svg>
      ),
    },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 22, width: '100%' }}>
      {items.map((item) => {
        const pop = spring({
          frame: Math.max(0, frame - (startFrame + item.delay)),
          fps,
          config: { damping: 12, stiffness: 150 },
        });
        return (
          <div
            key={item.label}
            style={{
              transform: `scale(${pop})`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              padding: '28px 14px',
              borderRadius: 26,
              backgroundColor: TOKENS.bgSurface,
              border: `3px solid ${TOKENS.borderStrong}`,
              boxShadow: '0 8px 24px rgba(20, 26, 22, 0.08)',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 118,
                height: 118,
                borderRadius: '50%',
                backgroundColor: TOKENS.actionSoft,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {item.svg}
            </div>
            <span style={{ fontSize: 30, fontWeight: 900, color: TOKENS.inkPrimary, lineHeight: 1.2 }}>
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};
