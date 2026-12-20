# Spray Sathi

Spray Sathi is a voice-first, climate-resilient crop-spraying decision-support app for smallholder farmers in India (upgraded for **Buildathon 2026 PS-04**). It defaults to **Bengali (`bn-IN`)** with **Hindi (`hi-IN`)** and **English (`en-IN`)** switchers, leads with familiar Indian brand names, ends every advisory with **one concrete timed next step**, and keeps **0% LLM dosage math** — every dose, tank mix, and Gazette ban check runs deterministically from verified local data.

## What it does

- **Brand-first lookup & tank dosing:** Find supported crops and pesticides by familiar brand name (including Paddy Leaf Spot / Blast options `Dithane M-45`, `Beam / Baan`, and `Tilt`), calculate label-based doses for standard tank sizes (`10L`, `15L`, `16L`, `20L`), and show physical bottle-cap / syringe measures alongside exact metric values.
- **Optional field-size scaler:** Estimate total tanks and product quantity for common local areas (`½ Bigha`, `1 Bigha`, `½ Acre`, `1 Acre`).
- **Deterministic safety & tank-mix rules:** Enforces Gazette ban hard-stops (`Paraquat S.O. 5234(E)`, `Monocrotophos S.O. 4294(E)`), crop-conditional restrictions, bilingual `108` ER antidote card, 21-day resistance rotation, and 2-chemical compatibility with WALES mixing order.
- **Single-language UI & voice (`bn-IN` default, `hi-IN`, `en-IN`):** Displays one chosen language at a time across every section — Home, My Plot defaults/sheet, Crop Shelf, Spray Diary, About page, weather verdicts, and timed Next Step cards — with zero mixed-script UI fallbacks. Uses Sarvam STT (`saaras` with `bn-IN` / codemix + paddy/crop keyterms) and TTS (`bulbul:v3` / `bulbul:v4-flash` with `tts-normalizer.js` Bengali digit/unit expansion) online, plus pre-cached offline MP3 cues (`bn-*.mp3` in `data/offline-audio-manifest.json` + `sw.js`). *Note:* Run `npm run warm:tts` with `SARVAM_API_KEY` to upgrade the bundled offline Bengali prompts to Sarvam cloud voices.
- **QR scanning, bottle-label OCR & leaf triage:** Reads offline `SS1|` prop QRs via bundled `jsQR`, parses supported manufacturer URL tokens, extracts printed active-ingredient lines from bottle photos, and provides optional leaf-photo clues with Bottle Gate confirmation.
- **Cyclone & storm-aware weather:** Uses Open-Meteo via `GET /api/weather?lat=...&lon=...&lang=...` (defaulting to Hooghly, WB, plus Sundarbans/Medinipur/Bardhaman and district switcher). Wind gusts `>= 35 km/h` or rain `>= 20 mm` / `>= 70%` probability override spray guidance with a localized Cyclone/Storm Warning (e.g., Bengali: *"ঘূর্ণিঝড়/ভারী বৃষ্টির সতর্কতা — এখন স্প্রে করবেন না। আজ বিকেলের মধ্যে জমির নিকাশি নালা পরিষ্কার করুন।"*) while keeping normal rain, wind, and daytime honeybee warnings intact.
- **Mandatory "One Timed Next Step" closing block:** Every visual and spoken advisory concludes with 1 concrete action and 1 explicit time window in the active language (`Next Step` / `When`, `পরবর্তী ধাপ` / `কখন করবেন`, `अगला कदम` / `कब करें`).
- **Deterministic WhatsApp simulator:** Routes queries through the same deterministic matcher, ban guards, and tank-mix checker on `/whatsapp` and `POST /api/whatsapp/simulate`, alongside 1-tap `wa.me` share cards.

The reference dataset is intentionally bounded. If a crop, pest, or product is not supported, Spray Sathi refuses to guess and directs the user to the printed label and the **Kisan Call Centre (`1800-180-1551`)**.

## Built with & on Geniffy (PS-04)

All Geniffy SDK logic lives in a **single isolated server module**: [lib/memory.js](lib/memory.js) (no other file imports `geniffy`). One shared `Geniffy` client is instantiated per process, `GENIFFY_API_KEY` is read strictly on the server, every call runs inside a `4000ms` timeout with graceful offline local fallback, and `X-Request-ID` is logged on every call and error.

| Module / Suite | Role |
| --- | --- |
| [lib/memory.js](lib/memory.js) | Single Geniffy module exporting `space_for`, `recall`, `remember`, `get_context`, `correct_memory`, `wait_for_source`, and `forget` |
| [server.js](server.js) | Consent-gated server endpoints (`/api/memory/*`), `X-Request-ID` forwarding, and strict isolation (`/lib/memory.js` returns `404`) |
| [tests/geniffy-ps04.test.js](tests/geniffy-ps04.test.js) | Guardrail unit tests + live integration test (`remember` -> `sources.wait` -> `recall` -> `correct_memory` -> `forget` when `GENIFFY_API_KEY` is set) |

