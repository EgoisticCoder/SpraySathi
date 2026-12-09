import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  normalize,
  parseTank,
  parseCrop,
  parsePest,
  parseUtterance,
  mergeSlots,
  parseYesNo,
  recommendProducts,
  parseSpokenQuantity,
  computeDose,
  formatNumber,
  safeHarvestDate
} from '../js/nlu.js';

const data = JSON.parse(await readFile(new URL('../data/pesticides.json', import.meta.url), 'utf8'));
const products = data.products;
const units = data.meta.units;

const product = (id) => products.find((p) => p.id === id);

test('normalises Indian scripts and digits', () => {
  assert.equal(normalize('  ডাইথেন  ১৫ লিটার! '), 'ডাইথেন 15 লিটার');
  assert.equal(normalize('डाइथेन १५ लीटर'), 'डाइथेन 15 लीटर');
  assert.equal(normalize('பதினைந்து லிட்டர்'), 'பதினைந்து லிட்டர்');
});

test('parses Bengali, Hinglish and digit tank sizes', () => {
  assert.equal(parseTank('Dithane 15 liter tank-e koto debo', products), 15);
  assert.equal(parseTank('pandra liter tank', products), 15);
  assert.equal(parseTank('aalu 16 litre backpack pump', products), 16);
  assert.equal(parseTank('পনেরো লিটার ট্যাংক', products), 15);
  assert.equal(parseTank('১৫ লিটার', products), 15);
  assert.equal(parseTank('पंद्रह लीटर टंकी', products), 15);
  assert.equal(parseTank('பதினைந்து லிட்டர்', products), 15);
  assert.equal(parseTank('పదిహేను లీటర్లు', products), 15);
  assert.equal(parseTank('Dithane M-45 75 WP', products), null);
});

test('parses spoken field quantities like half cap', () => {
  assert.equal(parseSpokenQuantity('half cap').value, 0.5);
  assert.equal(parseSpokenQuantity('aadha cap').value, 0.5);
  assert.equal(parseSpokenQuantity('dedh cap').value, 1.5);
  assert.equal(parseSpokenQuantity('2 caps').value, 2);
});

test('recognises crops and pests in mixed speech', () => {
  assert.equal(parseCrop('Aalur jhulsa roger jonyo'), 'Potato');
  assert.equal(parseCrop('aalu mein blight ke liye'), 'Potato');
  assert.equal(parseCrop('বেগুনে পোকা'), 'Brinjal');
  assert.equal(parsePest('Aalur jhulsa roger jonyo'), 'Late Blight');
  assert.equal(parsePest('shoot borer in brinjal'), 'Shoot Borer');
});

test('resolves a clear brand with mispronunciation', () => {
  const one = parseUtterance('Dada, aalur jhulsa roger jonyo Dithane 15 liter tank-e koto debo?', products);
  assert.equal(one.product?.id, 'dithane-m45');
  assert.equal(one.tank, 15);
  assert.equal(one.crop, 'Potato');

  const fuzzy = parseUtterance('Daithan 15 litre tank e potato blight', products);
  assert.equal(fuzzy.product?.id, 'dithane-m45');

  const corajen = parseUtterance('Corajen 16 liter pump for shoot borer', products);
  assert.equal(corajen.product?.id, 'coragen');
  assert.equal(corajen.tank, 16);

  const ribomil = parseUtterance('Ribomil potato late blight 15 liter tank', products);
  assert.equal(ribomil.product?.id, 'ridomil-gold');
  assert.equal(ribomil.crop, 'Potato');

  assert.equal(parseUtterance('Ditane 15 liter pump', products).product?.id, 'dithane-m45');
  assert.equal(parseUtterance('Korajin for brinjal', products).product?.id, 'coragen');
  assert.equal(parseUtterance('Konfidar for chilli aphids', products).product?.id, 'confidor');
  assert.equal(parseUtterance('Sulfar 15 liter tank', products).product?.id, 'sulphur-80');
  assert.equal(parseUtterance('Monokrotophos 36', products).product?.id, 'monocrotophos-36');
});

test('keeps ambiguous yellow-medicine slang ambiguous for camera fallback', () => {
  const parsed = parseUtterance('Aalur jhulsa roger jonyo holud oshudh, pandra liter tank e koto debo?', products);
  assert.equal(parsed.product, null);
  assert.deepEqual(
    parsed.candidates.map((p) => p.id).sort(),
    ['dithane-m45', 'sulphur-80']
  );
  assert.equal(parsed.tank, 15);
});

