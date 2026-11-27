# Spray Sathi

**A voice-first spray helper for Indian farmers.** Talk through a product and crop check, hear saved label information, and see a reminder for harvest time.

## Try the app

```sh
cp .env.example .env
npm start
```

Open **http://localhost:4173**. On your first visit, choose Hindi, Bengali, Hinglish, or English and follow the three short steps. Tap **About / Pitch** in the top corner for the project story and public-source search.

To try it on another phone or computer on the same Wi-Fi, find this computer's local network address and open `http://COMPUTER-ADDRESS:4173`. Allow port 4173 through the computer's network firewall if needed. Phone browsers generally need a secure HTTPS address before allowing the microphone or camera. Browsers allow these features on `localhost`; they may block them on an ordinary network address.

For a temporary secure phone link, create `.phone-preview.env` with `PHONE_PREVIEW_USER` and `PHONE_PREVIEW_PASSWORD`, then run `docker compose --profile phone-link up -d` and open the link printed by `docker compose logs phone-link`. The preview shows a browser sign-in prompt. The current judge preview sign-in is:

- Username: `spray-sathi-phone`
- Password: `UjFhxfNRAQY2j3Ctg9xnuK2vYajB54G6`

These are HTTP Basic Auth credentials for the temporary judge preview only. They are not individual farmer accounts. Change them before sharing a new public deployment. Keep `.phone-preview.env` and `.env` out of Git. Stop the link with `docker compose --profile phone-link down`.

## Run with Docker

Install Docker with Docker Compose, then run:

```sh
docker compose up --build -d
```

Open **http://localhost:4173**. Stop the app with `docker compose down`. Voice files are kept in a Docker volume. Add HTTPS through a trusted web host or reverse proxy before asking phones to use the microphone or camera.

## Deploy to Vercel

Import this repository and deploy from the project root. `vercel.json` tells Vercel to package the app's HTML, styles, scripts, icons, and data with its Node server, and gives voice requests more time to finish. Add `SARVAM_API_KEY`, `GROQ_API_KEY`, and `TAVILY_API_KEY` in the Vercel project environment settings, then redeploy. After every deploy, check that `/styles.css`, `/js/app.js`, `/manifest.webmanifest`, and `/api/health` return successfully. Do not use a static-only output directory for this app; its voice, camera, and news features need the Node server.

## Optional voice, camera, and search services

The basic app runs without service keys. Browser speech and manual product choices are the fallbacks. To enable optional services, open `.env` and add your own keys. Never share `.env` or put keys in the app.

| Setting | What it enables |
| --- | --- |
| `SARVAM_API_KEY` | Spoken replies and speech recognition |
| `GROQ_API_KEY` | Optional camera-based packet reading |
| `TAVILY_API_KEY` | Optional public agriculture reference links on About |

Copy `.env.example` to `.env` for all available settings. Restart the app after changing them. `npm run warm:tts` prepares commonly spoken phrases.

The About page shows up to five agriculture news results from the past week. It loads the titles and source extracts together after showing a loading indicator, then caches the news response for 15 minutes. Headlines are for awareness only; they are not pesticide or spray advice.

## What a farmer can do

- Choose a language on the first visit and use a large voice button instead of filling in a form.
- Hear a product and crop read-back with clear confirm and reject buttons.
- See the amount, harvest waiting period, and basic safety reminders.
- Get a stop screen and Kisan Call Centre number if a blocked product is matched.
- Try camera packet reading or choose a product manually if the camera cannot read it.
- Save checks in a spray diary, ask for harvest reminders, and repeat spoken guidance.
- Install the home-screen app and reopen its saved pages without a connection after the first visit.

Speech services, camera reading, and online search need an internet connection and, where applicable, permission from the phone.

Run the automated checks with `npm test`. They cover crop and product matching, confirmation answers, dose arithmetic, banned-item blocking, harvest dates, voice-provider helpers, and reminder dates.

## Please read: product files and spray safety

The supplied `spray_sathi_dosage_db.json` and `spray_sathi_dosage_db.csv` are kept unchanged at the project root and copied to `data/product-identification.json` and `data/product-identification.csv`. The app's current calculator uses the separate, smaller `data/pesticides.json` demonstration list. The product files are not automatically treated as approved dosing instructions. This separation prevents an unreviewed record from silently changing a spray amount.

**This is a demonstration, not an official pesticide register or a substitute for an agriculture officer.** The calculator data is limited and may not match the latest printed label. Check the exact product and crop with the printed label and a local agriculture officer before spraying. A camera can misread a packet. Web search returns references for people to review; neither camera output nor search results calculate a dose.

## Where to find things

- `index.html`, `styles.css`, and `js/` — the voice app and language packs.
- `about.html` — the project explanation and optional reference search.
- `data/pesticides.json` — the small demo list used by the calculator.
- `data/product-identification.json` and `.csv` — copies of the supplied product records.
- `spray_sathi_dosage_db.json` and `.csv` — the original supplied files.
- `Dockerfile` and `docker-compose.yml` — run the app in Docker.
- `manifest.webmanifest` and `sw.js` — phone installation and offline app shell.
- `.env.example` — optional service settings. Keep private keys in your local `.env`.

## Project status

The language choice and spray diary are saved in the browser on the current device. This prototype has **no user accounts, sign-in, or shared online farm database**. Reminder delivery depends on the device and browser. Public source search requires a Tavily key. Demo video footage and a verified local bottle-photo collection are not included; get permission before photographing shop products.

Some requested add-ons are not ready in this prototype: weather and wind alerts, a tank-mix checker in the app, repeat-chemical resistance warnings, emergency poisoning guidance, expiry-date reading, and official batch/QR verification. The product file contains some mix warnings and first-aid notes, but they have not been independently checked and are not presented as safety advice. Harvest dates are calculated from the saved product record; reminders are checked while the app is open and are not guaranteed background calls or spoken alerts. Packet scanning tries to identify a listed product only; it does not certify a bottle or read its expiry date.

## License

The application code is shared under the MIT license in `LICENSE`. Check the source and usage permissions for product records before redistributing them or using them commercially.