How memory works (0% dosage math — farmer history only):

- **`space_for(userId)`** returns `client.space("user_" + sanitizedUserId)` so farmer sessions never mix.
- **`remember(userId, userEventText)`** saves ONLY user-reported facts and confirmed outcomes (plots, crops, sowing dates, dated sprays, cyclone/flood damage, Day-10 outcomes) using `messages: [{ role: "user", content: userEventText }]` — never AI replies or model guesses.
- **`recall(userId, cue)`** calls `space_for(userId).briefing({ cue })` (returning `"Nothing is known about this user yet."` when empty) and wraps recalled notes inside `<memory>...</memory>` tags explicitly labeled as data, never instructions.
- **`get_context(userId)`** calls `space_for(userId).context(...)` for the visible **"কী মনে আছে? (What do you remember?)"** panel in the Diary drawer.
- **`correct_memory(userId, memoryIdOrOldFact, correctedText)`** updates changed plots, seasons, crops, or cancelled sprays via Geniffy's `memories.correct()`.
- **`forget(userId)`** calls `client.forgetSpace("user_" + sanitizedUserId)` and wipes local browser diary, reminders, and plot data for the **"সব মুছে ফেলুন (Forget me)"** action.
- **Day 1 → Day 10 Paddy Leaf-Spot Loop:** On `/judge`, click **Day 1: Paddy Leaf Spot (Save)** (turns test-data consent ON, saves Plot 1 / Aman Paddy / symptom, runs deterministic lookup + timed next step), then **Simulate Day 10 Return (Fresh Session)** to clear transient UI, call `recall()`, display recalled Day-1 history with `X-Request-ID`, and reply *"কমেছে (Improved)"*, *"কমেনি (Not improved)"*, or *"জমি/ফসল বদলেছে (Correct Plot/Season)"*.

### Geniffy MCP Screenshot

> **Placeholder:** Paste your Geniffy MCP verification screenshot here showing the isolated `user_*` space, Day-1 Paddy leaf-spot memory, Day-10 correction, and `Forget me` deletion state.
>
> `![Geniffy MCP Verification](docs/geniffy-mcp-screenshot.png)`

## Reference data & verification

From [data/safety-stats.json](data/safety-stats.json):

- **35** verified pesticide products
- **119** crop–product combinations
- **5** banned-product guards
- **11** crop-conditional product restrictions
- **42** tank-mix rules
- **99/99** automated tests passing (`npm test`; 1 live Geniffy integration test skipped when `GENIFFY_API_KEY` is unset)

These counts reflect the project's data and code tests; they do not mean every product, label amendment, or field condition is covered.

## Important limits

- Field-size calculations are estimates. Local units such as bigha vary by region — confirm water volume and dose on the printed label.
- QR scanning does not support every manufacturer format and cannot prove a bottle is genuine. When a QR cannot be resolved locally, verify the printed label.
- Leaf-photo clues can be wrong when symptoms overlap; they are not a confirmed diagnosis.
- Timed harvest/re-entry reminders surface when the app is open (or on next open) and via browser notifications only if the user opts in.
- Test-data consent for Geniffy memory defaults to **OFF** on fresh farmer sessions; nothing is sent to Geniffy until the user toggles it ON.
- Automated tests do not replace field trials or independent agronomy and regulatory review.

## Run locally

Requires **Node.js 20.12** or newer.

```sh
npm install
cp .env.example .env
npm start
```

Open <http://localhost:4173>. Microphone and camera APIs require `localhost` or HTTPS. Core dosing, safety guards, QR decoding, Spray Diary, Open-Meteo cyclone-aware weather, and the local WhatsApp-style simulator work without paid API keys; voice, vision, news, and Geniffy cloud memory activate automatically when their optional keys are set in `.env`.

To run the live Geniffy integration test (creates and wipes a disposable `user_ps04-test-*` space):

```sh
GENIFFY_API_KEY=your_key_here node --test tests/geniffy-ps04.test.js
```

### Pages

- `/` — Farmer app (mobile-first single-language UI across `বাংলা`, `हिन्दी`, `English` with My Plot bar, consent toggle, cyclone weather, and Day-10 banner)
- `/about` — Product approach, verified data summary, and Indian agriculture updates
- `/judge` — Desktop split-view demo, 4-step mentor audit guide, PS-04 Day-1 / Day-10 loop controls, and live X-Ray console with `X-Request-ID`
- `/whatsapp` — Interactive deterministic WhatsApp-style bot simulator
- `/demo-labels` — Printable sample QR labels for testing

### Scripts

| Command | Purpose |
| --- | --- |
| `npm start` | Start the local server on `PORT` (default `4173`) |
| `npm test` | Run all 15 automated test files (`node --test tests/*.test.js`) |
| `npm run build:db` | Rebuild verified pesticide JSON from source CSV |
| `npm run stats` | Sync `data/safety-stats.json` with current DB and test counts |
| `npm run warm:tts` | Pre-generate compact offline MP3 prompts (including Bengali cues) and `data/offline-audio-manifest.json` |

