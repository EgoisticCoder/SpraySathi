import React from 'react';
import { motion } from 'framer-motion';
import { Eye, Hand, ShieldAlert, Wind } from 'lucide-react';
import type { DoseCalculation } from '../types/spray';
import { formatNumber } from '../lib/dosage';

const TOX_STYLES: Record<string, { bg: string; border: string; label: string; text: string }> = {
  RED: { bg: '#C62828', border: '#7F1D1D', label: 'Extremely Toxic', text: '#FFFFFF' },
  YELLOW: { bg: '#D97706', border: '#78350F', label: 'Highly Toxic', text: '#FFFFFF' },
  BLUE: { bg: '#1565C0', border: '#0D47A1', label: 'Moderately Toxic', text: '#FFFFFF' },
  GREEN: { bg: '#166534', border: '#14532D', label: 'Slightly Toxic', text: '#FFFFFF' }
};

export const ToxicityTriangleBadge: React.FC<{ color?: string; compact?: boolean }> = ({ color = 'YELLOW', compact = false }) => {
  const key = String(color || 'YELLOW').toUpperCase();
  const meta = key.includes('RED')
    ? TOX_STYLES.RED
    : key.includes('BLUE')
      ? TOX_STYLES.BLUE
      : key.includes('GREEN')
        ? TOX_STYLES.GREEN
        : TOX_STYLES.YELLOW;
  const displayKey = key.includes('RED') ? 'RED' : key.includes('BLUE') ? 'BLUE' : key.includes('GREEN') ? 'GREEN' : 'YELLOW';

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold tracking-wide"
      style={{
        borderColor: meta.border,
        backgroundColor: 'var(--bg-card)',
        color: 'var(--ink-primary)'
      }}
      title={`${displayKey} triangle: ${meta.label}`}
    >
      <svg viewBox="0 0 20 20" width={compact ? 14 : 16} height={compact ? 14 : 16} aria-hidden="true">
        <polygon points="10,1.5 18.5,10 10,18.5 1.5,10" fill="#FFFFFF" stroke={meta.border} strokeWidth="1.8" />
        <polygon points="10,10 18.5,10 10,18.5 1.5,10" fill={meta.bg} />
      </svg>
      <span>{compact ? displayKey : `${displayKey} · ${meta.label}`}</span>
    </span>
  );
};

const SingleCapSvg: React.FC<{ fill: number; id: string }> = ({ fill, id }) => {
  const clamped = Math.max(0.15, Math.min(1, fill));
  const innerHeight = 19;
  const fillH = Math.round(innerHeight * clamped * 10) / 10;
  const fillY = 26 - fillH;

  return (
    <svg viewBox="0 0 28 32" width="28" height="32" aria-hidden="true" className="shrink-0">
      <defs>
        <clipPath id={id}>
          <rect x="6" y="7" width="16" height="19" rx="2" />
        </clipPath>
      </defs>
      <path
        d="M5 6.5 C5 4.8 6.3 3.5 8 3.5 H20 C21.7 3.5 23 4.8 23 6.5 V26 H25 V29 H3 V26 H5 Z"
        fill="var(--bg-subtle)"
        stroke="var(--ink-primary)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="6" y={fillY} width="16" height={fillH} fill="var(--safe)" clipPath={`url(#${id})`} />
      <line x1="7" y1="16.5" x2="11" y2="16.5" stroke="var(--ink-primary)" strokeWidth="1.1" opacity="0.45" />
      <line x1="7" y1="11.5" x2="10" y2="11.5" stroke="var(--ink-primary)" strokeWidth="1.1" opacity="0.4" />
    </svg>
  );
};

