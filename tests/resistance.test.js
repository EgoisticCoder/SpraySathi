import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkResistanceRotation, parseMoaGroups } from '../lib/resistance.js';

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const products = db.products;
const byId = (id) => products.find((p) => p.id === id);

test('parseMoaGroups handles single and combined IRAC/FRAC classifications', () => {
  assert.deepEqual(parseMoaGroups('IRAC 4A'), ['IRAC 4A']);
  assert.deepEqual(parseMoaGroups('FRAC 4 + M03'), ['FRAC 4', 'FRAC M03']);
  assert.deepEqual(parseMoaGroups('frac 27 + m03'), ['FRAC 27', 'FRAC M03']);
  assert.deepEqual(parseMoaGroups(''), []);
});

test('flags repeat MoA across different brands within 21 days on same crop and suggests safe rotations', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const tenDaysAgo = new Date(now.getTime() - 10 * 86400000).toISOString();

  // Farmer sprayed Confidor (Imidacloprid, IRAC 4A) 10 days ago on Brinjal/Cotton/Okra and now checks Actara (Thiamethoxam, IRAC 4A)
  const actara = byId('thiamethoxam_25_wg');
  const confidor = byId('imidacloprid_17_8_sl');
  assert.ok(actara && confidor);

  const diary = [
    {
      id: 'entry-1',
      crop: 'Brinjal',
      productId: 'imidacloprid_17_8_sl',
      product: 'Confidor',
      chemical: confidor.active_ingredient,
      moaGroup: confidor.moa_group,
      status: 'approved',
      createdAt: tenDaysAgo
    }
  ];

  const res = checkResistanceRotation({
    product: actara,
    crop: 'Brinjal',
    diary,
    products,
    now
  });

  assert.equal(res.risk, true);
  assert.equal(res.severity, 'warning');
  assert.deepEqual(res.sharedGroups, ['IRAC 4A']);
  assert.equal(res.sameBrand, false);
  assert.equal(res.daysAgo, 10);
  assert.ok(res.warning.en.includes('IRAC 4A'));
  assert.ok(res.warning.hi.includes('IRAC 4A'));

  // Alternatives must all be same-crop non-IRAC-4A products and never globally banned
  assert.ok(res.alternatives.length >= 1, 'Expected verified non-4A alternatives on Brinjal');
  for (const alt of res.alternatives) {
    assert.ok(!parseMoaGroups(alt.moa_group).includes('IRAC 4A'));
    assert.notEqual(alt.status, 'BANNED_GLOBALLY');
    assert.notEqual(alt.status, 'BANNED_ON_MAJOR_VEGETABLES');
  }
});

test('catches combo FRAC MoA overlap (Mancozeb -> Ridomil Gold FRAC 4 + M03) on Potato', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000).toISOString();

  const ridomil = byId('metalaxyl_m_4_mancozeb_64_wp');
  const res = checkResistanceRotation({
    product: ridomil,
    crop: 'Potato',
    diary: [
      {
        id: 'd-potato-1',
        crop: 'Potato',
        productId: 'mancozeb_75_wp',
        product: 'Dithane M-45',
        moaGroup: 'FRAC M03',
        status: 'approved',
        createdAt: sevenDaysAgo
      }
    ],
    products,
    now
  });

  assert.equal(res.risk, true);
  assert.deepEqual(res.sharedGroups, ['FRAC M03']);
});

test('ignores sprays older than 21 days or applied to a different crop', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const twentyFiveDaysAgo = new Date(now.getTime() - 25 * 86400000).toISOString();
  const fiveDaysAgo = new Date(now.getTime() - 5 * 86400000).toISOString();
  const actara = byId('thiamethoxam_25_wg');

  const diary = [
    {
      id: 'old-entry',
      crop: 'Brinjal',
      productId: 'imidacloprid_17_8_sl',
      product: 'Confidor',
      moaGroup: 'IRAC 4A',
      status: 'approved',
      createdAt: twentyFiveDaysAgo
    },
    {
      id: 'other-crop',
      crop: 'Okra',
      productId: 'imidacloprid_17_8_sl',
      product: 'Confidor',
      moaGroup: 'IRAC 4A',
      status: 'approved',
      createdAt: fiveDaysAgo
    }
  ];

  const res = checkResistanceRotation({
    product: actara,
    crop: 'Brinjal',
    diary,
    products,
    now
  });

  assert.equal(res.risk, false);
  assert.equal(res.severity, 'none');
  assert.equal(res.alternatives.length, 0);
});
