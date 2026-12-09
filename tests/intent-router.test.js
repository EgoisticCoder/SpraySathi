import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { INTENTS, routeIntent, answerGeneralAgronomy, guardAgronomyReply } from '../lib/intent-router.js';

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const products = db.products;

test('routes deterministic intents accurately', () => {
  assert.equal(routeIntent('Dawa aankh mein chala gaya emergency', products).intent, INTENTS.POISON_SOS);
  assert.equal(routeIntent('Scan bottle QR code', products).intent, INTENTS.SCAN_BOTTLE);
  assert.equal(routeIntent('Can I mix Dithane and Coragen?', products).intent, INTENTS.TANK_MIX_CHECK);
  assert.equal(routeIntent('Dithane aur Coragen ek saath mila sakte hain?', products).intent, INTENTS.TANK_MIX_CHECK);
  assert.equal(routeIntent('Check weather rain and wind before spray', products).intent, INTENTS.SPRAY_WEATHER);
  assert.equal(routeIntent('baingan mein korajen kitna dalu', products).intent, INTENTS.DOSAGE_CHECK);
  assert.equal(routeIntent('What is the best time to spray?', products).intent, INTENTS.GENERAL_AGRONOMY);
  assert.equal(routeIntent('How to wear PPE safely?', products).intent, INTENTS.GENERAL_AGRONOMY);
});

test('allows safe general agronomy Q&A without numerical dosages', () => {
  const res = answerGeneralAgronomy('What is the best time to spray?', 'en', products);
  assert.equal(res.allowed, true);
  assert.equal(res.blockedByGuardrail, false);
  assert.match(res.text, /morning|afternoon/i);

  const ppe = answerGeneralAgronomy('How to wear PPE?', 'hi', products);
  assert.equal(ppe.allowed, true);
  assert.match(ppe.text, /दस्ताने|मास्क/);
});

test('hard guardrail strips/refuses any numerical dosage generation and redirects chemical questions', () => {
  const leakedMl = guardAgronomyReply('Mix 2.5 ml per liter in 15 L tank.', { lang: 'en' });
  assert.equal(leakedMl.allowed, false);
  assert.equal(leakedMl.blockedByGuardrail, true);
  assert.equal(leakedMl.redirectIntent, INTENTS.DOSAGE_CHECK);
  assert.ok(!/2\.5\s*ml/i.test(leakedMl.text));

  const leakedCaps = guardAgronomyReply('Add 3 bottle-caps of Dithane.', { lang: 'en' });
  assert.equal(leakedCaps.allowed, false);
  assert.equal(leakedCaps.blockedByGuardrail, true);

  const chemQuestion = answerGeneralAgronomy('How much Coragen dose for brinjal?', 'en', products);
  assert.equal(chemQuestion.allowed, false);
  assert.equal(chemQuestion.blockedByGuardrail, true);
  assert.equal(chemQuestion.redirectIntent, INTENTS.DOSAGE_CHECK);
});
