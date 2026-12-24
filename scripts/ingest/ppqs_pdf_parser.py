"""PPQS / CIBRC PDF fetcher and multi-strategy extractor.

Supports BOTH:
  - Live polite fetching (`--live`) with robots.txt check, rate-limiting, and SHA-256 caching
  - Offline local directory (`--local-pdf-dir`) when a govt portal blocks bots or times out

Extraction strategy per page:
  1. `pdfplumber` bordered table extraction
  2. `pymupdf` (`fitz`) layout/text block extraction
  3. Automatic OCR fallback (`pytesseract` + `pdf2image`) when extractable chars < 40
"""
from __future__ import annotations

import hashlib
import logging
import re
import time
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup
from pydantic import BaseModel, Field

from .bottle_calc import compute_bottle_calculation, enrich_metadata
from .config import (
    DEFAULT_RATE_LIMIT_SEC,
    OCR_CHAR_THRESHOLD,
    RAW_PDF_DIR,
    REQUEST_TIMEOUT_SEC,
    USER_AGENT,
    ensure_dirs,
    is_allowed_by_robots,
)

logger = logging.getLogger("ingest.ppqs")

AS_ON_RE = re.compile(
    r"(?:as\s+on|dated|updated\s+on|w\.e\.f\.?)\s*[:.-]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})",
    re.IGNORECASE,
)
FORMULATION_RE = re.compile(
    r"\b(\d+(?:\.\d+)?\s*%?\s*(?:WP|WG|WDG|SG|SC|SL|EC|CG|CS|EW|OD|SP|GR|DP))\b",
    re.IGNORECASE,
)
SECTION_RE = re.compile(r"\b(?:9\s*\(\s*3\s*\)|9\s*\(\s*4\s*\)|u/s\s*9\(3\)|u/s\s*9\(4\))\b", re.IGNORECASE)


class RegisteredProductRow(BaseModel):
    active_ingredient: str
    formulation: str | None = None
    registration_section: str | None = None
    status: str = "REGISTERED"


class BannedProductRow(BaseModel):
    chemical_name: str
    category: str = Field(
        description="BANNED_FOR_USE | BANNED_FOR_IMPORT_MFG | REFUSED | RESTRICTED | WITHDRAWN"
    )
    restricted_crops: list[str] = Field(default_factory=list)
    effective_note: str | None = None


class MupDosageRow(BaseModel):
    crop: str
    target_pest_or_disease: str
    active_ingredient: str
    formulation: str | None = None
    dose_ai_per_ha: str | None = None
    dose_formulation_per_ha: str | None = None
    dilution_water_l_per_ha: str | None = None
    waiting_period_phi_days: int | None = None
    bottle_calculation: dict[str, Any] = Field(default_factory=dict)
    brand_metadata: dict[str, Any] = Field(default_factory=dict)
    extraction_confidence: float = 0.7


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_as_on_date(text: str, filename: str = "") -> str | None:
    """Extract `as on DD.MM.YYYY` directly from PDF header text or filename."""
    for candidate in (text[:2500], filename):
        m = AS_ON_RE.search(candidate or "")
        if m:
            raw = m.group(1).replace("/", ".").replace("-", ".")
            parts = raw.split(".")
            if len(parts) == 3 and len(parts[2]) == 2:
                parts[2] = f"20{parts[2]}"
            return ".".join(p.zfill(2) if i < 2 else p for i, p in enumerate(parts))
        m2 = re.search(r"(\d{2}[._-]\d{2}[._-]\d{4})", candidate or "")
        if m2:
            return m2.group(1).replace("_", ".").replace("-", ".")
    return None


def discover_pdf_links(index_url: str, *, client: httpx.Client | None = None) -> list[dict[str, str]]:
    """Dynamically discover PDF links from PPQS/CIBRC HTML pages (never hardcode dates)."""
    if not is_allowed_by_robots(index_url):
        logger.warning("Skipping %s (disallowed by robots.txt)", index_url)
        return []

    own_client = client is None
    http = client or httpx.Client(
        headers={"User-Agent": USER_AGENT},
        timeout=REQUEST_TIMEOUT_SEC,
        follow_redirects=True,
    )
    try:
        resp = http.get(index_url)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        links: list[dict[str, str]] = []
        seen: set[str] = set()
        for a in soup.find_all("a", href=True):
            href = a["href"].strip()
            if ".pdf" not in href.lower():
                continue
            full_url = urljoin(str(resp.url), href)
            if full_url in seen:
                continue
            seen.add(full_url)
            links.append({"url": full_url, "title": a.get_text(" ", strip=True)})
        return links
    finally:
        if own_client:
            http.close()


