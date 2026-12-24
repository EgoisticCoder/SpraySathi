import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  ChevronDown,
  PhoneCall,
  ShieldAlert,
  ShieldBan,
  Square,
  Volume2
} from 'lucide-react';
import type { LangCode, Product, SprayDiaryEntry, WeatherPayload } from '../types/spray';
import {
  checkRepeatChemicalRisk,
  evaluateSafeDose,
  extractAsOnDate,
  formatNumber,
  formatToxicityColor,
  getVerificationTier
} from '../lib/dosage';
import type { UiStrings } from '../lib/i18n';
import {
  BottleCapVisual,
  KnapsackTankGauge,
  PhiWaitingRing,
  PpeBadgeStrip,
  ToxicityTriangleBadge
} from './SafetyIcons';
import { InlineWeatherVerdict } from './InlineWeatherVerdict';
import { KisanAvatar, type AvatarGender, type AvatarState } from './KisanAvatar';

const TANK_PRESETS = [10, 15, 16, 20];

interface DosageConfirmCardProps {
  product: Product;
  allProducts: Product[];
  crop: string;
  pest?: string | null;
  tankLiters: number;
  onCropChange: (crop: string) => void;
  onTankChange: (liters: number) => void;
  batchNo?: string | null;
  expiryDate?: string | null;
  mismatchWarning?: string | null;
  weather: WeatherPayload | null;
  weatherLoading: boolean;
  diary: SprayDiaryEntry[];
  lang: LangCode;
  strings: UiStrings;
  onSaveDiary: (entry: SprayDiaryEntry) => Promise<void>;
  onOpenWeatherTab: () => void;
  onSwitchProduct?: (p: Product) => void;
  onClear?: () => void;
  avatarGender?: AvatarGender;
  speaking?: boolean;
  onSpeak?: (text: string, clipId?: string) => void;
  onStopSpeak?: () => void;
}

