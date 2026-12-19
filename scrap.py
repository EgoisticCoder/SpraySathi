#!/usr/bin/env python3
"""
Spray Sathi — Official CIBRC / PPQS Ingestion & Staging Pipeline
----------------------------------------------------------------
Scrapes official PPQS "Major Uses of Pesticides" PDF links (or reads local PDFs),
parses Crop, Target Pest, Formulation Dose, Water Dilution, and Waiting Period (PHI),
enriches records with Indian Brand Names, and writes to data/staging/ for review.

SAFETY INVARIANT:
This script NEVER overwrites data/verified-pesticides.json directly.
Every parsed row is staged with `needs_human_review` so unverified parses cannot
silently alter farmer spray dosages.

Usage:
  pip install requests beautifulsoup4 pdfplumber
  python scripts/ingest_cibrc.py --discover               # Scrape & download PPQS PDFs
  python scripts/ingest_cibrc.py --pdf-dir ./ppqs_pdfs    # Parse downloaded PDFs into staging
"""

import argparse
import csv
import json
import os
import re
from pathlib import Path
from urllib.parse import urljoin

import pdfplumber
import requests
from bs4 import BeautifulSoup

# Official PPQS / CIBRC index pages
PPQS_INDEX_URLS = [
    "https://ppqs.gov.in/divisions/cib-rc/major-uses-of-pesticides",
    "https://ppqs.gov.in/divisions/cib-rc/registered-products",
]

STAGING_DIR = Path("data/staging")
PDF_CACHE_DIR = STAGING_DIR / "raw_pdfs"

# Curated Indian Brand-to-Formulation map (Brand-First UX per farmer feedback)
BRAND_LOOKUP = {
    "mancozeb 75% wp": {
        "brands": ["Dithane M-45", "Indofil M-45", "Uthane M-45"],
        "aliases": ["holud oshudh", "peeli dawa", "m45", "dithane"],
        "moa_group": "FRAC M03",
        "toxicity_color": "GREEN",
    },
    "imidacloprid 17.8% sl": {
        "brands": ["Confidor", "Media", "Tatamida", "Victor"],
        "aliases": ["confidor", "mahun dawa", "chusa keet dawa"],
        "moa_group": "IRAC 4A",
        "toxicity_color": "YELLOW",
    },
    "thiamethoxam 25% wg": {
        "brands": ["Actara", "Extra Super", "Renova"],
        "aliases": ["actara", "aktara"],
        "moa_group": "IRAC 4A",
        "toxicity_color": "BLUE",
    },
    "chlorantraniliprole 18.5% sc": {
        "brands": ["Coragen", "Cover", "Cosko"],
        "aliases": ["coragen", "korajen", "sundi dawa"],
        "moa_group": "IRAC 28",
        "toxicity_color": "GREEN",
    },
    "carbendazim 50% wp": {
        "brands": ["Bavistin", "Dhanustin", "Derosal"],
        "aliases": ["bavistin", "safed powder"],
        "moa_group": "FRAC 1",
        "toxicity_color": "GREEN",
    },
    "fipronil 5% sc": {
        "brands": ["Regent", "Jump", "Mahaveer"],
        "aliases": ["regent", "fipronil"],
        "moa_group": "IRAC 2B",
        "toxicity_color": "YELLOW",
    },
    "emamectin benzoate 5% sg": {
        "brands": ["Proclaim", "EM-1", "Missile"],
        "aliases": ["proclaim", "proclem", "emamectin"],
        "moa_group": "IRAC 6",
        "toxicity_color": "BLUE",
    },
    "lambda-cyhalothrin 5% ec": {
        "brands": ["Karate", "Matador", "Agent Plus"],
        "aliases": ["karate", "lambda"],
        "moa_group": "IRAC 3A",
        "toxicity_color": "YELLOW",
    },
    "azoxystrobin 23% sc": {
        "brands": ["Amistar", "Mirador"],
        "aliases": ["amistar"],
        "moa_group": "FRAC 11",
        "toxicity_color": "GREEN",
    },
    "propiconazole 25% ec": {
        "brands": ["Tilt", "Result", "Bumper"],
        "aliases": ["tilt"],
        "moa_group": "FRAC 3",
        "toxicity_color": "BLUE",
    },
    "pendimethalin 30% ec": {
        "brands": ["Stomp", "Panida", "Dost"],
        "aliases": ["stomp", "ghas dawa"],
        "moa_group": "HRAC 3",
        "toxicity_color": "BLUE",
    },
    "chlorpyrifos 20% ec": {
        "brands": ["Dursban", "Tricel", "Radar"],
        "aliases": ["chlorpyrifos", "deemak dawa"],
        "moa_group": "IRAC 1B",
        "toxicity_color": "YELLOW",
    },
}

