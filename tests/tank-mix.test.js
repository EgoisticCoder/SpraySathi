import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkTankMix, computeWalesOrder, TANK_MIX_RULES } from '../lib/tank-mix.js';

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const byId = (id) => db.products.find((p) => p.id === id);

test('verified tank-mix rule table includes >= 20 real Indian farmer combinations', () => {
  assert.ok(TANK_MIX_RULES.size >= 20, `Expected >= 20 tank mix rules, got ${TANK_MIX_RULES.size}`);
});

test('hard-blocks any banned chemical in tank mix', () => {
  const res = checkTankMix(byId('monocrotophos_36_sl'), byId('chlorantraniliprole_18_5_sc'));
  assert.equal(res.status, 'HARD_BLOCK');
  assert.equal(res.hardBlock, true);
  assert.equal(res.compatible, false);
  assert.equal(res.wales, null);
});

test('hard-blocks crop-banned chemical when crop context is supplied', () => {
  const res = checkTankMix(byId('oxyfluorfen_23_5_ec'), byId('mancozeb_75_wp'), { crop: 'Potato' });
  assert.equal(res.status, 'HARD_BLOCK');
  assert.equal(res.reasonCode, 'crop_banned');
});

test('catches duplicate active ingredients and duplicate IRAC/FRAC MoA groups', () => {
  // Overlapping active inside two combo products (Ridomil Gold + Curzate M-8 both contain Mancozeb)
  const redundantCombo = checkTankMix(byId('metalaxyl_m_4_mancozeb_64_wp'), byId('cymoxanil_8_mancozeb_64_wp'));
  assert.equal(redundantCombo.status, 'DO_NOT_MIX');
  assert.equal(redundantCombo.compatible, false);

  // Overlapping Mancozeb between Dithane and Saaf
  const dithaneSaaf = checkTankMix(byId('mancozeb_75_wp'), byId('carbendazim_12_mancozeb_63_wp'));
  assert.equal(dithaneSaaf.status, 'DO_NOT_MIX');
  assert.equal(dithaneSaaf.reasonCode, 'overlapping_active_ingredient');

  // Duplicate IRAC 4A (Neonicotinoid resistance group)
  const dupMoa = checkTankMix(byId('imidacloprid_17_8_sl'), byId('thiamethoxam_25_wg'));
  assert.equal(dupMoa.status, 'DO_NOT_MIX');
  assert.equal(dupMoa.reasonCode, 'duplicate_moa_group');
});

test('flags Copper Oxychloride alkaline incompatibilities', () => {
  for (const partnerId of ['mancozeb_75_wp', 'cymoxanil_8_mancozeb_64_wp', 'chlorantraniliprole_18_5_sc']) {
    const res = checkTankMix(byId('copper_oxychloride_50_wp'), byId(partnerId));
    assert.equal(res.status, 'DO_NOT_MIX');
    assert.equal(res.compatible, false);
  }
});

test('approves compatible pairs and computes WALES mixing order (WP/WG/SG before SC before EC/SL)', () => {
  const res1 = checkTankMix(byId('mancozeb_75_wp'), byId('imidacloprid_17_8_sl'));
  assert.equal(res1.status, 'COMPATIBLE_JAR_TEST');
  assert.equal(res1.compatible, true);
  assert.deepEqual(res1.wales.order, ['mancozeb_75_wp', 'imidacloprid_17_8_sl']);

  // Reverse input order still yields WP first, SC second
  const res2 = checkTankMix(byId('chlorantraniliprole_18_5_sc'), byId('mancozeb_75_wp'));
  assert.equal(res2.status, 'COMPATIBLE');
  assert.equal(res2.compatible, true);
  assert.deepEqual(res2.wales.order, ['mancozeb_75_wp', 'chlorantraniliprole_18_5_sc']);

  // WG before EC
  const wales = computeWalesOrder(byId('propiconazole_25_ec'), byId('thiamethoxam_25_wg'));
  assert.deepEqual(wales.order, ['thiamethoxam_25_wg', 'propiconazole_25_ec']);
  assert.match(wales.speakSummary, /WALES/i);
});
