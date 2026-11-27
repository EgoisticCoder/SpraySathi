/**
 * Minimal server-side env loader. Secrets never enter browser bundles.
 * `.env.local` wins over `.env`; real environment variables always win.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

for (const file of ['.env.local', '.env']) {
  const full = path.resolve(process.cwd(), file);
  if (!existsSync(full)) continue;
  try {
    process.loadEnvFile(full);
  } catch {
    console.warn(`[env] Could not read ${file}; continuing with existing environment.`);
  }
}

export function env(name, fallback = '') {
  const value = process.env[name];
  return value == null || value === '' ? fallback : value;
}