# Hard Gazette Ban / Restriction Guardrails (never auto-approve)
BANNED_OR_RESTRICTED = {
    "paraquat": ("BANNED_NATIONWIDE", "S.O. 5234(E) — Sept 2026 Nationwide Ban"),
    "monocrotophos": ("BANNED_ON_VEGETABLES", "S.O. 4294(E) — Prohibited on Vegetables"),
    "phorate": ("BANNED_NATIONWIDE", "CIBRC Banned Pesticide List"),
    "carbofuran": ("RESTRICTED", "CIBRC Restricted Formulation"),
    "glyphosate": ("RESTRICTED_PCO_ONLY", "S.O. 4994(E) — Restricted to Pest Control Operators"),
}

TARGET_CROPS = {
    "potato", "tomato", "chilli", "chillies", "brinjal", "okra", "bhindi",
    "cabbage", "cauliflower", "onion", "capsicum", "paddy", "rice", "wheat",
    "cotton", "mustard", "soybean", "groundnut", "maize", "sugarcane",
}

FORMULATION_REGEX = re.compile(
    r"([A-Za-z0-9\-\s/+]+?\d+(?:\.\d+)?%\s*(?:WP|WG|WDG|SG|SC|SL|EC|EW|CS|SP|GR|OD|ZC|FS))",
    re.IGNORECASE,
)


def clean_text(val) -> str:
    if not val:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip()


def parse_numeric_range(raw: str):
    """Extract numeric dosage value(s) cleanly; flag ranges for human review."""
    text = clean_text(raw).replace(",", "")
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", text)]
    if not nums:
        return None, True
    if len(nums) == 1:
        return nums[0], False
    # If a range like "1500 - 2000" appears, keep lower-bound conservative value + flag review
    return min(nums), True


def infer_unit(formulation_name: str, raw_dose_cell: str) -> str:
    cell = raw_dose_cell.lower()
    if "ml" in cell:
        return "ml"
    if "g" in cell or "gm" in cell:
        return "g"
    # Solid formulations -> grams; liquid formulations -> milliliters
    if re.search(r"\b(WP|WG|WDG|SG|SP|GR)\b", formulation_name, re.IGNORECASE):
        return "g"
    return "ml"


def discover_and_download_pdfs(out_dir: Path, verify_ssl: bool = True):
    """Scrape official PPQS pages for Major Uses of Pesticides PDF links."""
    out_dir.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": "SpraySathi-CIBRC-Ingestor/1.0 (Educational Agri-Safety Project)"}
    downloaded = []

    for index_url in PPQS_INDEX_URLS:
        print(f"[DISCOVER] Fetching {index_url}")
        try:
            resp = requests.get(index_url, headers=headers, timeout=20, verify=verify_ssl)
            resp.raise_for_status()
        except Exception as exc:
            print(f"[WARN] Could not reach {index_url}: {exc}")
            print("       Tip: Download the PDFs manually from ppqs.gov.in and pass --pdf-dir")
            continue

        soup = BeautifulSoup(resp.text, "html.parser")
        for link in soup.find_all("a", href=True):
            href = link["href"].strip()
            label = clean_text(link.get_text()).lower()
            if ".pdf" not in href.lower():
                continue
            if not any(k in (label + " " + href.lower()) for k in ["insecticide", "fungicide", "herbicide", "major", "ban", "mup"]):
                continue

            full_url = urljoin(index_url, href)
            filename = re.sub(r"[^A-Za-z0-9._-]", "_", os.path.basename(full_url.split("?")[0]))
            dest = out_dir / filename
            if dest.exists() and dest.stat().st_size > 10_000:
                print(f"[CACHE] Already downloaded: {dest.name}")
                downloaded.append(dest)
                continue

            try:
                print(f"[DOWNLOAD] {full_url} -> {dest.name}")
                pdf_resp = requests.get(full_url, headers=headers, timeout=30, verify=verify_ssl)
                pdf_resp.raise_for_status()
                dest.write_bytes(pdf_resp.content)
                downloaded.append(dest)
            except Exception as exc:
                print(f"[WARN] Failed downloading {full_url}: {exc}")

    return downloaded


