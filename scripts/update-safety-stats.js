/**
 * Generates `data/safety-stats.json` directly from verified runtime data and
 * live `node --test` execution results so Desktop Judge Split-View displays
 * 100% honest, live-verified safety counts.
 *
 * Run with: npm run stats
 */
import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TANK_MIX_RULES } from '../lib/tank-mix.js';
import { isProductBannedGlobally, isProductPcoRestricted } from '../lib/matcher.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = JSON.parse(await readFile(path.join(root, 'data/verified-pesticides.json'), 'utf8'));
const products = Array.isArray(db.products) ? db.products : [];

const bannedGuards = products.filter((p) => isProductBannedGlobally(p) || isProductPcoRestricted(p) || p.status === 'BANNED_ON_MAJOR_VEGETABLES').length;
const cropConditionalProducts = products.filter((p) => Array.isArray(p.banned_crops) && p.banned_crops.length > 0).length;

const testFiles = (await readdir(path.join(root, 'tests')))
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => path.join('tests', name));

const testOutput = execFileSync(process.execPath, ['--test', ...testFiles], {
  cwd: root,
  encoding: 'utf8'
});

const matchTests = /\bi?\s*tests\s+(\d+)/i.exec(testOutput);
const matchPass = /\bi?\s*pass\s+(\d+)/i.exec(testOutput);
const matchFail = /\bi?\s*fail\s+(\d+)/i.exec(testOutput);
const matchSkipped = /\bi?\s*skipped\s+(\d+)/i.exec(testOutput);

const totalTests = Number(matchTests?.[1] || 0);
const passTests = Number(matchPass?.[1] || 0);
const failTests = Number(matchFail?.[1] || 0);
const skippedTests = Number(matchSkipped?.[1] || 0);
const executedTests = passTests + failTests;

if (!totalTests || failTests !== 0 || passTests + skippedTests !== totalTests) {
  throw new Error(`Safety test verification failed (total=${totalTests}, pass=${passTests}, fail=${failTests}, skipped=${skippedTests})`);
}

const payload = {
  verified_records: products.length,
  total_crop_combinations: db.metadata?.total_crop_combinations || 0,
  banned_guards: bannedGuards,
  crop_conditional_products: cropConditionalProducts,
  tank_mix_rules: TANK_MIX_RULES.size,
  safety_tests_passing: passTests,
  safety_tests_total: executedTests,
  safety_tests_skipped: skippedTests,
  zero_llm_dosage_math: true,
  last_verified_iso: new Date().toISOString()
};

const outPath = path.join(root, 'data/safety-stats.json');
await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(`Updated ${outPath}:`, payload);
