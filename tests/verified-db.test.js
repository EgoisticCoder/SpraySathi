import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileVerifiedDb } from '../scripts/build-verified-db.js';

const csvText = await readFile(new URL('../spray_sathi_dosage_db.csv', import.meta.url), 'utf8');
const verifiedDb = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));

test('verified DB has >= 25 crop-chemical combinations and includes Paddy, Wheat, Cotton, Mustard, Onion', () => {
  assert.ok(verifiedDb.metadata.total_crop_combinations >= 25);
  const allCrops = new Set(
    verifiedDb.products.flatMap((p) => (p.approved_crops || []).map((c) => c.crop))
  );
  for (const requiredCrop of ['Potato', 'Tomato', 'Chilli', 'Brinjal', 'Okra', 'Cabbage', 'Paddy', 'Wheat', 'Cotton', 'Mustard', 'Onion']) {
    assert.ok(allCrops.has(requiredCrop), `Missing required crop ${requiredCrop}`);
  }
});

test('fixes mixed-script alias typo in monocrotophos_36_sl', () => {
  const mono = verifiedDb.products.find((p) => p.id === 'monocrotophos_36_sl');
  assert.ok(mono);
  assert.ok(!mono.local_aliases.bengali.includes('লাল दवा'));
  assert.ok(mono.local_aliases.bengali.includes('লাল ওষুধ'));
  assert.ok(mono.local_aliases.bengali.includes('লাল দাওয়া'));
});

test('every product includes source_citation, moa_group, rei_hours, bee_toxic, and valid formulation_type', () => {
  const validForms = new Set(['WP', 'WG', 'SG', 'SC', 'SL', 'EC', 'CG']);
  for (const p of verifiedDb.products) {
    assert.ok(p.source_citation && p.source_citation.length > 5, `Missing citation on ${p.id}`);
    assert.ok(p.moa_group && p.moa_group.length > 3, `Missing moa_group on ${p.id}`);
    assert.equal(typeof p.rei_hours, 'number', `rei_hours must be number on ${p.id}`);
    assert.equal(typeof p.bee_toxic, 'boolean', `bee_toxic must be boolean on ${p.id}`);
    assert.ok(validForms.has(p.formulation_type), `Invalid formulation_type ${p.formulation_type} on ${p.id}`);
  }
});

test('build script compiler rejects invalid schema or mixed-script typo', () => {
  const compiled = compileVerifiedDb(csvText);
  assert.equal(compiled.metadata.total_products, verifiedDb.metadata.total_products);

  const badCsv = csvText.replace('লাল দাওয়া', 'লাল दवा');
  assert.throws(() => compileVerifiedDb(badCsv), /লাল दवा/);
});
