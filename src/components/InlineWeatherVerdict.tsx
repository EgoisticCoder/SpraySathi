import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, CloudRain, Navigation, ShieldBan, Thermometer, Wind } from 'lucide-react';
import type { WeatherPayload } from '../types/spray';
import { formatCacheAgeBadge } from '../lib/weather';
import type { UiStrings } from '../lib/i18n';

interface InlineWeatherVerdictProps {
  weather: WeatherPayload | null;
  loading: boolean;
  blockedBottle?: boolean;
  strings: UiStrings;
  onOpenWeatherTab?: () => void;
}

export const InlineWeatherVerdict: React.FC<InlineWeatherVerdictProps> = ({
  weather,
  loading,
  blockedBottle = false,
  strings,
  onOpenWeatherTab
}) => {
  const [expanded, setExpanded] = useState(false);

  if (loading && !weather) {
    return (
      <div className="surface-subtle animate-pulse rounded-2xl p-4">
        <div className="h-4 w-44 rounded" style={{ backgroundColor: 'var(--border-strong)' }} />
        <div className="mt-2 h-3 w-64 rounded" style={{ backgroundColor: 'var(--border-color)' }} />
      </div>
    );
  }

  const level: 'green' | 'amber' | 'red' = blockedBottle ? 'red' : weather?.verdictLevel || 'amber';

  const palette =
    level === 'green'
      ? { bg: 'var(--safe-soft)', border: 'var(--safe-border)', accent: 'var(--safe)', Icon: CheckCircle2, title: strings.safeToSpray }
      : level === 'red'
        ? { bg: 'var(--danger-soft)', border: 'var(--danger-border)', accent: 'var(--danger)', Icon: ShieldBan, title: strings.doNotSpray }
        : { bg: 'var(--caution-soft)', border: 'var(--caution-border)', accent: 'var(--caution)', Icon: AlertTriangle, title: strings.waitWindow };

  const Icon = palette.Icon;
  const hourly = weather?.hourly24h || [];
  const windDeg = weather?.current?.windDirDeg ?? 0;

  return (
    <section
      data-testid="inline-weather-verdict"
      className="overflow-hidden rounded-[22px] border"
      style={{ backgroundColor: palette.bg, borderColor: palette.border }}
      aria-label="Inline Spray Weather Verdict"
    >
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Icon className="mt-0.5 h-5 w-5 shrink-0" style={{ color: palette.accent }} strokeWidth={2.3} aria-hidden="true" />
            <div>
              <div className="text-[15px] font-extrabold tracking-[-0.01em] leading-tight" style={{ color: palette.accent }}>
                {blockedBottle ? strings.doNotSpray : palette.title}
              </div>
              <p className="mt-0.5 text-[13px] font-medium leading-snug" style={{ color: 'var(--ink-primary)' }}>
                {blockedBottle
                  ? 'Bottle is blocked for safety — never spray regardless of weather.'
                  : weather?.reason || 'Connect once to load local wind and rain forecast.'}
              </p>
            </div>
          </div>
          {weather?.offline && (
            <span
              className="font-mono-tabular shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--caution)' }}
            >
              {formatCacheAgeBadge(weather.cacheAgeHours || 0)}
            </span>
          )}
        </div>

        {!blockedBottle && level !== 'green' && weather?.nextSuitableWindow && (
          <div
            className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-bold"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
          >
            <Clock className="h-4 w-4 shrink-0" style={{ color: 'var(--safe)' }} aria-hidden="true" />
            <span>
              {strings.nextWindow}:{' '}
              <span className="font-mono-tabular" style={{ color: 'var(--safe)' }}>
                {weather.nextSuitableWindow.label}
              </span>
            </span>
          </div>
        )}

        {weather && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--ink-primary)' }}>
            <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
              <Wind className="h-3.5 w-3.5" style={{ color: 'var(--weather)' }} />
              <span className="font-mono-tabular">{Math.round(weather.current.windKmh)} km/h</span>
              {weather.current.windCompass && <span>{weather.current.windCompass}</span>}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
              <CloudRain className="h-3.5 w-3.5" style={{ color: 'var(--weather)' }} />
              <span className="font-mono-tabular">{Math.round(weather.current.rainProbNext4h)}%</span>
            </span>
            {weather.current.tempC != null && (
              <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
                <Thermometer className="h-3.5 w-3.5" style={{ color: 'var(--caution)' }} />
                <span className="font-mono-tabular">{Math.round(weather.current.tempC)}°C</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="ml-auto inline-flex min-h-[32px] items-center gap-1 rounded-full px-2 text-xs font-bold transition hover:opacity-75"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <span>{expanded ? 'Hide 24h' : '24h details'}</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {expanded && weather && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t"
            style={{ borderColor: palette.border, backgroundColor: 'var(--bg-card)' }}
          >
            <div className="space-y-3 p-4">
              {hourly.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                    <span>Next 24 Hours</span>
                    <span className="font-mono-tabular">{weather.locationLabel}</span>
                  </div>
                  <div className="flex gap-1">
                    {hourly.slice(0, 24).map((slot) => (
                      <div key={slot.time} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${slot.hourLabel}: ${slot.status}`}>
                        <span
                          className="h-4 w-full rounded-sm"
                          style={{
                            backgroundColor:
                              slot.status === 'SAFE'
                                ? 'var(--safe)'
                                : slot.status === 'STOP'
                                  ? 'var(--danger)'
                                  : 'var(--caution)'
                          }}
                        />
                        {slot.hour % 6 === 0 && (
                          <span className="font-mono-tabular text-[9px]" style={{ color: 'var(--ink-muted)' }}>
                            {slot.hour}h
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="surface-subtle flex items-center gap-2.5 rounded-xl p-2.5 text-xs">
                  <Navigation
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--weather)', transform: `rotate(${windDeg}deg)` }}
                  />
                  <div>
                    <div className="font-bold">{strings.standUpwind}</div>
                    <div className="font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                      {weather.current.windCompass || '—'} · {Math.round(weather.current.windKmh)} km/h
                    </div>
                  </div>
                </div>
                <div className="surface-subtle rounded-xl p-2.5 text-xs">
                  <div className="font-bold">Rain &amp; Drying (ΔT)</div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--border-strong)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(4, weather.current.rainProbNext4h))}%`,
                        backgroundColor: weather.current.rainProbNext4h >= 40 ? 'var(--danger)' : 'var(--weather)'
                      }}
                    />
                  </div>
                  <div className="font-mono-tabular mt-1" style={{ color: 'var(--ink-muted)' }}>
                    {weather.current.rainProbNext4h}% rain
                    {weather.current.deltaT != null ? ` · ΔT ${weather.current.deltaT}°C` : ''}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                <span>{weather.gridNotice || strings.gridDisclaimer}</span>
                {onOpenWeatherTab && (
                  <button type="button" onClick={onOpenWeatherTab} className="font-bold underline" style={{ color: 'var(--weather)' }}>
                    7-day matrix →
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
