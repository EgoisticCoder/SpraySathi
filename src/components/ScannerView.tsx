import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, FileUp, QrCode, Search, ShieldBan, StopCircle } from 'lucide-react';
import type { Product } from '../types/spray';
import {
  assessImageQuality,
  decodeQrFromCanvas,
  parseBottleLabel,
  type LabelParseBundle
} from '../lib/labelParser';
import type { UiStrings } from '../lib/i18n';

interface ScannerViewProps {
  products: Product[];
  strings: UiStrings;
  onResolved: (payload: {
    product: Product;
    batchNo?: string | null;
    expiryDate?: string | null;
    mismatchWarning?: string | null;
  }) => void;
  onJumpManualSearch: () => void;
}

const DEMO_QR_TESTS = [
  {
    id: 'valid',
    label: 'Valid Dithane M-45',
    sub: 'Rule 19(1) verified batch',
    tone: 'safe',
    payload: 'SS1|id=mancozeb_75_wp|gtin=08901234567890|batch=WB-2026-441|mfg=06/2026|exp=06/2028',
    ocrMock: 'Dithane M-45 Mancozeb 75% WP Batch WB-2026-441 MFG 06/2026 EXP 06/2028'
  },
  {
    id: 'expired',
    label: 'Expired Confidor',
    sub: 'Triggers zero-dose block',
    tone: 'danger',
    payload: 'SS1|id=imidacloprid_17_8_sl|batch=MH-2024-109|mfg=08/2024|exp=08/2025',
    ocrMock: 'Confidor Imidacloprid 17.8% SL Batch MH-2024-109 MFG 08/2024 EXP 08/2025'
  },
  {
    id: 'banned',
    label: 'Banned Paraquat',
    sub: 'Triggers legal hard stop',
    tone: 'danger',
    payload: 'SS1|id=paraquat_dichloride_24_sl|batch=IND-2025-882|mfg=03/2025|exp=03/2027',
    ocrMock: 'Gramoxone Paraquat Dichloride 24% SL Batch IND-2025-882'
  },
  {
    id: 'mismatch',
    label: 'Tamper / Mismatch',
    sub: 'QR date ≠ printed stamp',
    tone: 'caution',
    payload: 'SS1|id=mancozeb_75_wp|batch=WB-2026-441|mfg=06/2026|exp=06/2028',
    ocrMock: 'Dithane M-45 Batch WB-2024-009 EXP 06/2025'
  }
];

