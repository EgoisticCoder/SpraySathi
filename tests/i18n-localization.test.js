import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANGS, STRINGS } from '../js/i18n.js';
import { ONBOARDING_LANGS, CROP_CARDS, renderOnboardingModal } from '../js/welcome.js';
import { checkTankMix, computeWalesOrder } from '../lib/tank-mix.js';
import { evaluateSprayWindow } from '../lib/weather-advisory.js';
import { answerGeneralAgronomy } from '../lib/intent-router.js';
import { renderShelfView, filterAndSortShelfProducts } from '../js/shelf.js';
import { renderDiaryView, renderResistanceAlert } from '../js/diary.js';
import { renderHospitalSosView } from '../js/sos.js';

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const products = db.products;
const byId = (id) => products.find((p) => p.id === id);

test('all 3 languages (hi, hinglish, en) define complete FIELD_UI, bottom nav, onboarding, catalogue, and crop translations', () => {
  assert.equal(LANGS.length, 3);
  assert.equal(ONBOARDING_LANGS.length, 3);
  assert.deepEqual(LANGS.map((l) => l.code), ['hi', 'hinglish', 'en']);

  const requiredKeys = [
    'navHome', 'navCrops', 'navDiary', 'navWeather', 'navSos',
    'onboardTitle', 'onboardStep1', 'onboardStep2', 'onboardStep3',
    'onboardNext', 'onboardDone', 'onboardSkip',
    'mascotTitle', 'mascotFemale', 'mascotMale',
    'tankSmallDesc', 'tankStdDesc', 'tankBatteryDesc', 'tankLargeDesc', 'literShort',
    'speakBtn', 'scanBtn', 'mixBtn', 'onlinePill', 'offlinePill',
    'weatherTitle', 'weatherRefreshBtn', 'weatherSimLabel',
    'safeShareWhatsapp', 'safeShowDoctor', 'bannedShowDoctorCard', 'bannedMuteSiren',
    'sosTitle', 'sosCall108', 'sosSpeakBtn', 'settingsTitle', 'secureContextHint',
    'scannedHeading', 'scannedSpeechPrefix',
    'refusalBadge', 'refusalTitle', 'refusalHint',
    'langSelectedSay', 'shelfSearchPlaceholder', 'shelfSortRecommended',
    'shelfSortSafest', 'shelfSortFastestHarvest', 'shelfSortAlpha'
  ];

  for (const { code } of LANGS) {
    const pack = STRINGS[code];
    assert.ok(pack, `Missing language pack for ${code}`);
    for (const key of requiredKeys) {
      assert.ok(typeof pack[key] === 'string' && pack[key].trim().length > 0, `Missing key "${key}" in language "${code}"`);
    }
    for (const crop of CROP_CARDS) {
      assert.ok(pack.crops?.[crop.id], `Missing crop translation "${crop.id}" in language "${code}"`);
    }
  }
});

test('onboarding modal translates Steps 1, 2, 3 and buttons into selected language without English leaks', () => {
  for (const lang of ['hi', 'hinglish']) {
    const strings = STRINGS[lang];
    const cropLabelFn = (c) => strings.crops?.[c] || c;
    const draft = { language: lang, farmerGender: 'female', primaryCrops: ['Potato'], defaultTankLiters: 15 };

    const decodeAmp = (html) => html.replace(/&amp;/g, '&');
    const s1 = decodeAmp(renderOnboardingModal({ step: 1, draft, strings, cropLabelFn, micSupported: true }));
    assert.ok(s1.includes(strings.onboardStep1));
    assert.ok(s1.includes(strings.mascotTitle));
    assert.ok(s1.includes(strings.mascotFemale));
    assert.ok(!s1.includes('Farmer Companion Mascot'));

    const s2 = decodeAmp(renderOnboardingModal({ step: 2, draft, strings, cropLabelFn, micSupported: true }));
    assert.ok(s2.includes(strings.onboardStep2));
    assert.ok(s2.includes(strings.crops.Potato));
    assert.ok(s2.includes(strings.onboardNext));

    const s3 = decodeAmp(renderOnboardingModal({ step: 3, draft, strings, cropLabelFn, micSupported: true }));
    assert.ok(s3.includes(strings.onboardStep3));
    assert.ok(s3.includes(strings.tankStdDesc));
    assert.ok(s3.includes(strings.onboardDone));
    assert.ok(!s3.includes('Standard Knapsack'));
    assert.ok(!s3.includes('Battery / Power'));
  }
});

test('weather advisory, tank mix, resistance alert, and agronomy Q&A translate into all non-English languages', () => {
  const dithane = byId('mancozeb_75_wp');
  const coragen = byId('chlorantraniliprole_18_5_sc');
  const actara = byId('thiamethoxam_25_wg');

  for (const lang of ['hi', 'hinglish']) {
    const t = STRINGS[lang];
    const w = evaluateSprayWindow({ rainProbPercent: 5, windSpeedKmh: 5, beeToxic: false, localHour: 8, lang });
    assert.notEqual(w.headline, 'SPRAY NOW — Good 4-Hour Window');
    assert.notEqual(w.detail, 'Rain probability 5% · Wind 5 km/h.');

    const mix = checkTankMix(dithane, coragen, { crop: 'Tomato', lang });
    assert.equal(mix.compatible, true);
    assert.ok(!mix.wales.steps[0].label.includes('Half-fill tank'));

    const agro = answerGeneralAgronomy('What is the best time to spray?', lang, products);
    assert.equal(agro.allowed, true);
    assert.ok(!agro.text.startsWith('Best time to spray:'));

    const shelfHtml = renderShelfView({ products, activeCrop: 'Potato', strings: t, cropLabel: (c) => t.crops[c] || c, productLabel: (p) => p.localNames?.[lang] || p.brand });
    assert.ok(!shelfHtml.includes('Verified Labels ('));
    assert.ok(shelfHtml.includes(t.agroChipTime));
    assert.ok(shelfHtml.includes(t.shelfSearchPlaceholder));

    // Visual catalogue sort & search work reliably without ever exposing banned items
    const searched = filterAndSortShelfProducts({ products, activeCrop: 'Potato', searchQuery: 'indofil', sortBy: 'safest', scopeAll: false });
    assert.equal(searched[0]?.id, 'mancozeb_75_wp');
    assert.ok(searched.every((p) => !p.is_banned));

    const sosHtml = renderHospitalSosView({ diary: [], products, selectedSosId: actara.id, lang, strings: t });
    assert.ok(sosHtml.includes(t.sosTitle));
    assert.ok(sosHtml.includes('ENGLISH CLINICAL VIEW (FOR ER DOCTOR)'));

    const diaryHtml = renderDiaryView({
      diary: [],
      strings: t,
      cropLabel: (c) => t.crops[c] || c,
      dateLabel: (d) => d,
      totalLabel: (e) => `${e.total}`
    });
    assert.ok(diaryHtml.includes(t.diaryTitle));

    const resHtml = renderResistanceAlert(
      { risk: true, sharedGroups: ['IRAC 4A'], alternatives: [coragen], warning: { [lang]: `${lang}-warn`, en: 'en-warn' } },
      lang,
      (c) => t.crops[c] || c,
      t
    );
    assert.ok(!resHtml.includes('Verified alternative-group options'));
  }
});
