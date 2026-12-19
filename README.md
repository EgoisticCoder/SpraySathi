# Spray Sathi

Spray Sathi is a voice-first crop-spraying decision-support app for smallholder farmers in India. It supports **Hindi**, **Hinglish**, and **English**, leads with familiar Indian brand names, uses plain-language safety and weather signals, and keeps **0% LLM dosage math** — every dose, tank mix, and ban check runs deterministically from verified local data.

## What it does

- **Brand-first lookup & tank dosing:** Find supported crops and pesticides by familiar brand name (with active ingredient shown beneath), calculate label-based doses for standard tank sizes (`10L`, `15L`, `16L`, `20L`), and show physical bottle-cap / spoon measures alongside exact metric values.
- **Optional field-size scaler:** Estimate total tanks and product quantity for common local areas (`½ Bigha`, `1 Bigha`, `½ Acre`, `1 Acre`).
- **Deterministic safety & tank-mix rules:** Enforces banned-chemical and crop-conditional stop screens, flags repeat chemical classes in the Spray Diary to support rotation, and checks 2-chemical compatibility with WALES mixing order.
- **Hands-free voice & offline PWA audio:** Uses Sarvam STT (`saaras:v4`) and TTS (`bulbul:v4-flash`) when online, with automatic confirmation listening, cache-first offline audio playback, and instant fallback to quick chips, crops, and offline QR scanning when connectivity drops.
- **QR scanning, bottle-label OCR & leaf triage:** Reads offline `SS1|` prop QRs and parses supported manufacturer URL tokens, extracts printed active-ingredient lines from uploaded or captured bottle photos into the deterministic matcher, and provides optional leaf-photo clues.
- **Server-backed spray-window weather:** Uses Open-Meteo via `GET /api/weather` (no API key required) to compute a `SPRAY NOW` / `CAUTION` / `DO NOT SPRAY` verdict with rain, wind, daytime pollinator warnings, district fallback chips, and offline caching.
- **Spray Diary & optional long-term farm memory:** Stores spray logs, waiting-period (PHI) dates, and reminders locally, with optional **Geniffy** long-term memory sync (`POST /api/memory/save`, `/briefing`, `/correct`) per anonymous farmer ID to remember plots, tank sizes, past sprays, and corrections across sessions.
- **WhatsApp bot parity (optional Twilio):** Routes incoming WhatsApp text, voice notes, and bottle photos through the same deterministic matcher, ban guards, and tank-mix checker via `POST /api/whatsapp/webhook` (zero heavy Twilio SDK required; app runs cleanly if Twilio is unset).

The reference dataset is intentionally bounded. If a crop, pest, or product is not supported, Spray Sathi refuses to guess and directs the user to the printed label and the **Kisan Call Centre (`1800-180-1551`)**.

## Reference data & verification

From [data/safety-stats.json](data/safety-stats.json):

- **35** verified pesticide products
- **119** crop–product combinations
- **5** banned-product guards
- **11** crop-conditional product restrictions
- **42** tank-mix rules
- **93/93** automated tests passing (`npm test`)

These counts reflect the project's data and code tests; they do not mean every product, label amendment, or field condition is covered.

## Important limits

- Field-size calculations are estimates. Local units such as bigha vary by region — confirm water volume and dose on the printed label.
- QR scanning does not support every manufacturer format and cannot prove a bottle is genuine. When a QR cannot be resolved locally, verify the printed label.
- Leaf-photo clues can be wrong when symptoms overlap; they are not a confirmed diagnosis.
- Timed harvest/re-entry reminders surface when the app is open (or on next open) and via browser notifications only if the user opts in.
- The app does not provide verified live local pesticide prices or guaranteed rupee-savings estimates.
- Automated tests do not replace field trials or independent agronomy and regulatory review.

## Run locally

Requires **Node.js 20.12** or newer.

```sh
npm install
cp .env.example .env
npm start
```

Open <http://localhost:4173>. Microphone and camera APIs require `localhost` or HTTPS. Core dosing, safety guards, QR decoding, Spray Diary, and Open-Meteo weather work without paid API keys; voice, vision, news, long-term memory, and WhatsApp features activate automatically when their optional keys are set in `.env`.

### Pages

- `/` — Farmer app (pure mobile-first interface)
- `/about` — Product approach, verified data summary, and Indian agriculture updates
- `/judge` — Desktop split-view demo, 4-step mentor audit guide, and live X-Ray console (with Geniffy memory session controls and recent WhatsApp log)
- `/whatsapp` — WhatsApp bot simulator and setup/testing view
- `/demo-labels` — Printable sample QR labels for testing

### Scripts

