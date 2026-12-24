import React from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { CloudRain, Droplets, LocateFixed, Navigation, RefreshCw, Wind } from 'lucide-react';
import type { WeatherPayload } from '../types/spray';
import { WEATHER_DISTRICTS, formatCacheAgeBadge } from '../lib/weather';
import type { UiStrings } from '../lib/i18n';

interface WeatherDashboardProps {
  weather: WeatherPayload | null;
  loading: boolean;
  districtId: string;
  onSelectDistrict: (id: string) => void;
  onUseGps: () => void;
  onRefresh: () => void;
  strings: UiStrings;
}

const dotMeta = (status: 'SAFE' | 'WAIT' | 'STOP') => {
  if (status === 'SAFE') return { bg: 'var(--safe-soft)', color: 'var(--safe)', dot: 'var(--safe)', label: 'Safe' };
  if (status === 'STOP') return { bg: 'var(--danger-soft)', color: 'var(--danger)', dot: 'var(--danger)', label: 'Stop' };
  return { bg: 'var(--caution-soft)', color: 'var(--caution)', dot: 'var(--caution)', label: 'Wait' };
};

export const WeatherDashboard: React.FC<WeatherDashboardProps> = ({
  weather,
  loading,
  districtId,
  onSelectDistrict,
  onUseGps,
  onRefresh,
  strings
}) => {
  const hourly = (weather?.hourly24h || []).map((s) => ({
    label: s.hourLabel.replace(':00 ', ''),
    wind: s.windKmh,
    rain: s.rainProb
  }));

  const matrix = weather?.dailyMatrix || [];
  const verdictBg =
    weather?.verdictLevel === 'green'
      ? 'var(--safe-soft)'
      : weather?.verdictLevel === 'red'
        ? 'var(--danger-soft)'
        : 'var(--caution-soft)';
  const verdictBorder =
    weather?.verdictLevel === 'green'
      ? 'var(--safe-border)'
      : weather?.verdictLevel === 'red'
        ? 'var(--danger-border)'
        : 'var(--caution-border)';
  const verdictColor =
    weather?.verdictLevel === 'green'
      ? 'var(--safe)'
      : weather?.verdictLevel === 'red'
        ? 'var(--danger)'
        : 'var(--caution)';

  return (
    <div className="space-y-4">
      {/* Location Control Bar */}
      <div className="surface-card flex flex-wrap items-center gap-2 rounded-2xl p-2.5">
        <select
          aria-label="Select district"
          value={districtId}
          onChange={(e) => onSelectDistrict(e.target.value)}
          className="tap-48 min-w-[140px] flex-1 rounded-xl border px-3 text-[14px] font-bold outline-none focus:border-[var(--safe)]"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
        >
          {WEATHER_DISTRICTS.map((d: { id: string; label: string }) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onUseGps}
          className="tap-48 inline-flex items-center gap-1.5 rounded-xl border px-3 text-sm font-bold transition hover:opacity-85"
          style={{ backgroundColor: 'var(--weather-soft)', borderColor: 'var(--weather-border)', color: 'var(--weather)' }}
        >
          <LocateFixed className="h-4 w-4" />
          <span className="hidden sm:inline">{strings.useGps}</span>
          <span className="sm:hidden">GPS</span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="tap-48 flex w-12 items-center justify-center rounded-xl border"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
          aria-label="Refresh forecast"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Hero Forecast Card */}
      {weather ? (
        <section
          className="overflow-hidden rounded-[28px] border"
          style={{ backgroundColor: verdictBg, borderColor: verdictBorder }}
        >
          <div className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-[0.06em]" style={{ color: 'var(--ink-muted)' }}>
                  {weather.locationLabel}
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-mono-tabular text-[44px] font-extrabold tracking-[-0.04em] leading-none" style={{ color: 'var(--ink-primary)' }}>
                    {weather.current.tempC != null ? `${Math.round(weather.current.tempC)}°` : '—'}
                  </span>
                  <span className="text-lg font-extrabold tracking-[-0.01em]" style={{ color: verdictColor }}>
                    {weather.verdict}
                  </span>
                </div>
              </div>
              <span
                className="font-mono-tabular shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: weather.offline ? 'var(--caution)' : 'var(--safe)' }}
              >
                {weather.offline ? formatCacheAgeBadge(weather.cacheAgeHours || 0) : 'Live'}
              </span>
            </div>

            <p className="text-[14px] font-medium leading-snug" style={{ color: 'var(--ink-primary)' }}>
              {weather.reason}
            </p>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl border p-3" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
                <div className="flex items-center gap-1 text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                  <Wind className="h-3.5 w-3.5" style={{ color: 'var(--weather)' }} /> Wind
                </div>
                <div className="font-mono-tabular mt-1 flex items-center gap-1 text-base font-extrabold">
                  {Math.round(weather.current.windKmh)}
                  <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>km/h</span>
                  <Navigation
                    className="ml-auto h-3.5 w-3.5"
                    style={{ color: 'var(--weather)', transform: `rotate(${weather.current.windDirDeg || 0}deg)` }}
                  />
                </div>
              </div>
              <div className="rounded-2xl border p-3" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
                <div className="flex items-center gap-1 text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                  <CloudRain className="h-3.5 w-3.5" style={{ color: 'var(--weather)' }} /> Rain
                </div>
                <div className="font-mono-tabular mt-1 text-base font-extrabold">
                  {Math.round(weather.current.rainProbNext4h)}%
                </div>
              </div>
              <div className="rounded-2xl border p-3" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
                <div className="flex items-center gap-1 text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                  <Droplets className="h-3.5 w-3.5" style={{ color: 'var(--safe)' }} /> ΔT
                </div>
                <div className="font-mono-tabular mt-1 text-base font-extrabold">
                  {weather.current.deltaT != null ? `${weather.current.deltaT}°C` : '—'}
                </div>
              </div>
            </div>

            {weather.nextSuitableWindow && weather.verdictLevel !== 'green' && (
              <div
                className="rounded-2xl border px-3.5 py-2.5 text-sm font-bold"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
              >
                {strings.nextWindow}:{' '}
                <span className="font-mono-tabular" style={{ color: 'var(--safe)' }}>
                  {weather.nextSuitableWindow.label}
                </span>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="surface-card rounded-3xl p-8 text-center text-sm font-semibold" style={{ color: 'var(--ink-muted)' }}>
          {loading ? 'Loading local spray forecast…' : 'Offline — connect once to cache your local 7-day forecast.'}
        </div>
      )}

      {/* 7-Day Morning / Evening Spray Window Matrix */}
      {matrix.length > 0 && (
        <section className="surface-card overflow-hidden rounded-[26px]">
          <div className="border-b px-4 py-3.5" style={{ borderColor: 'var(--border-color)' }}>
            <h3 className="text-[16px] font-extrabold tracking-[-0.015em]">7-Day Spray Windows</h3>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
            {matrix.map((day) => {
              const m = dotMeta(day.morning.status);
              const e = dotMeta(day.evening.status);
              return (
                <div key={day.date} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-bold">{day.label}</div>
                    <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                      {day.minTempC ?? '—'}–{day.maxTempC ?? '—'}°C
                    </div>
                  </div>
                  <span
                    className="inline-flex min-w-[76px] items-center justify-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold"
                    style={{ backgroundColor: m.bg, color: m.color }}
                    title={`Morning: ${day.morning.reason}`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: m.dot }} />
                    AM {m.label}
                  </span>
                  <span
                    className="inline-flex min-w-[76px] items-center justify-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold"
                    style={{ backgroundColor: e.bg, color: e.color }}
                    title={`Evening: ${day.evening.reason}`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: e.dot }} />
                    PM {e.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Clean Sparklines */}
      {hourly.length > 0 && (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="surface-card rounded-[24px] p-4">
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
              24h Wind (km/h)
            </h3>
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={hourly}>
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--ink-muted)' }} interval={4} axisLine={false} tickLine={false} />
                  <YAxis width={24} tick={{ fontSize: 10, fill: 'var(--ink-muted)' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-card)', fontSize: 12 }} />
                  <Area type="monotone" dataKey="wind" stroke="#0B5D8C" fill="#0B5D8C" fillOpacity={0.14} strokeWidth={2.2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="surface-card rounded-[24px] p-4">
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
              24h Rain Risk (%)
            </h3>
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={hourly}>
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--ink-muted)' }} interval={4} axisLine={false} tickLine={false} />
                  <YAxis width={24} tick={{ fontSize: 10, fill: 'var(--ink-muted)' }} domain={[0, 100]} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-card)', fontSize: 12 }} />
                  <Area type="monotone" dataKey="rain" stroke="#0F5C3E" fill="#0F5C3E" fillOpacity={0.14} strokeWidth={2.2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      <p className="px-1 text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
        {weather?.gridNotice || strings.gridDisclaimer}
      </p>
    </div>
  );
};
