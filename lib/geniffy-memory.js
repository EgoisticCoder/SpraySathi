/**
 * Spray Sathi — Fail-Safe Server-Side Geniffy Long-Term Farm Memory (`lib/geniffy-memory.js`).
 *
 * SAFETY BOUNDARY:
 *  - 0% LLM Dosage Math: Geniffy ONLY stores/retrieves farmer context (plots, crops,
 *    past sprays, tank size, harvest wait dates, corrections). It NEVER calculates
 *    or overrides pesticide doses or Gazette bans.
 *  - Reads `process.env.GENIFFY_API_KEY` ONLY on the server. Never exposed to browser code.
 *  - Strict 4000ms timeout per operation + graceful fallback `{ ok: false, fallback: 'local' }`.
 */
import './env.js';
import { Geniffy } from 'geniffy';

const TIMEOUT_MS = 4000;
const SPACE_PREFIX = 'spray_sathi_farmer_';

let cachedClient = null;
let cachedKey = '';

function resolveApiKey() {
  return String(process.env.GENIFFY_API_KEY || '').trim();
}

export function isGeniffyConfigured() {
  return Boolean(resolveApiKey());
}

/**
 * Sanitizes an anonymous farmer UUID / demo id into a safe Geniffy space name
 * (letters, digits, dashes, underscores; <= 128 chars total).
 */
