/**
 * Spray Sathi — Geniffy Long-Term Memory & Server Weather Verification Tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildFarmerSpaceId,
  correctFarmMemory,
  getFarmerBriefing,
  saveSprayMemory
} from '../lib/geniffy-memory.js';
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
  try {
    assert.equal(buildFarmerSpaceId('Farmer ABC / 123'), 'spray_sathi_farmer_farmer_abc_123');

    const saved = await saveSprayMemory({
      farmerId: 'test-unconfigured',
      crop: 'Potato',
      tankLiters: 15,
      brandName: 'Dithane M-45',
      activeIngredient: 'Mancozeb 75% WP',
      moaGroup: 'FRAC M03',
      doseSummary: '30 g',
      phiDays: 8
    });
    assert.equal(saved.ok, false);
    assert.equal(saved.fallback, 'local');
    assert.equal(saved.reason, 'not_configured');

    const brief = await getFarmerBriefing({ farmerId: 'test-unconfigured', currentQuery: 'Potato' });
    assert.equal(brief.ok, false);
    assert.equal(brief.fallback, 'local');
    assert.equal(brief.empty, true);
    assert.equal(brief.briefingText, '');

    const corrected = await correctFarmMemory({
      farmerId: 'test-unconfigured',
      oldFact: 'Sprayed Dithane on Potato',
      newFact: 'Cancelled due to rain'
    });
    assert.equal(corrected.ok, false);
    assert.equal(corrected.fallback, 'local');
    assert.equal(corrected.reason, 'not_configured');
  } finally {
    if (prevKey !== undefined) process.env.GENIFFY_API_KEY = prevKey;
  }
});

test('Geniffy 2: Save -> Briefing -> Correct lifecycle uses isolated space and exact SDK methods', async () => {
  const calls = [];
  const mockClient = {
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
        async briefingFull(opts) {
          calls.push({ method: 'briefingFull', opts });
          return {
            briefing: 'Farmer sprayed Dithane M-45 on Potato (15L tank).',
            now: [],
            due: [],
            episodes: [],
            memories: [{ id: 42, text: 'Sprayed Dithane M-45 on Potato (15L tank).', date: '2026-12-19' }]
          };
        },
        async search(q) {
          calls.push({ method: 'search', q });
          return [{ id: 42, text: 'Sprayed Dithane M-45 on Potato (15L tank).' }];
        }
      };
    }
  };

  const saved = await saveSprayMemory(
    {
      farmerId: 'demo-42',
      entryId: 'dose-1',
      crop: 'Potato',
      tankLiters: 15,
      brandName: 'Dithane M-45',
      activeIngredient: 'Mancozeb 75% WP',
      moaGroup: 'FRAC M03',
      doseSummary: '30 g',
      phiDays: 8,
      safeHarvestDate: '2026-12-27'
    },
    { client: mockClient }
  );
  assert.equal(saved.ok, true);
  assert.equal(saved.spaceId, 'spray_sathi_farmer_demo-42');
  assert.equal(saved.sourceId, 'src_101');

  const brief = await getFarmerBriefing({ farmerId: 'demo-42', crop: 'Potato' }, { client: mockClient });
  assert.equal(brief.ok, true);
  assert.equal(brief.empty, false);
  assert.match(brief.briefingText, /Dithane M-45/);
  assert.equal(brief.memories[0].id, 42);

  const corrected = await correctFarmMemory(
    {
      farmerId: 'demo-42',
      oldFact: 'Dithane M-45 on Potato',
      newFact: 'Spray cancelled due to rain',
      reason: 'Sudden rain'
    },
    { client: mockClient }
  );
  assert.equal(corrected.ok, true);
  assert.equal(corrected.corrected, true);
  assert.equal(corrected.memoryId, 42);
  assert.equal(corrected.method, 'memories.correct');
  assert.ok(calls.some((c) => c.method === 'memories.correct' && c.id === 42));
});

test('Weather 1: Deterministic Spray-Window Verdict rules (rain, wind, daytime bees, heat, calm morning)', () => {
  assert.deepEqual(resolveWeatherCoords('', ''), DEFAULT_WEATHER_COORDS);
  assert.equal(resolveWeatherCoords('invalid', '999').lat, 22.90);
  assert.equal(WEATHER_DISTRICTS.length, 6);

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
  assert.match(swJs, /spray-sathi-v32-geniffy-weather/);
  assert.match(swJs, /\/api\/weather/);
  assert.match(swJs, /\/api\/memory/);
});
