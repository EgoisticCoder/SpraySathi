import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANGS, STRINGS } from '../js/i18n.js';
import { ONBOARDING_LANGS, CROP_CARDS, renderOnboardingModal } from '../js/welcome.js';
import { checkTankMix, computeWalesOrder } from '../lib/tank-mix.js';
import { evaluateSprayWindow } from '../lib/weather-advisory.js';
import { computeSprayVerdict } from '../lib/weather-service.js';
import { buildTimedNextStep } from '../lib/next-step.js';
import { toAdvisoryFromServerWeather } from '../js/weather.js';
import { answerGeneralAgronomy } from '../lib/intent-router.js';
import { renderShelfView, filterAndSortShelfProducts } from '../js/shelf.js';
import { renderDiaryView, renderResistanceAlert } from '../js/diary.js';
import { renderHospitalSosView } from '../js/sos.js';

const db = JSON.parse(await readFile(new URL('../data/verified-pesticides.json', import.meta.url), 'utf8'));
const products = db.products;
const byId = (id) => products.find((p) => p.id === id);

test('all 3 primary languages (bn, hi, en) define complete FIELD_UI, bottom nav, onboarding, catalogue, and crop translations', () => {
  assert.equal(LANGS.length, 3);
  assert.equal(ONBOARDING_LANGS.length, 3);
  assert.deepEqual(LANGS.map((l) => l.code), ['bn', 'hi', 'en']);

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

test('strict single-language purity: bn, hi, and en have zero cross-script leaks across UI packs, views, weather, and next steps', () => {
  const hasBn = (s) => /[\u0980-\u09FF]/.test(String(s || ''));
  // Exclude shared Indic danda punctuation (`।` U+0964, `॥` U+0965) used by both Bengali and Hindi.
  const hasHi = (s) => /[\u0900-\u0963\u0966-\u097F]/.test(String(s || ''));

  const checkText = (lang, label, text) => {
    if (lang === 'en') {
      assert.equal(hasBn(text), false, `Bengali leak in EN ${label}: ${text}`);
      assert.equal(hasHi(text), false, `Devanagari leak in EN ${label}: ${text}`);
    } else if (lang === 'hi') {
      assert.equal(hasBn(text), false, `Bengali leak in HI ${label}: ${text}`);
    } else if (lang === 'bn') {
      assert.equal(hasHi(text), false, `Devanagari leak in BN ${label}: ${text}`);
    }
  };

  const sampleEntry = {
    id: 'd-1',
    createdAt: '2026-12-19T06:00:00Z',
    crop: 'Paddy',
    product: 'Dithane M-45',
    chemical: 'Mancozeb 75% WP',
    total: 30,
    unit: 'g',
    safeDateISO: '2026-12-27T06:00:00Z',
    status: 'safe',
    memorySynced: true
  };

  for (const lang of ['bn', 'hi', 'en']) {
    const t = STRINGS[lang];
    for (const [k, v] of Object.entries(t)) {
      if (typeof v === 'string') checkText(lang, `STRINGS.${lang}.${k}`, v);
    }

    const diaryHtml = renderDiaryView({
      diary: [sampleEntry],
      strings: t,
      cropLabel: (c) => t.crops?.[c] || c,
      dateLabel: (d) => String(d).slice(0, 10),
      totalLabel: () => '30 g'
    });
    checkText(lang, 'renderDiaryView', diaryHtml);

    const shelfHtml = renderShelfView({
      products,
      activeCrop: 'Paddy',
      strings: t,
      cropLabel: (c) => t.crops?.[c] || c,
      productLabel: (p) => p.brand,
      brandHeadline: (p) => p.brand
    });
    checkText(lang, 'renderShelfView', shelfHtml);

    const storm = evaluateSprayWindow({ rainProbPercent: 85, rainMm: 25, windSpeedKmh: 24, windGustsKmh: 45, lang });
    checkText(lang, 'evaluateSprayWindow.headline', storm.headline);
    checkText(lang, 'evaluateSprayWindow.detail', storm.detail);
    checkText(lang, 'evaluateSprayWindow.spokenAdvisory', storm.spokenAdvisory);
    checkText(lang, 'evaluateSprayWindow.nextStep', `${storm.nextStep.action} ${storm.nextStep.when}`);

    const srv = toAdvisoryFromServerWeather({
      ok: true,
      verdict: 'CYCLONE WARNING',
      verdictLevel: 'red',
      cycloneRisk: true,
      reason: 'Storm risk',
      reasonBn: 'ঘূর্ণিঝড় সতর্কতা',
      current: { tempC: 27, humidity: 88, windKmh: 26, windGustsKmh: 44, rainProbNext4h: 85, rainMm: 24 }
    }, '', lang);
    checkText(lang, 'toAdvisoryFromServerWeather.headline', srv.headline);
    checkText(lang, 'toAdvisoryFromServerWeather.detail', srv.detail);
    checkText(lang, 'toAdvisoryFromServerWeather.spokenAdvisory', srv.spokenAdvisory);

    for (const kind of ['safe', 'cyclone', 'banned', 'refusal', 'day10_recall', 'day10_improved', 'day10_not_improved', 'day10_corrected']) {
      const step = buildTimedNextStep({ kind, lang, crop: t.crops?.Paddy || 'Paddy' });
      checkText(lang, `nextStep.${kind}`, `${step.nextStepLabel} ${step.whenLabel} ${step.action} ${step.when}`);
    }

    const calmVerdict = computeSprayVerdict({ tempC: 25, windKmh: 5, humidity: 60, rainProbNext4h: 10, localHour: 7, lang });
    checkText(lang, 'computeSprayVerdict.calm.nextStep', `${calmVerdict.nextStep.nextStepLabel} ${calmVerdict.nextStep.whenLabel} ${calmVerdict.nextStep.action} ${calmVerdict.nextStep.when}`);
    const stormVerdict = computeSprayVerdict({ tempC: 27, windKmh: 28, windGustsKmh: 45, rainMm: 22, humidity: 90, rainProbNext4h: 85, localHour: 11, lang });
    checkText(lang, 'computeSprayVerdict.storm.nextStep', `${stormVerdict.nextStep.nextStepLabel} ${stormVerdict.nextStep.whenLabel} ${stormVerdict.nextStep.action} ${stormVerdict.nextStep.when}`);
    if (lang === 'en') {
      checkText('en', 'computeSprayVerdict.storm.reason', stormVerdict.reason);
    }
  }
});
