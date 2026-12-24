import React, { useEffect } from 'react';
import { motion } from 'framer-motion';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'danger';
export type AvatarGender = 'female' | 'male';

const AVATAR_STATES: AvatarState[] = ['idle', 'listening', 'thinking', 'speaking', 'danger'];
const preloaded = new Set<string>();

function preloadSet(gender: AvatarGender) {
  if (typeof Image === 'undefined') return;
  for (const st of AVATAR_STATES) {
    const src = `/brand/avatar/${gender}-${st}.webp`;
    if (preloaded.has(src)) continue;
    preloaded.add(src);
    const img = new Image();
    img.src = src;
  }
}

interface KisanAvatarProps {
  state: AvatarState;
  gender: AvatarGender;
  size?: 'hero' | 'compact';
  micLevel?: number;
  statusText?: string;
  onClick?: () => void;
  ariaLabel?: string;
}

const STATE_RING: Record<AvatarState, string> = {
  idle: 'var(--safe-border)',
  listening: 'var(--safe)',
  thinking: 'var(--weather)',
  speaking: 'var(--safe)',
  danger: 'var(--danger)'
};

const STATE_BG: Record<AvatarState, string> = {
  idle: 'var(--safe-soft)',
  listening: 'var(--safe-soft)',
  thinking: 'var(--weather-soft)',
  speaking: 'var(--safe-soft)',
  danger: 'var(--danger-soft)'
};

export const KisanAvatar: React.FC<KisanAvatarProps> = ({
  state,
  gender,
  size = 'hero',
  micLevel = 0,
  statusText,
  onClick,
  ariaLabel = 'Spray Sathi voice assistant'
}) => {
  useEffect(() => {
    preloadSet(gender);
  }, [gender]);

  const isHero = size === 'hero';
  const dim = isHero ? 116 : 56;
  const ringColor = STATE_RING[state];
  const pillBg = STATE_BG[state];

  const inner = (
    <div className={`relative inline-flex flex-col items-center ${isHero ? 'gap-2.5' : 'gap-0'}`}>
      <div className="relative flex items-center justify-center" style={{ width: dim + (isHero ? 24 : 8), height: dim + (isHero ? 24 : 8) }}>
        {/* Listening ripple rings — reactive to live AnalyserNode micLevel */}
        {state === 'listening' && (
          <>
            <motion.span
              className="pointer-events-none absolute inset-0 rounded-full border-2"
              style={{ borderColor: 'var(--safe)', opacity: 0.4 + Math.min(0.55, micLevel * 0.55) }}
              animate={{ scale: 1 + micLevel * 0.28 }}
              transition={{ duration: 0.08, ease: 'linear' }}
              aria-hidden="true"
            />
            <motion.span
              className="pointer-events-none absolute inset-0 rounded-full border-2"
              style={{ borderColor: 'var(--safe)' }}
              initial={{ scale: 0.92, opacity: 0.65 }}
              animate={{ scale: 1.24 + micLevel * 0.24, opacity: 0 }}
              transition={{ duration: 1.35, repeat: Infinity, ease: 'easeOut' }}
              aria-hidden="true"
            />
          </>
        )}

        {/* Thinking dashed rotating arc */}
        {state === 'thinking' && (
          <motion.svg
            className="pointer-events-none absolute inset-0"
            viewBox="0 0 140 140"
            animate={{ rotate: 360 }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
            aria-hidden="true"
          >
            <circle
              cx="70"
              cy="70"
              r="65"
              fill="none"
              stroke="var(--weather)"
              strokeWidth="3.5"
              strokeDasharray="16 10"
              strokeLinecap="round"
            />
          </motion.svg>
        )}

        {/* Danger pulse ring */}
        {state === 'danger' && (
          <motion.span
            className="pointer-events-none absolute inset-1 rounded-full border-2"
            style={{ borderColor: 'var(--danger)' }}
            animate={{ scale: [1, 1.09, 1], opacity: [0.9, 0.3, 0.9] }}
            transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden="true"
          />
        )}

        {/* Main portrait container with smooth 150ms WebP crossfade */}
        <motion.div
          className="relative overflow-hidden rounded-full border-[3px] shadow-sm"
          style={{
            width: dim,
            height: dim,
            borderColor: ringColor,
            backgroundColor: pillBg
          }}
          animate={
            state === 'idle'
              ? { scale: [1, 1.022, 1] }
              : state === 'speaking'
                ? { scale: [1, 1.045, 1] }
                : state === 'danger'
                  ? { x: [0, -3, 3, -2, 2, 0] }
                  : { scale: 1 }
          }
          transition={
            state === 'danger'
              ? { duration: 0.45 }
              : state === 'speaking'
                ? { duration: 0.65, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
          }
        >
          {AVATAR_STATES.map((st) => (
            <img
              key={`${gender}-${st}`}
              src={`/brand/avatar/${gender}-${st}.webp`}
              alt={st === state ? ariaLabel : ''}
              width={dim}
              height={dim}
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-150"
              style={{ opacity: st === state ? 1 : 0 }}
            />
          ))}
        </motion.div>

        {/* Live speaking waveform bars */}
        {state === 'speaking' && isHero && (
          <div
            className="pointer-events-none absolute -bottom-0.5 flex items-end gap-1 rounded-full border px-2.5 py-1 shadow-sm"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--safe-border)' }}
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <motion.span
                key={i}
                className="w-1 rounded-full"
                style={{ backgroundColor: 'var(--safe)' }}
                animate={{ height: [5, 14 - (i % 2) * 3, 6] }}
                transition={{ duration: 0.55, delay: i * 0.08, repeat: Infinity, ease: 'easeInOut' }}
              />
            ))}
          </div>
        )}
      </div>

      {isHero && statusText && (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-bold"
          style={{
            backgroundColor: pillBg,
            borderColor: ringColor,
            color: state === 'danger' ? 'var(--danger)' : state === 'thinking' ? 'var(--weather)' : 'var(--safe)'
          }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: state === 'danger' ? 'var(--danger)' : state === 'thinking' ? 'var(--weather)' : 'var(--safe)'
            }}
          />
          {statusText}
        </span>
      )}
    </div>
  );

  if (!onClick) return inner;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="group inline-flex cursor-pointer flex-col items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--safe)] active:scale-[0.98]"
    >
      {inner}
    </button>
  );
};