test('recognises the banned red medicine', () => {
  const parsed = parseUtterance('Aalu mein blight ke liye lal dawa 15 liter pump mein kitna daalna hai?', products);
  assert.equal(parsed.product?.id, 'monocrotophos-36');
  assert.equal(parsed.product?.status, 'banned');
  assert.equal(parsed.tank, 15);
});

test('preserves slots when wind cuts off the medicine name', () => {
  const parsed = parseUtterance('Aalur jhulsa roger jonyo pandra liter tank', products);
  assert.equal(parsed.product, null);
  assert.equal(parsed.crop, 'Potato');
  assert.equal(parsed.tank, 15);

  const merged = mergeSlots({ crop: 'Potato', tank: 15 }, parsed);
  assert.equal(merged.crop, 'Potato');
  assert.equal(merged.tank, 15);
  assert.equal(merged.product, null);

  const retry = mergeSlots(merged, parseUtterance('Coragen', products));
  assert.equal(retry.product?.id, 'coragen');
  assert.equal(retry.crop, 'Potato');
  assert.equal(retry.tank, 15);
});

test('understands yes and no across languages', () => {
  assert.equal(parseYesNo('Haan'), 'yes');
  assert.equal(parseYesNo('হ্যাঁ'), 'yes');
  assert.equal(parseYesNo('हाँ'), 'yes');
  assert.equal(parseYesNo('ஆம்'), 'yes');
  assert.equal(parseYesNo('అవును'), 'yes');
  assert.equal(parseYesNo('Naa'), 'no');
  assert.equal(parseYesNo('Haan ji'), 'yes');
  assert.equal(parseYesNo('No, that is wrong'), null);
  assert.equal(parseYesNo('yes no'), null);
  assert.equal(parseYesNo('I think this is the correct product'), null);
  assert.equal(parseYesNo('ji haan'), 'yes');
  assert.equal(parseYesNo('haan sahi hai'), 'yes');
  assert.equal(parseYesNo('yes please'), 'yes');
  assert.equal(parseYesNo('nahi galat'), 'no');
  assert.equal(parseYesNo('না'), 'no');
  assert.equal(parseYesNo('नहीं'), 'no');
  assert.equal(parseYesNo('இல்லை'), 'no');
  assert.equal(parseYesNo('కాదు'), 'no');
  assert.equal(parseYesNo('what is this'), null);
});

test('product suggestions require exact crop and target matches and exclude banned records', () => {
  assert.deepEqual(recommendProducts('Potato', 'Late Blight', products).map((p) => p.id), ['dithane-m45', 'ridomil-gold']);
  assert.deepEqual(recommendProducts('Potato', 'unknown disease', products), []);
  assert.deepEqual(recommendProducts('', 'Late Blight', products), []);
});

test('computes exact Dithane tank math from the label rule', () => {
  const dose = computeDose(product('dithane-m45'), 15, units);
  assert.equal(dose.blocked, false);
  assert.equal(dose.total, 37.5);
  assert.equal(dose.caps.exact, 3.75);
  assert.equal(dose.caps.rounded, 4);
  assert.equal(formatNumber(dose.total), '37.5');
  assert.equal(dose.formula, '2.5 g/L × 15 L = 37.5 g');
});

test('computes Coragen and Confidor practical cap fractions', () => {
  const coragen = computeDose(product('coragen'), 15, units);
  assert.equal(coragen.total, 4.5);
  assert.equal(coragen.caps.quarterText, '½');

  const confidor = computeDose(product('confidor'), 15, units);
  assert.equal(confidor.total, 7.5);
  assert.equal(confidor.caps.quarterText, '¾');

  const sulphur = computeDose(product('sulphur-80'), 15, units);
  assert.equal(sulphur.total, 30);
  assert.equal(sulphur.scoops.exact, 2);
});

test('hard-blocks banned products before any tank math', () => {
  const dose = computeDose(product('monocrotophos-36'), 15, units);
  assert.equal(dose.blocked, true);
  assert.equal(dose.reason, 'banned');
  assert.equal(dose.total, undefined);
});

test('pre-harvest interval produces a harvest date', () => {
  const from = new Date('2026-11-21T00:00:00.000Z');
  const harvest = safeHarvestDate(7, from);
  assert.equal(harvest.toISOString().slice(0, 10), '2026-11-28');
});