export const ScannerView: React.FC<ScannerViewProps> = ({ products, strings, onResolved, onJumpManualSearch }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qualityWarn, setQualityWarn] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<LabelParseBundle | null>(null);
  const [manualQr, setManualQr] = useState('');

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const startCamera = async () => {
    setErrorMsg(null);
    setQualityWarn(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setErrorMsg('Camera permission denied or unavailable. Upload a bottle photo or use a test sample below.');
    }
  };

  const captureAndParse = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth < 10) return;
    setBusy(true);
    setErrorMsg(null);

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0);

      setQualityWarn(assessImageQuality(canvas).warning);
      const qr = (await decodeQrFromCanvas(canvas)) || '';
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const bundle = await parseBottleLabel({ imageDataUrl: dataUrl, qrText: qr, products, useLocalOcr: true });
      setResult(bundle);
      if (bundle.matchedProduct && !bundle.mismatch.hasMismatch) stopCamera();
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setQualityWarn(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(file);
      });

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('img_failed'));
        img.src = dataUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1280, img.naturalWidth || img.width);
      canvas.height = Math.round((img.naturalHeight || img.height) * (canvas.width / Math.max(1, img.naturalWidth || img.width)));
      const ctx = canvas.getContext('2d');
      let qr = '';
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setQualityWarn(assessImageQuality(canvas).warning);
        qr = (await decodeQrFromCanvas(canvas)) || '';
      }
      const visionImage = ctx ? canvas.toDataURL('image/jpeg', 0.82) : dataUrl;
      const bundle = await parseBottleLabel({ imageDataUrl: visionImage, qrText: qr, products, useLocalOcr: true });
      setResult(bundle);
    } catch {
      setErrorMsg('Could not read that image. Try another photo in shade or search manually.');
    } finally {
      setBusy(false);
    }
  };

  const runDemo = async (qrPayload: string, ocrText: string) => {
    setBusy(true);
    setQualityWarn(null);
    setErrorMsg(null);
    try {
      const bundle = await parseBottleLabel({ qrText: qrPayload, ocrText, products, useLocalOcr: false });
      setResult(bundle);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="px-1">
        <h2 className="text-[22px] font-extrabold tracking-[-0.025em]">Scan Bottle</h2>
        <p className="text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
          Reads official Rule 19(1) QRs and cross-checks printed batch &amp; expiry dates.
        </p>
      </div>

      {/* Sleek Viewfinder Card */}
      <section className="surface-card space-y-3 rounded-[28px] p-4">
        <div
          className="relative aspect-[4/3] w-full overflow-hidden rounded-[20px]"
          style={{ backgroundColor: '#101815' }}
        >
          <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`} />
          {/* Precision corner bracket overlay */}
          <div className="pointer-events-none absolute inset-6">
            <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-xl border-l-[3px] border-t-[3px] border-emerald-400" />
            <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-xl border-r-[3px] border-t-[3px] border-emerald-400" />
            <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-[3px] border-l-[3px] border-emerald-400" />
            <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-[3px] border-r-[3px] border-emerald-400" />
          </div>

          {!cameraActive && (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center text-white/90">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                <QrCode className="h-8 w-8 text-emerald-300" />
              </div>
              <p className="max-w-[240px] text-sm font-semibold">
                Hold bottle in shade — tilt slightly to avoid sunlight glare.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              className="btn-tactile-safe tap-56 flex items-center justify-center gap-2 rounded-2xl text-[15px] font-extrabold"
            >
              <Camera className="h-5 w-5" />
              <span>Open Camera</span>
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={captureAndParse}
                disabled={busy}
                className="btn-tactile-safe tap-56 flex-1 rounded-2xl text-[15px] font-extrabold"
              >
                {busy ? 'Reading…' : 'Capture & Check'}
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="btn-tactile-ghost tap-56 rounded-2xl px-3.5"
                style={{ color: 'var(--danger)' }}
                aria-label="Stop camera"
              >
                <StopCircle className="h-6 w-6" />
              </button>
            </div>
          )}

          <label className="btn-tactile-ghost tap-56 flex cursor-pointer items-center justify-center gap-2 rounded-2xl text-[15px] font-bold">
            <FileUp className="h-5 w-5" style={{ color: 'var(--safe)' }} />
            <span>Upload Photo</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
          </label>
        </div>

        {qualityWarn && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border p-3 text-sm font-bold" style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution-border)' }}>
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--caution)' }} />
            <span>{qualityWarn}</span>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="rounded-xl border p-3 text-sm font-bold" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger-border)', color: 'var(--danger)' }}>
            {errorMsg}
          </div>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={manualQr}
            onChange={(e) => setManualQr(e.target.value)}
            placeholder="Paste QR text (SS1|... or GS1)"
            className="font-mono-tabular tap-48 min-w-0 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--safe)]"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)', color: 'var(--ink-primary)' }}
          />
          <button
            type="button"
            onClick={() => manualQr.trim() && runDemo(manualQr.trim(), '')}
            className="btn-tactile-ghost tap-48 rounded-xl px-4 text-sm font-bold"
          >
            Check
          </button>
        </div>

        <button
          type="button"
          onClick={onJumpManualSearch}
          className="tap-48 flex w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition hover:opacity-80"
          style={{ color: 'var(--safe)' }}
        >
          <Search className="h-3.5 w-3.5" />
          <span>{strings.fallbackManual}</span>
        </button>
      </section>

      {/* Parsed Receipt Output */}
      {result && (
        <section
          className="surface-card space-y-3 rounded-[26px] p-4"
          style={{
            borderColor: result.mismatch.hasMismatch ? 'var(--caution)' : result.parsed.status === 'OK' ? 'var(--safe-border)' : 'var(--border-color)',
            borderWidth: result.mismatch.hasMismatch ? '2px' : '1px'
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {result.mismatch.hasMismatch ? (
                <AlertTriangle className="h-5 w-5" style={{ color: 'var(--caution)' }} />
              ) : result.parsed.status === 'UNREADABLE' || result.parsed.status === 'REFUSE' ? (
                <ShieldBan className="h-5 w-5" style={{ color: 'var(--danger)' }} />
              ) : (
                <CheckCircle2 className="h-5 w-5" style={{ color: 'var(--safe)' }} />
              )}
              <strong className="text-lg font-extrabold">
                {result.matchedProduct ? result.matchedProduct.brand : `Status: ${result.parsed.status}`}
              </strong>
            </div>
            <span className="font-mono-tabular rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-muted)' }}>
              {result.parsed.provider === 'remote_vlm' ? 'VLM Parser' : 'Local QR + OCR'}
            </span>
          </div>

          {result.mismatch.hasMismatch && (
            <div role="alert" className="rounded-xl border p-3 text-sm font-bold" style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution-border)' }}>
              <p>{strings.mismatchWarn}</p>
              <ul className="font-mono-tabular mt-1 list-disc pl-5 text-xs">
                {result.mismatch.mismatches.map((m) => (
                  <li key={m.field}>
                    {m.field}: QR {m.qrValue} ≠ Print {m.ocrValue}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <dl className="font-mono-tabular grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            {[
              ['GTIN / UID', result.qrFields?.gtin_or_uid],
              ['Batch No.', result.parsed.batch_no],
              ['Mfg Date', result.parsed.mfg_date],
              ['Expiry Date', result.parsed.expiry_date],
              ['CIR Reg No.', result.parsed.cir_reg_no],
              ['Formulation', result.parsed.formulation]
            ].map(([label, val]) => (
              <div key={String(label)} className="surface-subtle rounded-xl p-2.5">
                <dt className="font-sans text-[10px] font-bold uppercase" style={{ color: 'var(--ink-muted)' }}>{label}</dt>
                <dd className="mt-0.5 break-all font-bold">{val || '—'}</dd>
              </div>
            ))}
          </dl>

          {result.matchedProduct && (
            <button
              type="button"
              onClick={() =>
                onResolved({
                  product: result.matchedProduct!,
                  batchNo: result.parsed.batch_no,
                  expiryDate: result.parsed.expiry_date,
                  mismatchWarning: result.mismatch.hasMismatch ? strings.mismatchWarn : null
                })
              }
              className="btn-tactile-safe tap-56 w-full rounded-2xl text-[15px] font-extrabold"
            >
              Open Dosage &amp; Inline Weather Check
            </button>
          )}
        </section>
      )}

      {/* Test QR Integrity Samples */}
      <section className="space-y-2">
        <h3 className="px-1 text-xs font-extrabold uppercase tracking-[0.06em]" style={{ color: 'var(--ink-muted)' }}>
          Quick Integrity Test QRs
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {DEMO_QR_TESTS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => runDemo(d.payload, d.ocrMock)}
              className="surface-card rounded-2xl p-3 text-left transition hover:-translate-y-[1px]"
            >
              <div
                className="text-[13px] font-extrabold"
                style={{
                  color: d.tone === 'safe' ? 'var(--safe)' : d.tone === 'danger' ? 'var(--danger)' : 'var(--caution)'
                }}
              >
                {d.label}
              </div>
              <div className="mt-0.5 text-[11px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                {d.sub}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
