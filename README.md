# Spray Sathi

Spray Sathi is a voice-first crop-spraying decision-support app for farmers in India. It is designed for Hindi, Hinglish, and English, with brand names, clear weather signals, and large, visual steps.

## What it does

- Helps find supported crop and pesticide information by crop and familiar brand name.
- Calculates label-based amounts for supported products and selected tank sizes. An optional field-size calculator estimates the total amount for an area.
- Shows a weather traffic light and safety warnings, including relevant product and crop restrictions.
- Helps scan supported QR and bottle-label formats. It can also keep spray and waiting-period dates in a local diary.
- Uses AI for selected voice and image tasks. AI does not calculate pesticide doses.

The product list is limited. If the crop, pest, or product is not supported, the app should not guess. Always check the actual product label and ask a qualified local agriculture adviser if unsure.

The current reference set contains **35** pesticide products, **119** crop-product entries, and **42** tank-mix rules. The automated test suite currently passes **89/89** tests. These counts describe the project data and tests; they do not mean every product or field condition is covered.

## Important limits

- Field-size results are estimates. Local units such as bigha vary by region. Confirm dose and water volume on the product label.
- QR scanning does not support every manufacturer format and does not prove a bottle is genuine. If a code cannot be read, check the printed label.
- Photo clues can be wrong, especially when pest and disease symptoms look alike. They are not a confirmed diagnosis.
- The app does not provide verified live local prices or rupee-savings estimates.
- Timed reminders run while the app is open. If it is closed, the reminder appears when the app is opened again.
- The app and its automated tests do not replace field trials or independent agronomy and regulatory review.

## Run the app

Requires Node.js 20.12 or newer.

```sh
cp .env.example .env
npm start
```

Open <http://localhost:4173>. Microphone and camera features need localhost or HTTPS. The calculator and other local features can run without service API keys; online voice, image, and news features need their optional keys in `.env`.

Useful pages:

- `/` — farmer app
- `/about` — product approach and feedback
- `/judge` — desktop demo and technical view
- `/demo-labels` — sample QR labels for testing

## Checks

```sh
npm test
```

The current suite has 89 automated tests for calculations, safety rules, QR examples, voice handling, and other code paths. Passing tests do not certify pesticide recommendations or prove usability with farmers.

## Optional server-side keys

Copy `.env.example` to `.env` and add keys only for features you want to enable:

- `SARVAM_API_KEY` — online speech recognition and speech playback
- `GROQ_API_KEY` — bottle-label reading and optional crop-photo clues
- `TAVILY_API_KEY` — public agriculture search and headlines

Keep `.env` private. Never put API keys in browser code or commit real keys to GitHub.

## Safety

Spray Sathi is decision-support software, not a pesticide label, diagnosis, or substitute for a qualified agriculture professional. Follow the printed label, use required protective equipment, and contact a local KVK or the Kisan Call Centre at **1800-180-1551** when uncertain.

## License

MIT. See [LICENSE](LICENSE).
