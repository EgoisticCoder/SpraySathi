import test from 'node:test';
import assert from 'node:assert/strict';
import { cacheKey, parseAutoVisionResult, parseVisionResult, providerStatus, speechConfig, triageCropLeaf } from '../lib/providers.js';
import { parseLeafTriageResult } from '../lib/safety-guard.js';
import { daysUntil, dueReminders, upcomingReminders } from '../js/notifications.js';

const candidates = [
  { id: 'dithane-m45' },
  { id: 'sulphur-80' }
];

test('accepts a confident, known vision packet id', () => {
  const result = parseVisionResult(
    '{"productId":"dithane-m45","confidence":0.96,"visibleText":"DITHANE M-45"}',
    candidates
  );
  assert.equal(result.productId, 'dithane-m45');
  assert.equal(result.confidence, 0.96);
});

test('refuses low-confidence, unknown and malformed vision answers', () => {
  assert.equal(parseVisionResult('{"productId":"dithane-m45","confidence":0.3}', candidates).productId, null);
  assert.equal(parseVisionResult('{"productId":"other","confidence":0.99}', candidates).productId, null);
  assert.equal(parseVisionResult('<html>', candidates).productId, null);
});

test('accepts fenced JSON from a vision model', () => {
  const result = parseVisionResult(
    '```json\n{"productId":"sulphur-80","confidence":0.82,"visibleText":"SULPHUR"}\n```',
    candidates
  );
  assert.equal(result.productId, 'sulphur-80');
});

test('maps all 3 languages to Sarvam bulbul:v4-flash voices and supports voice gender', () => {
  assert.equal(providerStatus().models.tts, process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash');
  const female = speechConfig('hinglish');
  assert.equal(female.code, 'hi-IN');
  assert.equal(female.voice, 'simran_enhi_customer');

  const male = speechConfig('hinglish', 'male');
  assert.equal(male.code, 'hi-IN');
  assert.equal(male.gender, 'male');
  assert.equal(male.voice, 'shubh_enhi_ads');

  const hiMale = speechConfig('hi', 'male');
  assert.equal(hiMale.code, 'hi-IN');
  assert.equal(hiMale.voice, 'mani_hi_conversational');

  const enMale = speechConfig('en', 'male');
  assert.equal(enMale.code, 'en-IN');
  assert.equal(enMale.voice, 'dev_en_conversational');
});

test('voice cache keys include text, language, voice and pace', () => {
  const base = { text: 'नमस्ते', language: 'hi-IN', voice: 'aparna_hi_customer', pace: 0.9 };
  assert.equal(cacheKey(base), cacheKey({ ...base }));
  assert.notEqual(cacheKey(base), cacheKey({ ...base, text: 'नमस्कार' }));
  assert.notEqual(cacheKey(base), cacheKey({ ...base, pace: 0.8 }));
});

test('harvest reminders ignore banned sprays and de-duplicate dates', () => {
  const now = new Date('2026-11-21T10:00:00+05:30');
  const diary = [
    { id: 'a', crop: 'Potato', product: 'Dithane', status: 'safe', safeDateISO: '2026-11-21T00:00:00.000Z' },
    { id: 'b', crop: 'Tomato', product: 'Dithane', status: 'safe', safeDateISO: '2026-11-21T12:00:00.000Z' },
    { id: 'c', crop: 'Chilli', product: 'Confidor', status: 'safe', safeDateISO: '2026-11-24T00:00:00.000Z' },
    { id: 'd', crop: 'Brinjal', product: 'Monocrotophos', status: 'banned', safeDateISO: null }
  ];
  assert.equal(dueReminders(diary, now).length, 1);
  assert.equal(upcomingReminders(diary, now, 45).length, 2);
});

test('daysUntil works on the local calendar day', () => {
  const now = new Date('2026-11-21T23:00:00+05:30');
  assert.equal(daysUntil('2026-11-22T01:00:00+05:30', now), 1);
  assert.equal(daysUntil('2026-11-20T23:00:00+05:30', now), -1);
});

test('triageCropLeaf and parseLeafTriageResult use configured Qwen3.8 27b vision model, sanitize 6-key schema, and reject dosage leaks', () => {
  assert.equal(typeof triageCropLeaf, 'function');
  assert.equal(providerStatus().models.vision, process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b');
  const sanitized = parseLeafTriageResult(
    '```json\n{"crop_guess":"Chilli","visual_clue":"Curling leaves, 5 ml/L","suspected_pest_or_disease":"Thrips","confidence_level":"ultra-certain","looks_viral_or_nutrient":false,"advisory_note":"Spray Monocrotophos 15 ml in 10L","dose":20}\n```'
  );
  assert.equal(sanitized.crop_guess, 'Chilli');
  assert.equal(sanitized.confidence_level, 'low'); // unrecognized confidence coerces safely to low
  assert.equal(sanitized.dose, undefined);
  assert.ok(!/\b(?:5|15)\s*ml\b/i.test(`${sanitized.visual_clue} ${sanitized.advisory_note}`));
  assert.ok(!/monocrotophos/i.test(sanitized.advisory_note));
});

test('parseAutoVisionResult classifies bottles vs leaves safely without leaking dosage math', () => {
  const bottleOut = parseAutoVisionResult(
    '{"scene_type":"bottle","productId":"dithane-m45","confidence":0.91,"visibleText":"DITHANE M-45"}',
    candidates
  );
  assert.equal(bottleOut.scene_type, 'bottle');
  assert.equal(bottleOut.productId, 'dithane-m45');
  assert.equal(bottleOut.confidence, 0.91);

  const leafOut = parseAutoVisionResult(
    '{"scene_type":"leaf","crop_guess":"Tomato","visual_clue":"Dark ring spots, 10 ml per tank","suspected_pest_or_disease":"Early Blight","confidence_level":"medium","looks_viral_or_nutrient":false,"advisory_note":"Do not guess dose 25 g in 15L"}',
    candidates
  );
  assert.equal(leafOut.scene_type, 'leaf');
  assert.equal(leafOut.crop_guess, 'Tomato');
  assert.equal(leafOut.confidence_level, 'medium');
  assert.ok(!/\b(?:10\s*ml|25\s*g)\b/i.test(`${leafOut.visual_clue} ${leafOut.advisory_note}`));
});
