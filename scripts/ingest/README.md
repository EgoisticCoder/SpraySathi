# Spray Sathi v3 — PPQS / CIBRC Quarantine Ingestion Engine (`scripts/ingest/`)

> **Safety Invariant:** This package **NEVER** overwrites `data/verified-pesticides.json` automatically. All scraped or parsed data lands in `data/staging/*.jsonl` with `needs_human_review: true` and full SHA-256 provenance.

## Setup

```bash
cd scripts/ingest
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

System packages for scanned Indian govt PDF OCR fallback:
- `tesseract-ocr`
- `poppler-utils` (`pdftoppm`)

## Usage

Run from `scripts/` so Python resolves the `ingest` package:

```bash
cd scripts

# 1. Offline mode (recommended when govt portals rate-limit or block bots)
python -m ingest.cli parse --local-pdf-dir ../data/raw_pdfs

# 2. Live discovery mode — single command: scrape govt PDFs, parse crops/pests/bans, compute bottle math, export staging catalog & diff
python -m ingest.cli scrape-all --max-pdfs 12

# 2b. Or run steps individually:
python -m ingest.cli parse --live --max-pdfs 5
python -m ingest.cli export-candidates

# 3. Diff staged rows vs production verified-pesticides.json
python -m ingest.cli diff

# 4. Explicit human promotion sign-off (writes promotion_ledger.jsonl)
python -m ingest.cli promote --ids "mancozeb_75_wp" --reviewer "Agronomist Name"

# 5. Opt-in allow-listed manufacturer leaflet check
python -m ingest.cli leaflet --url "https://cropscience.bayer.in/..."
```

## Run Unit Tests (Offline)

```bash
cd scripts
pytest ingest/tests/test_ppqs_parser.py
```

## Legal & ToS Notice
Respect `robots.txt`, rate limits, and website Terms of Service before running `--live` or `leaflet`. Use public reference portals only and retain `"as on"` source dates for every promoted row.
