import './warm-tts.js';
import { runWarmTts } from './warm-tts.js';

runWarmTts().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
