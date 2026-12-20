/**
 * Spray Sathi — Offline 3-Language TTS Pre-Warmer (`scripts/warm-tts.js`).
 *
 * Pre-generates compact mono MP3 clips (< 1.2 MB total) + `data/offline-audio-manifest.json`
 * for `hi`, `hinglish`, and `en` ONLY using `lib/tts-normalizer.js` + Sarvam Bulbul v3
 * (`priya` female voice, `enable_preprocessing: true`) + compact mono MP3 transcoding.
 *
 * Run with: npm run warm:tts
 */

import '../lib/env.js';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { STRINGS, fmt } from '../js/i18n.js';
import { getToxicityMeta } from '../js/avatar.js';
import { computeVerifiedDose, formatNumber } from '../lib/matcher.js';
import { buildZone3Refusal } from '../lib/intent-router.js';
import { buildTtsCacheKey } from '../lib/tts-normalizer.js';
import { synthesize } from '../lib/providers.js';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO_DIR = path.join(root, 'assets', 'offline-tts');
const MANIFEST_PATH = path.join(root, 'data', 'offline-audio-manifest.json');
const MAX_TOTAL_BYTES = 1_200_000; // Strictly < 1.2 MB total offline audio budget
const TARGET_LANGS = ['bn', 'hi', 'hinglish', 'en'];

const PRIORITY_PRODUCT_CONFIGS = [
  { id: 'mancozeb_75_wp', crop: 'Potato', tank: 15 },
  { id: 'imidacloprid_17_8_sl', crop: 'Chilli', tank: 15 },
  { id: 'chlorantraniliprole_18_5_sc', crop: 'Cabbage', tank: 15 },
  { id: 'paraquat_dichloride_24_sl', crop: null, tank: 15 },
  { id: 'monocrotophos_36_sl', crop: null, tank: 15 },
  { id: 'thiamethoxam_25_wg', crop: 'Tomato', tank: 15 },
  { id: 'carbendazim_12_mancozeb_63_wp', crop: 'Potato', tank: 15 },
  { id: 'copper_oxychloride_50_wp', crop: 'Tomato', tank: 15 },
  { id: 'azoxystrobin_23_sc', crop: 'Potato', tank: 15 },
  { id: 'emamectin_benzoate_5_sg', crop: 'Brinjal', tank: 15 }
];

function simpleBrand(product, lang) {
  const raw = String(product?.localNames?.[lang] || product?.localNames?.en || product?.brand || '').trim();
  const short = raw.split(' (')[0].trim();
  if (lang === 'en') return product?.brand || short;
  return short || product?.brand || '';
}

function spokenCapsSimple(dose, lang, t) {
  const unitLbl = t.units?.[dose.unit] || dose.unit;
  if (dose.useSyringeWarning || Number(dose.total) < 2) {
    return lang === 'en'
      ? `${formatNumber(dose.total)} ${unitLbl} with a 5 ml syringe`
      : `5 ml सिरिंज से ${formatNumber(dose.total)} ${unitLbl}`;
  }
  const exactCaps = Number(dose.caps?.exact ?? dose.caps?.caps ?? dose.rawCaps ?? 1);
  const count = dose.caps?.quarterText || formatNumber(exactCaps);
  if (lang === 'en') return `${count} ${exactCaps <= 1.25 ? 'cap' : 'caps'}`;
  return `${count} ढक्कन`;
}