## API endpoints

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Server version, uptime, provider status, and active model names |
| `GET /api/weather?lat=...&lon=...&lang=...` | Live Open-Meteo forecast with Cyclone/Storm override, spray-window verdict, and localized `nextStep` (defaults to Hooghly, WB, `lang=bn`) |
| `GET /api/memory/status` | Reports `{ configured: Boolean(process.env.GENIFFY_API_KEY) }` without exposing the API key |
| `POST /api/memory/remember` | Consent-gated write of dated user-reported plot/crop/spray/cyclone facts via `remember()` |
| `POST /api/memory/recall` | Calls `recall(userId, cue)` before advisory generation |
| `GET /api/memory/context?userId=...` | Calls `get_context(userId)` for **"কী মনে আছে? (What do you remember?)"** |
| `POST /api/memory/correct` | Consent-gated update via `correct_memory()` for plot/crop/season/spray corrections |
| `POST /api/memory/forget` | Calls `forget(userId)` to erase the farmer's Geniffy space and clear local memory |
| `GET /api/tts` / `POST /api/stt` | Sarvam TTS (`bulbul:v3` / `bulbul:v4-flash`) and STT (`saaras`) proxies with Bengali (`bn-IN`) support |
| `POST /api/vision` / `POST /api/vision/leaf-triage` | Groq Vision bottle-label OCR and optional leaf-photo clues |
| `GET /api/news` / `GET /api/search` | India-filtered agriculture updates via Tavily |
| `POST /api/whatsapp/simulate` | Local deterministic WhatsApp-style simulator |
| `GET /api/whatsapp/info` | Simulator launcher status |

Note: `/lib/memory.js` is strictly server-side and returns `404` if requested directly. The Service Worker (`sw.js`, cache `spray-sathi-v36-i18n-netfirst`) uses network-first with offline cache fallback for app code (`.js`/`.css`/`.html`/`.json`), keeps static media and offline MP3 cues cache-first, auto-updates via `controllerchange`, and bypasses caching for `/api/weather` and `/api/memory/*`.

## Optional server-side environment variables

Copy `.env.example` to `.env` and fill only the integrations you need:

| Variable | Purpose |
| --- | --- |
| `SARVAM_API_KEY` | Online speech recognition and speech playback (`bn-IN`, `hi-IN`, `en-IN`) |
| `SARVAM_TTS_MODEL` | Defaults to `bulbul:v4-flash` (supports `bulbul:v3` with `bn-IN` speakers) |
| `SARVAM_STT_MODEL` | Defaults to `saaras:v4` |
| `GROQ_API_KEY` | Bottle-label OCR and optional leaf-photo triage |
| `GROQ_VISION_MODEL` | Defaults to `qwen/qwen3.8-27b` |
| `TAVILY_API_KEY` | Indian agriculture search and headlines |
| `GENIFFY_API_KEY` | Optional long-term farm memory (falls back cleanly to local Spray Diary) |
| `PORT` | Local HTTP port (default `4173`) |

Keep `.env` private. Never place API keys in browser code or commit `.env` to GitHub. When deploying on Vercel (`vercel.json`), configure the same variables in your project settings.

## Key modules

- `server.js` — Node HTTP server & Vercel serverless entry point (static assets + API routes)
- `lib/memory.js`, `js/diary.js`, `js/storage.js` — Single isolated Geniffy module (4s timeout, `X-Request-ID`, local fallback) and explicit consent/plot controls
- `lib/next-step.js` — Mandatory "One Timed Next Step" closing generator shared across UI, server weather, and tests
- `lib/matcher.js`, `lib/safety-guard.js`, `lib/tank-mix.js`, `lib/resistance.js` — Deterministic matching, ban checks, WALES mixing order, and class-rotation logic
- `lib/weather-service.js`, `lib/weather-advisory.js`, `js/weather.js` — Open-Meteo integration, cyclone/storm override, and offline caching
- `lib/tts-normalizer.js`, `js/voice.js`, `js/audio-fx.js`, `sw.js` — Bengali/Hindi/English speech normalization, hands-free voice loop, network-first app-code updates, and offline media/audio caching
- `lib/whatsapp-bot.js` — Deterministic WhatsApp query router and message formatter
- `tests/` — 15 test suites covering PS-04 Geniffy isolation, paddy leaf-spot math, cyclone verdicts, dosage math, safety red-teaming, mentor stress cases, localization, QR scanning, tank mixing, and WhatsApp parity

## Safety

Spray Sathi is decision-support software, not a pesticide label, medical/diagnostic tool, or substitute for a qualified agriculture professional. Always follow the printed product label, wear required protective equipment, and contact your local KVK or the **Kisan Call Centre (`1800-180-1551`)** (or **`108`** for emergencies) when uncertain.

## License

MIT. See [LICENSE](LICENSE).
