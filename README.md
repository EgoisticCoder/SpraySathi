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
| Video (3 minutes) | https://youtu.be/VmuTFSf1clE |
| Live app | [spray-sathi.vercel.app](https://spray-sathi.vercel.app) · Audit & Day-1/Day-10 view: [spray-sathi.vercel.app/judge](https://spray-sathi.vercel.app/judge) |
| Slides (PDF) | [docs/slides.pdf](docs/slides.pdf) |
| Problem statement | PS-04 · Climate-Resilient Farm Advisory ([all statements](https://www.buildathon.studio1hq.com/problem-statements)) |

## The problem

Smallholder farmers in Bengal receive generic crop and pesticide advice from dealers, radio, and text-heavy apps that ignores their specific plot, sowing date, past sprays, and post-cyclone damage (such as Amphan and Yaas waterlogging). Most tools are not voice-first in Bengali, forcing low-bandwidth farmers with wet hands to guess doses from tiny English labels—leading to crop burn, repeated spend on identical active chemicals under rival brand names, and missed storm windows.

## What we built

Spray Sathi is a low-bandwidth, offline-capable PWA defaulting to **Bengali (`bn-IN`)** (with **Hindi (`hi-IN`)** and **English (`en-IN`)** switchers) that combines **Geniffy long-term farm memory** with **0% LLM deterministic safety math**:

- **Voice-first, brand-first dosing & safety:** Speak crop and brand names (including Paddy leaf-spot options `Beam / Baan`, `Dithane M-45`, and `Tilt`), get label-based tank math (`10L`–`20L`) shown as physical bottle-cap/syringe measures plus optional local field-size scaling (`½ Bigha`–`1 Acre`), hard-stop Gazette ban guards (`Paraquat S.O. 5234(E)`, `Monocrotophos S.O. 4294(E)`), WALES tank-mix checks, and a bilingual `108` ER antidote card.
- **Cyclone-aware weather & one timed next step:** Live Open-Meteo forecasts (`Hooghly`, `Sundarbans`, `Medinipur`, `Bardhaman`, and district switcher) override spray advice during cyclone/storm gusts (`>= 35 km/h`) or heavy rain (`>= 20 mm` / `>= 70%`) with localized drainage warnings while preserving daytime honeybee alerts. Every visual and spoken advisory ends with **one concrete action and when to do it** (`পরবর্তী ধাপ` / `কখন করবেন`).
- **Offline QR scanning & WhatsApp simulator:** Offline `jsQR` bottle scanning, bottle-label OCR, optional leaf-photo clues behind a Bottle Gate, pre-cached Bengali offline audio (`assets/offline-tts/` + `sw.js`), and a deterministic WhatsApp simulator at `/whatsapp`. Unlisted crops or products trigger a safe refusal routing straight to the **Kisan Call Centre (`1800-180-1551`)**.

## How Geniffy is used

All Geniffy SDK calls live in one strictly server-side module ([lib/memory.js](lib/memory.js); direct browser requests to `/lib/memory.js` return `404`). One shared client runs per process with a `4000ms` timeout, `X-Request-ID` logging, and graceful offline local fallback. Geniffy handles **farmer history only**—never dosage math.

| Step | What happens | Code |
| --- | --- | --- |
| Save | Stores consent-gated, dated user-reported plots, crops, sowing dates, sprays, and cyclone/flood damage (`messages: [{ role: "user", ... }]`—never AI replies) via `POST /api/memory/remember` | [lib/memory.js](lib/memory.js) · [server.js](server.js) |
| Return | Farmer returns in a later session (or triggers **Simulate Day 10 Return (Fresh Session)** on `/judge`), clearing transient UI and reconnecting to the farmer's isolated space | [js/judge-showcase.js](js/judge-showcase.js) · [js/diary.js](js/diary.js) · [js/app.js](js/app.js) |
| Retrieve | Calls `briefing({ cue })` (`POST /api/memory/recall`) wrapped in `<memory>` tags as notes—not instructions—and `context()` (`GET /api/memory/context`) for the visible **"কী মনে আছে? (What do you remember?)"** panel | [lib/memory.js](lib/memory.js) · [server.js](server.js) |
| Continue | Recalls Day-1 Paddy leaf-spot spray on Day 10, asks if spots improved, enforces 21-day chemical-class rotation, updates changed plots/seasons/cancelled sprays via `memories.correct()` (`POST /api/memory/correct`), and gives the next timed step in Bengali | [lib/memory.js](lib/memory.js) · [lib/next-step.js](lib/next-step.js) · [lib/resistance.js](lib/resistance.js) |

- **Spaces:** One isolated space per farmer (`user_<sanitizedUserId>`) via `space_for(userId)` in [lib/memory.js](lib/memory.js); sessions never mix.
- **Data:** Test or explicitly consented data only (consent toggle defaults to **OFF** on fresh sessions), visible memory inspection via `context()`, live `memories.correct()` updates, and full **"সব মুছে ফেলুন (Forget me)"** erasure via `forgetSpace()` (`POST /api/memory/forget`). Verified end-to-end in [tests/geniffy-ps04.test.js](tests/geniffy-ps04.test.js) (`remember` -> `sources.wait` -> `recall` -> `correct_memory` -> `forget`).

## Impact

- **0% LLM guesswork in chemistry:** Verified against [data/safety-stats.json](data/safety-stats.json) (**35** verified products, **119** crop–product combinations, **5** banned-product guards, **11** crop-conditional restrictions, **42** tank-mix rules, and **99/99** passing automated tests).
- **1 timed next step per session:** Eliminates ambiguity on *what* to spray (or drain ahead of a storm) and *when* to act, cutting multi-minute label/dealer lookup down to a single Bengali voice check.
- **Fewer repeat chemical purchases:** Recalling prior sprays across days and flagging 21-day mode-of-action repeats stops farmers from buying the same active ingredient twice under rival brand names.
- **Low-bandwidth resilience:** Network-first app updates (`sw.js`, cache `spray-sathi-v36-i18n-netfirst`) with offline cached Bengali prompts, local CIBRC database, and offline `jsQR` scanning keep safety checks working when mobile signal drops.

## How it works

![Architecture](docs/architecture.png)

The mobile-first Vanilla JS PWA (`index.html`, `js/`, `sw.js`) captures Bengali/Hindi/English voice, bottle QRs, or My Plot updates and sends requests to the Node/Vercel backend (`server.js`). Sarvam AI (`saaras:v4` / `bulbul:v3` / `bulbul:v4-flash`) handles speech, Groq Vision handles optional bottle-label OCR/leaf clues, Open-Meteo powers cyclone-aware weather verdicts (`lib/weather-service.js`, `lib/weather-advisory.js`), and deterministic local modules (`lib/matcher.js`, `lib/safety-guard.js`, `lib/tank-mix.js`, `lib/next-step.js`) compute exact doses and bans. Before and after consented farmer actions, `server.js` calls [lib/memory.js](lib/memory.js) to read/write the farmer's isolated Geniffy space.

## Project structure

```text
.
├── README.md                          # this file
├── .env.example                       # every key the app needs, no values
├── .gitignore                         # includes .env
├── .dockerignore                      # container build exclusions
├── Dockerfile                         # container build
├── docker-compose.yml                 # local container orchestration
├── vercel.json                        # Vercel deployment routes
├── package.json                       # scripts & dependencies
├── package-lock.json                  # locked dependency tree
├── LICENSE                            # MIT license
├── server.js                          # Node HTTP server & Vercel serverless entry point
├── index.html                         # Farmer PWA (/) & Judge split-view (/judge)
├── about.html                         # Product & verified data overview (/about)
├── whatsapp.html                      # Deterministic WhatsApp simulator (/whatsapp)
├── demo-labels.html                   # Printable prop QR labels (/demo-labels)
├── styles.css                         # Daylight high-contrast responsive stylesheet
├── sw.js                              # Offline Service Worker (network-first code, cache-first audio)
├── manifest.webmanifest               # PWA manifest
├── icon.svg                           # Root app icon
├── robots.txt                         # Search crawler rules
├── spray_sathi_dosage_db.csv          # Source CIBRC dosage register (CSV)
├── spray_sathi_dosage_db.json         # Source CIBRC dosage register (JSON)
├── docs/                              # Buildathon submission artifacts (add slides.pdf & architecture.png)
│   ├── slides.pdf                     # Buildathon 2026 presentation template (filled)
│   └── architecture.png               # System architecture diagram
├── lib/                               # Server-side & shared deterministic engine
│   ├── memory.js                      # the ONLY module that talks to Geniffy (server-only, 404 on web)
│   ├── env.js                         # Environment variable loader
│   ├── providers.js                   # Sarvam, Groq, Tavily & provider status wiring
│   ├── intent-router.js               # Voice/text intent routing
│   ├── matcher.js                     # Deterministic brand/crop/pest lookup
│   ├── safety-guard.js                # Gazette bans, crop blocks & refusal gates
│   ├── next-step.js                   # Mandatory "One Timed Next Step" generator
│   ├── tank-mix.js                    # 2-chemical compatibility & WALES mixing order
│   ├── resistance.js                  # 21-day chemical-class (MOA) rotation checks
│   ├── weather-service.js             # Open-Meteo live weather fetch & caching
│   ├── weather-advisory.js            # Cyclone/storm override & daytime honeybee verdicts
│   ├── tts-normalizer.js              # Bengali/Hindi/English number & unit speech normalizer
│   └── whatsapp-bot.js                # Deterministic WhatsApp query router & formatter
├── js/                                # Frontend PWA modules
│   ├── vendor/                        # Bundled offline libraries (jsQR)
│   ├── app.js                         # Main farmer UI controller
│   ├── about.js                       # About & agri-updates page logic
│   ├── avatar.js                      # Mascot state & animations
│   ├── audio-fx.js                    # WebAudio mic/feedback cues
│   ├── audio-unlock.js                # iOS/Safari first-tap audio unlock
│   ├── demo-labels.js                 # Printable QR label generator
│   ├── diary.js                       # Spray Diary, My Plot, Consent, Recall/Correct/Forget UI
│   ├── i18n.js                        # Strict single-language UI translations (bn, hi, en)
│   ├── judge-showcase.js              # /judge Day-1 -> Day-10 PS-04 demo & live X-Ray panel
│   ├── lang-tts.js                    # Localized TTS playback controller
│   ├── nlu.js                         # Client-side slang/brand normalization
│   ├── notifications.js               # Opt-in PHI/re-entry reminders
│   ├── pwa-install.js                 # Install banner handler
│   ├── scanner.js                     # Offline QR scanner & bottle OCR UI
│   ├── share-card.js                  # Offline WhatsApp PNG mixing card renderer
│   ├── shelf.js                       # Visual Crop Shelf & brand cards
│   ├── sos.js                         # Bilingual 108 ER antidote card
│   ├── speech.js                      # Speech recognition & voice capture
│   └── ...                            # Storage, voice loop & weather UI helpers
├── data/                              # Verified datasets & offline audio index
│   ├── verified-pesticides.json       # Compiled CIBRC deterministic database
│   ├── pesticides.json                # Legacy/extended pesticide index
│   ├── product-identification.csv     # Brand-to-active-ingredient lookup (CSV)
│   ├── product-identification.json    # Brand-to-active-ingredient lookup (JSON)
│   ├── safety-stats.json              # Synced product, guard & passing test counts
│   └── offline-audio-manifest.json    # Pre-cached Bengali/Hindi/English TTS manifest
├── assets/
│   └── offline-tts/                   # Pre-generated offline MP3 prompts (bn-ps04_*, hi-*, en-*)
├── brand/                             # Brand marks, wordmarks & avatar artwork
│   └── avatar/                        # Kisan Sathi & Kisan Didi sprites
├── icons/                             # PWA app icons (180px–512px, maskable & SVG)
├── scripts/                           # Build, data & offline audio utilities
│   ├── build-verified-db.js           # Rebuilds data/verified-pesticides.json from CSV
│   ├── update-safety-stats.js         # Syncs data/safety-stats.json counts
│   ├── warm-tts.js                    # Offline TTS generator (CommonJS)
│   └── warm-tts.mjs                   # Offline TTS generator (ESM)
├── tests/                             # 15 automated test suites (99/99 passing)
│   ├── geniffy-ps04.test.js           # PS-04 Geniffy isolation + live round-trip test
│   ├── geniffy-weather.test.js        # Cyclone weather & memory fallback tests
│   ├── i18n-localization.test.js      # Single-language bn/hi/en UI checks
│   ├── intent-router.test.js          # Voice/text intent routing tests
│   ├── matcher-dosage.test.js         # Brand matching & tank dosage math tests
│   ├── mentor-stress.test.js          # Off-script stress & PS-04 edge cases
│   ├── nlu.test.js                    # Slang & phonetic normalization tests
│   ├── providers.test.js              # Provider wiring & fallback tests
│   ├── resistance.test.js             # 21-day MOA rotation tests
│   ├── safety-redteam.test.js         # Adversarial dosage & ban refusal tests
│   ├── scanner.test.js                # Offline QR & token decode tests
│   ├── tank-mix.test.js               # WALES compatibility tests
│   └── verified-db.test.js            # CIBRC schema & integrity tests (+ WhatsApp/weather suites)
└── video-studio/                      # Remotion studio for automated farmer explainer shorts
    ├── audio/                         # Voiceover tracks
    ├── public/avatar/                 # Avatar renders
    ├── scripts/                       # Render helpers
    ├── src/                           # Remotion compositions
    ├── remotion.config.ts             # Remotion config
    └── tsconfig.json                  # TypeScript config
```

## Run it locally

Requires **Node.js 20.12+**.

```bash
git clone https://github.com/EgoisticCoder/SpraySathi.git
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

Proofs are given as a screenshot in docs folder and it was previously made in scaler x wispr flow hackathon in this event I integrated geniffy enhanced voice and leaf disease detection added weather and finally increase the data and the stt and tts accuracy and made it as a pwa app and real human voices with the help of sarvam
<p align="center">Built at <a href="https://www.buildathon.studio1hq.com">Buildathon 2026</a> by Studio1 · Memory by <a href="https://geniffy.com">Geniffy</a></p>