async function resolveFfmpeg() {
  const nmDir = path.join(root, 'video-studio', 'node_modules', '@remotion');
  try {
    const dirs = await readdir(nmDir);
    for (const d of dirs) {
      if (!d.startsWith('compositor-')) continue;
      const cand = path.join(nmDir, d, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
      if (existsSync(cand)) return cand;
    }
  } catch {
    /* ignore */
  }
  return 'ffmpeg';
}

async function toCompactMonoMp3(ffmpegBin, inputBuffer, outPath, bitrate = '12k') {
  const tmpIn = `${outPath}.raw.mp3`;
  const tmpOut = `${outPath}.mono.mp3`;
  await writeFile(tmpIn, inputBuffer);
  const libDir = path.dirname(ffmpegBin);
  const env = {
    ...process.env,
    DYLD_LIBRARY_PATH: libDir ? `${libDir}${process.env.DYLD_LIBRARY_PATH ? `:${process.env.DYLD_LIBRARY_PATH}` : ''}` : process.env.DYLD_LIBRARY_PATH,
    LD_LIBRARY_PATH: libDir ? `${libDir}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}` : process.env.LD_LIBRARY_PATH
  };
  try {
    await execFileAsync(ffmpegBin, [
      '-y',
      '-i', tmpIn,
      '-ac', '1',
      '-ar', '16000',
      '-c:a', 'libmp3lame',
      '-b:a', bitrate,
      '-map_metadata', '-1',
      tmpOut
    ], { timeout: 20_000, env });
    const compacted = await readFile(tmpOut);
    await writeFile(outPath, compacted);
    return compacted.length;
  } catch {
    await writeFile(outPath, inputBuffer);
    return inputBuffer.length;
  } finally {
    await rm(tmpIn, { force: true }).catch(() => {});
    await rm(tmpOut, { force: true }).catch(() => {});
  }
}

export async function buildWarmTargets() {
  const db = JSON.parse(await readFile(path.join(root, 'data', 'verified-pesticides.json'), 'utf8'));
  const products = db.products || [];
  const units = db.metadata?.units || { cap_ml: 10, cap_g: 10, scoop_g: 15, syringe_threshold_ml: 2 };
  const byId = (id) => products.find((p) => p.id === id);

  const targets = [];
  const pushTarget = (id, category, lang, text, gender = 'female') => {
    if (!text) return;
    const cacheMeta = buildTtsCacheKey({ lang, gender, speed: 0.96, text });
    targets.push({
      id: `${id}.${lang}`,
      category,
      lang,
      gender,
      speed: cacheMeta.speed,
      rawText: text,
      spokenText: cacheMeta.spokenText,
      normalizedTextHash: cacheMeta.normalizedTextHash,
      cacheKey: cacheMeta.key,
      filename: `${lang}-${id.replace(/[^a-z0-9_-]/gi, '_')}.mp3`
    });
  };

  for (const lang of TARGET_LANGS) {
    const t = STRINGS[lang];
    if (!t) continue;

    // 1. Core UI cues (Welcome, Language Selection, Confirm Yes/No, Retry, Offline Mode Guidance, Expired Bottle Stop, Repeat-Class Alert, Safe Refusal)
    for (const key of ['greeting', 'langSelectedSay', 'tap', 'noSpeech', 'askAgain', 'notUnderstood', 'offlineVoiceBanner']) {
      pushTarget(`ui_${key}`, 'core_ui', lang, t[key]);
    }
    pushTarget('ui_expired_stop', 'core_ui', lang, t.expiredStopTitle);
    pushTarget('ui_resistance_alert', 'core_ui', lang, t.resistanceAlertTitle);
    const refusal = buildZone3Refusal({ lang, reason: 'unlisted_or_offlabel' });
    pushTarget('ui_safe_refusal', 'core_ui', lang, refusal.text);

    // 2. All 4 Demo Scenarios (including dose speech for Dithane M-45 Potato 15L)
    const dithane = byId('mancozeb_75_wp');
    if (dithane) {
      const dose = computeVerifiedDose(dithane, 'Potato', 15, units);
      const unitLbl = t.units?.[dose.unit] || dose.unit;
      const demo1Speech = fmt(t.speakDose, {
        product: simpleBrand(dithane, lang),
        dose: formatNumber(dose.total),
        unit: unitLbl,
        tank: '15',
        caps: spokenCapsSimple(dose, lang, t),
        phi: dose.phiDays
      });
      pushTarget('demo_1_dithane_dose', 'demo', lang, demo1Speech);
    }
    pushTarget('demo_2_ambiguous', 'demo', lang, t.ambiguousSay);

    const paraquat = byId('paraquat_dichloride_24_sl');
    if (paraquat) {
      pushTarget('demo_3_banned', 'demo', lang, fmt(t.bannedSay, { product: simpleBrand(paraquat, lang) }));
    }
    pushTarget('demo_4_diary', 'demo', lang, t.diarySaved);

    // 2B. PS-04 Bengali climate-resilient paddy & cyclone cues
    if (lang === 'bn') {
      pushTarget(
        'ps04_paddy_leaf_spot',
        'demo',
        'bn',
        'ধানের পাতায় দাগের জন্য যাচাইকৃত ওষুধ ডাইথেন M-45 বা বিম দেখুন। ১৫ লিটার ট্যাংকে ডাইথেন ৩০ গ্রাম বা ৩ ঢাকনা। পরবর্তী ধাপ: আগামীকাল সকাল ৮টার আগে স্প্রে করুন; ১০ দিন পর পাতা আবার দেখুন।'
      );
      pushTarget(
        'ps04_day10_recall',
        'core_ui',
        'bn',
        '১০ দিন আগে ধানে স্প্রে করেছিলেন — পাতার দাগ কি কমেছে?'
      );
      pushTarget(
        'ps04_cyclone_warning',
        'core_ui',
        'bn',
        'ঘূর্ণিঝড়/ভারী বৃষ্টির সতর্কতা — এখন স্প্রে করবেন না। আজ বিকেলের মধ্যে জমির নিকাশি নালা পরিষ্কার করুন।'
      );
    }

    // 3. Top verified products: confirmation gate / ban speech / signature dose clips
    for (const item of PRIORITY_PRODUCT_CONFIGS) {
      const product = byId(item.id);
      if (!product) continue;
      const prodLbl = simpleBrand(product, lang);
      if (item.id === 'paraquat_dichloride_24_sl' || item.id === 'monocrotophos_36_sl') {
        pushTarget(`prod_${item.id}`, 'top_product', lang, fmt(t.bannedSay, { product: prodLbl }));
        continue;
      }
      const crop = item.crop || product.approved_crops?.[0]?.crop || 'Potato';
      const cropLbl = t.crops?.[crop] || crop;
      const toxMeta = getToxicityMeta(product.toxicity_color || product.toxicity_triangle);
      const toxText = toxMeta[lang] || toxMeta.en || '';
      const confirmText = `${t.heard} ${prodLbl}, ${toxText}, ${cropLbl}, ${item.tank} ${t.literWord}. ${t.confirmTail}`;
      pushTarget(`prod_${item.id}`, 'top_product', lang, confirmText);
    }
  }

  return targets;
}

export async function runWarmTts({ dryRun = false, forceRefresh = false } = {}) {
  await mkdir(AUDIO_DIR, { recursive: true });
  const ffmpegBin = await resolveFfmpeg();
  const targets = await buildWarmTargets();
  const targetFilenames = new Set(targets.map((item) => item.filename));

  // Remove old out-of-scope language/stale clips (e.g. bn-*) so total size stays < 1.2 MB
  try {
    const existingFiles = await readdir(AUDIO_DIR);
    for (const f of existingFiles) {
      if (!targetFilenames.has(f)) {
        await rm(path.join(AUDIO_DIR, f), { force: true }).catch(() => {});
      }
    }
  } catch { /* ignore */ }

  let existingManifest = null;
  try {
    existingManifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    existingManifest = null;
  }

  const prevHashByFile = new Map(
    (existingManifest?.entries || []).map((e) => [String(e.url || '').split('/').pop(), e.normalizedTextHash])
  );

  let created = 0;
  let reused = 0;
  let failed = 0;
  const entries = [];
  let totalBytes = 0;

  for (const item of targets) {
    const outPath = path.join(AUDIO_DIR, item.filename);
    const relUrl = `./assets/offline-tts/${item.filename}`;
    let fileBytes = 0;

    if (!forceRefresh && existsSync(outPath) && prevHashByFile.get(item.filename) === item.normalizedTextHash) {
      const info = await stat(outPath).catch(() => null);
      if (info?.isFile() && info.size > 300) {
        fileBytes = info.size;
        reused += 1;
      }
    }

    if (!fileBytes && !dryRun) {
      try {
        const res = await synthesize({
          text: item.spokenText,
          lang: item.lang,
          pace: Number(item.speed),
          gender: item.gender
        });
        fileBytes = await toCompactMonoMp3(ffmpegBin, res.buffer, outPath, '12k');
        created += 1;
      } catch (err) {
        failed += 1;
        console.warn(`skip/fail ${item.id}: ${err?.message || err?.code || 'error'}`);
      }
    }

    if (fileBytes > 0) {
      if (totalBytes + fileBytes > MAX_TOTAL_BYTES) {
        console.warn(`budget-cap reached (${totalBytes} bytes); omitting ${item.id}`);
        await rm(outPath, { force: true }).catch(() => {});
        continue;
      }
      totalBytes += fileBytes;
      entries.push({
        id: item.id,
        category: item.category,
        lang: item.lang,
        gender: item.gender,
        speed: item.speed,
        normalizedTextHash: item.normalizedTextHash,
        cacheKey: item.cacheKey,
        url: relUrl,
        bytes: fileBytes
      });
    }
  }

  const finalEntries = entries.length ? entries : (existingManifest?.entries || []).filter((e) =>
    existsSync(path.join(root, String(e.url || '').replace(/^\.\//, '')))
  );
  const finalBytes = finalEntries.reduce((sum, e) => sum + Number(e.bytes || 0), 0);

  const manifest = {
    version: 2,
    cacheName: 'spray-sathi-tts-v2',
    languages: TARGET_LANGS,
    totalClips: finalEntries.length,
    totalBytes: finalBytes,
    maxBytes: MAX_TOTAL_BYTES,
    generatedAt: new Date().toISOString(),
    entries: finalEntries
  };

  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(
    `Offline TTS manifest: ${manifest.totalClips} clips · ${Math.round(finalBytes / 1024)} KB / ${Math.round(MAX_TOTAL_BYTES / 1024)} KB budget · ${created} created · ${reused} reused · ${failed} skipped`
  );
  return { manifest, created, reused, failed };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  const forceRefresh = process.argv.includes('--refresh');
  runWarmTts({ dryRun, forceRefresh }).catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
