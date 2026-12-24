import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ExternalLink, FileText, Search, ShieldBan, X } from 'lucide-react';
import type { Product } from '../types/spray';
import { extractAsOnDate, formatToxicityColor, getVerificationTier, normalize } from '../lib/dosage';
import type { UiStrings } from '../lib/i18n';
import { ToxicityTriangleBadge } from './SafetyIcons';

const CROP_TILES = [
  { id: 'All', label: 'All' },
  { id: 'Potato', label: 'Potato' },
  { id: 'Tomato', label: 'Tomato' },
  { id: 'Brinjal', label: 'Brinjal' },
  { id: 'Chilli', label: 'Chilli' },
  { id: 'Paddy', label: 'Rice' },
  { id: 'Onion', label: 'Onion' },
  { id: 'Cabbage', label: 'Cabbage' },
  { id: 'Okra', label: 'Okra' }
];

const SYMPTOM_TILES = [
  { id: '', label: 'All issues' },
  { id: 'late blight', label: 'Late Blight' },
  { id: 'early blight', label: 'Early Blight' },
  { id: 'aphid', label: 'Aphids' },
  { id: 'borer', label: 'Fruit Borer' },
  { id: 'mildew', label: 'Powdery Mildew' },
  { id: 'leaf spot', label: 'Leaf Spot' },
  { id: 'whitefly', label: 'Whitefly' }
];

