import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CloudSun,
  Home,
  Mic,
  MicOff,
  Moon,
  PhoneCall,
  QrCode,
  Search,
  Settings,
  ShieldBan,
  ShieldCheck,
  Sprout,
  Sun,
  X
} from 'lucide-react';
import type {
  LangCode,
  NavTab,
  Product,
  SprayDiaryEntry,
  ThemeMode,
  VerifiedDatabase,
  WeatherPayload
} from './types/spray';
import { LANG_META, UI_STRINGS } from './lib/i18n';
import {
  deleteDiaryEntry,
  loadDiaryEntries,
  readAvatarGender,
  readDistrictId,
  readLang,
  readLangChosen,
  readTheme,
  markLangChosen,
  saveAvatarGender,
  saveDiaryEntry,
  saveLang,
  saveTheme
} from './lib/storage';
import { findProducts, normalize, parseUtterance } from './lib/dosage';
import { fetchWeatherForecast } from './lib/weather';
import { speakAdvisory, stopSpeaking } from './lib/voice';
import { startVoiceCapture, type VoiceCaptureController } from './lib/mic';
import {
  forgetGeniffyMemory,
  getGeniffyStatus,
  recallGeniffyMemory,
  readGeniffyConsent,
  rememberSprayDiaryEntry,
  writeGeniffyConsent
} from './lib/geniffy-memory';
import { DosageConfirmCard } from './components/DosageConfirmCard';
import { WeatherDashboard } from './components/WeatherDashboard';
import { CatalogView } from './components/CatalogView';
import { ScannerView } from './components/ScannerView';
import { DiaryView } from './components/DiaryView';
import { KisanAvatar, type AvatarGender, type AvatarState } from './components/KisanAvatar';
import { LanguageGate } from './components/LanguageGate';