def detect_column_map(header_row):
    """Identify PPQS table columns dynamically so a.i. is NEVER confused with formulation."""
    col_map = {}
    for idx, cell in enumerate(header_row):
        c = clean_text(cell).lower()
        if "crop" in c:
            col_map["crop"] = idx
        elif any(k in c for k in ["pest", "disease", "weed", "insect"]):
            col_map["pest"] = idx
        elif "formulation" in c and "a.i" not in c:
            col_map["formulation_dose"] = idx
        elif any(k in c for k in ["dilution", "water", "litre", "liter"]):
            col_map["water_l"] = idx
        elif any(k in c for k in ["waiting", "phi", "harvest"]):
            col_map["phi_days"] = idx
    return col_map


def parse_ppqs_pdf(pdf_path: Path, filter_crops: bool = True):
    """Parse structured crop-dosage rows from an official PPQS Major Uses PDF."""
    records = []
    current_chemical = ""
    current_crop = ""
    col_map = {}

    print(f"[PARSE] Reading {pdf_path.name} ...")
    with pdfplumber.open(pdf_path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            page_text = page.extract_text() or ""

            # Track chemical heading printed above tables
            chem_matches = FORMULATION_REGEX.findall(page_text)
            if chem_matches:
                current_chemical = clean_text(chem_matches[-1])

            tables = page.extract_tables() or []
            for table in tables:
                for row in table:
                    if not row or all(not clean_text(c) for c in row):
                        continue

                    joined = " ".join(clean_text(c) for c in row)

                    # Detect chemical section banner embedded inside a merged table row
                    banner_match = FORMULATION_REGEX.search(joined)
                    if banner_match and len([c for c in row if clean_text(c)]) <= 2:
                        current_chemical = clean_text(banner_match.group(1))
                        current_crop = ""
                        continue

                    # Detect header row
                    if "crop" in joined.lower() and any(k in joined.lower() for k in ["formulation", "waiting", "dilution"]):
                        detected = detect_column_map(row)
                        if detected:
                            col_map = detected
                        continue

                    if not current_chemical or not col_map:
                        continue

                    # Pull columns safely (fallback to standard PPQS positions if partial)
                    crop_raw = clean_text(row[col_map["crop"]]) if "crop" in col_map and col_map["crop"] < len(row) else ""
                    if crop_raw:
                        current_crop = crop_raw
                    if not current_crop:
                        continue

                    crop_norm = current_crop.lower()
                    if filter_crops and not any(tc in crop_norm for tc in TARGET_CROPS):
                        continue

                    pest_raw = clean_text(row[col_map["pest"]]) if "pest" in col_map and col_map["pest"] < len(row) else ""
                    form_raw = clean_text(row[col_map["formulation_dose"]]) if "formulation_dose" in col_map and col_map["formulation_dose"] < len(row) else ""
                    water_raw = clean_text(row[col_map["water_l"]]) if "water_l" in col_map and col_map["water_l"] < len(row) else ""
                    phi_raw = clean_text(row[col_map["phi_days"]]) if "phi_days" in col_map and col_map["phi_days"] < len(row) else ""

                    form_val, form_is_range = parse_numeric_range(form_raw)
                    water_val, water_is_range = parse_numeric_range(water_raw)
                    phi_val, phi_is_range = parse_numeric_range(phi_raw)

                    unit = infer_unit(current_chemical, form_raw)
                    dose_per_liter = None
                    needs_review = form_is_range or water_is_range or phi_is_range

                    if form_val and water_val and water_val > 0:
                        dose_per_liter = round(form_val / water_val, 3)
                        # Sanity guardrails: flag extreme outliers immediately
                        if dose_per_liter <= 0.05 or dose_per_liter > 15.0:
                            needs_review = True
                    else:
                        needs_review = True

                    # Cross-check Gazette ban/restriction status
                    chem_lower = current_chemical.lower()
                    reg_status = "APPROVED_PENDING_REVIEW"
                    reg_note = f"CIBRC/PPQS {pdf_path.name} p.{page_num}"
                    for ban_key, (status_code, citation) in BANNED_OR_RESTRICTED.items():
                        if ban_key in chem_lower:
                            reg_status = status_code
                            reg_note = citation
                            needs_review = True
                            break

                    # Enrich with Indian brand names, MOA & toxicity color
                    brand_meta = BRAND_LOOKUP.get(chem_lower, {})
                    records.append({
                        "record_id": re.sub(r"[^a-z0-9]+", "_", f"{chem_lower}_{crop_norm}").strip("_"),
                        "primary_brand": brand_meta.get("brands", [""])[0] if brand_meta.get("brands") else "",
                        "brand_names": brand_meta.get("brands", []),
                        "aliases": brand_meta.get("aliases", []),
                        "active_ingredient_formulation": current_chemical,
                        "crop": current_crop,
                        "target_pests": pest_raw,
                        "formulation_dose_per_ha_raw": form_raw,
                        "water_dilution_l_per_ha_raw": water_raw,
                        "dose_per_liter": dose_per_liter,
                        "unit": unit,
                        "dose_15l_tank": round(dose_per_liter * 15, 2) if dose_per_liter else None,
                        "phi_days": int(phi_val) if phi_val is not None else None,
                        "moa_group": brand_meta.get("moa_group", ""),
                        "toxicity_color": brand_meta.get("toxicity_color", ""),
                        "regulatory_status": reg_status,
                        "source_citation": reg_note,
                        "needs_human_review": needs_review,
                    })

    return records


def save_staging(records):
    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    # Deduplicate by (active_ingredient_formulation, crop, target_pests)
    dedup = {}
    for rec in records:
        key = (
            rec["active_ingredient_formulation"].lower(),
            rec["crop"].lower(),
            rec["target_pests"].lower(),
        )
        dedup[key] = rec
    clean_records = list(dedup.values())

    json_path = STAGING_DIR / "cibrc_staged.json"
    csv_path = STAGING_DIR / "cibrc_staged.csv"

    json_path.write_text(json.dumps(clean_records, indent=2, ensure_ascii=False), encoding="utf-8")

    fieldnames = [
        "record_id", "primary_brand", "brand_names", "aliases",
        "active_ingredient_formulation", "crop", "target_pests",
        "formulation_dose_per_ha_raw", "water_dilution_l_per_ha_raw",
        "dose_per_liter", "unit", "dose_15l_tank", "phi_days",
        "moa_group", "toxicity_color", "regulatory_status",
        "source_citation", "needs_human_review",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for rec in clean_records:
            row = dict(rec)
            row["brand_names"] = "; ".join(rec["brand_names"])
            row["aliases"] = "; ".join(rec["aliases"])
            writer.writerow(row)

    auto_clean = sum(1 for r in clean_records if not r["needs_human_review"])
    flagged = len(clean_records) - auto_clean
    print(f"\n[DONE] Staged {len(clean_records)} unique rows -> {json_path} & {csv_path}")
    print(f"       Clean single-rate rows: {auto_clean} | Flagged for human review: {flagged}")
    print("       Next step: Review flagged rows before promoting to spray_sathi_dosage_db.csv")


def main():
    parser = argparse.ArgumentParser(description="Scrape & stage official CIBRC/PPQS pesticide PDFs.")
    parser.add_argument("--discover", action="store_true", help="Scrape PDF links from ppqs.gov.in")
    parser.add_argument("--pdf-dir", type=Path, default=PDF_CACHE_DIR, help="Directory of PPQS PDFs to parse")
    parser.add_argument("--all-crops", action="store_true", help="Do not filter to core pilot crops")
    parser.add_argument("--insecure-ssl", action="store_true", help="Fallback if ppqs.gov.in SSL chain fails")
    args = parser.parse_args()

    if args.discover:
        discover_and_download_pdfs(args.pdf_dir, verify_ssl=not args.insecure_ssl)

    pdfs = sorted(args.pdf_dir.glob("*.pdf"))
    if not pdfs:
        print(f"[INFO] No PDFs found in {args.pdf_dir}.")
        print("       Run with --discover, or download Major Uses of Pesticides PDFs from")
        print("       https://ppqs.gov.in/divisions/cib-rc/major-uses-of-pesticides into that folder.")
        return

    all_records = []
    for pdf in pdfs:
        all_records.extend(parse_ppqs_pdf(pdf, filter_crops=not args.all_crops))

    save_staging(all_records)


if __name__ == "__main__":
    main()