def download_pdf_cached(
    url: str,
    *,
    cache_dir: Path | None = None,
    rate_limit_sec: float = DEFAULT_RATE_LIMIT_SEC,
    client: httpx.Client | None = None,
) -> tuple[Path, str]:
    """Download a PDF politely with robots.txt check and SHA-256 content caching."""
    if not is_allowed_by_robots(url):
        raise PermissionError(f"robots.txt disallows fetching {url}")

    ensure_dirs()
    out_dir = cache_dir or RAW_PDF_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()[:12]
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(url.split("?")[0]).name) or "document.pdf"
    target = out_dir / f"{url_hash}_{safe_name}"

    if target.exists() and target.stat().st_size > 200:
        return target, sha256_file(target)

    if rate_limit_sec > 0:
        time.sleep(rate_limit_sec)

    own_client = client is None
    http = client or httpx.Client(
        headers={"User-Agent": USER_AGENT},
        timeout=REQUEST_TIMEOUT_SEC,
        follow_redirects=True,
    )
    try:
        resp = http.get(url)
        resp.raise_for_status()
        target.write_bytes(resp.content)
        return target, sha256_file(target)
    finally:
        if own_client:
            http.close()


def ocr_pdf_page(pdf_path: Path, page_index: int) -> str:
    """Fallback OCR via pytesseract + pdf2image for scanned Indian govt PDFs."""
    try:
        from pdf2image import convert_from_path
        import pytesseract
    except ImportError:
        logger.warning("pytesseract/pdf2image unavailable; skipping OCR fallback for page %d", page_index + 1)
        return ""

    images = convert_from_path(str(pdf_path), first_page=page_index + 1, last_page=page_index + 1, dpi=220)
    if not images:
        return ""
    return pytesseract.image_to_string(images[0]) or ""


def extract_pages_with_fallback(
    pdf_path: Path,
    *,
    ocr_threshold: int = OCR_CHAR_THRESHOLD,
    ocr_fn=ocr_pdf_page,
) -> list[dict[str, Any]]:
    """Extract tables and text per page via pdfplumber -> pymupdf -> OCR fallback."""
    pages: list[dict[str, Any]] = []
    fitz_doc = None
    plumber_pdf = None

    try:
        import fitz  # PyMuPDF
        fitz_doc = fitz.open(str(pdf_path))
    except ImportError:
        logger.debug("pymupdf (fitz) not installed; relying on pdfplumber/OCR.")

    try:
        import pdfplumber
        plumber_pdf = pdfplumber.open(str(pdf_path))
    except ImportError:
        logger.debug("pdfplumber not installed; relying on pymupdf/OCR.")

    if plumber_pdf is None and fitz_doc is None:
        # Pure OCR fallback if neither PDF parser is installed
        text = ocr_fn(pdf_path, 0)
        return [{"page_number": 1, "text": text, "tables": [], "method": "ocr_only"}]

    total_pages = len(plumber_pdf.pages) if plumber_pdf is not None else len(fitz_doc)
    try:
        for idx in range(total_pages):
            tables: list[list[list[str]]] = []
            text = ""
            method = "text"

            if plumber_pdf is not None:
                p_page = plumber_pdf.pages[idx]
                raw_tables = p_page.extract_tables() or []
                for tbl in raw_tables:
                    cleaned = [[(c or "").replace("\n", " ").strip() for c in row] for row in tbl if row]
                    if cleaned:
                        tables.append(cleaned)
                text = (p_page.extract_text() or "").strip()
                method = "pdfplumber"

            if len(text) < ocr_threshold and fitz_doc is not None:
                fitz_text = (fitz_doc[idx].get_text("text") or "").strip()
                if len(fitz_text) > len(text):
                    text = fitz_text
                    method = "pymupdf"

            if len(text) < ocr_threshold and not tables:
                ocr_text = (ocr_fn(pdf_path, idx) or "").strip()
                if ocr_text:
                    text = ocr_text
                    method = "ocr_fallback"

            pages.append({
                "page_number": idx + 1,
                "text": text,
                "tables": tables,
                "method": method,
            })
    finally:
        if plumber_pdf is not None:
            plumber_pdf.close()
        if fitz_doc is not None:
            fitz_doc.close()

    return pages


