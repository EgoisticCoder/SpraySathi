import React, { useMemo } from 'react';
import { CalendarCheck2, Download, IndianRupee, Trash2 } from 'lucide-react';
import type { SprayDiaryEntry } from '../types/spray';
import { formatDiaryCsv, triggerFileDownload } from '../lib/storage';
import { formatNumber } from '../lib/dosage';
import type { UiStrings } from '../lib/i18n';

interface DiaryViewProps {
  entries: SprayDiaryEntry[];
  strings: UiStrings;
  onDelete: (id: string) => Promise<void>;
  memoryConfigured: boolean;
  memoryConsent: boolean;
  onMemoryConsentChange: (enabled: boolean) => void;
  onForgetMemory: () => Promise<void>;
  onRecallMemory: () => Promise<void>;
  memoryRecallText: string | null;
  memoryRecallBusy: boolean;
}

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (!Number.isFinite(target)) return null;
  return Math.ceil((target - Date.now()) / 86400000);
}

export const DiaryView: React.FC<DiaryViewProps> = ({
  entries,
  strings,
  onDelete,
  memoryConfigured,
  memoryConsent,
  onMemoryConsentChange,
  onForgetMemory,
  onRecallMemory,
  memoryRecallText,
  memoryRecallBusy
}) => {
  const totalSpend = useMemo(() => entries.reduce((sum, e) => sum + (Number(e.spendInr) || 0), 0), [entries]);
  const nextHarvestDays = useMemo(() => {
    const future = entries
      .map((e) => daysUntil(e.safeHarvestISO))
      .filter((d): d is number => d != null && d > 0);
    return future.length ? Math.min(...future) : null;
  }, [entries]);

  const exportCsv = () => {
    triggerFileDownload(formatDiaryCsv(entries), `spray-sathi-diary-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
  };

  const exportJson = () => {
    triggerFileDownload(JSON.stringify(entries, null, 2), `spray-sathi-diary-${new Date().toISOString().slice(0, 10)}.json`, 'application/json;charset=utf-8');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2 px-1">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-[-0.025em]">Spray Diary</h2>
          <p className="text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
            Stored privately on this phone — works offline.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={!entries.length}
            onClick={exportCsv}
            className="btn-tactile-ghost inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            disabled={!entries.length}
            onClick={exportJson}
            className="btn-tactile-ghost inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      <section className="surface-card space-y-2 rounded-2xl p-4">
        <h3 className="text-sm font-extrabold">{strings.memoryTitle}</h3>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
          {memoryConfigured ? strings.memoryDescription : strings.memoryUnavailable}
        </p>
        {memoryConfigured && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={memoryConsent}
              onClick={() => onMemoryConsentChange(!memoryConsent)}
              className="btn-tactile-ghost min-h-[40px] rounded-xl px-3 text-xs font-bold"
            >
              {memoryConsent ? strings.memoryDisable : strings.memoryEnable}
            </button>
            <button
              type="button"
              onClick={() => void onForgetMemory()}
              className="btn-tactile-ghost min-h-[40px] rounded-xl px-3 text-xs font-bold"
              style={{ color: 'var(--danger)' }}
            >
              {strings.memoryForget}
            </button>
            {memoryConsent && (
              <button
                type="button"
                disabled={memoryRecallBusy}
                onClick={() => void onRecallMemory()}
                className="btn-tactile-ghost min-h-[40px] rounded-xl px-3 text-xs font-bold disabled:opacity-50"
              >
                {memoryRecallBusy ? '…' : strings.memoryRecall}
              </button>
            )}
          </div>
        )}
        {memoryRecallText && (
          <p className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed" style={{ whiteSpace: 'pre-wrap' }}>
            {memoryRecallText === 'Nothing is known about this user yet.' ? strings.memoryEmpty : memoryRecallText}
          </p>
        )}
      </section>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="surface-card rounded-2xl p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>Logged</div>
          <div className="font-mono-tabular mt-1 text-xl font-extrabold">{entries.length}</div>
        </div>
        <div className="surface-card rounded-2xl p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>Spend</div>
          <div className="font-mono-tabular mt-1 text-xl font-extrabold">₹{formatNumber(totalSpend, 0)}</div>
        </div>
        <div className="surface-card rounded-2xl p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>Next safe</div>
          <div className="font-mono-tabular mt-1 text-xl font-extrabold" style={{ color: nextHarvestDays ? 'var(--weather)' : 'var(--safe)' }}>
            {nextHarvestDays != null ? `${nextHarvestDays}d` : 'Now'}
          </div>
        </div>
      </div>

      {entries.length === 0 ? (
        <div
          className="surface-subtle rounded-[26px] border-dashed p-10 text-center text-sm font-semibold"
          style={{ color: 'var(--ink-muted)' }}
        >
          {strings.emptyDiary}
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map((entry) => {
            const left = daysUntil(entry.safeHarvestISO);
            const safeNow = left != null && left <= 0;

            return (
              <article key={entry.id} className="surface-card space-y-2.5 rounded-[22px] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-tabular text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                      {new Date(entry.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {entry.crop}
                    </div>
                    <h3 className="text-[17px] font-extrabold tracking-[-0.015em]">{entry.productBrand}</h3>
                    <p className="text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
                      {entry.activeIngredient}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    className="tap-48 flex items-center justify-center rounded-xl transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    style={{ color: 'var(--ink-muted)' }}
                    aria-label="Delete diary entry"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                  <span className="font-mono-tabular rounded-full px-2.5 py-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                    {formatNumber(entry.doseTotal)} {entry.doseUnit} × {entry.tanksSprayed} ({entry.tankLiters}L)
                  </span>
                  {entry.batchNo && (
                    <span className="font-mono-tabular rounded-full px-2.5 py-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      {entry.batchNo}
                    </span>
                  )}
                  {entry.spendInr != null && entry.spendInr > 0 && (
                    <span className="font-mono-tabular inline-flex items-center rounded-full px-2.5 py-1" style={{ backgroundColor: 'var(--caution-soft)', color: 'var(--caution)' }}>
                      <IndianRupee className="h-3 w-3" /> {formatNumber(entry.spendInr, 0)}
                    </span>
                  )}
                  {left != null && (
                    <span
                      className="font-mono-tabular inline-flex items-center gap-1 rounded-full px-2.5 py-1"
                      style={{
                        backgroundColor: safeNow ? 'var(--safe-soft)' : 'var(--weather-soft)',
                        color: safeNow ? 'var(--safe)' : 'var(--weather)'
                      }}
                    >
                      <CalendarCheck2 className="h-3.5 w-3.5" />
                      {safeNow ? 'Safe to harvest' : `Wait ${left}d`}
                    </span>
                  )}
                </div>

                {entry.note && (
                  <p className="text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
                    {entry.note}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
