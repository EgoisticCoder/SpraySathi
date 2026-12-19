/**
 * Spray Sathi production server.
 * - Same-origin API proxies keep Sarvam/Groq keys off the device.
 * - Persistent content-addressed TTS cache + browser cache.
 * - Compression, ETags, conservative security headers, rate limits.
 */
import './lib/env.js';
import http from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import {
  INDIAN_AGRI_NEWS_DOMAINS,
  ProviderError,
  detectCameraScene,
  filterIndianAgriNews,
  identifyPacket,
  providerStatus,
  synthesize,
  transcribe,
  triageCropLeaf,
  ttsCacheStats
} from './lib/providers.js';
import {
  buildOcrQueryFromVision,
  downloadTwilioMedia,
  escapeXml,
  getRecentWhatsAppEvents,
  getVerifiedProducts,
  handleWhatsAppQueryAsync,
  isTwilioConfigured,
  recordWhatsAppEvent,
  redactPhone,
  sendTwilioWhatsAppReply
} from './lib/whatsapp-bot.js';
import {
  correctFarmMemory,
  getFarmerBriefing,
  isGeniffyConfigured,
  saveSprayMemory
} from './lib/geniffy-memory.js';
import { fetchOpenMeteoWeather } from './lib/weather-service.js';

const gzipAsync = promisify(gzip);
const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '0.0.0.0';
const trustProxy = process.env.TRUST_PROXY === '1';
const version = '2.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.webmanifest', '.svg', '.txt']);
const PRIVATE_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/README.md',
  '/AGENTS.md',
  '/.gitignore'
]);
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com",
  "font-src 'self' https://fonts.gstatic.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

const rateBuckets = new Map();
let agricultureNewsCache = null;

function clientIp(req) {
  if (!trustProxy) return req.socket.remoteAddress || 'local';
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'local';
}

function limited(req, res, scope, max, windowMs) {
  const now = Date.now();
  const key = `${scope}:${clientIp(req)}`;
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.reset <= now) {
    bucket = { count: 0, reset: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  res.setHeader('X-RateLimit-Limit', String(max));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
  if (bucket.count <= max) return false;
  res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.reset - now) / 1000))));
  sendJson(res, 429, { error: 'rate_limited', message: 'Please wait a moment and try again.' });
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (bucket.reset <= now) rateBuckets.delete(key);
  }
}, 60_000).unref();

function baseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CSP);
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function sendJson(res, status, payload) {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
  }

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const error = new Error('Body too large');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req, limit) {
  const raw = await readBody(req, limit);
  if (!raw.length) {
    const error = new Error('Empty body');
    error.status = 400;
    throw error;
  }
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    const error = new Error('Invalid JSON');
    error.status = 400;
    throw error;
  }
}

async function readFlexiblePayload(req, limit) {
  const raw = await readBody(req, limit);
  if (!raw.length) return {};
  const text = raw.toString('utf8');
  const ctype = String(req.headers['content-type'] || '').toLowerCase();
  if (ctype.includes('application/json') || text.trim().startsWith('{')) {
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(text).entries());
}

function providerFailure(res, error) {
  const known = error instanceof ProviderError;
  const upstream = known ? error.status : 500;
  const status = upstream === 429 || upstream === 503 ? 503 : upstream >= 500 || upstream === 401 || upstream === 403 ? 502 : upstream;
  const label = known ? `${error.provider}/${error.code}` : 'server/unknown';
  const diagnostic = known && error.message ? String(error.message).slice(0, 220) : `[TTS ERROR: ${status}]`;
  console.error(`[api] ${label} -> ${status} ${diagnostic}`);
  if (!res.headersSent) res.setHeader('X-TTS-Diagnostic', diagnostic.replace(/[\r\n]+/g, ' '));
  sendJson(res, status, {
    error: status === 503 ? 'voice_busy' : 'provider_unavailable',
    diagnostic,
    message: status === 503 ? 'Voice service is busy. Please try again.' : 'The service is temporarily unavailable.',
    retryable: true
  });
}

