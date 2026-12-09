import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  parseUtterance,
  computeVerifiedDose,
  checkCropRestriction,
  recommendVerifiedProducts
} from '../lib/matcher.js';

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const products = db.products;
const units = db.metadata.units;
const byId = (id) => products.find((p) => p.id === id);

test('fuzzy phonetic matcher resolves messy Hinglish and Benglish phrases', () => {
  const ambiguous = parseUtterance('aalu te holud oshudh 16 liter tanki', products);
  assert.equal(ambiguous.crop, 'Potato');
  assert.equal(ambiguous.tank, 16);
  assert.equal(ambiguous.product, null);
  assert.deepEqual(
    ambiguous.candidates.map((p) => p.id).sort(),
    ['mancozeb_75_wp', 'sulphur_80_wg']
  );

  const korajen = parseUtterance('baingan mein korajen kitna dalu', products);
  assert.equal(korajen.crop, 'Brinjal');
  assert.equal(korajen.product?.id, 'chlorantraniliprole_18_5_sc');

  const saaf = parseUtterance('dhan mein saaf 20 liter pump', products);
  assert.equal(saaf.crop, 'Paddy');
  assert.equal(saaf.tank, 20);
  assert.equal(saaf.product?.id, 'carbendazim_12_mancozeb_63_wp');

  const confidor = parseUtterance('sarson mein konfidar 10 liter', products);
  assert.equal(confidor.crop, 'Mustard');
  assert.equal(confidor.tank, 10);
  assert.equal(confidor.product?.id, 'imidacloprid_17_8_sl');
});

test('enforces crop-conditional hard blocks under S.O. 4294(E)', () => {
  const mancozeb = byId('mancozeb_75_wp');
  for (const okCrop of ['Potato', 'Tomato', 'Chilli']) {
    const res = computeVerifiedDose(mancozeb, okCrop, 15, units);
    assert.equal(res.blocked, false, `Expected mancozeb approved on ${okCrop}`);
    assert.equal(res.total, 30);
  }
  for (const bannedCrop of ['Guava', 'Jowar', 'Tapioca']) {
    const res = computeVerifiedDose(mancozeb, bannedCrop, 15, units);
    assert.equal(res.blocked, true);
    assert.equal(res.reason, 'crop_banned');
    assert.match(res.order, /4294\(E\)/);
  }

  const oxy = byId('oxyfluorfen_23_5_ec');
  const onionDose = computeVerifiedDose(oxy, 'Onion', 15, units);
  assert.equal(onionDose.blocked, false);
  assert.equal(onionDose.total, 15);

  for (const bannedCrop of ['Potato', 'Groundnut']) {
    const res = computeVerifiedDose(oxy, bannedCrop, 15, units);
    assert.equal(res.blocked, true);
    assert.equal(res.reason, 'crop_banned');
    assert.match(res.order, /4294\(E\)/);
  }
});

test('hard-blocks nationally banned chemicals and refuses unregistered crop extrapolation', () => {
  for (const bannedId of ['monocrotophos_36_sl', 'paraquat_dichloride_24_sl', 'phorate_10_cg']) {
    const res = computeVerifiedDose(byId(bannedId), 'Potato', 15, units);
    assert.equal(res.blocked, true);
    assert.equal(res.reason, 'banned');
  }

  const unreg = checkCropRestriction(byId('tricyclazole_75_wp'), 'Tomato');
  assert.equal(unreg.blocked, true);
  assert.equal(unreg.reason, 'unregistered_crop');
});

test('supports dynamic tank sizes (10L, 15L, 16L, 20L, custom) and warns for < 2ml syringe doses', () => {
  const dithane = byId('mancozeb_75_wp');
  assert.equal(computeVerifiedDose(dithane, 'Potato', 10, units).total, 20);
  assert.equal(computeVerifiedDose(dithane, 'Potato', 10, units).caps.exact, 2);
  assert.equal(computeVerifiedDose(dithane, 'Potato', 15, units).total, 30);
  assert.equal(computeVerifiedDose(dithane, 'Potato', 16, units).total, 32);
  assert.equal(computeVerifiedDose(dithane, 'Potato', 20, units).total, 40);
  assert.equal(computeVerifiedDose(dithane, 'Potato', 12, units).total, 24);

  const coragen = byId('chlorantraniliprole_18_5_sc');
  const cabbage15 = computeVerifiedDose(coragen, 'Cabbage', 15, units);
  assert.equal(cabbage15.total, 1.5);
  assert.equal(cabbage15.useSyringeWarning, true);
  assert.match(cabbage15.measurementTip, /syringe|dropper/i);

  const brinjal15 = computeVerifiedDose(coragen, 'Brinjal', 15, units);
  assert.equal(brinjal15.total, 4.5);
  assert.equal(brinjal15.useSyringeWarning, false);
  assert.equal(brinjal15.caps.quarterText, '½');
});

test('crop shelf recommendations exclude banned products', () => {
  const paddyList = recommendVerifiedProducts('Paddy', null, products);
  assert.ok(paddyList.length >= 6);
  assert.ok(!paddyList.some((p) => p.status === 'BANNED_DANGER'));
});
