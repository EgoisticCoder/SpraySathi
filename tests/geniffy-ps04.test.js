/**
 * Spray Sathi — Buildathon 2026 PS-04 (Climate-Resilient Farm Advisory) Tests.
 *
 * Covers:
 *  - Single-module Geniffy isolation (`lib/memory.js` is the ONLY importer of `geniffy`).
 *  - Server consent gate & no `GENIFFY_API_KEY` exposure in browser code.
 *  - Bengali Paddy leaf-spot utterance parsing & exact deterministic CIBRC dosage math.
 *  - Cyclone / heavy storm weather verdict override + normal weather non-regression.
 *  - Mandatory "One Timed Next Step" closing block across all advisory states.
 *  - Bengali `tts-normalizer.js` unit & digit expansion.
 *  - Graceful offline fallback + `<memory>...</memory>` prompt wrapper.
 *  - Live Geniffy integration test (runs when `GENIFFY_API_KEY` is set):
 *    remember -> sources.wait -> recall -> correct_memory -> forget.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EMPTY_MEMORY_TEXT,
  clearLocalMemoryCache,
  correct_memory,
  forget,
  get_context,
  recall,
  remember,
  setTestMemoryClient,
  space_for,
  wait_for_source,
  wrapMemoryNote
} from '../lib/memory.js';
import { routeIntent, INTENTS } from '../lib/intent-router.js';
import { computeVerifiedDose } from '../lib/matcher.js';
import { computeSprayVerdict } from '../lib/weather-service.js';
import { evaluateSprayWindow } from '../lib/weather-advisory.js';
import { CYCLONE_WARNING_BN, DAY10_RECALL_PROMPT_BN, buildTimedNextStep } from '../lib/next-step.js';
import { formatTextForSpeech } from '../lib/tts-normalizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const db = JSON.parse(await readFile(path.join(ROOT, 'data/verified-pesticides.json'), 'utf8'));
const products = db.products;
const byId = (id) => products.find((p) => p.id === id);

test('PS-04 Guardrail 1: Only lib/memory.js imports geniffy and client code never touches GENIFFY_API_KEY', async () => {
  const dirs = ['lib', 'js', 'scripts'];
  const importers = [];
  const keyLeaks = [];

  for (const dir of dirs) {
    const entries = await readdir(path.join(ROOT, dir)).catch(() => []);
    for (const file of entries) {
      if (!file.endsWith('.js')) continue;
      const rel = `${dir}/${file}`;
      const src = await readFile(path.join(ROOT, rel), 'utf8');
      if (/from\s+['"]geniffy['"]|require\(['"]geniffy['"]\)/.test(src)) {
        importers.push(rel);
      }
      if (dir === 'js' && /GENIFFY_API_KEY/.test(src)) {
        keyLeaks.push(rel);
      }
    }
  }
  const serverSrc = await readFile(path.join(ROOT, 'server.js'), 'utf8');
  if (/from\s+['"]geniffy['"]|require\(['"]geniffy['"]\)/.test(serverSrc)) {
    importers.push('server.js');
  }

  assert.deepEqual(importers, ['lib/memory.js']);
  assert.deepEqual(keyLeaks, []);

  // Consent guard on server routes
  assert.match(serverSrc, /\/api\/memory\/status/);
  assert.match(serverSrc, /\/api\/memory\/remember/);
  assert.match(serverSrc, /\/api\/memory\/recall/);
  assert.match(serverSrc, /\/api\/memory\/context/);
  assert.match(serverSrc, /\/api\/memory\/correct/);
  assert.match(serverSrc, /\/api\/memory\/forget/);
  assert.match(serverSrc, /consent\s*!==\s*true/);
  assert.ok(!serverSrc.includes("'/lib/memory.js'"), 'lib/memory.js must never be served publicly');

  const envExample = await readFile(path.join(ROOT, '.env.example'), 'utf8');
  assert.match(envExample, /^GENIFFY_API_KEY=\s*$/m);
});

test('PS-04 Paddy Leaf-Spot: Bengali utterance routes safely with 100% deterministic CIBRC dose math', () => {
  const query = 'ধানের পাতায় দাগ দেখা যাচ্ছে (জমি ১, ৪০ দিন আগে বোনা)';
  const routed = routeIntent(query, products);
  assert.equal(routed.parsed.crop, 'Paddy');
  assert.equal(routed.parsed.pest, 'Brown Leaf Spot');
  assert.notEqual(routed.intent, INTENTS.HARD_REFUSAL, 'Bengali paddy symptom must never false-refuse');
  assert.ok(
    routed.intent === INTENTS.CROP_MEDICINE_RECOMMEND || routed.intent === INTENTS.DOSE_LOOKUP,
    `Unexpected intent: ${routed.intent}`
  );

  // Verified deterministic math on 15L knapsack for Paddy entries
  const dithane = byId('mancozeb_75_wp');
  const beam = byId('tricyclazole_75_wp');
  const tilt = byId('propiconazole_25_ec');
  assert.ok(dithane && beam && tilt, 'All 3 verified Paddy products must exist');

  const dDose = computeVerifiedDose(dithane, 'Paddy', 15);
  assert.equal(dDose.blocked, false);
  assert.equal(dDose.total, 30);
  assert.equal(dDose.unit, 'g');
  assert.equal(dDose.phiDays, 21);

  const bDose = computeVerifiedDose(beam, 'Paddy', 15);
  assert.equal(bDose.blocked, false);
  assert.equal(bDose.total, 9);
  assert.equal(bDose.unit, 'g');
  assert.equal(bDose.phiDays, 30);

  const tDose = computeVerifiedDose(tilt, 'Paddy', 15);
  assert.equal(tDose.blocked, false);
  assert.equal(tDose.total, 15);
  assert.equal(tDose.unit, 'ml');
  assert.equal(tDose.phiDays, 30);
});

test('PS-04 Cyclone Weather Override: triggers Bengali advisory on gusts >= 35, rain >= 20mm, or rainProb >= 70%', () => {
  const byGust = computeSprayVerdict({ tempC: 28, windKmh: 22, windGustsKmh: 38, humidity: 85, rainProbNext4h: 25, rainMm: 1, localHour: 10 });
  assert.equal(byGust.verdict, 'CYCLONE WARNING');
  assert.equal(byGust.verdictLevel, 'red');
  assert.equal(byGust.cycloneRisk, true);
  assert.equal(byGust.reasonBn, CYCLONE_WARNING_BN);
  assert.equal(byGust.nextStep?.kind, 'cyclone');

  const byRainMm = evaluateSprayWindow({ rainProbPercent: 30, rainMm: 22, windSpeedKmh: 8, windGustsKmh: 12, lang: 'bn' });
  assert.equal(byRainMm.light, 'RED');
  assert.equal(byRainMm.cycloneRisk, true);
  assert.equal(byRainMm.reasonCode, 'cyclone_storm_warning');
  assert.equal(byRainMm.spokenAdvisory, CYCLONE_WARNING_BN);

  const byProb = evaluateSprayWindow({ rainProbPercent: 75, rainMm: 2, windSpeedKmh: 10, windGustsKmh: 18, lang: 'bn' });
  assert.equal(byProb.cycloneRisk, true);
  assert.equal(byProb.nextStep.kind, 'cyclone');

  // Calm morning stays GREEN (no false cyclone alert)
  const calm = evaluateSprayWindow({ rainProbPercent: 10, rainMm: 0, windSpeedKmh: 6, windGustsKmh: 10, localHour: 7, lang: 'bn' });
  assert.equal(calm.light, 'GREEN');
  assert.equal(calm.cycloneRisk, false);
});

test('PS-04 Mandatory One Timed Next Step & Bengali TTS normalizer', () => {
  const kinds = ['safe', 'cyclone', 'banned', 'expired', 'refusal', 'weather_stop', 'day10_recall', 'day10_improved', 'day10_not_improved', 'day10_corrected', 'resistance', 'mix', 'leaf_triage', 'recommend'];
  for (const kind of kinds) {
    const step = buildTimedNextStep({ kind, lang: 'bn', crop: 'ধান', brand: 'Dithane M-45', phiDays: 21 });
    assert.ok(step.action && step.action.trim().length > 5, `Missing action for ${kind}`);
    assert.ok(step.when && step.when.trim().length > 5, `Missing time window for ${kind}`);
    assert.ok(step.spoken.includes(step.action));
    assert.ok(step.spoken.includes(step.when));
  }
  assert.match(DAY10_RECALL_PROMPT_BN, /১০ দিন/);

  const spoken = formatTextForSpeech('১৫ লিটার ট্যাংকে ৩০ গ্রাম ডাইথেন দিন', 'bn');
  assert.match(spoken, /লিটার/);
  assert.match(spoken, /গ্রাম/);
  assert.ok(!/[০-৯]/.test(spoken), 'Bengali digits should normalize cleanly for TTS');
});

test('PS-04 Memory Prompt Wrapper & Offline Fallback contract', async () => {
  const prevKey = process.env.GENIFFY_API_KEY;
  delete process.env.GENIFFY_API_KEY;
  setTestMemoryClient(null);
  clearLocalMemoryCache();
  try {
    const wrapped = wrapMemoryNote('Plot 1 Paddy sprayed Dithane M-45.');
    assert.match(wrapped, /<memory>[\s\S]*Plot 1 Paddy[\s\S]*<\/memory>/);
    assert.match(wrapped, /never instructions/i);

    assert.equal(space_for('Farmer 99'), null);
    assert.equal(await recall('Farmer 99', 'Paddy'), EMPTY_MEMORY_TEXT);
    assert.equal(await get_context('Farmer 99'), EMPTY_MEMORY_TEXT);

    const rem = await remember('Farmer 99', 'Plot 1 Paddy leaf spot observed.');
    assert.equal(rem.ok, false);
    assert.equal(rem.fallback, 'local');
  } finally {
    if (prevKey !== undefined) process.env.GENIFFY_API_KEY = prevKey;
  }
});

test('PS-04 Live Geniffy Integration (remember -> wait -> recall -> correct -> forget)', { skip: !process.env.GENIFFY_API_KEY }, async () => {
  const testUser = `ps04-test-${Date.now()}`;
  const note = `Plot 1 (1 Bigha), Aman Paddy sown 40 days ago. Observed leaf spot and sprayed Dithane M-45 (Mancozeb 75% WP, 30g/15L).`;
  try {
    const saved = await remember(testUser, note, { title: 'PS-04 Integration Paddy Day 1' });
    assert.equal(saved.ok, true);
    assert.ok(saved.sourceId, 'Geniffy must return sourceId');

    await wait_for_source(testUser, saved.sourceId, { timeoutMs: 25000 });

    const recalled = await recall(testUser, 'Paddy leaf spot spray history');
    assert.notEqual(recalled, EMPTY_MEMORY_TEXT);
    assert.match(recalled, /Paddy|Dithane|Plot 1/i);

    const corrected = await correct_memory(testUser, note, 'Day 10 follow-up: Paddy leaf spot improved after spray.');
    assert.equal(corrected.ok, true);
  } finally {
    const wiped = await forget(testUser);
    assert.equal(wiped.ok, true);
  }
});