export function buildFarmerSpaceId(farmerId) {
  const cleaned = String(farmerId || 'anonymous')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${SPACE_PREFIX}${cleaned || 'anonymous'}`;
}

function getClient(clientOverride = null) {
  if (clientOverride) return clientOverride;
  const key = resolveApiKey();
  if (!key) return null;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new Geniffy({
      apiKey: key,
      timeout: TIMEOUT_MS,
      maxRetries: 0
    });
    cachedKey = key;
  }
  return cachedClient;
}

async function withTimeout(promise, ms = TIMEOUT_MS) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('geniffy_timeout');
          err.code = 'TIMEOUT';
          reject(err);
        }, ms);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function cleanStr(val, max = 140) {
  return String(val ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Saves a structured, dated spray event into the farmer's isolated Geniffy space.
 */
export async function saveSprayMemory({
  farmerId,
  entryId = null,
  crop = '',
  plotSize = '',
  tankLiters = null,
  brandName = '',
  activeIngredient = '',
  moaGroup = '',
  doseSummary = '',
  phiDays = null,
  safeHarvestDate = '',
  weatherVerdict = '',
  date = new Date().toISOString()
} = {}, { client: clientOverride = null } = {}) {
  const startedAt = Date.now();
  const spaceId = buildFarmerSpaceId(farmerId);
  const client = getClient(clientOverride);
  if (!client) {
    return { ok: false, fallback: 'local', reason: 'not_configured', spaceId, latencyMs: Date.now() - startedAt };
  }

  const safeCrop = cleanStr(crop, 60) || 'Unknown crop';
  const safeBrand = cleanStr(brandName, 100) || 'Verified spray';
  const safeActive = cleanStr(activeIngredient, 100);
  const safeMoa = cleanStr(moaGroup, 40);
  const safeDose = cleanStr(doseSummary, 100);
  const safePlot = cleanStr(plotSize, 60);
  const safeWeather = cleanStr(weatherVerdict, 60);
  const safeDate = cleanStr(date, 40) || new Date().toISOString();
  const safeHarvest = cleanStr(safeHarvestDate, 40);
  const tankNum = Number(tankLiters);
  const phiNum = Number(phiDays);

  const lines = [
    `Spray record on ${safeDate.slice(0, 10)}:`,
    `Farmer sprayed ${safeBrand}${safeActive ? ` (${safeActive})` : ''} on ${safeCrop}.`,
    safePlot ? `Plot size: ${safePlot}.` : null,
    Number.isFinite(tankNum) && tankNum > 0 ? `Sprayer tank size: ${tankNum}L.` : null,
    safeDose ? `Label-verified dose logged: ${safeDose}.` : null,
    safeMoa ? `Chemical class group: ${safeMoa}.` : null,
    Number.isFinite(phiNum) && phiNum >= 0 ? `Waiting period (PHI): ${phiNum} days.` : null,
    safeHarvest ? `Safe harvest date: ${safeHarvest.slice(0, 10)}.` : null,
    safeWeather ? `Spray-window weather verdict: ${safeWeather}.` : null
  ].filter(Boolean);

  const title = `${safeBrand} on ${safeCrop} (${safeDate.slice(0, 10)})`;
  const labels = {
    type: 'spray_record',
    crop: safeCrop.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40)
  };
  if (safeMoa) {
    labels.moa = safeMoa.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40);
  }

  try {
    const mem = client.space(spaceId);
    const source = await withTimeout(
      mem.memories.add({
        text: lines.join(' '),
        title,
        saidAt: safeDate,
        timezone: '+05:30',
        externalId: entryId ? `spray_${cleanStr(entryId, 64).replace(/[^a-zA-Z0-9._-]/g, '_')}` : undefined,
        labels
      })
    );
    const latencyMs = Date.now() - startedAt;
    console.log(`[GENIFFY SAVE] space=${spaceId} source=${source?.id || 'ok'} latency=${latencyMs}ms`);
    return {
      ok: true,
      spaceId,
      sourceId: source?.id || null,
      status: source?.status || 'reading',
      title,
      latencyMs
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    console.warn(`[GENIFFY SAVE] fallback=local space=${spaceId} err=${err?.code || err?.message || 'error'} latency=${latencyMs}ms`);
    return {
      ok: false,
      fallback: 'local',
      reason: String(err?.code || 'upstream_error'),
      spaceId,
      latencyMs
    };
  }
}

/**
 * Retrieves a fast session briefing for a returning farmer (past sprays, tank size,
 * active PHI waiting periods, recently sprayed classes) via Geniffy `briefingFull()`.
 */
export async function getFarmerBriefing({
  farmerId,
  currentQuery = '',
  crop = ''
} = {}, { client: clientOverride = null } = {}) {
  const startedAt = Date.now();
  const spaceId = buildFarmerSpaceId(farmerId);
  const client = getClient(clientOverride);
  if (!client) {
    return { ok: false, fallback: 'local', empty: true, briefingText: '', memories: [], spaceId, latencyMs: Date.now() - startedAt };
  }

  const cue = cleanStr([crop, currentQuery].filter(Boolean).join(' '), 220) || 'recent pesticide sprays tank size crop harvest waiting period';
  try {
    const mem = client.space(spaceId);
    const full = await withTimeout(mem.briefingFull({ cue, budgetChars: 900 }));
    const memories = Array.isArray(full?.memories) ? full.memories : [];
    const episodes = Array.isArray(full?.episodes) ? full.episodes : [];
    const nowItems = Array.isArray(full?.now) ? full.now : [];
    const dueItems = Array.isArray(full?.due) ? full.due : [];
    const rawBriefing = cleanStr(full?.briefing || '', 900);

    let savedLines = [];
    // If sources were added seconds ago before background extraction completed, surface recent saved text too.
    if (!memories.length && !episodes.length && !nowItems.length && !dueItems.length && typeof mem.searchFull === 'function') {
      try {
        const searchRes = await withTimeout(mem.searchFull(cue, { limit: 3 }), 2000);
        if (Array.isArray(searchRes?.saved)) {
          savedLines = searchRes.saved.map((s) => cleanStr(s?.text || '', 260)).filter(Boolean);
        }
      } catch {
        /* ignore quick secondary read */
      }
    }

    const emptyNotice = /nothing (?:is )?(?:stored|held)|no memories/i.test(rawBriefing);
    const hasContent = Boolean(memories.length || episodes.length || nowItems.length || dueItems.length || savedLines.length);
    const briefingText = hasContent
      ? (rawBriefing && !emptyNotice ? rawBriefing : savedLines.join(' | '))
      : '';

    const latencyMs = Date.now() - startedAt;
    console.log(`[GENIFFY BRIEFING] space=${spaceId} empty=${!hasContent} memories=${memories.length} latency=${latencyMs}ms`);
    return {
      ok: true,
      spaceId,
      empty: !hasContent,
      briefingText,
      memories: memories.slice(0, 5).map((m) => ({
        id: m.id,
        text: cleanStr(m.text, 220),
        date: m.date || m.said_at || null
      })),
      savedCount: savedLines.length,
      latencyMs
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    console.warn(`[GENIFFY BRIEFING] fallback=local space=${spaceId} err=${err?.code || err?.message || 'error'} latency=${latencyMs}ms`);
    return {
      ok: false,
      fallback: 'local',
      empty: true,
      briefingText: '',
      memories: [],
      reason: String(err?.code || 'upstream_error'),
      spaceId,
      latencyMs
    };
  }
}

/**
 * Corrects an outdated farm memory (e.g., cancelled spray due to rain, changed plot crop,
 * or updated tank size) using Geniffy's `memories.correct(id, text)`.
 */
export async function correctFarmMemory({
  farmerId,
  memoryId = null,
  oldFact = '',
  newFact = '',
  reason = '',
  date = new Date().toISOString()
} = {}, { client: clientOverride = null } = {}) {
  const startedAt = Date.now();
  const spaceId = buildFarmerSpaceId(farmerId);
  const client = getClient(clientOverride);
  if (!client) {
    return { ok: false, fallback: 'local', reason: 'not_configured', spaceId, latencyMs: Date.now() - startedAt };
  }

  const safeOld = cleanStr(oldFact, 220);
  const safeNew = cleanStr(newFact, 240);
  const safeReason = cleanStr(reason, 160);
  const safeDate = cleanStr(date, 40) || new Date().toISOString();

  if (!safeNew) {
    return { ok: false, fallback: 'local', reason: 'missing_new_fact', spaceId, latencyMs: Date.now() - startedAt };
  }

  const correctionText = [
    `Update on ${safeDate.slice(0, 10)}: ${safeNew}.`,
    safeOld ? `Replaces earlier record: ${safeOld}.` : null,
    safeReason ? `Reason: ${safeReason}.` : null
  ].filter(Boolean).join(' ');

  try {
    const mem = client.space(spaceId);
    let targetId = Number.isFinite(Number(memoryId)) && Number(memoryId) > 0 ? Number(memoryId) : null;

    if (!targetId && safeOld && typeof mem.search === 'function') {
      try {
        const matches = await withTimeout(mem.search(safeOld, { limit: 3 }), 2000);
        if (Array.isArray(matches) && matches[0]?.id) {
          targetId = Number(matches[0].id);
        }
      } catch {
        /* continue to fallback add */
      }
    }

    if (targetId && typeof mem.memories?.correct === 'function') {
      const res = await withTimeout(mem.memories.correct(targetId, correctionText));
      const latencyMs = Date.now() - startedAt;
      console.log(`[GENIFFY CORRECT] space=${spaceId} memoryId=${targetId} corrected=${Boolean(res?.corrected)} latency=${latencyMs}ms`);
      return {
        ok: true,
        spaceId,
        corrected: Boolean(res?.corrected ?? true),
        memoryId: targetId,
        sourceId: res?.source?.id || null,
        method: 'memories.correct',
        latencyMs
      };
    }

    // If the record was just saved and hasn't finished extracting a numeric memory id yet, store a dated correction note.
    const added = await withTimeout(
      mem.memories.add({
        text: correctionText,
        title: `Correction (${safeDate.slice(0, 10)})`,
        saidAt: safeDate,
        timezone: '+05:30',
        labels: { type: 'correction' }
      })
    );
    const latencyMs = Date.now() - startedAt;
    console.log(`[GENIFFY CORRECT] space=${spaceId} method=add_correction source=${added?.id || 'ok'} latency=${latencyMs}ms`);
    return {
      ok: true,
      spaceId,
      corrected: true,
      memoryId: null,
      sourceId: added?.id || null,
      method: 'memories.add',
      latencyMs
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    console.warn(`[GENIFFY CORRECT] fallback=local space=${spaceId} err=${err?.code || err?.message || 'error'} latency=${latencyMs}ms`);
    return {
      ok: false,
      fallback: 'local',
      reason: String(err?.code || 'upstream_error'),
      spaceId,
      latencyMs
    };
  }
}
