/**
 * Warm the most common spoken phrases once so the first tap in the field is
 * instant, even on a slow connection. Run with: npm run warm:tts
 *
 * The cache is content-addressed by text/language/voice/pace. Re-running is
 * cheap: every phrase is served from disk, with no duplicate provider calls.
 */
import '../lib/env.js';
import { LANGS, STRINGS } from '../js/i18n.js';
import { synthesize, ttsCacheStats } from '../lib/providers.js';

const PHRASES = ['greeting', 'tap', 'noSpeech'];
let generated = 0;
let reused = 0;
let failed = 0;

for (const lang of LANGS) {
  for (const key of PHRASES) {
    const text = STRINGS[lang.code]?.[key];
    if (!text) continue;
    try {
      const result = await synthesize({ text, lang: lang.code, pace: 0.9 });
      if (result.cached) reused += 1;
      else generated += 1;
      console.log(`${result.cached ? 'cached ' : 'created'}  ${lang.code.padEnd(9)} ${key.padEnd(10)} ${Math.round(result.buffer.length / 1024)} KB`);
    } catch (error) {
      failed += 1;
      console.error(`failed   ${lang.code.padEnd(9)} ${key.padEnd(10)} ${error.code || error.message}`);
    }
  }
}

const stats = await ttsCacheStats();
console.log(`\nVoice cache: ${stats.entries} clips on disk · ${generated} new · ${reused} reused · ${failed} failed`);
process.exitCode = failed ? 1 : 0;
