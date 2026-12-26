/**
 * Live Microphone Level Monitor (`AnalyserNode`) + Hybrid Web Speech / Sarvam `/api/stt` Capture.
 * Always cleans up media tracks & AudioContext so the mic indicator never stays stuck on.
 */

export interface VoiceCaptureController {
  stop: () => void;
  cancel: () => void;
  mode: 'webspeech' | 'sarvam_stt';
}

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function attachLevelMeter(stream: MediaStream, onLevel: (lvl: number) => void): () => void {
  const Ctor =
    (typeof window !== 'undefined' && (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)) ||
    null;
  if (!Ctor) return () => {};

  let ctx: AudioContext | null = null;
  let rafId = 0;
  let stopped = false;

  try {
    ctx = new Ctor();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const centered = (buf[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / buf.length);
      // Scale gently into [0, 1] for responsive ring expansion
      onLevel(Math.max(0, Math.min(1, rms * 3.8)));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } catch {
    onLevel(0);
  }

  return () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    onLevel(0);
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  };
}

function stopStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* ignore */
    }
  });
}

async function transcribeViaSarvam(blob: Blob, speechCode: string): Promise<string> {
  const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  const res = await fetch('/api/stt', {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'audio/webm',
      'X-Speech-Language': speechCode,
      'X-Audio-Filename': `voice.${ext}`
    },
    body: blob,
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`stt_${res.status}`);
  const data = await res.json();
  return String(data?.transcript || data?.text || '').trim();
}

export async function startVoiceCapture({
  speechCode,
  onLevel,
  onTranscribing,
  onTranscript,
  onError
}: {
  speechCode: string;
  onLevel: (lvl: number) => void;
  onTranscribing: () => void;
  onTranscript: (text: string) => void;
  onError: (msg: string) => void;
}): Promise<VoiceCaptureController | null> {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

  let stream: MediaStream | null = null;
  let stopMeter = () => {};
  try {
    if (navigator.mediaDevices?.getUserMedia) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stopMeter = attachLevelMeter(stream, onLevel);
    }
  } catch {
    if (!SpeechCtor) {
      onError('Microphone permission denied. Type a brand name or scan the bottle QR.');
      return null;
    }
  }

  // Prefer Sarvam STT via MediaRecorder when Web Speech API is unavailable
  const canRecord = typeof MediaRecorder !== 'undefined' && stream != null;
  if (!SpeechCtor && canRecord && stream) {
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    let cancelled = false;
    let autoStopTimer = 0;

    recorder.ondataavailable = (ev) => {
      if (ev.data?.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = async () => {
      if (autoStopTimer) clearTimeout(autoStopTimer);
      stopMeter();
      stopStream(stream);
      if (cancelled || chunks.length === 0) return;
      onTranscribing();
      try {
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const text = await transcribeViaSarvam(blob, speechCode);
        if (text) onTranscript(text);
        else onError('Could not hear clearly. Tap the avatar and speak closer to the mic.');
      } catch {
        onError('Voice service unreachable right now. Search by bottle name or scan QR.');
      }
    };

    recorder.start();
    // Auto-stop after 9 seconds to avoid runaway recordings
    autoStopTimer = window.setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, 9000);

    return {
      mode: 'sarvam_stt',
      stop: () => {
        if (recorder.state === 'recording') recorder.stop();
      },
      cancel: () => {
        cancelled = true;
        if (recorder.state === 'recording') recorder.stop();
        else {
          stopMeter();
          stopStream(stream);
        }
      }
    };
  }

  if (!SpeechCtor) {
    stopMeter();
    stopStream(stream);
    onError('Voice input is unavailable in this browser. Type a brand name or scan the bottle QR.');
    return null;
  }

  // Hybrid: instant Web Speech recognition + live AnalyserNode volume rings
  const rec = new SpeechCtor();
  rec.lang = speechCode;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  let finished = false;
  let gotTranscript = false;
  let fallbackStarted = false;
  let recorder: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  let recorderTimer = 0;

  // Keep a short recording in parallel so browsers that expose but fail Web
  // Speech can still use the server side Saaras fallback.
  if (canRecord && stream) {
    try {
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data?.size > 0) chunks.push(ev.data);
      };
      recorder.start();
      recorderTimer = window.setTimeout(() => {
        if (recorder?.state === 'recording') recorder.stop();
      }, 9000);
    } catch {
      recorder = null;
    }
  }

  const stopRecorder = () => {
    if (recorderTimer) clearTimeout(recorderTimer);
    recorderTimer = 0;
    if (recorder?.state === 'recording') {
      try { recorder.stop(); } catch { /* ignore */ }
    }
  };

  const startSarvamFallback = async () => {
    if (fallbackStarted || gotTranscript || finished || !recorder) return;
    fallbackStarted = true;
    // MediaRecorder dispatches its final dataavailable before stop.
    const recorderStopped = new Promise<void>((resolve) => {
      if (recorder?.state === 'inactive') resolve();
      else recorder?.addEventListener('stop', () => resolve(), { once: true });
    });
    stopRecorder();
    await recorderStopped;
    if (!chunks.length || gotTranscript) {
      cleanup();
      if (!gotTranscript) onError('Could not hear clearly. Try again or search by bottle name.');
      return;
    }
    finished = true;
    stopMeter();
    stopStream(stream);
    onTranscribing();
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const text = await transcribeViaSarvam(blob, speechCode);
      if (text) onTranscript(text);
      else onError('Could not hear clearly. Tap the avatar and speak closer to the mic.');
    } catch {
      onError('Voice service unreachable right now. Search by bottle name or scan QR.');
    }
  };

  const cleanup = () => {
    if (finished) return;
    finished = true;
    stopRecorder();
    stopMeter();
    stopStream(stream);
  };

  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || '';
    gotTranscript = Boolean(transcript.trim());
    cleanup();
    if (transcript.trim()) onTranscript(transcript.trim());
    else onError('Could not hear clearly. Try again or search by bottle name.');
  };
  rec.onerror = () => {
    void startSarvamFallback();
  };
  rec.onend = () => {
    if (!gotTranscript && recorder) void startSarvamFallback();
    else cleanup();
  };
  rec.start();

  return {
    mode: 'webspeech',
    stop: () => {
      try {
        rec.stop();
      } catch {
        cleanup();
      }
    },
    cancel: () => {
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
      cleanup();
    }
  };
}
