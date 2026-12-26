import type { SprayDiaryEntry } from '../types/spray';

const CONSENT_KEY = 'spray_sathi_geniffy_consent_v1';
const FARMER_ID_KEY = 'spray_sathi_farmer_memory_id_v1';

export function readGeniffyConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === 'yes';
  } catch {
    return false;
  }
}

export function writeGeniffyConsent(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(CONSENT_KEY, 'yes');
    else localStorage.removeItem(CONSENT_KEY);
  } catch {
    // The app can still use local diary storage when browser storage is blocked.
  }
}

function farmerMemoryId(): string {
  try {
    const existing = localStorage.getItem(FARMER_ID_KEY);
    if (existing) return existing;
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `farmer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(FARMER_ID_KEY, id);
    return id;
  } catch {
    return 'anonymous';
  }
}

export async function getGeniffyStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/memory/status', { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.configured);
  } catch {
    return false;
  }
}

export async function rememberSprayDiaryEntry(entry: SprayDiaryEntry): Promise<boolean> {
  if (!readGeniffyConsent() || entry.status !== 'sprayed') return false;
  const details = [
    `Farmer logged an actual spray on ${entry.createdAt.slice(0, 10)}.`,
    `Crop: ${entry.crop}. Product: ${entry.productBrand} (${entry.activeIngredient}).`,
    `Tank: ${entry.tankLiters} L, ${entry.tanksSprayed} tank(s); recorded amount: ${entry.doseTotal} ${entry.doseUnit}.`,
    entry.pest ? `Reported pest or disease: ${entry.pest}.` : '',
    entry.note ? `Farmer note: ${entry.note}.` : '',
    entry.safeHarvestISO ? `Recorded safe harvest date: ${entry.safeHarvestISO.slice(0, 10)}.` : ''
  ].filter(Boolean).join(' ');
  try {
    const res = await fetch('/api/memory/remember', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6500),
      body: JSON.stringify({
        consent: true,
        userId: farmerMemoryId(),
        userEventText: details,
        title: `Spray diary: ${entry.crop} / ${entry.productBrand}`,
        saidAt: entry.createdAt,
        externalId: entry.id,
        labels: ['spray-diary', entry.crop, entry.productId]
      })
    });
    if (!res.ok) return false;
    const result = await res.json();
    return result?.ok === true;
  } catch {
    return false;
  }
}

export async function recallGeniffyMemory(): Promise<string | null> {
  if (!readGeniffyConsent()) return null;
  try {
    const res = await fetch('/api/memory/recall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6500),
      body: JSON.stringify({
        userId: farmerMemoryId(),
        cue: 'Recent spray diary entries, crops, products, and recorded harvest dates'
      })
    });
    if (!res.ok) return null;
    const result = await res.json();
    return typeof result?.text === 'string' ? result.text : null;
  } catch {
    return null;
  }
}

export async function forgetGeniffyMemory(): Promise<boolean> {
  try {
    const res = await fetch('/api/memory/forget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6500),
      body: JSON.stringify({ userId: farmerMemoryId() })
    });
    if (!res.ok) return false;
    const result = await res.json();
    return result?.ok === true;
  } catch {
    return false;
  }
}
