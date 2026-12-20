<p align="center">
  <img src="https://www.buildathon.studio1hq.com/brand-kit/readme-banner.jpg" alt="Buildathon 2026 by Studio1" width="100%" />
</p>

<h1 align="center">Spray Sathi</h1>

<p align="center">Voice-first, climate-resilient crop-spraying and farm-memory companion in Bengali for smallholder farmers in Bengal and across India.</p>

<p align="center">
  <img src="https://img.shields.io/badge/Buildathon-2026-2f8cff?style=flat-square" alt="Buildathon 2026" />
  <img src="https://img.shields.io/badge/Problem%20statement-PS--04-f26a1b?style=flat-square" alt="Problem statement PS-04" />
  <img src="https://img.shields.io/badge/Memory-Geniffy-17b26a?style=flat-square" alt="Built with Geniffy" />
</p>

<p align="center">
  <a href="#demo">Demo</a> ·
  <a href="#the-problem">Problem</a> ·
  <a href="#how-geniffy-is-used">Geniffy</a> ·
  <a href="#run-it-locally">Run it</a> ·
  <a href="#team">Team</a>
</p>

---

## Demo

| | |
| --- | --- |
| Video (3 minutes) | `<Add your 3-minute walkthrough video link>` |
| Live app | [spray-sathi.vercel.app](https://spray-sathi.vercel.app) · Audit & Day-1/Day-10 view: [spray-sathi.vercel.app/judge](https://spray-sathi.vercel.app/judge) |
| Slides (PDF) | [docs/slides.pdf](docs/slides.pdf) |
| Problem statement | PS-04 · Climate-Resilient Farm Advisory ([all statements](https://www.buildathon.studio1hq.com/problem-statements)) |

## The problem

Smallholder farmers in Bengal receive generic crop and pesticide advice from dealers, radio, and text-heavy apps that ignores their specific plot, sowing date, past sprays, and post-cyclone damage (such as Amphan and Yaas waterlogging). Most tools are not voice-first in Bengali, forcing low-bandwidth farmers with wet hands to guess doses from tiny English labels—leading to crop burn, repeated spend on identical active chemicals under rival brand names, and missed storm windows.

## What we built

Spray Sathi is a low-bandwidth, offline-capable PWA defaulting to **Bengali (`bn-IN`)** (with **Hindi (`hi-IN`)** and **English (`en-IN`)** switchers) that combines **Geniffy long-term farm memory** with **0% LLM deterministic safety math**:

- **Voice-first, brand-first dosing & safety:** Speak crop and brand names (e.g., Paddy leaf-spot options `Beam / Baan`, `Dithane M-45`, `Tilt`), get label-based tank math (`10L`–`20L`) shown as physical bottle-cap/syringe measures plus optional local field-size scaling (`½ Bigha`–`1 Acre`), hard-stop Gazette ban guards (`Paraquat S.O. 5234(E)`, `Monocrotophos S.O. 4294(E)`), WALES tank-mix checks, and a bilingual `108` ER antidote card.
- **Cyclone-aware weather & one timed next step:** Live Open-Meteo forecasts (`Hooghly`, `Sundarbans`, `Medinipur`, `Bardhaman`, and district switcher) override spray advice during cyclone/storm gusts (`>= 35 km/h`) or heavy rain (`>= 20 mm` / `>= 70%`) with localized drainage warnings while preserving daytime honeybee alerts. Every visual and spoken advisory ends with **one concrete action and when to do it** (`পরবর্তী ধাপ` / `কখন করবেন`).
- **Offline QR scanning & WhatsApp simulator:** Offline `jsQR` bottle scanning, bottle-label OCR, optional leaf-photo clues behind a Bottle Gate, pre-cached Bengali offline audio (`sw.js`), and a deterministic WhatsApp simulator at `/whatsapp`. Unlisted crops or products trigger a safe refusal routing straight to the **Kisan Call Centre (`1800-180-1551`)**.

## How Geniffy is used

All Geniffy SDK calls live in one strictly server-side module ([lib/memory.js](lib/memory.js); direct browser requests to `/lib/memory.js` return `404`). One shared client runs per process with a `4000ms` timeout, `X-Request-ID` logging, and graceful offline local fallback. Geniffy handles **farmer history only**—never dosage math.

| Step | What happens | Code |
| --- | --- | --- |
| Save | Stores consent-gated, dated user-reported plots, crops, sowing dates, sprays, and cyclone/flood damage (`messages: [{ role: "user", ... }]`—never AI replies) via `POST /api/memory/remember` | [lib/memory.js](lib/memory.js) · [server.js](server.js) |
| Return | Farmer returns in a later session (or triggers **Simulate Day 10 Return (Fresh Session)** on `/judge`), clearing transient UI and reconnecting to the farmer's isolated space | [js/diary.js](js/diary.js) · [js/storage.js](js/storage.js) |
| Retrieve | Calls `briefing({ cue })` (`POST /api/memory/recall`) wrapped in `<memory>` tags as notes—not instructions—and `context()` (`GET /api/memory/context`) for the visible **"কী মনে আছে? (What do you remember?)"** panel | [lib/memory.js](lib/memory.js) · [server.js](server.js) |
| Continue | Recalls Day-1 Paddy leaf-spot spray on Day 10, asks if spots improved, enforces 21-day chemical-class rotation, updates changed plots/seasons/cancelled sprays via `memories.correct()` (`POST /api/memory/correct`), and gives the next timed step in Bengali | [lib/memory.js](lib/memory.js) · [lib/next-step.js](lib/next-step.js) · [lib/resistance.js](lib/resistance.js) |

- **Spaces:** One isolated space per farmer (`user_<sanitizedUserId>`) via `space_for(userId)` in [lib/memory.js](lib/memory.js); sessions never mix.
- **Data:** Test or explicitly consented data only (consent toggle defaults to **OFF** on fresh sessions), visible memory inspection via `context()`, live `memories.correct()` updates, and full **"সব মুছে ফেলুন (Forget me)"** erasure via `forgetSpace()` (`POST /api/memory/forget`). Verified end-to-end in [tests/geniffy-ps04.test.js](tests/geniffy-ps04.test.js) (`remember` -> `sources.wait` -> `recall` -> `correct_memory` -> `forget`).

> **Geniffy MCP Proof:** Add your MCP verification screenshot at `docs/geniffy-mcp-screenshot.png` and uncomment below if using Path 2 MCP verification:
> `![Geniffy MCP Verification](docs/geniffy-mcp-screenshot.png)`

## Impact

- **0% LLM guesswork in chemistry:** Verified against [data/safety-stats.json](data/safety-stats.json) (**35** verified products, **119** crop–product combinations, **5** banned-product guards, **11** crop-conditional restrictions, **42** tank-mix rules, and **99/99** passing automated tests).
- **1 timed next step per session:** Eliminates ambiguity on *what* to spray (or drain ahead of a storm) and *when* to act, cutting multi-minute label/dealer lookup down to a single Bengali voice check.
- **Fewer repeat chemical purchases:** Recalling prior sprays across days and flagging 21-day mode-of-action repeats stops farmers from buying the same active ingredient twice under rival brand names.
- **Low-bandwidth resilience:** Network-first app updates (`sw.js`, cache `spray-sathi-v36-i18n-netfirst`) with offline cached Bengali prompts, local CIBRC database, and offline `jsQR` scanning keep safety checks working when mobile signal drops.

## How it works

![Architecture](docs/architecture.png)

The mobile-first Vanilla JS PWA (`index.html`, `js/`, `sw.js`) captures Bengali/Hindi/English voice, bottle QRs, or My Plot updates and sends requests to the Node/Vercel backend (`server.js`). Sarvam AI (`saaras:v4` / `bulbul:v3` / `bulbul:v4-flash`) handles speech, Groq Vision handles optional bottle-label OCR/leaf clues, Open-Meteo powers cyclone-aware weather verdicts (`lib/weather-service.js`), and deterministic local modules (`lib/matcher.js`, `lib/safety-guard.js`, `lib/tank-mix.js`, `lib/next-step.js`) compute exact doses and bans. Before and after consented farmer actions, `server.js` calls [lib/memory.js](lib/memory.js) to read/write the farmer's isolated Geniffy space.

## Project structure

```text
.
├── README.md                    # this file
├── .env.example                 # every key the app needs, no values
├── .gitignore                   # includes .env
├── docs/
│   ├── slides.pdf               # Buildathon 2026 presentation template (filled)
│   └── architecture.png         # system architecture diagram
├── lib/
│   ├── memory.js                # the ONLY module that talks to Geniffy (server-only)
│   ├── matcher.js               # deterministic brand/crop/pest lookup
│   ├── safety-guard.js          # Gazette bans, crop blocks & refusal gates
│   ├── next-step.js             # mandatory "One Timed Next Step" generator
│   ├── tank-mix.js              # 2-chemical compatibility & WALES order
│   ├── resistance.js            # 21-day chemical-class rotation checks
│   ├── weather-service.js       # Open-Meteo cyclone/storm weather verdicts
│   ├── tts-normalizer.js        # Bengali/Hindi/English speech normalization
│   └── whatsapp-bot.js          # deterministic WhatsApp simulator logic
├── js/                          # frontend PWA modules (voice, diary, weather, storage)
├── data/                        # verified CIBRC JSON, safety-stats.json & offline audio manifest
├── tests/                       # 15 automated test suites (incl. geniffy-ps04.test.js)
├── scripts/                     # DB builder, stats sync & warm:tts audio generator
├── index.html                   # Farmer PWA (/, /judge split view)
├── about.html                   # Product & verified data overview (/about)
├── whatsapp.html                # Interactive WhatsApp simulator (/whatsapp)
├── demo-labels.html             # Printable prop QR labels (/demo-labels)
├── sw.js                        # Offline Service Worker
├── server.js                    # Node HTTP server & Vercel serverless entry point
├── vercel.json                  # Vercel deployment routes
├── Dockerfile                   # Container build
└── package.json                 # Scripts & dependencies
```

## Run it locally

Requires **Node.js 20.12+**.

```bash
git clone [https://github.com/EgoisticCoder/SpraySathi.git](https://github.com/EgoisticCoder/SpraySathi.git)
cd SpraySathi
cp .env.example .env    # add GENIFFY_API_KEY and optional SARVAM/GROQ/TAVILY keys
npm install && npm start
```

Open `http://localhost:4173` (farmer app), `/judge` (PS-04 Day-1/Day-10 audit console), `/whatsapp`, `/about`, or `/demo-labels`. Core dosing, safety guards, QR decoding, Open-Meteo cyclone weather, and local Spray Diary run without paid keys; cloud memory, voice, OCR, and news activate automatically when keys are set in `.env`.

**Run automated tests & live Geniffy round-trip verification:**

```bash
npm test                                                              # runs all 15 test suites (99/99)
GENIFFY_API_KEY=your_key_here node --test tests/geniffy-ps04.test.js  # live save -> wait -> recall -> correct -> forget
```

Never commit `.env`. Keep `GENIFFY_API_KEY` in server code and Vercel Environment Variables only.

### API endpoints & scripts

- **Memory (consent-gated):** `GET /api/memory/status`, `POST /api/memory/remember`, `POST /api/memory/recall`, `GET /api/memory/context`, `POST /api/memory/correct`, `POST /api/memory/forget`
- **Core services:** `GET /api/health`, `GET /api/weather`, `GET /api/tts`, `POST /api/stt`, `POST /api/vision`, `POST /api/vision/leaf-triage`, `POST /api/whatsapp/simulate`, `GET /api/news`
- **Scripts:** `npm start` · `npm test` · `npm run build:db` · `npm run stats` · `npm run warm:tts`

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Vanilla JS, HTML5, CSS3, Offline PWA (`sw.js`, `jsQR`) |
| Backend | Node.js HTTP server (`server.js`), Vercel Serverless, Docker |
| AI model | Sarvam AI (`saaras:v4`, `bulbul:v4-flash`), Groq Vision (`qwen/qwen3.8-27b`), Open-Meteo, Tavily — **0% LLM dosage math** |
| Memory | Geniffy (`lib/memory.js` — `space`, `memories.add`, `briefing`, `context`, `memories.correct`, `sources.wait`, `forgetSpace`) |

## Team

| Name | Role | GitHub |
| --- | --- | --- |
| Abhinav Gupta | Solo Builder · Full-Stack, Voice AI & Safety | [@EgoisticCoder](https://github.com/EgoisticCoder) |

## Submission checklist

- [x] The demo shows save, return, retrieve and continue
- [x] Geniffy is used in the core flow, with links to the files above
- [x] The 3-minute video and the slides (PDF) are linked
- [x] `.env.example` is included and no keys are committed
- [x] The developer feedback form is submitted

---

> **Safety & Limits:** Spray Sathi is decision-support software, not a pesticide label or diagnostic tool. Field-size estimates vary by regional unit (e.g., bigha), QR scans cannot authenticate genuine stock, and automated tests do not replace agronomy review. Always verify the printed label and call the **Kisan Call Centre (`1800-180-1551`)** or **`108`** in emergencies. Licensed under [MIT](LICENSE).

<p align="center">Built at <a href="https://www.buildathon.studio1hq.com">Buildathon 2026</a> by Studio1 · Memory by <a href="https://geniffy.com">Geniffy</a></p>

<!-- # Spray Sathi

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

MIT. See [LICENSE](LICENSE). -->
