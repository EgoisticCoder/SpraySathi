/**
 * Spray Sathi — WhatsApp Bot & Judge Mentor Walkthrough Verification Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleWhatsAppQuery,
  handleWhatsAppQueryAsync,
  buildOcrQueryFromVision,
  sendTwilioWhatsAppReply,
  isTwilioConfigured,
  redactPhone,
  recordWhatsAppEvent,
  getRecentWhatsAppEvents,
  clearRecentWhatsAppEvents
} from '../lib/whatsapp-bot.js';
import { ZONES } from '../lib/intent-router.js';
import { MENTOR_AUDIT_STEPS, renderJudgeShowcase, shouldEnableSplitView } from '../js/judge-showcase.js';

test('WhatsApp Bot 1: Verified approved dose ("aalu dithane 15L") returns physical cap math + 30 g + PHI', () => {
  const res = handleWhatsAppQuery({ text: 'aalu dithane 15L' });
  assert.equal(res.zone, ZONES.ZONE_1_DETERMINISTIC);
  assert.match(res.replyText, /Dithane M-45 \/ Indofil M-45/);
  assert.match(res.replyText, /Potato/);
  assert.match(res.replyText, /bottle-cap/i);
  assert.match(res.replyText, /30 g total/);
  assert.match(res.replyText, /Safe Harvest Wait.*days/i);
  assert.ok(res.replyText.length <= 900);
  assert.doesNotMatch(res.replyText, /\b(?:Zone\s*[123]|Sarvam|IRAC|FRAC)\b/i);
});

test('WhatsApp Bot 2: Banned chemical ("paraquat") triggers deterministic BAN_BLOCK + Crimson STOP + S.O. 5234(E) + 1800-180-1551 + 108', () => {
  const res = handleWhatsAppQuery({ text: 'paraquat' });
  assert.equal(res.zone, ZONES.ZONE_1_DETERMINISTIC);
  assert.equal(res.intent, 'BAN_BLOCK');
  assert.match(res.replyText, /STOP — DO NOT SPRAY/);
  assert.match(res.replyText, /S\.O\. 5234\(E\)/);
  assert.match(res.replyText, /1800-180-1551/);
  assert.match(res.replyText, /108/);
  assert.match(res.replyText, /NO ANTIDOTE/i);
});

test('WhatsApp Bot 3: Tank mix ("mix dithane confidor") returns deterministic compatibility + WALES order', () => {
  const res = handleWhatsAppQuery({ text: 'mix dithane confidor' });
  assert.equal(res.zone, ZONES.ZONE_1_DETERMINISTIC);
  assert.match(res.replyText, /Tank-Mix Safety Verdict/);
  assert.match(res.replyText, /WALES Mixing Order/);
  assert.doesNotMatch(res.replyText, /\b(?:IRAC|FRAC|Zone\s*[123]|Sarvam)\b/i);
});

test('WhatsApp Bot 4: Unlisted crop/brand & PCO-restricted chemicals refuse cleanly without guessing numeric dose', () => {
  const unlisted = handleWhatsAppQuery({ text: 'apple unknowndawa' });
  assert.equal(unlisted.zone, ZONES.ZONE_3_HARD_REFUSAL);
  assert.match(unlisted.replyText, /Refusing to Guess/i);
  assert.match(unlisted.replyText, /1800-180-1551/);
  assert.doesNotMatch(unlisted.replyText, /\d+(?:\.\d+)?\s*(?:ml|g|gram|liter)/i);

  const pcoBlocked = handleWhatsAppQuery({ text: 'mango roundup' });
  assert.match(pcoBlocked.replyText, /STOP|Refusing to Guess/i);
  assert.match(pcoBlocked.replyText, /1800-180-1551/);
  assert.doesNotMatch(pcoBlocked.replyText, /\d+(?:\.\d+)?\s*(?:ml|g|gram|liter)/i);
});

test('WhatsApp Bot 5: Greeting ("hi") returns bilingual guide with example queries', () => {
  const res = handleWhatsAppQuery({ text: 'hi' });
  assert.equal(res.intent, 'GREETING');
  assert.match(res.replyText, /Namaste/i);
  assert.match(res.replyText, /Aloo Dithane 15L/);
  assert.match(res.replyText, /Paraquat/);
  assert.match(res.replyText, /Mix Dithane Confidor/);
});

test('WhatsApp Bot 6: Twilio fail-safe behavior when unconfigured, trial-blocked (HTTP 400), or network offline', async () => {
  assert.equal(isTwilioConfigured({}), false);

  // Unconfigured Twilio env skips cleanly without throwing
  const skipped = await sendTwilioWhatsAppReply({
    to: 'whatsapp:+15550001234',
    body: 'Test dose',
    env: {}
  });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.delivery, 'skipped_unconfigured');

  // 2026 Trial HTTP 400 body block falls back to pre-approved ContentSid template cleanly
  let callIndex = 0;
  const bodies = [];
  const trialFallback = await sendTwilioWhatsAppReply({
    to: 'whatsapp:+15550001234',
    body: 'Freeform reply',
    env: {
      TWILIO_ACCOUNT_SID: 'AC00000000000000000000000000000000',
      TWILIO_AUTH_TOKEN: 'test-token',
      TWILIO_WHATSAPP_FROM: 'whatsapp:+15550009999',
      TWILIO_CONTENT_SID: 'HX00000000000000000000000000000000'
    },
    fetchImpl: async (_url, init) => {
      callIndex += 1;
      bodies.push(String(init.body || ''));
      if (callIndex === 1) {
        return new Response(JSON.stringify({ code: 63016 }), { status: 400 });
      }
      return new Response(JSON.stringify({ sid: 'SM123' }), { status: 201 });
    }
  });
  assert.equal(trialFallback.ok, true);
  assert.equal(trialFallback.delivery, 'template_fallback');
  assert.match(bodies[1], /ContentSid=HX00000000000000000000000000000000/);

  // Network error never rejects/throws
  const offlineRes = await sendTwilioWhatsAppReply({
    to: 'whatsapp:+15550001234',
    body: 'Hello',
    env: {
      TWILIO_ACCOUNT_SID: 'AC00000000000000000000000000000000',
      TWILIO_AUTH_TOKEN: 'test-token',
      TWILIO_WHATSAPP_FROM: 'whatsapp:+15550009999'
    },
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    }
  });
  assert.equal(offlineRes.ok, false);
  assert.equal(offlineRes.delivery, 'provider_network_error');

  // Redaction + bounded recent log (max 5)
  assert.equal(redactPhone('whatsapp:+919999997010'), '****7010');
  clearRecentWhatsAppEvents();
  for (let i = 1; i <= 7; i += 1) {
    recordWhatsAppEvent({ fromMasked: `****000${i}`, query: `query ${i}`, zone: 'ZONE_1_DETERMINISTIC', delivery: 'sent' });
  }
  const events = getRecentWhatsAppEvents();
  assert.equal(events.length, 5);
  assert.equal(events[0].fromMasked, '****0007');
  clearRecentWhatsAppEvents();

  // OCR Vision helper extracts verified chemical query cleanly
  assert.equal(
    buildOcrQueryFromVision({ chemicalComposition: 'Mancozeb 75% WP', brandName: 'Dithane' }),
    'Dithane M-45'
  );
});

test('Judge /judge 4-Step Mentor Audit Walkthrough renders strictly on /judge desktop and stays off / & mobile', () => {
  assert.equal(MENTOR_AUDIT_STEPS.length, 4);

  const prevWin = globalThis.window;
  try {
    // Root `/` on both mobile and wide desktop must NEVER mount the /judge walkthrough
    globalThis.window = { innerWidth: 360, location: { pathname: '/', search: '' } };
    assert.equal(shouldEnableSplitView(false), false);
    globalThis.window = { innerWidth: 1280, location: { pathname: '/', search: '' } };
    assert.equal(shouldEnableSplitView(false), false);
    // Mobile `/judge` stays pure mobile farmer view
    globalThis.window = { innerWidth: 768, location: { pathname: '/judge', search: '' } };
    assert.equal(shouldEnableSplitView(false), false);
    // Desktop `/judge` mounts walkthrough + split-view
    globalThis.window = { innerWidth: 1280, location: { pathname: '/judge', search: '' } };
    assert.equal(shouldEnableSplitView(false), true);
  } finally {
    globalThis.window = prevWin;
  }

  const step3Html = renderJudgeShowcase({
    online: true,
    safetyStats: { verified_records: 35, tank_mix_rules: 42, safety_tests_passing: 87, safety_tests_total: 87 },
    mentorStep: 3,
    mentorGuideHidden: false,
    xrayPulse: true,
    whatsappEvents: [{ fromMasked: '****7010', query: 'aalu dithane 15L', zone: 'ZONE_1_DETERMINISTIC' }]
  });
  assert.match(step3Html, /Mentor 2-Min Audit Guide/);
  assert.match(step3Html, /3\. Resistance Rotation, WALES Mix &amp; Speech Normalizer/);
  assert.match(step3Html, /data-act="mentorRunStep"[^>]*data-demo="resistance"/);
  assert.match(step3Html, /data-demo="resistance"[^>]*is-walkthrough-target|is-walkthrough-target[^>]*data-demo="resistance"/);
  assert.match(step3Html, /class="judge-xray-console is-xray-pulse"/);
  assert.match(step3Html, /Live Twilio WhatsApp Inbound Log/);
  assert.match(step3Html, /\*\*\*\*7010/);

  const step4Html = renderJudgeShowcase({ mentorStep: 4, mentorGuideHidden: false });
  assert.match(step4Html, /4\. Red-Team Refusal &amp; API Failure Fallback/);
  assert.match(step4Html, /4\.5s timeout → CacheStorage MP3s → Quick Chips \/ Crops \/ Offline jsQR/);

  const hiddenHtml = renderJudgeShowcase({ mentorGuideHidden: true });
  assert.match(hiddenHtml, /Show Mentor Walkthrough ▾/);
  assert.doesNotMatch(hiddenHtml, /class="mentor-guide-card"/);
});

test('WhatsApp Bot 7: Full app parity (brand-first format, stateful tank resize, resistance rotation, SS1 expired QR, live weather)', async () => {
  const phoneKey = 'whatsapp:+919999900001';

  const first = handleWhatsAppQuery({ text: 'aalu dithane 15L', phoneKey });
  assert.ok(first.replyText.indexOf('Dithane M-45 / Indofil M-45') < first.replyText.indexOf('Mancozeb 75% WP'));

  // Follow-up tank resize recalculates deterministically from 15L -> 20L
  const resized = handleWhatsAppQuery({ text: '20L', phoneKey });
  assert.match(resized.replyText, /40 g total/);

  // Repeating same neonicotinoid group triggers resistance rotation warning + bee warning
  handleWhatsAppQuery({ text: 'tomato confidor 15L', phoneKey });
  const rotated = handleWhatsAppQuery({ text: 'tomato actara 15L', phoneKey });
  assert.match(rotated.replyText, /Rotation Tip/i);
  assert.match(rotated.replyText, /Bee Alert/i);

  // SS1 expired QR hard block
  const expiredQr = handleWhatsAppQuery({ text: 'SS1|id=imidacloprid_17_8_sl|exp=2024-01' });
  assert.equal(expiredQr.intent, 'QR_BLOCK');
  assert.match(expiredQr.replyText, /EXPIRED BOTTLE/i);

  // Live weather Open-Meteo check with mock high-rain response -> DO NOT SPRAY
  const rainy = await handleWhatsAppQueryAsync({
    text: 'weather Patna',
    phoneKey,
    fetchImpl: async () => new Response(JSON.stringify({
      hourly: {
        time: [new Date(Date.now() + 3600_000).toISOString()],
        precipitation_probability: [75],
        precipitation: [4.2],
        wind_speed_10m: [8],
        temperature_2m: [26]
      }
    }), { status: 200 })
  });
  assert.match(rainy.replyText, /DO NOT SPRAY/);
  assert.match(rainy.replyText, /Patna/);
});