export const DosageConfirmCard: React.FC<DosageConfirmCardProps> = ({
  product,
  allProducts,
  crop,
  pest = null,
  tankLiters,
  onCropChange,
  onTankChange,
  batchNo = null,
  expiryDate = null,
  mismatchWarning = null,
  weather,
  weatherLoading,
  diary,
  strings,
  onSaveDiary,
  onOpenWeatherTab,
  onSwitchProduct,
  onClear,
  avatarGender = 'female',
  speaking = false,
  onSpeak,
  onStopSpeak
}) => {
  const [tanksSprayed, setTanksSprayed] = useState(1);
  const [spendInr, setSpendInr] = useState('');
  const [note, setNote] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [showAgronomist, setShowAgronomist] = useState(false);

  const availableCrops = useMemo(() => {
    const fromApproved = (product.approved_crops || []).map((r) => r.crop);
    const fromRestricted = (product.restricted_crops || [])
      .map((r) => (typeof r === 'string' ? r : r.crop || ''))
      .filter(Boolean);
    return [...new Set([...fromApproved, ...fromRestricted, 'Potato', 'Tomato', 'Brinjal', 'Chilli', 'Paddy'])];
  }, [product]);

  const safety = useMemo(
    () => evaluateSafeDose({ product, crop, pest, tankLiters, expiryDate }),
    [product, crop, pest, tankLiters, expiryDate]
  );

  const repeatRisk = useMemo(
    () => (safety.blocked ? null : checkRepeatChemicalRisk(product, crop, diary, allProducts)),
    [safety.blocked, product, crop, diary, allProducts]
  );

  const asOn = extractAsOnDate(product);
  const tier = getVerificationTier(product);
  const toxColor = formatToxicityColor(product.toxicity_color || product.toxicity_triangle);
  const isHardStop =
    safety.reason === 'banned' ||
    safety.reason === 'restricted_pco' ||
    safety.reason === 'crop_banned' ||
    safety.reason === 'expired';

  const cardAvatarState: AvatarState = speaking ? 'speaking' : isHardStop ? 'danger' : 'idle';
  const spokenClipId =
    safety.reason === 'expired'
      ? 'ui_expired_stop'
      : isHardStop
        ? 'demo_3_banned'
        : `prod_${product.id}`;
  const spokenSummary = isHardStop
    ? `Stop! ${product.brand} cannot be used. ${safety.reason === 'expired' ? 'This bottle is expired.' : 'This chemical is banned or restricted.'} Call Kisan Call Centre 1800-180-1551.`
    : safety.dose
      ? `${product.brand} for ${crop}. Add ${formatNumber(safety.dose.total)} ${safety.dose.unit} in a ${safety.dose.tank} liter tank. Wait ${safety.dose.phiDays ?? 0} days before harvest. ${weather ? weather.verdict : ''}`
      : safety.message;

  const handleSave = async () => {
    if (safety.blocked || !safety.dose) return;
    const entry: SprayDiaryEntry = {
      id: `spray_${Date.now()}`,
      createdAt: new Date().toISOString(),
      productId: product.id,
      productBrand: product.brand,
      activeIngredient: product.active_ingredient,
      moaGroup: product.moa_group,
      crop,
      pest,
      tankLiters: safety.dose.tank,
      tanksSprayed: Math.max(1, Number(tanksSprayed) || 1),
      doseTotal: safety.dose.total,
      doseUnit: safety.dose.unit,
      phiDays: safety.dose.phiDays ?? null,
      safeHarvestISO: safety.safeHarvestISO,
      batchNo,
      expiryDate,
      spendInr: spendInr.trim() ? Number(spendInr) || null : null,
      note: note.trim(),
      source: batchNo || expiryDate ? 'scan' : 'catalog',
      status: 'sprayed'
    };
    await onSaveDiary(entry);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3500);
  };

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      data-testid={isHardStop ? 'hard-stop-card' : 'dosage-confirm-card'}
      className="surface-card overflow-hidden rounded-[28px]"
      style={isHardStop ? { borderColor: 'var(--danger)', borderWidth: '2px' } : undefined}
    >
      {/* Clean Receipt Header */}
      <div
        className="border-b px-4 py-4 sm:px-5"
        style={{
          backgroundColor: isHardStop ? 'var(--danger-soft)' : 'var(--bg-card)',
          borderColor: isHardStop ? 'var(--danger-border)' : 'var(--border-color)'
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            {onClear && (
              <button
                type="button"
                onClick={onClear}
                className="mb-1 inline-flex items-center gap-1 text-xs font-bold transition hover:opacity-75"
                style={{ color: isHardStop ? 'var(--danger)' : 'var(--ink-muted)' }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Change bottle</span>
              </button>
            )}
            <h2 className="text-[24px] font-extrabold tracking-[-0.025em] leading-tight sm:text-[26px]" style={{ color: 'var(--ink-primary)' }}>
              {product.brand}
            </h2>
            <p className="text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
              {product.active_ingredient}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <ToxicityTriangleBadge color={toxColor} compact />
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide"
                style={{
                  backgroundColor:
                    tier === 'BANNED' ? 'var(--danger)' : tier === 'VERIFIED_PILOT' ? 'var(--safe-soft)' : 'var(--caution-soft)',
                  color: tier === 'BANNED' ? 'var(--danger-ink)' : tier === 'VERIFIED_PILOT' ? 'var(--safe)' : 'var(--caution)'
                }}
              >
                {tier === 'BANNED' ? 'BANNED / RESTRICTED' : tier === 'VERIFIED_PILOT' ? 'PILOT VERIFIED' : 'NEEDS AUDIT'}
              </span>
              <span className="font-mono-tabular text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                {strings.asOn} {asOn}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <KisanAvatar state={cardAvatarState} gender={avatarGender} size="compact" ariaLabel="Spray Sathi companion" />
            {(onSpeak || onStopSpeak) && (
              <button
                type="button"
                onClick={() => (speaking ? onStopSpeak?.() : onSpeak?.(spokenSummary, spokenClipId))}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-extrabold transition active:scale-95"
                style={{
                  backgroundColor: speaking ? 'var(--danger-soft)' : 'var(--bg-card)',
                  borderColor: speaking ? 'var(--danger-border)' : 'var(--border-strong)',
                  color: speaking ? 'var(--danger)' : 'var(--safe)'
                }}
                aria-label={speaking ? 'Stop reading aloud' : 'Listen aloud'}
              >
                {speaking ? <Square className="h-3 w-3 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{speaking ? 'Stop' : 'Listen'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {mismatchWarning && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border p-3.5 text-sm font-bold"
            style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution-border)', color: 'var(--ink-primary)' }}
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--caution)' }} />
            <span>{mismatchWarning}</span>
          </div>
        )}

        {/* Quiet Uber-style Crop & Segmented Tank Controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.06em]" style={{ color: 'var(--ink-muted)' }}>
              {strings.chooseCrop}
            </span>
            <select
              value={crop}
              onChange={(e) => onCropChange(e.target.value)}
              className="tap-48 w-full rounded-2xl border px-3.5 text-[15px] font-bold outline-none transition focus:border-[var(--safe)]"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
            >
              {availableCrops.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <div>
            <span className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.06em]" style={{ color: 'var(--ink-muted)' }}>
              {strings.tankSize}
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-2xl border p-1" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)' }}>
              {TANK_PRESETS.map((size) => {
                const active = tankLiters === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => onTankChange(size)}
                    className="relative min-h-[40px] rounded-xl font-mono-tabular text-[14px] font-extrabold transition"
                    style={{ color: active ? 'var(--safe-ink)' : 'var(--ink-secondary)' }}
                  >
                    {active && (
                      <motion.span
                        layoutId="tank-preset-pill"
                        className="absolute inset-0 rounded-xl shadow-sm"
                        style={{ backgroundColor: 'var(--safe)' }}
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10">{size}L</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* HARD STOP (Banned / Restricted / Expired) — ZERO DOSAGE MATH */}
        {isHardStop ? (
          <div
            role="alert"
            className="space-y-4 rounded-2xl border-2 p-4"
            style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--ink-primary)' }}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}>
                <ShieldBan className="h-7 w-7" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-[19px] font-extrabold tracking-[-0.015em]" style={{ color: 'var(--danger)' }}>
                  {safety.reason === 'expired' ? strings.expiredTitle : strings.bannedTitle}
                </h3>
                <p className="mt-1 text-[15px] font-semibold leading-snug">
                  {safety.reason === 'expired' ? strings.expiredSub : strings.bannedSub}
                </p>
                <p className="mt-1.5 text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
                  {safety.message}
                  {safety.order ? ` (${safety.order})` : ''}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <a
                href="tel:18001801551"
                className="btn-tactile-danger tap-56 flex items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-extrabold"
              >
                <PhoneCall className="h-5 w-5" />
                <span>{strings.callKcc}</span>
              </a>
              <a
                href="tel:108"
                className="btn-tactile-ghost tap-56 flex items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-extrabold"
                style={{ color: 'var(--danger)', borderColor: 'var(--danger-border)' }}
              >
                <ShieldAlert className="h-5 w-5" />
                <span>{strings.callSos}</span>
              </a>
            </div>
          </div>
        ) : safety.blocked || !safety.dose ? (
          <div
            role="status"
            className="space-y-3 rounded-2xl border p-4"
            style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution-border)' }}
          >
            <p className="text-[15px] font-bold" style={{ color: 'var(--ink-primary)' }}>
              {safety.message}
            </p>
            <a
              href="tel:18001801551"
              className="tap-48 inline-flex items-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white"
              style={{ backgroundColor: 'var(--caution)' }}
            >
              <PhoneCall className="h-4 w-4" />
              <span>{strings.callKcc}</span>
            </a>
          </div>
        ) : (
          /* SIGNATURE SAFE DOSAGE PANEL */
          <div className="space-y-4">
            <div
              className="overflow-hidden rounded-[22px] border"
              style={{ backgroundColor: 'var(--safe-soft)', borderColor: 'var(--safe-border)' }}
            >
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.08em]" style={{ color: 'var(--safe)' }}>
                    Exact Dose · {safety.dose.tank}L Tank · {crop}
                  </span>
                  <div className="font-mono-tabular flex items-baseline gap-1.5 text-[42px] font-extrabold tracking-[-0.03em] leading-none" style={{ color: 'var(--ink-primary)' }}>
                    <span>{formatNumber(safety.dose.total)}</span>
                    <span className="text-[22px] font-bold" style={{ color: 'var(--safe)' }}>
                      {safety.dose.unit}
                    </span>
                  </div>
                  <BottleCapVisual dose={safety.dose} label={strings.capsLabel} syringeWarn={strings.syringeWarn} />
                </div>

                <div
                  className="flex items-center gap-4 border-t pt-3 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0"
                  style={{ borderColor: 'var(--safe-border)' }}
                >
                  <KnapsackTankGauge tankLiters={safety.dose.tank} />
                  <PhiWaitingRing days={safety.dose.phiDays} label={strings.phiLabel} unit={strings.days} />
                </div>
              </div>
            </div>

            {repeatRisk?.risk && (
              <div
                role="alert"
                className="space-y-2 rounded-2xl border p-3.5"
                style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution-border)' }}
              >
                <div className="flex items-center gap-2 text-sm font-extrabold" style={{ color: 'var(--caution)' }}>
                  <AlertTriangle className="h-5 w-5" />
                  <span>{strings.repeatWarningTitle}</span>
                </div>
                <p className="text-sm font-medium" style={{ color: 'var(--ink-primary)' }}>
                  {strings.repeatWarningBody}
                </p>
                {Array.isArray(repeatRisk.alternatives) && repeatRisk.alternatives.length > 0 && onSwitchProduct && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {repeatRisk.alternatives.slice(0, 3).map((alt: Product) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => onSwitchProduct(alt)}
                        className="btn-tactile-ghost tap-48 rounded-full px-3.5 text-xs font-extrabold"
                      >
                        Switch to {alt.brand}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <PpeBadgeStrip upwindLabel={strings.standUpwind} />

            {/* INLINE WEATHER-SUITABILITY VERDICT */}
            <InlineWeatherVerdict
              weather={weather}
              loading={weatherLoading}
              blockedBottle={false}
              strings={strings}
              onOpenWeatherTab={onOpenWeatherTab}
            />

            {/* Notion-clean Diary Log Strip */}
            <div className="surface-subtle space-y-3 rounded-2xl p-3.5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <label className="block text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  {strings.tanksLabel}
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={tanksSprayed}
                    onChange={(e) => setTanksSprayed(Math.max(1, Number(e.target.value) || 1))}
                    className="font-mono-tabular tap-48 mt-1 w-full rounded-xl border px-3 text-[15px] font-bold outline-none focus:border-[var(--safe)]"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
                  />
                </label>
                <label className="block text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  {strings.spendLabel}
                  <input
                    type="number"
                    min={0}
                    placeholder="240"
                    value={spendInr}
                    onChange={(e) => setSpendInr(e.target.value)}
                    className="font-mono-tabular tap-48 mt-1 w-full rounded-xl border px-3 text-[15px] font-bold outline-none focus:border-[var(--safe)]"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
                  />
                </label>
                <label className="col-span-2 block text-[11px] font-bold uppercase tracking-wide sm:col-span-1" style={{ color: 'var(--ink-muted)' }}>
                  Plot / Note
                  <input
                    type="text"
                    placeholder="North plot"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="tap-48 mt-1 w-full rounded-xl border px-3 text-[15px] font-medium outline-none focus:border-[var(--safe)]"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={handleSave}
                className="btn-tactile-safe tap-56 flex w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-extrabold"
              >
                <BookmarkCheck className="h-5 w-5" />
                <span>{savedNotice ? strings.savedToDiary : strings.saveDiary}</span>
              </button>
            </div>
          </div>
        )}

        {isHardStop && (
          <InlineWeatherVerdict
            weather={weather}
            loading={weatherLoading}
            blockedBottle
            strings={strings}
            onOpenWeatherTab={onOpenWeatherTab}
          />
        )}

        {/* Quiet Collapsed Accordion for Agronomists & Officers */}
        <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-color)' }}>
          <button
            type="button"
            onClick={() => setShowAgronomist((v) => !v)}
            className="tap-48 flex w-full items-center justify-between px-4 text-xs font-extrabold uppercase tracking-wider transition hover:bg-[var(--bg-subtle)]"
            style={{ backgroundColor: 'var(--bg-card)', color: 'var(--ink-muted)' }}
          >
            <span>{strings.agronomistAccordion}</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${showAgronomist ? 'rotate-180' : ''}`} />
          </button>
          {showAgronomist && (
            <dl
              className="grid grid-cols-1 gap-3 border-t p-4 text-xs sm:grid-cols-2"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
            >
              <div>
                <dt className="font-bold uppercase" style={{ color: 'var(--ink-muted)' }}>Mode of Action Group</dt>
                <dd className="font-mono-tabular mt-0.5 font-semibold">{product.moa_group || '—'}</dd>
              </div>
              <div>
                <dt className="font-bold uppercase" style={{ color: 'var(--ink-muted)' }}>Formulation</dt>
                <dd className="font-mono-tabular mt-0.5 font-semibold">{product.formulation_type || '—'}</dd>
              </div>
              <div>
                <dt className="font-bold uppercase" style={{ color: 'var(--ink-muted)' }}>Re-entry Interval</dt>
                <dd className="font-mono-tabular mt-0.5 font-semibold">{product.rei_hours != null ? `${product.rei_hours} hrs` : '—'}</dd>
              </div>
              <div>
                <dt className="font-bold uppercase" style={{ color: 'var(--ink-muted)' }}>Label Rate Formula</dt>
                <dd className="font-mono-tabular mt-0.5 font-semibold">
                  {safety.dose ? `${safety.dose.perLiter} ${safety.dose.unit}/L × ${safety.dose.tank}L = ${safety.dose.total} ${safety.dose.unit}` : 'Blocked / N/A'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-bold uppercase" style={{ color: 'var(--ink-muted)' }}>Source Citation</dt>
                <dd className="mt-0.5 font-medium">{product.source_citation || 'Verified pilot record — check printed label'}</dd>
              </div>
            </dl>
          )}
        </div>
      </div>
    </motion.article>
  );
};
