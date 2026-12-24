import React from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import type { LangCode } from '../types/spray';
import { KisanAvatar, type AvatarGender } from './KisanAvatar';

interface LanguageGateProps {
  gender: AvatarGender;
  onSelect: (lang: LangCode) => void;
}

const CHOICES: Array<{ code: LangCode; native: string; sub: string; sample: string }> = [
  { code: 'bn', native: 'বাংলা', sub: 'Bengali', sample: 'নমস্কার — স্প্রে সাথী' },
  { code: 'hi', native: 'हिन्दी', sub: 'Hindi', sample: 'नमस्कार — स्प्रे साथी' },
  { code: 'en', native: 'English', sub: 'EN-IN', sample: 'Safe spray help' }
];

export const LanguageGate: React.FC<LanguageGateProps> = ({ gender, onSelect }) => (
  <div
    data-testid="language-gate"
    className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
    style={{ backgroundColor: 'var(--bg-canvas)' }}
    role="dialog"
    aria-modal="true"
    aria-labelledby="lang-gate-title"
  >
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="surface-card w-full max-w-md space-y-5 rounded-[32px] p-6 text-center"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="flex items-center gap-2">
          <img
            src="/brand/spray-sathi-mark.png"
            alt="Spray Sathi"
            width={32}
            height={32}
            className="h-8 w-8 rounded-xl border"
            style={{ borderColor: 'var(--border-color)' }}
          />
          <span className="text-lg font-extrabold tracking-[-0.02em]">Spray Sathi</span>
        </div>

        <KisanAvatar state="idle" gender={gender} size="hero" ariaLabel="Spray Sathi companion" />

        <div className="space-y-1">
          <h1 id="lang-gate-title" className="text-[22px] font-extrabold tracking-[-0.025em] leading-snug">
            ভাষা বেছে নিন · भाषा चुनें
          </h1>
          <p className="text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
            Choose your language to begin
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {CHOICES.map((c, idx) => (
          <motion.button
            key={c.code}
            type="button"
            data-testid={`lang-choice-${c.code}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.06 * idx }}
            onClick={() => onSelect(c.code)}
            className={`${idx === 0 ? 'btn-tactile-safe' : 'btn-tactile-ghost'} tap-56 flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-3 text-left`}
          >
            <div>
              <div className="text-[19px] font-extrabold leading-tight">{c.native}</div>
              <div className="text-xs font-semibold opacity-80">{c.sample}</div>
            </div>
            <span className="text-xs font-extrabold uppercase tracking-wider opacity-85">{c.sub}</span>
          </motion.button>
        ))}
      </div>

      <p
        className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold"
        style={{ color: 'var(--ink-muted)' }}
      >
        <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--safe)' }} />
        Pilot decision-support · Works offline
      </p>
    </motion.div>
  </div>
);