def detect_document_kind(text: str, filename: str = "") -> str:
    """Classify PDF into `banned`, `mup`, or `registered`."""
    blob = f"{filename} {text[:2000]}".lower()
    if any(k in blob for k in ("banned", "refused", "withdrawn", "prohibited")):
        return "banned"
    if any(k in blob for k in ("major uses", "waiting period", "dilution", "target pest")):
        return "mup"
    return "registered"


def _classify_ban_category(text: str) -> str:
    low = (text or "").lower()
    if "import" in low and ("manufacture" in low or "mfg" in low):
        return "BANNED_FOR_IMPORT_MFG"
    if "refused" in low:
        return "REFUSED"
    if "withdrawn" in low:
        return "WITHDRAWN"
    if "restricted" in low:
        return "RESTRICTED"
    return "BANNED_FOR_USE"


def _parse_int_phi(value: str | None) -> int | None:
    if not value:
        return None
    m = re.search(r"(\d{1,3})", str(value))
    return int(m.group(1)) if m else None


def parse_pdf_records(
    pdf_path: Path,
    *,
    kind: str | None = None,
    ocr_fn=ocr_pdf_page,
) -> dict[str, Any]:
    """Parse a PPQS/CIBRC PDF into normalized records + document provenance."""
    pages = extract_pages_with_fallback(pdf_path, ocr_fn=ocr_fn)
    first_text = pages[0]["text"] if pages else ""
    as_on_date = parse_as_on_date(first_text, pdf_path.name)
    doc_kind = kind or detect_document_kind(first_text, pdf_path.name)
    records: list[dict[str, Any]] = []

    for page in pages:
        pno = page["page_number"]
        tables = page["tables"]
        text = page["text"]

        if doc_kind == "banned":
            parsed_any = False
            for tbl in tables:
                for row in tbl:
                    joined = " | ".join(row)
                    if not joined.strip() or re.search(r"sr\.?\s*no|chemical\s*name|pesticide", row[0].lower() + " " + (row[1].lower() if len(row) > 1 else "")):
                        continue
                    cols = [c for c in row if c.strip()]
                    if not cols:
                        continue
                    chem = cols[1] if cols[0].isdigit() and len(cols) > 1 else cols[0]
                    note = " ".join(cols[2:]) if len(cols) > 2 else joined
                    crops = [c.strip() for c in re.findall(r"\b(potato|tomato|brinjal|chilli|guava|groundnut|jowar|paddy|rice|cotton|vegetables?)\b", note, re.IGNORECASE)]
                    item = BannedProductRow(
                        chemical_name=chem.strip(),
                        category=_classify_ban_category(note),
                        restricted_crops=sorted({c.title() for c in crops}),
                        effective_note=note.strip() or None,
                    )
                    records.append({"data": item.model_dump(), "page_number": pno, "raw_excerpt": joined, "confidence": 0.85, "method": page["method"]})
                    parsed_any = True

            if not parsed_any:
                for line in text.splitlines():
                    clean = line.strip()
                    if not clean or len(clean) < 5 or re.match(r"^(?:list of|as on|sl\.?\s*no)", clean, re.IGNORECASE):
                        continue
                    m = re.match(r"^(?:\d+[.)]\s*)?([A-Za-z][A-Za-z0-9\s\-()%/]+?)(?:\s*[-–:]\s*(.+))?$", clean)
                    if not m:
                        continue
                    chem = m.group(1).strip()
                    note = (m.group(2) or clean).strip()
                    if len(chem) < 3:
                        continue
                    item = BannedProductRow(
                        chemical_name=chem,
                        category=_classify_ban_category(note),
                        effective_note=note,
                    )
                    records.append({"data": item.model_dump(), "page_number": pno, "raw_excerpt": clean, "confidence": 0.65 if page["method"] != "ocr_fallback" else 0.5, "method": page["method"]})

        elif doc_kind == "mup":
            current_crop = ""
            current_ai = ""
            for tbl in tables:
                for row in tbl:
                    joined = " | ".join(row)
                    if not joined.strip():
                        continue
                    low = joined.lower()
                    if "target pest" in low or ("crop" in low and "dose" in low):
                        continue
                    padded = row + [""] * max(0, 7 - len(row))
                    crop = padded[0].strip() or current_crop
                    pest = padded[1].strip()
                    ai_or_dose_ai = padded[2].strip()
                    dose_ai = padded[3].strip()
                    dose_form = padded[4].strip()
                    water = padded[5].strip()
                    phi_raw = padded[6].strip()
                    if crop:
                        current_crop = crop
                    # Handle common heading/multi-line continuation layouts
                    if FORMULATION_RE.search(ai_or_dose_ai):
                        current_ai = ai_or_dose_ai
                    if not crop or not pest:
                        continue
                    fm = FORMULATION_RE.search(current_ai or joined)
                    ai_clean = current_ai or ai_or_dose_ai or "UNKNOWN"
                    item = MupDosageRow(
                        crop=crop,
                        target_pest_or_disease=pest,
                        active_ingredient=ai_clean,
                        formulation=fm.group(1).upper() if fm else None,
                        dose_ai_per_ha=dose_ai or None,
                        dose_formulation_per_ha=dose_form or None,
                        dilution_water_l_per_ha=water or None,
                        waiting_period_phi_days=_parse_int_phi(phi_raw),
                        bottle_calculation=compute_bottle_calculation(dose_form or None, water or None),
                        brand_metadata=enrich_metadata(ai_clean),
                        extraction_confidence=0.82 if fm else 0.62,
                    )
                    records.append({"data": item.model_dump(), "page_number": pno, "raw_excerpt": joined, "confidence": item.extraction_confidence, "method": page["method"]})

            if not tables:
                for line in text.splitlines():
                    clean = line.strip()
                    if not clean or re.match(r"^(?:major uses|as on|crop\s+pest)", clean, re.IGNORECASE):
                        continue
                    parts = [p.strip() for p in re.split(r"\s*\|\s*|\t+|\s{2,}", clean) if p.strip()]
                    if len(parts) >= 4:
                        fm = FORMULATION_RE.search(clean)
                        ai_clean = parts[2]
                        dose_form_val = parts[3]
                        water_val = parts[4] if len(parts) > 4 else None
                        item = MupDosageRow(
                            crop=parts[0],
                            target_pest_or_disease=parts[1],
                            active_ingredient=ai_clean,
                            formulation=fm.group(1).upper() if fm else None,
                            dose_formulation_per_ha=dose_form_val,
                            dilution_water_l_per_ha=water_val,
                            waiting_period_phi_days=_parse_int_phi(parts[5] if len(parts) > 5 else None),
                            bottle_calculation=compute_bottle_calculation(dose_form_val, water_val),
                            brand_metadata=enrich_metadata(ai_clean),
                            extraction_confidence=0.58 if page["method"] == "ocr_fallback" else 0.72,
                        )
                        records.append({"data": item.model_dump(), "page_number": pno, "raw_excerpt": clean, "confidence": item.extraction_confidence, "method": page["method"]})

        else:  # registered
            parsed_any = False
            for tbl in tables:
                for row in tbl:
                    joined = " | ".join(row)
                    if not joined.strip() or re.search(r"sr\.?\s*no|name of pesticide|active ingredient", joined.lower()):
                        continue
                    cols = [c for c in row if c.strip()]
                    if not cols:
                        continue
                    raw_name = cols[1] if cols[0].isdigit() and len(cols) > 1 else cols[0]
                    fm = FORMULATION_RE.search(joined)
                    sm = SECTION_RE.search(joined)
                    item = RegisteredProductRow(
                        active_ingredient=raw_name.strip(),
                        formulation=fm.group(1).upper() if fm else None,
                        registration_section=sm.group(0).strip() if sm else None,
                    )
                    records.append({"data": item.model_dump(), "page_number": pno, "raw_excerpt": joined, "confidence": 0.85, "method": page["method"]})
                    parsed_any = True

            if not parsed_any:
                for line in text.splitlines():
                    clean = line.strip()
                    if not clean or len(clean) < 4 or re.match(r"^(?:registered|as on|sl\.?\s*no|list of)", clean, re.IGNORECASE):
                        continue
                    stripped = re.sub(r"^\d+[.)]\s*", "", clean)
                    fm = FORMULATION_RE.search(stripped)
                    sm = SECTION_RE.search(stripped)
                    item = RegisteredProductRow(
                        active_ingredient=stripped,
                        formulation=fm.group(1).upper() if fm else None,
                        registration_section=sm.group(0).strip() if sm else None,
                    )
                    records.append({"data": item.model_dump(), "page_number": pno, "raw_excerpt": clean, "confidence": 0.62 if page["method"] != "ocr_fallback" else 0.48, "method": page["method"]})

    return {
        "kind": doc_kind,
        "as_on_date": as_on_date,
        "sha256_hash": sha256_file(pdf_path),
        "records": records,
    }