| Command | Purpose |
| --- | --- |
| `npm start` | Start the local server on `PORT` (default `4173`) |
| `npm test` | Run all 14 automated test files (`node --test tests/*.test.js`) |
| `npm run build:db` | Rebuild verified pesticide JSON from source CSV |
| `npm run stats` | Sync `data/safety-stats.json` with current DB and test counts |
| `npm run warm:tts` | Pre-generate compact offline MP3 prompts and `data/offline-audio-manifest.json` |

## API endpoints

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Server version, uptime, provider status, and active model names |
| `GET /api/weather?lat=...&lon=...` | Live Open-Meteo forecast and deterministic spray-window verdict (defaults to Hooghly, WB) |
| `GET /api/memory/status` | Reports `{ configured }` for Geniffy without exposing the API key |
| `POST /api/memory/save` | Save a dated spray event to the farmer's isolated Geniffy space |
| `POST /api/memory/briefing` | Retrieve past sprays, preferred tank size, and active waiting periods |
| `POST /api/memory/correct` | Record a correction (cancelled spray, changed crop/plot, or updated tank size) |
| `GET /api/tts` / `POST /api/stt` | Sarvam TTS (`bulbul:v4-flash`) and STT (`saaras:v4`) proxies with diagnostics |
| `POST /api/vision` / `POST /api/vision/leaf-triage` | Groq Vision bottle-label OCR and optional leaf-photo clues |
| `GET /api/news` / `GET /api/search` | India-filtered agriculture updates via Tavily |
| `POST /api/whatsapp/webhook` | Twilio WhatsApp webhook (text, audio voice notes, and bottle images) |
| `POST /api/whatsapp/simulate` | Local deterministic WhatsApp simulator (no Twilio required) |
| `GET /api/whatsapp/info` / `GET /api/whatsapp/recent` | Bot configuration status and redacted recent webhook events |
| `POST /api/whatsapp/send-test` | Outbound Twilio test helper using `.env` credentials |

Note: `/lib/geniffy-memory.js` is strictly server-side and returns `404` if requested directly. The Service Worker (`sw.js`) bypasses caching for `/api/weather` and `/api/memory/*`.

## Optional server-side environment variables

Copy `.env.example` to `.env` and fill only the integrations you need:

| Variable | Purpose |
| --- | --- |
| `SARVAM_API_KEY` | Online speech recognition and speech playback |
| `SARVAM_TTS_MODEL` | Defaults to `bulbul:v4-flash` |
| `SARVAM_STT_MODEL` | Defaults to `saaras:v4` |
| `GROQ_API_KEY` | Bottle-label OCR and optional leaf-photo triage |
| `GROQ_VISION_MODEL` | Defaults to `qwen/qwen3.8-27b` |
| `TAVILY_API_KEY` | Indian agriculture search and headlines |
| `GENIFFY_API_KEY` | Optional long-term farm memory (falls back cleanly to local Spray Diary) |
| `TWILIO_ACCOUNT_SID` | Optional Twilio WhatsApp account SID |
| `TWILIO_AUTH_TOKEN` | Optional Twilio WhatsApp auth token |
| `TWILIO_WHATSAPP_FROM` | Optional Twilio WhatsApp sender (e.g. `whatsapp:+...`) |
| `TWILIO_CONTENT_SID` | Optional approved trial template SID fallback |
| `TWILIO_REPLY_MODE` | `rest` (default, for Twilio REST replies) or `twiml` |
| `PORT` | Local HTTP port (default `4173`) |

Keep `.env` private. Never place API keys in browser code or commit `.env` to GitHub. When deploying on Vercel (`vercel.json`), configure the same variables in your project settings.

## Key modules

- `server.js` — Node HTTP server & Vercel serverless entry point (static assets + API routes)
- `lib/matcher.js`, `lib/safety-guard.js`, `lib/tank-mix.js`, `lib/resistance.js` — Deterministic matching, ban checks, WALES mixing order, and class-rotation logic
- `lib/weather-service.js`, `js/weather.js` — Server-side Open-Meteo integration, spray-window verdict, and client fallback/caching
- `lib/geniffy-memory.js`, `js/diary.js`, `js/storage.js` — Isolated server-side Geniffy memory with 4s timeout and local Spray Diary fallback
- `lib/tts-normalizer.js`, `js/voice.js`, `js/audio-fx.js`, `sw.js` — Speech normalization, hands-free voice loop, chimes/haptics, and offline caching
- `lib/whatsapp-bot.js` — Deterministic WhatsApp query router and message formatter
- `tests/` — 14 test suites covering dosage math, safety red-teaming, mentor stress cases, localization, QR scanning, tank mixing, weather verdicts, Geniffy fallback, and WhatsApp parity

## Safety

Spray Sathi is decision-support software, not a pesticide label, medical/diagnostic tool, or substitute for a qualified agriculture professional. Always follow the printed product label, wear required protective equipment, and contact your local KVK or the **Kisan Call Centre (`1800-180-1551`)** (or **`108`** for emergencies) when uncertain.

## License

MIT. See [LICENSE](LICENSE).