const PUBLIC_LIB_FILES = new Set([
  '/lib/matcher.js',
  '/lib/intent-router.js',
  '/lib/safety-guard.js',
  '/lib/tank-mix.js',
  '/lib/resistance.js',
  '/lib/weather-advisory.js',
  '/lib/weather-service.js',
  '/lib/tts-normalizer.js'
]);
const PUBLIC_DATA_FILES = new Set([
  '/data/verified-pesticides.json',
  '/data/pesticides.json',
  '/data/product-identification.json',
  '/data/product-identification.csv',
  '/data/safety-stats.json',
  '/data/offline-audio-manifest.json'
]);

function publicFilePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.startsWith('/.') || PRIVATE_FILES.has(decoded)) return null;
  if (/^\/(?:tests|scripts|node_modules)\//.test(decoded)) return null;
  if (decoded.startsWith('/lib/') && !PUBLIC_LIB_FILES.has(decoded)) return null;
  if (decoded.startsWith('/data/') && !PUBLIC_DATA_FILES.has(decoded)) return null;
  if (decoded === '/') decoded = '/index.html';
  if (decoded === '/judge') decoded = '/index.html';
  if (decoded === '/about') decoded = '/about.html';
  if (decoded === '/whatsapp') decoded = '/whatsapp.html';
  if (decoded === '/demo-labels') decoded = '/demo-labels.html';
  const file = path.resolve(root, `.${decoded}`);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) return null;
  return file;
}

async function serveStatic(req, res, url) {
  const filePath = publicFilePath(url.pathname);
  if (!filePath) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControlFor(ext) });
    res.end();
    return;
  }

  let data = await readFile(filePath);
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': data.length,
    ETag: etag,
    'Cache-Control': cacheControlFor(ext),
    Vary: 'Accept-Encoding'
  };

  if (COMPRESSIBLE.has(ext) && data.length > 900 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    data = await gzipAsync(data);
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = data.length;
  }

  baseHeaders(res);
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : data);
}

function cacheControlFor(ext) {
  if (ext === '.html') return 'no-cache';
  if (ext === '.js' || ext === '.css') return 'public, max-age=60, stale-while-revalidate=300';
  if (ext === '.json') return 'public, max-age=300, stale-while-revalidate=86400';
  if (ext === '.png' || ext === '.webp' || ext === '.svg' || ext === '.ico') return 'public, max-age=604800';
  return 'public, max-age=300';
}

