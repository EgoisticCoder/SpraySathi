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
  ProviderError,
  detectCameraScene,
  identifyPacket,
  providerStatus,
  synthesize,
  transcribe,
  triageCropLeaf,
  ttsCacheStats
} from './lib/providers.js';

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
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self' https://api.open-meteo.com",
  "font-src 'self'",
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

function providerFailure(res, error) {
  const known = error instanceof ProviderError;
  const upstream = known ? error.status : 500;
  const status = upstream === 429 || upstream === 503 ? 503 : upstream >= 500 || upstream === 401 || upstream === 403 ? 502 : upstream;
  const label = known ? `${error.provider}/${error.code}` : 'server/unknown';
  console.error(`[api] ${label} -> ${status}`);
  sendJson(res, status, {
    error: status === 503 ? 'voice_busy' : 'provider_unavailable',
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
  '/lib/weather-advisory.js'
]);
const PUBLIC_DATA_FILES = new Set([
  '/data/verified-pesticides.json',
  '/data/pesticides.json',
  '/data/product-identification.json',
  '/data/product-identification.csv',
  '/data/safety-stats.json'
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
  if (decoded === '/about') decoded = '/about.html';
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
      providers: { tts: providers.tts, stt: providers.stt, vision: providers.vision },
      models: providers.models,
      cache
    });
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
          query: 'India agriculture news farmers crops weather agricultural policy farm markets',
          topic: 'news',
          time_range: 'week',
          search_depth: 'basic',
          max_results: 5,
          include_answer: false
        })
      });
      if (!response.ok) {
        console.error(`[news] Tavily returned ${response.status}`);
        sendJson(res, 502, { error: 'news_unavailable', message: 'Agriculture news is temporarily unavailable.' });
        return true;
      }
      const data = await response.json();
      const results = Array.isArray(data.results) ? data.results.slice(0, 5).map((item) => ({
        title: String(item.title || '').slice(0, 180),
        url: String(item.url || ''),
        content: String(item.content || '').slice(0, 600),
        publishedDate: String(item.published_date || '').slice(0, 40)
      })).filter((item) => {
        try { return ['https:', 'http:'].includes(new URL(item.url).protocol); } catch { return false; }
      }) : [];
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
    const pace = Number(url.searchParams.get('pace') || 0.9);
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
      const requestedLanguage = String(req.headers['x-speech-language'] || 'unknown');
      const result = await transcribe({
        buffer: audio,
        contentType: req.headers['content-type'],
        languageCode: ['hi-IN', 'bn-IN', 'en-IN', 'mr-IN', 'ta-IN', 'te-IN'].includes(requestedLanguage) ? requestedLanguage : 'unknown',
        mode: requestedLanguage === 'hinglish' ? 'codemix' : 'transcribe'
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
    console.log(`Providers — Sarvam TTS:${status.tts ? 'on' : 'off'}, STT:${status.stt ? 'on' : 'off'}, Groq vision:${status.vision ? 'on' : 'off'}`);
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