export const BottleCapVisual: React.FC<{ dose: DoseCalculation; label: string; syringeWarn: string }> = ({
  dose,
  label,
  syringeWarn
}) => {
  if (dose.useSyringeWarning || dose.total < 2) {
    const ratio = Math.max(0.12, Math.min(1, dose.total / 5));
    return (
      <div
        className="flex items-center gap-3 rounded-xl border-2 px-3.5 py-2.5"
        style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution)', color: 'var(--ink-primary)' }}
        role="status"
      >
        <svg viewBox="0 0 64 28" width="58" height="26" aria-hidden="true" className="shrink-0">
          <line x1="3" y1="14" x2="14" y2="14" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />
          <line x1="3" y1="8" x2="3" y2="20" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />
          <rect x="14" y="7" width="32" height="14" rx="2.5" fill="#FFFFFF" stroke="#14211B" strokeWidth="2" />
          <rect x="16" y="9" width={Math.round(28 * ratio)} height="10" rx="1" fill="#D97706" />
          <path d="M46 11 H54 L59 14 L54 17 H46 Z" fill="#ECE8DC" stroke="#14211B" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        <span className="text-sm font-bold leading-snug">{syringeWarn}</span>
      </div>
    );
  }

  const exact = Number(dose.caps?.exact ?? dose.rawCaps ?? dose.total / 10);
  const whole = Math.floor(exact);
  const frac = Math.round((exact - whole) * 100) / 100;
  const uidBase = `cap_${Math.round(exact * 100)}_${dose.tank}`;
  const icons: React.ReactNode[] = [];

  if (whole <= 5) {
    for (let i = 0; i < whole; i += 1) icons.push(<SingleCapSvg key={`f${i}`} fill={1} id={`${uidBase}_f${i}`} />);
    if (frac >= 0.2) icons.push(<SingleCapSvg key="p" fill={frac} id={`${uidBase}_p`} />);
    if (!icons.length) icons.push(<SingleCapSvg key="m" fill={0.25} id={`${uidBase}_m`} />);
  } else {
    for (let i = 0; i < 4; i += 1) icons.push(<SingleCapSvg key={`o${i}`} fill={1} id={`${uidBase}_o${i}`} />);
    icons.push(
      <span
        key="plus"
        className="font-mono-tabular inline-flex items-center rounded-full px-2 py-0.5 text-sm font-bold"
        style={{ backgroundColor: 'var(--safe-soft)', color: 'var(--safe)' }}
      >
        +{formatNumber(exact - 4)}
      </span>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">{icons}</div>
      <p className="text-sm font-semibold" style={{ color: 'var(--ink-muted)' }}>
        <span className="font-mono-tabular font-bold" style={{ color: 'var(--ink-primary)' }}>
          ~{dose.caps?.quarterText || formatNumber(exact)}
        </span>{' '}
        {label}
      </p>
    </div>
  );
};

export const KnapsackTankGauge: React.FC<{ tankLiters: number; maxLiters?: number }> = ({
  tankLiters,
  maxLiters = 20
}) => {
  const pct = Math.max(20, Math.min(95, Math.round((tankLiters / maxLiters) * 100)));
  const fillTop = 76 - Math.round((56 * pct) / 100);

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 64 88" width="58" height="80" aria-label={`${tankLiters} liter sprayer tank`}>
        <rect x="24" y="6" width="16" height="8" rx="2" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2" />
        <rect x="12" y="16" width="40" height="62" rx="10" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2.4" />
        <motion.rect
          x="14"
          width="36"
          rx="8"
          fill="var(--weather)"
          initial={{ y: 74, height: 2 }}
          animate={{ y: fillTop, height: Math.max(4, 76 - fillTop) }}
          transition={{ type: 'spring', stiffness: 120, damping: 18 }}
          opacity="0.88"
        />
        <text
          x="32"
          y="51"
          textAnchor="middle"
          fontSize="14"
          fontWeight="800"
          fill="var(--ink-primary)"
          className="font-mono-tabular"
        >
          {tankLiters}L
        </text>
      </svg>
    </div>
  );
};

export const PhiWaitingRing: React.FC<{ days: number | null | undefined; label: string; unit: string }> = ({
  days,
  label,
  unit
}) => {
  if (days == null || !Number.isFinite(days)) return null;
  const r = 24;
  const circ = 2 * Math.PI * r;
  const ratio = Math.max(0.08, Math.min(1, days / 30));
  const strokeColor = days >= 14 ? 'var(--caution)' : 'var(--safe)';

  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 60 60" width="56" height="56" aria-hidden="true" className="shrink-0">
        <circle cx="30" cy="30" r={r} fill="none" stroke="var(--bg-subtle)" strokeWidth="6" />
        <motion.circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: circ * (1 - ratio) }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          transform="rotate(-90 30 30)"
        />
        <text
          x="30"
          y="35"
          textAnchor="middle"
          fontSize="15"
          fontWeight="800"
          fill="var(--ink-primary)"
          className="font-mono-tabular"
        >
          {days}
        </text>
      </svg>
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
          {label}
        </div>
        <div className="font-mono-tabular text-lg font-extrabold" style={{ color: 'var(--ink-primary)' }}>
          {days} {unit}
        </div>
      </div>
    </div>
  );
};

export const PpeBadgeStrip: React.FC<{ upwindLabel: string }> = ({ upwindLabel }) => (
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {[
      { icon: Hand, label: 'Wear Gloves' },
      { icon: ShieldAlert, label: 'Cover Face Mask' },
      { icon: Eye, label: 'Eye Protection' },
      { icon: Wind, label: upwindLabel }
    ].map(({ icon: Icon, label }) => (
      <div
        key={label}
        className="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-bold"
        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
      >
        <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--safe)' }} aria-hidden="true" />
        <span className="leading-tight">{label}</span>
      </div>
    ))}
  </div>
);