async function handleApi(req, res, url) {
  baseHeaders(res);

  if (url.pathname === '/api/health' && req.method === 'GET') {
    const providers = providerStatus();
    const cache = await ttsCacheStats();
    sendJson(res, 200, {
      ok: true,
      version,
      uptime: Math.round(process.uptime()),
      providers: { tts: providers.tts, stt: providers.stt, vision: providers.vision, memory: isGeniffyConfigured() },
      models: providers.models,
      cache
    });
    return true;
  }

  if (url.pathname === '/api/weather' && req.method === 'GET') {
    if (limited(req, res, 'weather', 60, 60_000)) return true;
    const lat = url.searchParams.get('lat');
    const lon = url.searchParams.get('lon');
    const label = url.searchParams.get('label') || '';
    try {
      const payload = await fetchOpenMeteoWeather({ lat, lon, locationLabel: label, timeoutMs: 5000 });
      sendJson(res, 200, payload);
    } catch (err) {
      console.warn(`[weather] Open-Meteo failed: ${err?.message || 'error'}`);
      sendJson(res, 502, { ok: false, error: 'weather_unavailable', message: 'Could not reach live weather right now.' });
    }
    return true;
  }

  if (url.pathname === '/api/memory/status' && req.method === 'GET') {
    sendJson(res, 200, { configured: isGeniffyConfigured() });
    return true;
  }

  if (url.pathname === '/api/memory/save' && req.method === 'POST') {
    if (limited(req, res, 'memory_save', 40, 60_000)) return true;
    try {
      const body = await readJson(req, 32 * 1024);
      const outcome = await saveSprayMemory({
        farmerId: body?.farmerId,
        entryId: body?.entryId,
        crop: body?.crop,
        plotSize: body?.plotSize,
        tankLiters: body?.tankLiters,
        brandName: body?.brandName,
        activeIngredient: body?.activeIngredient,
        moaGroup: body?.moaGroup,
        doseSummary: body?.doseSummary,
        phiDays: body?.phiDays,
        safeHarvestDate: body?.safeHarvestDate,
        weatherVerdict: body?.weatherVerdict,
        date: body?.date
      });
      sendJson(res, 200, outcome);
    } catch {
      sendJson(res, 200, { ok: false, fallback: 'local', reason: 'invalid_payload' });
    }
    return true;
  }

  if (url.pathname === '/api/memory/briefing' && req.method === 'POST') {
    if (limited(req, res, 'memory_briefing', 60, 60_000)) return true;
    try {
      const body = await readJson(req, 16 * 1024);
      const outcome = await getFarmerBriefing({
        farmerId: body?.farmerId,
        currentQuery: body?.currentQuery,
        crop: body?.crop
      });
      sendJson(res, 200, outcome);
    } catch {
      sendJson(res, 200, { ok: false, fallback: 'local', empty: true, briefingText: '', memories: [] });
    }
    return true;
  }

  if (url.pathname === '/api/memory/correct' && req.method === 'POST') {
    if (limited(req, res, 'memory_correct', 40, 60_000)) return true;
    try {
      const body = await readJson(req, 32 * 1024);
      const outcome = await correctFarmMemory({
        farmerId: body?.farmerId,
        memoryId: body?.memoryId,
        oldFact: body?.oldFact,
        newFact: body?.newFact,
        reason: body?.reason,
        date: body?.date
      });
      sendJson(res, 200, outcome);
    } catch {
      sendJson(res, 200, { ok: false, fallback: 'local', reason: 'invalid_payload' });
    }
    return true;
  }

  if (url.pathname === '/api/news' && req.method === 'GET') {
    if (agricultureNewsCache && agricultureNewsCache.expiresAt > Date.now()) {
      sendJson(res, 200, agricultureNewsCache.payload);
      return true;
    }
    if (limited(req, res, 'news', 6, 60 * 60_000)) return true;
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      sendJson(res, 503, { error: 'news_not_configured', message: 'Agriculture news is not configured on this server.' });
      return true;
    }
    try {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        signal: AbortSignal.timeout(12_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          query: 'India agriculture farmers crops monsoon MSP CIBRC Kharif Rabi Krishi advisory',
          topic: 'news',
          time_range: 'week',
          search_depth: 'basic',
          max_results: 8,
          include_answer: false,
          include_domains: INDIAN_AGRI_NEWS_DOMAINS
        })
      });
      if (!response.ok) {
        console.error(`[news] Tavily returned ${response.status}`);
        sendJson(res, 502, { error: 'news_unavailable', message: 'Agriculture news is temporarily unavailable.' });
        return true;
      }
      const data = await response.json();
      const results = filterIndianAgriNews(data.results, INDIAN_AGRI_NEWS_DOMAINS);
      const payload = {
        results,
        updatedAt: new Date().toISOString(),
        notice: 'Recent search results for general awareness. Headlines may be incomplete. This is not crop or spray advice.'
      };
      agricultureNewsCache = { payload, expiresAt: Date.now() + 15 * 60_000 };
      sendJson(res, 200, payload);
    } catch {
      sendJson(res, 503, { error: 'news_unavailable', message: 'Could not reach agriculture news. Please try again.' });
    }
    return true;
  }

  // Tavily returns links for human reference only. Search results never supply doses.
  if (url.pathname === '/api/search' && req.method === 'GET') {
    if (limited(req, res, 'search', 8, 60_000)) return true;
    const query = String(url.searchParams.get('q') || '').trim().slice(0, 180);
    const apiKey = process.env.TAVILY_API_KEY;
    if (!query) { sendJson(res, 400, { error: 'query_required' }); return true; }
    if (!apiKey) { sendJson(res, 503, { error: 'search_not_configured', message: 'Online source search is not configured. Please check the printed label.' }); return true; }
    try {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: apiKey, query, topic: 'general', search_depth: 'basic', max_results: 5, include_domains: ['ppqs.gov.in', 'icar.gov.in', 'agriwelfare.gov.in', 'cibrc.gov.in'] })
      });
      if (!response.ok) { console.error(`[search] Tavily returned ${response.status}`); sendJson(res, 502, { error: 'search_unavailable' }); return true; }
      const data = await response.json();
      const results = Array.isArray(data.results) ? data.results.slice(0, 5).map((item) => ({ title: String(item.title || '').slice(0, 180), url: String(item.url || ''), content: String(item.content || '').slice(0, 350) })).filter((item) => { try { return ['https:', 'http:'].includes(new URL(item.url).protocol); } catch { return false; } }) : [];
      sendJson(res, 200, { results, notice: 'These are search results, not verified spray advice. Always follow the printed label.' });
    } catch { sendJson(res, 503, { error: 'search_unavailable' }); }
    return true;
  }

  if (url.pathname === '/api/tts' && req.method === 'GET') {
    if (limited(req, res, 'tts', 120, 60_000)) return true;
    const text = String(url.searchParams.get('text') || '').trim();
    if (!text) {
      sendJson(res, 400, { error: 'text_required' });
      return true;
    }
    const lang = url.searchParams.get('lang') || 'hi';
    const pace = Number(url.searchParams.get('pace') || 0.96);
    const gender = url.searchParams.get('gender') === 'male' ? 'male' : 'female';
    try {
      const audio = await synthesize({ text, lang, pace, gender });
      const etag = `"${audio.etag}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' });
        res.end();
        return true;
      }
      res.writeHead(200, {
        'Content-Type': audio.contentType,
        'Content-Length': audio.buffer.length,
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-TTS-Cache': audio.cached ? 'hit' : 'miss',
        'X-Voice-Language': audio.language,
        'Content-Disposition': 'inline; filename="spray-sathi-voice.mp3"'
      });
      res.end(audio.buffer);
    } catch (error) {
      providerFailure(res, error);
    }
    return true;
  }

  if (url.pathname === '/api/stt' && req.method === 'POST') {
    if (limited(req, res, 'stt', 30, 60_000)) return true;
    try {
      const audio = await readBody(req, 12 * 1024 * 1024);
      const result = await transcribe({
        buffer: audio,
        contentType: req.headers['content-type'],
        filename: String(req.headers['x-audio-filename'] || ''),
        languageCode: 'unknown',
        mode: 'codemix'
      });
      sendJson(res, 200, result);
    } catch (error) {
      if (error.status === 413) {
        sendJson(res, 413, { error: 'audio_too_large' });
      } else if (error.status === 400) {
        sendJson(res, 400, { error: 'invalid_audio' });
      } else {
        providerFailure(res, error);
      }
    }
    return true;
  }

  if ((url.pathname === '/api/vision' || url.pathname === '/api/vision/leaf-triage') && req.method === 'POST') {
    if (limited(req, res, 'vision', 15, 60_000)) return true;
    try {
      const body = await readJson(req, 5 * 1024 * 1024);
      const isLeafTriage = url.pathname === '/api/vision/leaf-triage' || body?.mode === 'leaf_triage';
      const isAuto = !isLeafTriage && body?.mode === 'auto';
      const result = isLeafTriage
        ? await triageCropLeaf({ image: body.image, cropHint: body.cropHint })
        : isAuto
          ? await detectCameraScene({ image: body.image, candidates: body.candidates, qrText: body.qrText, cropHint: body.cropHint })
          : await identifyPacket({ image: body.image, candidates: body.candidates, qrText: body.qrText });
      sendJson(res, 200, result);
    } catch (error) {
      if (error.status === 413) {
        sendJson(res, 413, { error: 'image_too_large' });
      } else if (error.status === 400) {
        sendJson(res, 400, { error: 'invalid_vision_request' });
      } else {
        providerFailure(res, error);
      }
    }
    return true;
  }

  if (url.pathname === '/api/whatsapp/info' && req.method === 'GET') {
    const rawFrom = String(process.env.TWILIO_WHATSAPP_FROM || '').trim();
    const digits = rawFrom.replace(/\D+/g, '');
    const configured = isTwilioConfigured();
    sendJson(res, 200, {
      ok: true,
      configured,
      replyMode: String(process.env.TWILIO_REPLY_MODE || 'rest').trim().toLowerCase() === 'twiml' ? 'twiml' : 'rest',
      whatsappDisplay: digits ? `+${digits}` : null,
      whatsappLink: digits ? `https://wa.me/${digits}?text=${encodeURIComponent('Hi')}` : null
    });
    return true;
  }

  if (url.pathname === '/api/whatsapp/simulate' && req.method === 'POST') {
    if (limited(req, res, 'whatsapp_sim', 30, 60_000)) return true;
    try {
      const body = await readFlexiblePayload(req, 64 * 1024);
      const text = String(body.text || '').trim();
      const langHint = String(body.langHint || 'en').trim();
      const sessionKey = String(body.sessionKey || clientIp(req)).trim();
      const outcome = await handleWhatsAppQueryAsync({ text, langHint, phoneKey: sessionKey });
      sendJson(res, 200, {
        ok: true,
        zone: outcome.zone,
        intent: outcome.intent,
        replyText: outcome.replyText
      });
    } catch {
      sendJson(res, 400, { ok: false, error: 'invalid_query' });
    }
    return true;
  }

  if (url.pathname === '/api/whatsapp/recent' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      configured: isTwilioConfigured(),
      replyMode: String(process.env.TWILIO_REPLY_MODE || 'rest').trim().toLowerCase() === 'twiml' ? 'twiml' : 'rest',
      events: getRecentWhatsAppEvents()
    });
    return true;
  }

  if (url.pathname === '/api/whatsapp/send-test' && req.method === 'POST') {
    if (limited(req, res, 'whatsapp_test', 10, 60_000)) return true;
    if (!isTwilioConfigured()) {
      sendJson(res, 503, {
        ok: false,
        error: 'twilio_not_configured',
        message: 'Twilio environment variables are not configured on this server.'
      });
      return true;
    }
    try {
      const payload = await readFlexiblePayload(req, 64 * 1024);
      const to = String(payload.to || process.env.TWILIO_TEST_TO || '').trim();
      if (!to) {
        sendJson(res, 400, { ok: false, error: 'recipient_required', message: 'Provide "to" WhatsApp number (e.g. whatsapp:+91...).' });
        return true;
      }
      const useTemplateOnly = payload.useTemplate !== false && Boolean(process.env.TWILIO_CONTENT_SID);
      const text = String(payload.body || 'Spray Sathi trial test — deterministic safety engine is ready.').slice(0, 890);
      const result = await sendTwilioWhatsAppReply({ to, body: text, useTemplateOnly });
      sendJson(res, result.ok ? 200 : 502, result);
    } catch {
      sendJson(res, 502, { ok: false, error: 'send_test_failed' });
    }
    return true;
  }

  if (url.pathname === '/api/whatsapp/webhook' && req.method === 'POST') {
    if (limited(req, res, 'whatsapp', 60, 60_000)) return true;
    try {
      const payload = await readFlexiblePayload(req, 512 * 1024);
      const from = String(payload.From || payload.from || '').trim();
      const to = String(payload.To || payload.to || '').trim();
      const numMedia = Number(payload.NumMedia || payload.numMedia || 0);
      const mediaUrl = String(payload.MediaUrl0 || '').trim();
      const mediaMime = String(payload.MediaContentType0 || '').split(';')[0].trim().toLowerCase();

      let queryText = String(payload.Body || payload.body || payload.text || '').trim();
      let mediaType = 'text';
      let mediaFallbackMsg = '';

      if (numMedia > 0 && mediaUrl && mediaMime.startsWith('audio/')) {
        mediaType = 'audio';
        const media = await downloadTwilioMedia({ url: mediaUrl, maxBytes: 12 * 1024 * 1024 });
        if (media?.buffer) {
          try {
            const stt = await transcribe({
              buffer: media.buffer,
              contentType: mediaMime || media.contentType,
              languageCode: 'unknown',
              mode: 'codemix'
            });
            if (stt?.text) queryText = stt.text;
          } catch {
            /* Graceful STT fallback */
          }
        }
        if (!queryText) {
          mediaFallbackMsg = '🎙️ Voice note received. Please type your crop and chemical (e.g. "Aloo Dithane 15L") or open https://spray-sathi.vercel.app';
        }
      } else if (numMedia > 0 && mediaUrl && mediaMime.startsWith('image/')) {
        mediaType = 'image';
        const media = await downloadTwilioMedia({ url: mediaUrl, maxBytes: 5 * 1024 * 1024 });
        if (media?.buffer) {
          try {
            const products = getVerifiedProducts();
            const candidates = products.slice(0, 45).map((p) => ({
              id: p.id,
              brand: p.brand,
              chemical: p.active_ingredient || p.chemical,
              aliases: p.popular_brands || [],
              packet: p.packet?.hints?.en || p.toxicity_triangle || ''
            }));
            const safeMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mediaMime) ? mediaMime : 'image/jpeg';
            const dataUrl = `data:${safeMime};base64,${media.buffer.toString('base64')}`;
            const ocr = await identifyPacket({ image: dataUrl, candidates });
            const resolvedText = buildOcrQueryFromVision(ocr, products);
            if (resolvedText) queryText = resolvedText;
          } catch {
            /* Graceful Vision fallback */
          }
        }
        if (!queryText) {
          mediaFallbackMsg = '📷 Photo received, could not read bottle label clearly. Type bottle name (e.g. "Dithane M-45") or call 1800-180-1551.';
        }
      }

      const outcome = mediaFallbackMsg
        ? { zone: 'ZONE_3_HARD_REFUSAL', intent: 'MEDIA_FALLBACK', replyText: mediaFallbackMsg }
        : await handleWhatsAppQueryAsync({
            text: queryText,
            phoneKey: from ? redactPhone(from) : clientIp(req)
          });

      const replyMode = String(process.env.TWILIO_REPLY_MODE || 'rest').trim().toLowerCase() === 'twiml' ? 'twiml' : 'rest';
      let delivery = 'twiml';
      if (replyMode === 'rest') {
        const sendRes = await sendTwilioWhatsAppReply({ to: from, from: to || null, body: outcome.replyText });
        delivery = sendRes.delivery;
      }

      recordWhatsAppEvent({
        fromMasked: redactPhone(from),
        query: queryText || `[${mediaType}]`,
        mediaType,
        zone: outcome.zone,
        delivery
      });

      if (replyMode === 'twiml') {
        const xml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(outcome.replyText)}</Message></Response>`;
        res.writeHead(200, {
          'Content-Type': 'text/xml; charset=utf-8',
          'Content-Length': Buffer.byteLength(xml),
          'Cache-Control': 'no-store'
        });
        res.end(xml);
        return true;
      }

      sendJson(res, 200, {
        ok: true,
        mode: 'rest',
        delivery,
        zone: outcome.zone,
        intent: outcome.intent,
        replyText: outcome.replyText
      });
    } catch {
      sendJson(res, 200, {
        ok: true,
        mode: 'rest',
        delivery: 'safe_fallback',
        replyText: 'Spray Sathi safety bot ready. Send "Aloo Dithane 15L" or call 1800-180-1551.'
      });
    }
    return true;
  }

  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'api_not_found' });
    return true;
  }

  return false;
}

async function handler(req, res) {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    // Vercel rewrites routes through server.js with ?route=/... while local Node uses req.url directly.
    const rewrittenRoute = url.searchParams.get('route');
    if (rewrittenRoute?.startsWith('/')) {
      url.pathname = rewrittenRoute;
      url.searchParams.delete('route');
    }
    baseHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, { Allow: 'GET, HEAD, POST' });
      res.end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }

    if (await handleApi(req, res, url)) return;

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }

    await serveStatic(req, res, url);
  } catch (error) {
    if (error.status === 413) {
      sendJson(res, 413, { error: 'payload_too_large' });
      return;
    }
    if (error.status === 400) {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }
    console.error('[server] Unhandled request error:', error?.name || 'Error');
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error' });
    else res.end();
  }
}

export default handler;

const server = http.createServer(handler);

server.requestTimeout = 45_000;
server.headersTimeout = 12_000;
server.keepAliveTimeout = 5_000;

if (!process.env.VERCEL) {
  server.listen(port, host, () => {
    const status = providerStatus();
    console.log(`Spray Sathi ${version} running at http://localhost:${port}`);
    console.log(`Providers — Sarvam TTS:${status.tts ? 'on' : 'off'}, STT:${status.stt ? 'on' : 'off'}, Groq vision:${status.vision ? 'on' : 'off'}, Geniffy memory:${isGeniffyConfigured() ? 'on' : 'off'}`);
    if (!status.tts || !status.vision) {
      console.warn('Missing provider keys: the app will use browser speech and packet-button fallbacks.');
    }
  });
}

function shutdown(signal) {
  console.log(`\n[server] ${signal} received; closing.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