interface CatalogViewProps {
  products: Product[];
  strings: UiStrings;
  onSelectForDose: (product: Product, crop: string) => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({ products, strings, onSelectForDose }) => {
  const [selectedCrop, setSelectedCrop] = useState('Potato');
  const [selectedSymptom, setSelectedSymptom] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'VERIFIED_PILOT' | 'BANNED'>('ALL');
  const [query, setQuery] = useState('');
  const [drawerProduct, setDrawerProduct] = useState<Product | null>(null);

  const filtered = useMemo(() => {
    const q = normalize(query);
    return products.filter((p) => {
      const tier = getVerificationTier(p);
      if (statusFilter === 'VERIFIED_PILOT' && tier !== 'VERIFIED_PILOT') return false;
      if (statusFilter === 'BANNED' && tier !== 'BANNED') return false;

      if (selectedCrop !== 'All') {
        const cropHit = (p.approved_crops || []).some((r) => normalize(r.crop) === normalize(selectedCrop));
        const showBanned = tier === 'BANNED' && statusFilter !== 'VERIFIED_PILOT';
        if (!cropHit && !showBanned) return false;
      }

      if (selectedSymptom) {
        const pestText = normalize((p.approved_crops || []).flatMap((r) => r.target_pests || []).join(' '));
        if (!pestText.includes(normalize(selectedSymptom))) return false;
      }

      if (q) {
        const hay = normalize([
          p.brand,
          ...(p.popular_brands || []),
          p.active_ingredient,
          ...Object.values(p.local_aliases || {}).flat()
        ].join(' '));
        return q.split(' ').filter(Boolean).every((tok) => hay.includes(tok));
      }
      return true;
    });
  }, [products, selectedCrop, selectedSymptom, statusFilter, query]);

  return (
    <div className="space-y-4">
      {/* Header & Search */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-[22px] font-extrabold tracking-[-0.025em]">Pilot Medicines</h2>
          <span className="font-mono-tabular text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
            {filtered.length} of {products.length}
          </span>
        </div>

        <div className="surface-card flex items-center gap-2 rounded-2xl px-3.5 py-1.5">
          <Search className="h-5 w-5 shrink-0" style={{ color: 'var(--ink-muted)' }} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={strings.searchPlaceholder}
            className="min-h-[42px] w-full bg-transparent text-[15px] font-medium outline-none placeholder:text-[var(--ink-muted)]"
            style={{ color: 'var(--ink-primary)' }}
          />
        </div>

        {/* Crop Pill Rail */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
          {CROP_TILES.map((c) => {
            const active = selectedCrop === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCrop(c.id)}
                className="min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-bold transition"
                style={{
                  backgroundColor: active ? 'var(--safe)' : 'var(--bg-card)',
                  borderColor: active ? 'var(--safe)' : 'var(--border-color)',
                  color: active ? 'var(--safe-ink)' : 'var(--ink-primary)'
                }}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        {/* Issue & Verification Filters */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
          {SYMPTOM_TILES.map((sym) => {
            const active = selectedSymptom === sym.id;
            return (
              <button
                key={sym.label}
                type="button"
                onClick={() => setSelectedSymptom(sym.id)}
                className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition"
                style={{
                  backgroundColor: active ? 'var(--weather-soft)' : 'var(--bg-subtle)',
                  borderColor: active ? 'var(--weather-border)' : 'var(--border-color)',
                  color: active ? 'var(--weather)' : 'var(--ink-secondary)'
                }}
              >
                {sym.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL' as const, label: 'All statuses' },
            { id: 'VERIFIED_PILOT' as const, label: 'Pilot verified' },
            { id: 'BANNED' as const, label: 'Banned / Restricted' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className="rounded-lg px-2.5 py-1 text-[11px] font-extrabold tracking-wide transition"
              style={{
                backgroundColor: statusFilter === f.id ? 'var(--ink-primary)' : 'var(--bg-subtle)',
                color: statusFilter === f.id ? 'var(--bg-card)' : 'var(--ink-muted)'
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Elevated Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {filtered.map((p) => {
          const tier = getVerificationTier(p);
          const asOn = extractAsOnDate(p);
          const cropRule = (p.approved_crops || []).find((r) => normalize(r.crop) === normalize(selectedCrop)) || p.approved_crops?.[0];

          return (
            <article
              key={p.id}
              className="surface-card flex flex-col justify-between gap-3 rounded-[22px] p-4"
              style={tier === 'BANNED' ? { borderColor: 'var(--danger-border)' } : undefined}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-[17px] font-extrabold tracking-[-0.015em]">{p.brand}</h3>
                    <p className="truncate text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
                      {p.active_ingredient}
                    </p>
                  </div>
                  <ToxicityTriangleBadge color={formatToxicityColor(p.toxicity_color)} compact />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span
                    className="rounded-full px-2.5 py-0.5"
                    style={{
                      backgroundColor: tier === 'BANNED' ? 'var(--danger-soft)' : tier === 'VERIFIED_PILOT' ? 'var(--safe-soft)' : 'var(--caution-soft)',
                      color: tier === 'BANNED' ? 'var(--danger)' : tier === 'VERIFIED_PILOT' ? 'var(--safe)' : 'var(--caution)'
                    }}
                  >
                    {tier === 'BANNED' ? 'BANNED' : 'VERIFIED'}
                  </span>
                  {p.formulation_type && (
                    <span className="font-mono-tabular rounded-full px-2 py-0.5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      {p.formulation_type}
                    </span>
                  )}
                  {cropRule?.waiting_period_days != null && tier !== 'BANNED' && (
                    <span className="font-mono-tabular rounded-full px-2 py-0.5" style={{ backgroundColor: 'var(--weather-soft)', color: 'var(--weather)' }}>
                      Wait {cropRule.waiting_period_days}d
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--border-color)' }}>
                <button
                  type="button"
                  onClick={() => onSelectForDose(p, selectedCrop === 'All' ? (cropRule?.crop || 'Potato') : selectedCrop)}
                  className={`${tier === 'BANNED' ? 'btn-tactile-danger' : 'btn-tactile-safe'} min-h-[44px] flex-1 rounded-xl px-3 text-sm font-extrabold`}
                >
                  {tier === 'BANNED' ? 'View Ban Alert' : 'Check Dose'}
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerProduct(p)}
                  className="btn-tactile-ghost flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-3 text-xs font-bold"
                  title={`${strings.asOn}: ${asOn}`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Sources</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Notion-style Source & Citation Ledger Drawer */}
      <AnimatePresence>
        {drawerProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={() => setDrawerProduct(null)}
          >
            <motion.div
              initial={{ y: 36, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 36, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="surface-card max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] p-5 sm:rounded-[28px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.08em]" style={{ color: 'var(--safe)' }}>
                    {strings.sourceLedger}
                  </span>
                  <h3 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em]">{drawerProduct.brand}</h3>
                  <p className="text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
                    {drawerProduct.active_ingredient}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerProduct(null)}
                  className="tap-48 flex items-center justify-center rounded-full border"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-subtle)' }}
                  aria-label="Close drawer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <dl className="mt-4 divide-y rounded-2xl border text-sm" style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="p-3.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Status</dt>
                  <dd className="mt-0.5 font-extrabold">{getVerificationTier(drawerProduct)}</dd>
                </div>
                <div className="p-3.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Citation &amp; As-On Date</dt>
                  <dd className="mt-0.5 font-medium">{drawerProduct.source_citation || 'Verified pilot entry — cross-check bottle label'}</dd>
                  <dd className="font-mono-tabular mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                    {strings.asOn}: {extractAsOnDate(drawerProduct)}
                  </dd>
                  <a
                    href={drawerProduct.source_url || 'https://ppqs.gov.in/divisions/cib-rc/registered-products'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold underline"
                    style={{ color: 'var(--weather)' }}
                  >
                    Official PPQS / CIBRC Portal <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="p-3.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Unit Conversion Formula</dt>
                  <dd className="font-mono-tabular mt-0.5 text-xs">
                    tank_dose = rate_per_L × tank_L · cap_equiv = tank_dose ÷ 10 (syringe alert if &lt; 2 mL/g)
                  </dd>
                </div>
              </dl>

              {getVerificationTier(drawerProduct) === 'BANNED' && (
                <div className="mt-3 flex items-start gap-2 rounded-2xl border p-3.5 text-sm font-bold" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger-border)', color: 'var(--danger)' }}>
                  <ShieldBan className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{drawerProduct.restriction_order || 'Banned or restricted for agricultural use.'}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const targetCrop = selectedCrop === 'All' ? (drawerProduct.approved_crops?.[0]?.crop || 'Potato') : selectedCrop;
                  setDrawerProduct(null);
                  onSelectForDose(drawerProduct, targetCrop);
                }}
                className={`${getVerificationTier(drawerProduct) === 'BANNED' ? 'btn-tactile-danger' : 'btn-tactile-safe'} tap-56 mt-4 w-full rounded-2xl text-[15px] font-extrabold`}
              >
                Open in Dosage &amp; Safety Checker
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
