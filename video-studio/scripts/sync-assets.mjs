import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studioRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(studioRoot, '..');

export async function syncAssets() {
  const srcAvatarDir = path.join(repoRoot, 'brand', 'avatar');
  const destAvatarDir = path.join(studioRoot, 'public', 'avatar');
  await fs.mkdir(destAvatarDir, { recursive: true });

  const entries = await fs.readdir(srcAvatarDir);
  let count = 0;
  for (const name of entries) {
    if (!name.endsWith('.webp')) continue;
    await fs.copyFile(path.join(srcAvatarDir, name), path.join(destAvatarDir, name));
    count += 1;
  }

  await fs.mkdir(path.join(studioRoot, 'public', 'audio'), { recursive: true });
  return { copiedAvatars: count };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = await syncAssets();
  console.log(`Synced ${res.copiedAvatars} avatar assets into video-studio/public/avatar/`);
}
