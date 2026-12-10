import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { computeVerifiedDose, isProductBannedGlobally } from '../../lib/matcher.js';
import { syncAssets } from './sync-assets.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studioRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(studioRoot, '..');

function parseArgs(argv) {
  const args = {};
  for (const item of argv) {
    if (!item.startsWith('--')) continue;
    const eq = item.indexOf('=');
    if (eq === -1) args[item.slice(2)] = true;
    else args[item.slice(2, eq)] = item.slice(eq + 1);
  }
  return args;
}

async function fileExists(p) {
  try {
    const st = await fs.stat(p);
    return st.isFile();
  } catch {
    return false;
  }
}

async function resolveFfmpegPath() {
  // 1. Check Remotion compositor bundled ffmpeg (works out of the box with libx264 + aac)
  const nmDir = path.join(studioRoot, 'node_modules', '@remotion');
  try {
    const dirs = await fs.readdir(nmDir);
    for (const d of dirs) {
      if (!d.startsWith('compositor-')) continue;
      const cand = path.join(nmDir, d, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
      if (await fileExists(cand)) return cand;
    }
  } catch {
    /* ignore */
  }

  // 2. Check ffmpeg-static if installed with scripts enabled
  try {
    const mod = await import('ffmpeg-static');
    if (mod?.default && (await fileExists(mod.default))) {
      return mod.default;
    }
  } catch {
    /* ignore */
  }

  // 3. Fallback to system PATH ffmpeg
  return 'ffmpeg';
}

async function loadVerifiedDb() {
  const raw = await fs.readFile(path.join(repoRoot, 'data', 'verified-pesticides.json'), 'utf8');
  return JSON.parse(raw);
}

async function prepareAudioProp(audioArg, tag) {
  if (!audioArg) return { audioFile: '', cleanup: async () => {} };
  const resolved = path.isAbsolute(audioArg) ? audioArg : path.resolve(studioRoot, audioArg);
  const publicDir = path.join(studioRoot, 'public');
  if (resolved.startsWith(publicDir + path.sep)) {
    return {
      audioFile: path.relative(publicDir, resolved).replace(/\\/g, '/'),
      cleanup: async () => {},
    };
  }
  if (!(await fileExists(resolved))) {
    throw new Error(`Audio file not found: ${resolved}`);
  }
  const ext = path.extname(resolved) || '.mp3';
  const tmpRel = `audio/_tmp_${tag}_${Date.now()}${ext}`;
  const tmpAbs = path.join(publicDir, tmpRel);
  await fs.mkdir(path.dirname(tmpAbs), { recursive: true });
  await fs.copyFile(resolved, tmpAbs);
  return {
    audioFile: tmpRel,
    cleanup: async () => {
      await fs.rm(tmpAbs, { force: true }).catch(() => {});
    },
  };
}

function validateJobWithVerifiedEngine(db, job) {
  const product = db.products.find((p) => p.id === job.props.recordId);
  if (!product) {
    throw new Error(`Unknown recordId: ${job.props.recordId}`);
  }
  if (job.compositionId === 'DosageGuideShort') {
    if (isProductBannedGlobally(product)) {
      throw new Error(`${product.id} is globally banned — use BannedAlertShort.`);
    }
    const dose = computeVerifiedDose(
      product,
      job.props.crop,
      job.props.tankLiters,
      db.metadata.units
    );
    if (dose.blocked) {
      throw new Error(`Verified engine blocked ${product.id} on ${job.props.crop}: ${dose.message}`);
    }
    console.log(
      `[verified] ${job.compositionId} -> ${product.brand} (${job.props.crop}, ${job.props.tankLiters}L) = ${dose.total} ${dose.unit} (${dose.caps?.quarterText || dose.rawCaps} caps, syringe=${dose.useSyringeWarning})`
    );
  } else {
    console.log(
      `[verified] ${job.compositionId} -> ${product.brand} (${product.source_citation})`
    );
  }
}

async function compressForWhatsApp(ffmpegBin, inputMp4, outputMp4, durationSec = 40) {
  await fs.mkdir(path.dirname(outputMp4), { recursive: true });
  // Ensure total bitrate stays strictly < 1.5 MB (1,500,000 bytes) even for 40s videos
  const targetBytes = 1_450_000;
  const audioKbps = 48;
  const maxVideoKbps = Math.min(
    240,
    Math.max(120, Math.floor((targetBytes * 8) / 1000 / Math.max(10, durationSec) - audioKbps - 12))
  );

  const ffmpegEnv = path.isAbsolute(ffmpegBin)
    ? {
        ...process.env,
        DYLD_LIBRARY_PATH: path.dirname(ffmpegBin),
        LD_LIBRARY_PATH: path.dirname(ffmpegBin),
      }
    : process.env;

  const runPass = async (vKbps) => {
    await execFileAsync(
      ffmpegBin,
      [
        '-y',
        '-i', inputMp4,
        '-vf', 'scale=540:960',
        '-r', '24',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-b:v', `${vKbps}k`,
        '-maxrate', `${vKbps + 20}k`,
        '-bufsize', `${vKbps * 2}k`,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', `${audioKbps}k`,
        '-ac', '1',
        '-ar', '24000',
        '-movflags', '+faststart',
        outputMp4,
      ],
      { env: ffmpegEnv }
    );
    const st = await fs.stat(outputMp4);
    return st.size;
  };

  let size = await runPass(maxVideoKbps);
  if (size > 1_500_000) {
    size = await runPass(Math.max(110, maxVideoKbps - 45));
  }
  return size;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const preset = String(args.preset || 'youtube').toLowerCase();
  if (!['youtube', 'whatsapp'].includes(preset)) {
    throw new Error(`Unsupported --preset=${preset}. Use youtube or whatsapp.`);
  }

  await syncAssets();
  const db = await loadVerifiedDb();

  let extraProps = {};
  if (args.props) {
    const rawProps = await fs.readFile(path.resolve(studioRoot, args.props), 'utf8');
    extraProps = JSON.parse(rawProps);
  }

  const defaultAudioFirst = path.join(studioRoot, 'audio', 'speech-2.wav');
  const defaultAudioSecond = path.join(studioRoot, 'audio', 'speech.wav');
  const firstFallbackAudio = (await fileExists(defaultAudioFirst)) ? defaultAudioFirst : '';
  const secondFallbackAudio = (await fileExists(defaultAudioSecond)) ? defaultAudioSecond : '';

  const jobs = [];
  if (args.comp === 'DosageGuideShort' || (!args.comp && !args.record)) {
    jobs.push({
      id: 'dosage-guide',
      compositionId: 'DosageGuideShort',
      durationSec: 40,
      props: {
        recordId: String(args.record || extraProps.recordId || 'mancozeb_75_wp'),
        crop: String(args.crop || extraProps.crop || 'Potato'),
        tankLiters: Number(args.tank || extraProps.tankLiters || 15),
        language: String(args.lang || extraProps.language || 'hi'),
        avatarGender: String(args.gender || extraProps.avatarGender || 'female'),
        audioFile: String(args.audio || extraProps.audioFile || firstFallbackAudio),
        hookText: args.hook || extraProps.hookText || '',
      },
    });
  }
  if (args.comp === 'BannedAlertShort' || (!args.comp && !args.record)) {
    jobs.push({
      id: 'banned-alert',
      compositionId: 'BannedAlertShort',
      durationSec: 35,
      props: {
        recordId: String(args.record || extraProps.recordId || 'paraquat_dichloride_24_sl'),
        language: String(args.lang || extraProps.language || 'hi'),
        avatarGender: String(args.gender || extraProps.avatarGender || 'male'),
        audioFile: String(args.audio || extraProps.audioFile || secondFallbackAudio),
      },
    });
  }
  if (args.comp && !['DosageGuideShort', 'BannedAlertShort'].includes(args.comp)) {
    throw new Error(`Unknown composition: ${args.comp}`);
  }
  if (!args.comp && args.record) {
    const prod = db.products.find((p) => p.id === args.record);
    const isBan = prod && isProductBannedGlobally(prod);
    if (isBan) {
      jobs.push({
        id: `banned-${prod.id}`,
        compositionId: 'BannedAlertShort',
        durationSec: 35,
        props: {
          recordId: prod.id,
          language: String(args.lang || 'hi'),
          avatarGender: String(args.gender || 'male'),
          audioFile: String(args.audio || secondFallbackAudio),
        },
      });
    } else {
      jobs.push({
        id: `dosage-${args.record}`,
        compositionId: 'DosageGuideShort',
        durationSec: 40,
        props: {
          recordId: String(args.record),
          crop: String(args.crop || 'Potato'),
          tankLiters: Number(args.tank || 15),
          language: String(args.lang || 'hi'),
          avatarGender: String(args.gender || 'female'),
          audioFile: String(args.audio || firstFallbackAudio),
          hookText: String(args.hook || ''),
        },
      });
    }
  }

  for (const job of jobs) {
    validateJobWithVerifiedEngine(db, job);
  }

  const youtubeDir = path.join(studioRoot, 'out', 'youtube');
  const whatsappDir = path.join(studioRoot, 'out', 'whatsapp');
  await fs.mkdir(youtubeDir, { recursive: true });
  await fs.mkdir(whatsappDir, { recursive: true });

  // Prepare any external audio files BEFORE calling bundle() so Remotion snapshots them into public/
  const preparedJobs = [];
  for (const job of jobs) {
    const { audioFile, cleanup } = await prepareAudioProp(job.props.audioFile, job.id);
    preparedJobs.push({ job, inputProps: { ...job.props, audioFile }, cleanup });
  }

  try {
    console.log('[remotion] Bundling video-studio...');
    const serveUrl = await bundle({
      entryPoint: path.join(studioRoot, 'src', 'index.ts'),
      publicDir: path.join(studioRoot, 'public'),
    });

    const ffmpegBin = preset === 'whatsapp' ? await resolveFfmpegPath() : null;
    if (ffmpegBin) {
      console.log(`[ffmpeg] Using binary: ${ffmpegBin}`);
    }

    for (const { job, inputProps } of preparedJobs) {
      const slug =
        job.compositionId === 'DosageGuideShort'
          ? `${job.props.recordId}-${job.props.crop.toLowerCase()}-${job.props.tankLiters}l-${job.props.language}`
          : `${job.props.recordId}-banned-${job.props.language}`;

      const ytOut = args.out && preset === 'youtube'
        ? path.resolve(studioRoot, args.out)
        : path.join(youtubeDir, `${slug}.mp4`);
      const waOut = args.out && preset === 'whatsapp'
        ? path.resolve(studioRoot, args.out)
        : path.join(whatsappDir, `${slug}-wa.mp4`);

      const shouldRenderYoutube = preset === 'youtube' || !(await fileExists(ytOut)) || Boolean(args.force);
      if (shouldRenderYoutube) {
        const composition = await selectComposition({
          serveUrl,
          id: job.compositionId,
          inputProps,
        });

        console.log(`[render] ${job.compositionId} -> ${path.relative(studioRoot, ytOut)} (${composition.width}x${composition.height} @ ${composition.fps}fps)`);
        await renderMedia({
          composition,
          serveUrl,
          codec: 'h264',
          pixelFormat: 'yuv420p',
          crf: 19,
          outputLocation: ytOut,
          inputProps,
        });
        const ytStat = await fs.stat(ytOut);
        console.log(`[done:youtube] ${ytOut} (${(ytStat.size / (1024 * 1024)).toFixed(2)} MB)`);
      }

      if (preset === 'whatsapp') {
        const waBytes = await compressForWhatsApp(ffmpegBin, ytOut, waOut, job.durationSec);
        const mb = (waBytes / (1024 * 1024)).toFixed(2);
        console.log(`[done:whatsapp] ${waOut} (${mb} MB / ${waBytes} bytes — target < 1.50 MB)`);
        if (waBytes >= 1_500_000) {
          throw new Error(`WhatsApp file exceeded 1.5 MB limit: ${waBytes} bytes`);
        }
      }
    }
  } finally {
    await Promise.all(preparedJobs.map((p) => p.cleanup()));
  }
}

main().catch((err) => {
  console.error('[video-studio error]', err);
  process.exit(1);
});
