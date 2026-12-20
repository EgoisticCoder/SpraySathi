/**
 * Spray Sathi — Geniffy Long-Term Memory & Server Weather Verification Tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildSpaceId,
  clearLocalMemoryCache,
  correct_memory,
  forget,
  get_context,
  recall,
  recall_detailed,
  remember,
  setTestMemoryClient
} from '../lib/memory.js';
import {
  DEFAULT_WEATHER_COORDS,
  WEATHER_DISTRICTS,
  computeSprayVerdict,
  fetchOpenMeteoWeather,
  resolveWeatherCoords
} from '../lib/weather-service.js';
import { renderDiaryView } from '../js/diary.js';
import { renderJudgeShowcase } from '../js/judge-showcase.js';

test('Geniffy 1: Graceful local fallback when GENIFFY_API_KEY is unset (never throws)', async () => {
  const prevKey = process.env.GENIFFY_API_KEY;
  delete process.env.GENIFFY_API_KEY;
  setTestMemoryClient(null);
  clearLocalMemoryCache();
  try {
    assert.equal(buildSpaceId('Farmer ABC / 123'), 'user_farmer_abc_123');

    const emptyBrief = await recall('test-unconfigured', 'Potato');
    assert.equal(emptyBrief, 'Nothing is known about this user yet.');

    const emptyCtx = await get_context('test-unconfigured');
    assert.equal(emptyCtx, 'Nothing is known about this user yet.');

    const saved = await remember('test-unconfigured', 'Sprayed Dithane M-45 on Potato (15L tank).');
    assert.equal(saved.ok, false);
    assert.equal(saved.fallback, 'local');
    assert.equal(saved.reason, 'not_configured');

    // Graceful offline local cache retains the user-reported fact until forgotten.
    const localRecall = await recall('test-unconfigured', 'Potato');
    assert.match(localRecall, /Dithane M-45/);

    const corrected = await correct_memory('test-unconfigured', 'Sprayed Dithane on Potato', 'Cancelled due to rain');
    assert.equal(corrected.ok, false);
    assert.equal(corrected.fallback, 'local');
    assert.equal(corrected.reason, 'not_configured');

    const forgotten = await forget('test-unconfigured');
    assert.equal(forgotten.ok, false);
    assert.equal(forgotten.fallback, 'local');
    assert.equal(await recall('test-unconfigured', 'Potato'), 'Nothing is known about this user yet.');
  } finally {
    if (prevKey !== undefined) process.env.GENIFFY_API_KEY = prevKey;
  }
});

test('Geniffy 2: Save -> Recall -> Context -> Correct -> Forget lifecycle uses isolated space and exact SDK methods', async () => {
  const calls = [];
  const mockClient = {
    async forgetSpace(spaceId) {
      calls.push({ method: 'forgetSpace', spaceId });
    },
    space(spaceId) {
      calls.push({ method: 'space', spaceId });
      return {
        memories: {
          async add(payload) {
            calls.push({ method: 'memories.add', payload });
            return { id: 'src_101', status: 'reading', title: payload.title };
          },
          async correct(id, text) {
            calls.push({ method: 'memories.correct', id, text });
            return { id, corrected: true, source: { id: 'src_102' } };
          }
        },
        sources: {
          async wait(id) {
            calls.push({ method: 'sources.wait', id });
            return { id, status: 'ready' };
          }
        },
        async briefing(opts) {
          calls.push({ method: 'briefing', opts });
          return 'Farmer sprayed Dithane M-45 on Potato (15L tank).';
        },
        async context(question) {
          calls.push({ method: 'context', question });
          return 'Plot 1 · Potato · Dithane M-45 sprayed.';
        }
      };
    }
  };

  setTestMemoryClient(mockClient);
  try {
    const saved = await remember('demo-42', '2026-12-19: Sprayed Dithane M-45 on Potato (15L tank).', {
      title: 'Potato Spray',
      externalId: 'dose-1'
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.spaceId, 'user_demo-42');
    assert.equal(saved.sourceId, 'src_101');
    assert.deepEqual(
      calls.find((c) => c.method === 'memories.add')?.payload?.messages?.[0]?.role,
      'user'
    );

    const brief = await recall_detailed('demo-42', 'Potato');
    assert.equal(brief.ok, true);
    assert.equal(brief.empty, false);
    assert.match(brief.text, /Dithane M-45/);

    const ctx = await get_context('demo-42');
    assert.match(ctx, /Dithane M-45/);

    const corrected = await correct_memory('demo-42', 42, 'Spray cancelled due to rain');
    assert.equal(corrected.ok, true);
    assert.equal(corrected.method, 'memories.correct');
    assert.ok(calls.some((c) => c.method === 'memories.correct' && c.id === 42));

    const forgotten = await forget('demo-42');
    assert.equal(forgotten.ok, true);
    assert.ok(calls.some((c) => c.method === 'forgetSpace' && c.spaceId === 'user_demo-42'));
  } finally {
    setTestMemoryClient(null);
    clearLocalMemoryCache();
  }
});

test('Weather 1: Deterministic Spray-Window Verdict rules (cyclone, rain, wind, daytime bees, heat, calm morning)', () => {
  assert.deepEqual(resolveWeatherCoords('', ''), DEFAULT_WEATHER_COORDS);
  assert.equal(resolveWeatherCoords('invalid', '999').lat, 22.90);
  assert.equal(WEATHER_DISTRICTS.length, 10);
  assert.ok(WEATHER_DISTRICTS.some((d) => d.id === 'hooghly'));
  assert.ok(WEATHER_DISTRICTS.some((d) => d.id === 'sundarbans'));

  const cyclone = computeSprayVerdict({ tempC: 27, windKmh: 28, windGustsKmh: 46, humidity: 90, rainProbNext4h: 80, rainMm: 22, localHour: 11 });
  assert.equal(cyclone.verdict, 'CYCLONE WARNING');
  assert.equal(cyclone.verdictLevel, 'red');
  assert.equal(cyclone.cycloneRisk, true);
  assert.match(cyclone.reasonBn, /ঘূর্ণিঝড়/);

  const rain = computeSprayVerdict({ tempC: 27, windKmh: 8, humidity: 80, rainProbNext4h: 45, localHour: 8 });
  assert.equal(rain.verdict, 'DO NOT SPRAY');
  assert.equal(rain.verdictLevel, 'red');
  assert.match(rain.reason, /wash off/i);

  const wind = computeSprayVerdict({ tempC: 28, windKmh: 18, humidity: 55, rainProbNext4h: 10, localHour: 8 });
  assert.equal(wind.verdict, 'DO NOT SPRAY');
  assert.equal(wind.verdictLevel, 'red');
  assert.match(wind.reason, /drift/i);

  const bees = computeSprayVerdict({ tempC: 30, windKmh: 7, humidity: 55, rainProbNext4h: 10, localHour: 12 });
  assert.equal(bees.verdict, 'CAUTION');
  assert.equal(bees.verdictLevel, 'amber');
  assert.equal(bees.beeWarning, true);
  assert.match(bees.reason, /honeybee/i);

  const heat = computeSprayVerdict({ tempC: 37, windKmh: 6, humidity: 30, rainProbNext4h: 5, localHour: 17 });
  assert.equal(heat.verdict, 'CAUTION');
  assert.equal(heat.verdictLevel, 'amber');
  assert.equal(heat.beeWarning, false);

  const calm = computeSprayVerdict({ tempC: 24, windKmh: 6, humidity: 62, rainProbNext4h: 10, localHour: 7 });
  assert.equal(calm.verdict, 'SPRAY NOW');
  assert.equal(calm.verdictLevel, 'green');
  assert.equal(calm.beeWarning, false);
});

test('Weather 2: Open-Meteo parser + Diary memory UI + Judge Geniffy log + sw.js bypass', async () => {
  const result = await fetchOpenMeteoWeather({
    lat: 22.90,
    lon: 88.39,
    fetchImpl: async (url) => {
      assert.match(String(url), /api\.open-meteo\.com\/v1\/forecast/);
      assert.match(String(url), /latitude=22\.9/);
      return new Response(
        JSON.stringify({
          current: {
            time: '2026-12-19T07:30',
            temperature_2m: 23.4,
            relative_humidity_2m: 68,
            wind_speed_10m: 5.2,
            precipitation: 0
          },
          hourly: {
            time: ['2026-12-19T07:00', '2026-12-19T08:00', '2026-12-19T09:00', '2026-12-19T10:00'],
            precipitation_probability: [5, 10, 12, 8],
            wind_speed_10m: [5.2, 6.1, 7.0, 8.0],
            temperature_2m: [23.4, 24.1, 25.3, 26.8]
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.locationLabel, 'Hooghly, West Bengal');
  assert.equal(result.verdict, 'SPRAY NOW');
  assert.equal(result.current.tempC, 23.4);
  assert.equal(result.current.humidity, 68);
  assert.equal(result.current.rainProbNext4h, 12);

  const diaryHtml = renderDiaryView({
    diary: [
      {
        id: 'd-mem-1',
        createdAt: '2026-12-19T06:00:00Z',
        crop: 'Potato',
        product: 'Dithane M-45',
        chemical: 'Mancozeb 75% WP',
        total: 30,
        unit: 'g',
        safeDateISO: '2026-12-27T06:00:00Z',
        status: 'safe',
        memorySynced: true
      }
    ],
    memoryConfigured: true,
    memoryOnline: true,
    strings: {
      diaryTitle: 'Spray Diary',
      blockedLog: 'Blocked',
      safeHarvest: 'Safe harvest',
      replay: 'Play',
      newSpray: 'New Spray',
      close: 'Close',
      reminders: 'Reminders'
    },
    cropLabel: (c) => c,
    dateLabel: (d) => String(d).slice(0, 10),
    totalLabel: () => '30 g'
  });
  assert.match(diaryHtml, /Synced to Farm Memory/);
  assert.match(diaryHtml, /Update \/ Correct Entry/);
  assert.match(diaryHtml, /Mark Cancelled \(Rain\)/);

  const judgeHtml = renderJudgeShowcase({
    memoryConfigured: false,
    farmerSpaceId: 'spray_sathi_farmer_demo-1',
    memoryLogs: [{ time: '21:30:00', op: '[GENIFFY SAVE]', spaceId: 'spray_sathi_farmer_demo-1', status: 'OK', latencyMs: 142 }]
  });
  assert.match(judgeHtml, /Simulate Returning Session/);
  assert.match(judgeHtml, /\[GENIFFY SAVE\]/);
  assert.match(judgeHtml, /142ms/);

  const swJs = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(swJs, /spray-sathi-v3[2-9]-/);
  assert.match(swJs, /\/api\/weather/);
  assert.match(swJs, /\/api\/memory/);
});