function getGreeting(lang: LangCode): string {
  const h = new Date().getHours();
  if (lang === 'bn') return h < 12 ? 'সুপ্রভাত' : h < 17 ? 'শুভ দুপুর' : 'শুভ সন্ধ্যা';
  if (lang === 'hi') return h < 12 ? 'सुप्रभात' : h < 17 ? 'नमस्कार' : 'शुभ संध्या';
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function App() {
  const [lang, setLang] = useState<LangCode>(() => readLang());
  const [langChosen, setLangChosen] = useState<boolean>(() => readLangChosen());
  const [theme, setTheme] = useState<ThemeMode>(() => readTheme());
  const [avatarGender, setAvatarGender] = useState<AvatarGender>(() => readAvatarGender());
  const [tab, setTab] = useState<NavTab>('home');
  const [online, setOnline] = useState<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [db, setDb] = useState<VerifiedDatabase | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [diary, setDiary] = useState<SprayDiaryEntry[]>([]);
  const [geniffyConfigured, setGeniffyConfigured] = useState(false);
  const [geniffyConsent, setGeniffyConsent] = useState<boolean>(() => readGeniffyConsent());
  const [geniffyRecallText, setGeniffyRecallText] = useState<string | null>(null);
  const [geniffyRecallBusy, setGeniffyRecallBusy] = useState(false);

  const [weather, setWeather] = useState<WeatherPayload | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [districtId, setDistrictId] = useState<string>(() => readDistrictId() || 'hooghly');

  const [searchInput, setSearchInput] = useState('');
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const captureRef = useRef<VoiceCaptureController | null>(null);

  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [activeCrop, setActiveCrop] = useState('Potato');
  const [activePest, setActivePest] = useState<string | null>(null);
  const [tankLiters, setTankLiters] = useState(15);
  const [activeBatch, setActiveBatch] = useState<string | null>(null);
  const [activeExpiry, setActiveExpiry] = useState<string | null>(null);
  const [activeMismatch, setActiveMismatch] = useState<string | null>(null);

  const strings = UI_STRINGS[lang];

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
    saveLang(lang);
  }, [lang]);

  useEffect(() => {
    saveAvatarGender(avatarGender);
  }, [avatarGender]);

  useEffect(() => {
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getGeniffyStatus().then((configured) => {
      if (active) setGeniffyConfigured(configured);
    });
    (async () => {
      try {
        const res = await fetch('/data/verified-pesticides.json');
        if (res.ok) {
          const json = (await res.json()) as VerifiedDatabase;
          if (active && Array.isArray(json.products)) {
            setDb(json);
            setProducts(json.products);
          }
        }
      } catch {
        /* offline shell handles cached dataset */
      }
      const savedDiary = await loadDiaryEntries();
      if (active) setDiary(savedDiary);
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadWeather = useCallback(
    async (opts?: { districtId?: string; forceGps?: boolean }) => {
      setWeatherLoading(true);
      try {
        const payload = await fetchWeatherForecast({
          districtId: opts?.districtId,
          forceGps: opts?.forceGps,
          lang
        });
        setWeather(payload);
      } finally {
        setWeatherLoading(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    loadWeather({ districtId });
  }, [districtId, loadWeather]);

  useEffect(() => {
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => {
    return () => {
      captureRef.current?.cancel();
      stopSpeaking();
    };
  }, []);

  const handleSpeak = useCallback(
    async (text: string, clipId?: string) => {
      await speakAdvisory({
        text,
        lang,
        gender: avatarGender,
        clipId,
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false)
      });
    },
    [lang, avatarGender]
  );

  const handleSelectLanguage = useCallback(
    (code: LangCode) => {
      setLang(code);
      saveLang(code);
      markLangChosen();
      setLangChosen(true);
      void speakAdvisory({
        text: UI_STRINGS[code].appName,
        lang: code,
        gender: avatarGender,
        clipId: 'ui_greeting',
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false)
      });
    },
    [avatarGender]
  );

  const handleStopSpeak = useCallback(() => {
    stopSpeaking();
    setSpeaking(false);
  }, []);

  const searchMatches = useMemo(() => {
    const q = normalize(searchInput);
    if (!q || !products.length) return [];
    const direct = products.filter((p) => {
      const hay = normalize([
        p.brand,
        ...(p.popular_brands || []),
        p.active_ingredient,
        ...Object.values(p.local_aliases || {}).flat()
      ].join(' '));
      return q.split(' ').filter(Boolean).every((t) => hay.includes(t));
    });
    if (direct.length) return direct.slice(0, 6);
    const fuzzy = findProducts(searchInput, products);
    return fuzzy?.product ? [fuzzy.product as Product] : (fuzzy?.candidates || []).slice(0, 6);
  }, [searchInput, products]);

  const openProductCard = useCallback((
    p: Product,
    opts?: { crop?: string; pest?: string | null; tank?: number; batchNo?: string | null; expiryDate?: string | null; mismatchWarning?: string | null }
  ) => {
    setActiveProduct(p);
    setActiveCrop(opts?.crop || p.approved_crops?.[0]?.crop || 'Potato');
    setActivePest(opts?.pest ?? null);
    if (opts?.tank && opts.tank >= 1 && opts.tank <= 200) setTankLiters(opts.tank);
    setActiveBatch(opts?.batchNo ?? null);
    setActiveExpiry(opts?.expiryDate ?? null);
    setActiveMismatch(opts?.mismatchWarning ?? null);
    setTab('home');
    setThinking(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const applyUtterance = useCallback((text: string, catalog: Product[] = products) => {
    setSearchInput(text);
    setVoiceFeedback(null);
    if (!catalog.length) {
      setPendingQuery(text);
      setThinking(true);
      return;
    }
    setPendingQuery(null);
    setThinking(true);
    const parsed = parseUtterance(text, catalog);
    if (parsed?.product) {
      openProductCard(parsed.product as Product, {
        crop: parsed.crop || undefined,
        pest: parsed.pest || null,
        tank: parsed.tank || undefined
      });
    } else if (parsed?.candidates?.length) {
      setThinking(false);
      setVoiceFeedback(`Found ${parsed.candidates.length} possible matches — tap the right bottle below.`);
    } else {
      const fallback = findProducts(text, catalog);
      if (fallback?.product) {
        openProductCard(fallback.product as Product);
      } else {
        setThinking(false);
        setVoiceFeedback('Not found in our pilot list. Try a brand name, scan the QR, or call 1800-180-1551.');
      }
    }
  }, [products, openProductCard]);

  useEffect(() => {
    if (pendingQuery && products.length > 0) {
      applyUtterance(pendingQuery, products);
    }
  }, [pendingQuery, products, applyUtterance]);

  const toggleVoice = async () => {
    handleStopSpeak();
    if (listening && captureRef.current) {
      captureRef.current.stop();
      captureRef.current = null;
      setListening(false);
      setMicLevel(0);
      return;
    }
    setVoiceFeedback(null);
    setListening(true);
    const ctrl = await startVoiceCapture({
      speechCode: LANG_META[lang].speechCode,
      onLevel: (lvl) => setMicLevel(lvl),
      onTranscribing: () => {
        setListening(false);
        setMicLevel(0);
        setThinking(true);
      },
      onTranscript: (text) => {
        captureRef.current = null;
        setListening(false);
        setMicLevel(0);
        applyUtterance(text);
      },
      onError: (msg) => {
        captureRef.current = null;
        setListening(false);
        setMicLevel(0);
        setThinking(false);
        setVoiceFeedback(msg);
      }
    });
    if (!ctrl) {
      setListening(false);
      setMicLevel(0);
    } else {
      captureRef.current = ctrl;
    }
  };

  const avatarState: AvatarState = listening
    ? 'listening'
    : thinking
      ? 'thinking'
      : speaking
        ? 'speaking'
        : 'idle';

  const avatarStatusText = listening
    ? 'Listening… speak now'
    : thinking
      ? 'Checking verified label…'
      : speaking
        ? 'Speaking… tap to stop'
        : 'Tap avatar to speak';

  const handleSaveDiary = async (entry: SprayDiaryEntry) => {
    const next = await saveDiaryEntry(entry);
    setDiary(next);
    if (geniffyConfigured && geniffyConsent && entry.status === 'sprayed') {
      void rememberSprayDiaryEntry(entry);
    }
  };

  const handleGeniffyConsentChange = (enabled: boolean) => {
    writeGeniffyConsent(enabled);
    setGeniffyConsent(enabled);
  };

  const handleForgetGeniffyMemory = async () => {
    if (!window.confirm('Delete your online Geniffy farm memory? Your local Spray Diary will stay on this phone.')) return;
    const deleted = await forgetGeniffyMemory();
    if (deleted) {
      handleGeniffyConsentChange(false);
      setGeniffyRecallText(null);
    }
  };

  const handleRecallGeniffyMemory = async () => {
    setGeniffyRecallBusy(true);
    const text = await recallGeniffyMemory();
    setGeniffyRecallText(text || strings.memoryEmpty);
    setGeniffyRecallBusy(false);
  };

  const handleDeleteDiary = async (id: string) => {
    const next = await deleteDiaryEntry(id);
    setDiary(next);
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
    { id: 'home', label: strings.navHome, icon: Home },
    { id: 'scan', label: strings.navScan, icon: QrCode },
    { id: 'catalog', label: strings.navCatalog, icon: Sprout },
    { id: 'weather', label: strings.navWeather, icon: CloudSun },
    { id: 'diary', label: strings.navDiary, icon: BookOpen }
  ];

  const quickExamples = [
    { title: 'Dithane M-45 · Potato (15L)', sub: 'Safe fungicide check', query: 'Dithane Potato 15 liter', tone: 'safe' as const },
    { title: 'Coragen · Tomato (16L)', sub: 'Borer dose & waiting days', query: 'Coragen Tomato 16 liter', tone: 'safe' as const },
    { title: 'Paraquat · Ban Check', sub: 'Hard-block safety demo', query: 'Paraquat 15 liter', tone: 'danger' as const },
    { title: 'Monocrotophos · Alert', sub: 'Zero-dose alert demo', query: 'Monocrotophos 15 liter', tone: 'danger' as const }
  ];

  const weatherBadgeStyle =
    weather?.verdictLevel === 'green'
      ? { bg: 'var(--safe-soft)', color: 'var(--safe)', border: 'var(--safe-border)' }
      : weather?.verdictLevel === 'red'
        ? { bg: 'var(--danger-soft)', color: 'var(--danger)', border: 'var(--danger-border)' }
        : { bg: 'var(--caution-soft)', color: 'var(--caution)', border: 'var(--caution-border)' };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh" style={{ color: 'var(--ink-primary)' }}>
        {/* Refined Sticky Header */}
        <header
          className="sticky top-0 z-40 border-b backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 90%, transparent)',
            borderColor: 'var(--border-color)'
          }}
        >
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveProduct(null);
                setTab('home');
              }}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <img
                src="/brand/spray-sathi-mark.png"
                alt="Spray Sathi"
                width={34}
                height={34}
                className="h-8.5 w-8.5 shrink-0 rounded-xl border"
                style={{ borderColor: 'var(--border-color)' }}
              />
              <div className="min-w-0">
                <div className="truncate text-[17px] font-extrabold tracking-[-0.02em] leading-none">
                  {strings.appName}
                </div>
                <span
                  className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold leading-none"
                  style={{ color: online ? 'var(--ink-muted)' : 'var(--caution)' }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: online ? 'var(--safe)' : 'var(--caution)' }}
                  />
                  {online ? strings.offlineReady : strings.offlineMode}
                </span>
              </div>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="tap-48 flex items-center justify-center rounded-full border transition hover:opacity-90"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-card)', color: 'var(--ink-primary)' }}
                aria-label={strings.settings}
              >
                <Settings className="h-[19px] w-[19px]" strokeWidth={1.9} />
              </button>
              <a
                href="tel:108"
                className="tap-48 inline-flex items-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold tracking-wide text-white shadow-sm transition active:scale-95"
                style={{ backgroundColor: 'var(--danger)' }}
              >
                <PhoneCall className="h-3.5 w-3.5" strokeWidth={2.3} />
                <span>108</span>
              </a>
            </div>
          </div>
        </header>

        {/* Main Content Container (centered mobile column, split 2-col on desktop) */}
        <main className="safe-pb-nav mx-auto w-full max-w-5xl px-4 pt-4 sm:pt-6">
          {tab === 'home' && (
            !activeProduct ? (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[400px_1fr] lg:items-start">
                {/* LEFT / HERO: Kisan Sathi Avatar + Tactile Voice Assistant */}
                <section className="surface-card flex flex-col items-center space-y-4 rounded-[30px] p-5 text-center sm:p-6">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wide"
                      style={{ backgroundColor: 'var(--safe-soft)', borderColor: 'var(--safe-border)', color: 'var(--safe)' }}
                    >
                      <ShieldCheck className="h-3 w-3" strokeWidth={2.3} />
                      Pilot Verified
                    </span>
                    <div
                      className="inline-flex rounded-full border p-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)' }}
                      role="group"
                      aria-label="Voice assistant persona"
                    >
                      {(['female', 'male'] as AvatarGender[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setAvatarGender(g)}
                          className="rounded-full px-2.5 py-1 transition"
                          style={{
                            backgroundColor: avatarGender === g ? 'var(--bg-card)' : 'transparent',
                            color: avatarGender === g ? 'var(--safe)' : 'var(--ink-muted)'
                          }}
                        >
                          {g === 'female' ? 'Didi' : 'Dada'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Iconic Kisan Sathi Avatar */}
                  <KisanAvatar
                    state={avatarState}
                    gender={avatarGender}
                    size="hero"
                    micLevel={micLevel}
                    statusText={avatarStatusText}
                    onClick={() => (speaking ? handleStopSpeak() : void toggleVoice())}
                    ariaLabel={listening ? 'Stop listening' : 'Tap to speak to Spray Sathi'}
                  />

                  <div className="space-y-1">
                    <h1 className="text-[26px] font-extrabold tracking-[-0.03em] leading-tight">
                      {getGreeting(lang)}.
                    </h1>
                    <p className="mx-auto max-w-[290px] text-[14px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                      Say your medicine, crop &amp; tank size — e.g. <em>&ldquo;Dithane potato 15 liter&rdquo;</em>.
                    </p>
                  </div>

                  {/* Big Tactile Hero Voice Button */}
                  <button
                    type="button"
                    data-testid="hero-voice-btn"
                    onClick={toggleVoice}
                    className={`${listening ? 'btn-tactile-danger' : 'btn-tactile-safe'} tap-56 relative flex w-full items-center justify-center gap-2.5 rounded-2xl px-6 text-[16px] font-extrabold`}
                  >
                    {listening ? <MicOff className="h-5 w-5" strokeWidth={2.3} /> : <Mic className="h-5 w-5" strokeWidth={2.3} />}
                    <span>{listening ? strings.listening : strings.speakPrompt}</span>
                  </button>

                  {/* Secondary Scan Bottle + Browse Actions */}
                  <div className="grid w-full grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setTab('scan')}
                      className="btn-tactile-ghost tap-48 flex items-center justify-center gap-1.5 rounded-2xl px-3 text-[13px] font-extrabold"
                    >
                      <QrCode className="h-4 w-4 shrink-0" style={{ color: 'var(--safe)' }} strokeWidth={2.2} />
                      <span>Scan QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('catalog')}
                      className="btn-tactile-ghost tap-48 flex items-center justify-center gap-1.5 rounded-2xl px-3 text-[13px] font-extrabold"
                    >
                      <Sprout className="h-4 w-4 shrink-0" style={{ color: 'var(--safe)' }} strokeWidth={2.2} />
                      <span>By Crop</span>
                    </button>
                  </div>

                  {/* Quiet Manual Search Fallback */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (searchInput.trim()) applyUtterance(searchInput.trim());
                    }}
                    className="flex w-full items-center gap-2 rounded-2xl border px-3 py-1 transition-colors focus-within:border-[var(--safe)]"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-color)' }}
                  >
                    <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-muted)' }} />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => {
                        setSearchInput(e.target.value);
                        setVoiceFeedback(null);
                      }}
                      placeholder={strings.searchPlaceholder}
                      className="min-h-[40px] min-w-0 flex-1 bg-transparent text-[14px] font-medium outline-none placeholder:text-[var(--ink-muted)]"
                      style={{ color: 'var(--ink-primary)' }}
                    />
                  </form>

                  {voiceFeedback && (
                    <p
                      className="w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold"
                      style={{ backgroundColor: 'var(--caution-soft)', borderColor: 'var(--caution-border)', color: 'var(--ink-primary)' }}
                    >
                      {voiceFeedback}
                    </p>
                  )}

                  {searchMatches.length > 0 && (
                    <div className="w-full divide-y overflow-hidden rounded-2xl border text-left" style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-canvas)' }}>
                      {searchMatches.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => openProductCard(p)}
                          className="tap-48 flex w-full items-center justify-between px-3.5 py-2.5 text-left transition hover:bg-[var(--bg-subtle)]"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[14px] font-bold">{p.brand}</div>
                            <div className="truncate text-[11px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                              {p.active_ingredient}
                            </div>
                          </div>
                          <ArrowRight className="ml-2 h-4 w-4 shrink-0" style={{ color: 'var(--safe)' }} />
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* RIGHT COLUMN: Live Weather + Quick Safety Checks + 3-Step Strip */}
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setTab('weather')}
                    className="surface-card flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left transition hover:-translate-y-[1px]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border"
                        style={{ backgroundColor: 'var(--weather-soft)', borderColor: 'var(--weather-border)', color: 'var(--weather)' }}
                      >
                        <CloudSun className="h-6 w-6" strokeWidth={2} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[15px] font-extrabold">
                            {weather ? weather.locationLabel : 'Local Spray Weather'}
                          </span>
                          {weather && (
                            <span
                              className="rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                              style={{ backgroundColor: weatherBadgeStyle.bg, color: weatherBadgeStyle.color, borderColor: weatherBadgeStyle.border }}
                            >
                              {weather.verdict}
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tabular text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
                          {weather
                            ? `${weather.current.tempC != null ? `${Math.round(weather.current.tempC)}°C · ` : ''}${Math.round(weather.current.windKmh)} km/h · ${weather.current.rainProbNext4h}% rain`
                            : '7-day spray windows'}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-muted)' }} />
                  </button>

                  <section className="space-y-2.5">
                    <div className="flex items-baseline justify-between px-1">
                      <h2 className="text-[12px] font-extrabold uppercase tracking-[0.06em]" style={{ color: 'var(--ink-muted)' }}>
                        Quick Safety Checks
                      </h2>
                      {db && (
                        <span className="font-mono-tabular text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                          {db.products.length} pilot records
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {quickExamples.map((ex) => {
                        const isDanger = ex.tone === 'danger';
                        return (
                          <button
                            key={ex.title}
                            type="button"
                            onClick={() => applyUtterance(ex.query)}
                            className="surface-card flex items-center gap-3 rounded-2xl p-3.5 text-left transition hover:-translate-y-[1px] active:scale-[0.99]"
                          >
                            <div
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                              style={{
                                backgroundColor: isDanger ? 'var(--danger-soft)' : 'var(--safe-soft)',
                                color: isDanger ? 'var(--danger)' : 'var(--safe)'
                              }}
                            >
                              {isDanger ? <ShieldBan className="h-5 w-5" strokeWidth={2.2} /> : <CheckCircle2 className="h-5 w-5" strokeWidth={2.2} />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[14px] font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                                {ex.title}
                              </div>
                              <div className="truncate text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
                                {ex.sub}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <section className="surface-subtle grid grid-cols-3 gap-2 rounded-2xl p-3.5 text-center">
                    {[
                      { num: '1', label: 'Speak or scan bottle' },
                      { num: '2', label: 'Inline weather check' },
                      { num: '3', label: 'Exact tank caps' }
                    ].map((s) => (
                      <div key={s.num} className="space-y-1">
                        <span
                          className="font-mono-tabular mx-auto flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold"
                          style={{ backgroundColor: 'var(--bg-card)', color: 'var(--safe)', border: '1px solid var(--border-color)' }}
                        >
                          {s.num}
                        </span>
                        <p className="text-[11px] font-bold leading-tight" style={{ color: 'var(--ink-secondary)' }}>
                          {s.label}
                        </p>
                      </div>
                    ))}
                  </section>

                  <p className="px-1 text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    {strings.pilotBadge} — {strings.verifyLabelNote}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-2xl">
                <DosageConfirmCard
                  product={activeProduct}
                  allProducts={products}
                  crop={activeCrop}
                  pest={activePest}
                  tankLiters={tankLiters}
                  onCropChange={setActiveCrop}
                  onTankChange={setTankLiters}
                  batchNo={activeBatch}
                  expiryDate={activeExpiry}
                  mismatchWarning={activeMismatch}
                  weather={weather}
                  weatherLoading={weatherLoading}
                  diary={diary}
                  lang={lang}
                  strings={strings}
                  avatarGender={avatarGender}
                  speaking={speaking}
                  onSpeak={handleSpeak}
                  onStopSpeak={handleStopSpeak}
                  onSaveDiary={handleSaveDiary}
                  onOpenWeatherTab={() => setTab('weather')}
                  onSwitchProduct={(alt) => openProductCard(alt, { crop: activeCrop, tank: tankLiters })}
                  onClear={() => {
                    handleStopSpeak();
                    setActiveProduct(null);
                    setActiveBatch(null);
                    setActiveExpiry(null);
                    setActiveMismatch(null);
                  }}
                />
              </div>
            )
          )}

          {tab === 'scan' && (
            <div className="mx-auto max-w-2xl">
              <ScannerView
                products={products}
                strings={strings}
                onResolved={({ product, batchNo, expiryDate, mismatchWarning }) =>
                  openProductCard(product, { batchNo, expiryDate, mismatchWarning })
                }
                onJumpManualSearch={() => {
                  setActiveProduct(null);
                  setTab('home');
                }}
              />
            </div>
          )}

          {tab === 'catalog' && (
            <CatalogView
              products={products}
              strings={strings}
              onSelectForDose={(p, crop) => openProductCard(p, { crop })}
            />
          )}

          {tab === 'weather' && (
            <div className="mx-auto max-w-3xl">
              <WeatherDashboard
                weather={weather}
                loading={weatherLoading}
                districtId={districtId}
                onSelectDistrict={(id) => {
                  setDistrictId(id);
                  loadWeather({ districtId: id });
                }}
                onUseGps={() => {
                  setDistrictId('gps');
                  loadWeather({ forceGps: true });
                }}
                onRefresh={() => loadWeather({ districtId, forceGps: districtId === 'gps' })}
                strings={strings}
              />
            </div>
          )}

          {tab === 'diary' && (
            <div className="mx-auto max-w-2xl">
              <DiaryView
                entries={diary}
                strings={strings}
                onDelete={handleDeleteDiary}
                memoryConfigured={geniffyConfigured}
                memoryConsent={geniffyConsent}
                onMemoryConsentChange={handleGeniffyConsentChange}
                onForgetMemory={handleForgetGeniffyMemory}
                onRecallMemory={handleRecallGeniffyMemory}
                memoryRecallText={geniffyRecallText}
                memoryRecallBusy={geniffyRecallBusy}
              />
            </div>
          )}
        </main>

        {/* Floating Quick-Voice Mic Orb on secondary tabs (always 1 tap away!) */}
        {tab !== 'home' && (
          <button
            type="button"
            onClick={() => {
              setActiveProduct(null);
              setTab('home');
              toggleVoice();
            }}
            aria-label="Speak to Spray Sathi"
            className="btn-tactile-safe fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition hover:scale-105"
            style={{ bottom: 'calc(var(--nav-h) + 18px + env(safe-area-inset-bottom))' }}
          >
            <Mic className="h-6 w-6" strokeWidth={2.3} />
          </button>
        )}

        {/* Elevated Pill-Style Bottom Navigation */}
        <nav
          data-testid="bottom-nav"
          aria-label="Primary navigation"
          className="bottom-nav-safe fixed bottom-0 left-0 right-0 z-40 border-t px-1 pt-1.5 backdrop-blur-lg"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-card) 94%, transparent)',
            borderColor: 'var(--border-color)',
            boxShadow: 'var(--shadow-nav)'
          }}
        >
          <div className="mx-auto grid h-[60px] max-w-3xl grid-cols-5">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] font-bold transition"
                  style={{ color: active ? 'var(--safe)' : 'var(--ink-muted)' }}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="absolute inset-x-0.5 top-0.5 bottom-0.5 rounded-2xl"
                      style={{ backgroundColor: 'var(--safe-soft)' }}
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    />
                  )}
                  <Icon className="relative z-10 h-[21px] w-[21px] shrink-0" strokeWidth={active ? 2.35 : 1.85} />
                  <span className={`relative z-10 truncate ${active ? 'font-extrabold' : 'font-semibold'}`}>{label}</span>
                  {id === 'diary' && diary.length > 0 && (
                    <span
                      className="font-mono-tabular absolute right-2 top-1 z-10 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-white"
                      style={{ backgroundColor: 'var(--safe)' }}
                    >
                      {diary.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Settings Sheet */}
        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4"
              onClick={() => setSettingsOpen(false)}
            >
              <motion.div
                initial={{ y: 36, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 36, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 340, damping: 30 }}
                className="surface-card w-full max-w-md space-y-5 rounded-t-[28px] p-5 sm:rounded-[28px]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-extrabold tracking-[-0.02em]">{strings.settings}</h2>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="tap-48 flex items-center justify-center rounded-full border"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-subtle)' }}
                    aria-label="Close settings"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                    {strings.language}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['en', 'hi', 'bn'] as LangCode[]).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLang(code)}
                        className="tap-48 rounded-2xl border text-sm font-extrabold transition"
                        style={{
                          backgroundColor: lang === code ? 'var(--safe-soft)' : 'var(--bg-canvas)',
                          borderColor: lang === code ? 'var(--safe)' : 'var(--border-color)',
                          color: lang === code ? 'var(--safe)' : 'var(--ink-primary)'
                        }}
                      >
                        {LANG_META[code].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                    Voice Assistant Companion
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['female', 'male'] as AvatarGender[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setAvatarGender(g)}
                        className="tap-48 flex items-center justify-center gap-2 rounded-2xl border text-sm font-extrabold transition"
                        style={{
                          backgroundColor: avatarGender === g ? 'var(--safe-soft)' : 'var(--bg-canvas)',
                          borderColor: avatarGender === g ? 'var(--safe)' : 'var(--border-color)',
                          color: avatarGender === g ? 'var(--safe)' : 'var(--ink-primary)'
                        }}
                      >
                        <img src={`/brand/avatar/${g}-idle.webp`} alt="" className="h-7 w-7 rounded-full object-cover" />
                        <span>{g === 'female' ? 'Didi (Female)' : 'Dada (Male)'}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                  className="btn-tactile-ghost tap-56 flex w-full items-center justify-between rounded-2xl px-4 font-bold"
                >
                  <span className="flex items-center gap-2.5">
                    {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
                    {theme === 'light' ? strings.darkMode : strings.lightMode}
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider"
                    style={{
                      backgroundColor: theme === 'dark' ? 'var(--safe-soft)' : 'var(--bg-subtle)',
                      color: theme === 'dark' ? 'var(--safe)' : 'var(--ink-muted)'
                    }}
                  >
                    {theme === 'light' ? 'Off' : 'On'}
                  </span>
                </button>

                <div className="flex flex-wrap gap-2 border-t pt-4 text-xs font-bold" style={{ borderColor: 'var(--border-color)' }}>
                  <a href="/about" className="rounded-full border px-3 py-2 transition hover:bg-[var(--bg-subtle)]" style={{ borderColor: 'var(--border-color)' }}>
                    About &amp; Pilot Data
                  </a>
                  <a href="/demo-labels" className="rounded-full border px-3 py-2 transition hover:bg-[var(--bg-subtle)]" style={{ borderColor: 'var(--border-color)' }}>
                    Printable QR Labels
                  </a>
                  <a href="/whatsapp" className="rounded-full border px-3 py-2 transition hover:bg-[var(--bg-subtle)]" style={{ borderColor: 'var(--border-color)' }}>
                    WhatsApp Simulator
                  </a>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* First-Run 1-Tap Language Gate */}
        {!langChosen && <LanguageGate gender={avatarGender} onSelect={handleSelectLanguage} />}
      </div>
    </MotionConfig>
  );
}

export default App;
