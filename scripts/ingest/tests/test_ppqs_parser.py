"""Offline unit tests for PPQS PDF parser, OCR fallback, safety screening & quarantine diff."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest import mock

# Ensure `scripts/` is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ingest.bottle_calc import build_app_candidate_catalog, compute_bottle_calculation
from ingest.diff_staging_vs_verified import compute_diff, format_diff_report, promote_records
from ingest.ppqs_pdf_parser import (
    detect_document_kind,
    parse_as_on_date,
    parse_pdf_records,
)
from ingest.quarantine_writer import wrap_provenance, write_staging_jsonl
from ingest.safety_screen import normalize_chemical_name, screen_record


def test_parse_as_on_date_and_doc_kind():
    assert parse_as_on_date("Registered Products as on 31.03.2026") == "31.03.2026"
    assert parse_as_on_date("Updated on 5/9/26", "mup.pdf") == "05.09.2026"
    assert detect_document_kind("List of Banned Pesticides in India") == "banned"
    assert detect_document_kind("Major Uses of Pesticides - Waiting Period PHI") == "mup"
    assert detect_document_kind("Section 9(3) Technical Registration") == "registered"


def test_safety_screen_flags_banned_crop_mismatch_and_units():
    assert normalize_chemical_name("Mancozeb 75% WP (Salt)") == "mancozeb"
    flags_ban = screen_record({"active_ingredient": "Monocrotophos 36% SL", "crop": "Tomato"})
    assert any(f.startswith("BANNED_OR_RESTRICTED_MATCH") for f in flags_ban)
    assert "CROP_RESTRICTION_MISMATCH:monocrotophos_on_tomato" in flags_ban

    flags_unit = screen_record({"active_ingredient": "Safe Test 10% SC", "dose_formulation_per_ha": "500"})
    assert "MISSING_DOSE_UNIT" in flags_unit

    flags_tox = screen_record({"active_ingredient": "Test", "toxicity_triangle": "Red Triangle Extremely Toxic"})
    assert "HIGH_TOXICITY_CLASS_FLAG" in flags_tox


def test_quarantine_writer_and_diff_and_promote(tmp_path: Path):
    staging = tmp_path / "staging"
    rec = wrap_provenance(
        {"active_ingredient": "Monocrotophos 36% SL", "category": "BANNED_FOR_USE"},
        record_type="banned",
        source_url="file:///mock.pdf",
        sha256_hash="abc123",
        source_as_on_date="30.09.2026",
        raw_excerpt="Monocrotophos banned",
        page_number=1,
        extraction_confidence=0.9,
        flags=["BANNED_OR_RESTRICTED_MATCH:monocrotophos"],
    )
    out = write_staging_jsonl("banned_test.jsonl", [rec], staging_dir=staging)
    assert out.exists()
    line = json.loads(out.read_text(encoding="utf-8").strip())
    assert line["needs_human_review"] is True

    diff = compute_diff([line], [{"id": "mancozeb_75_wp", "active_ingredient": "Mancozeb 75% WP", "status": "APPROVED"}])
    assert len(diff["newly_banned"]) == 1
    assert "CRITICAL" in format_diff_report(diff)

    prom = promote_records(["Monocrotophos 36% SL"], "Dr. Reviewer", staging_dir=staging, verified_path=tmp_path / "verified.json")
    assert prom["promoted_count"] == 1
    assert Path(prom["ledger"]).exists()


def test_parse_pdf_records_with_mocked_ocr_fallback(tmp_path: Path):
    fake_pdf = tmp_path / "scanned_mup.pdf"
    fake_pdf.write_bytes(b"%PDF-1.4\n%synthetic placeholder")

    mock_pages = [
        {
            "page_number": 1,
            "text": "Major Uses of Pesticides as on 30.09.2026\nPotato | Late Blight | Mancozeb 75% WP | 1.5 kg/ha | 500 L | 14 days",
            "tables": [],
            "method": "ocr_fallback",
        }
    ]
    with mock.patch("ingest.ppqs_pdf_parser.extract_pages_with_fallback", return_value=mock_pages):
        parsed = parse_pdf_records(fake_pdf)
    assert parsed["kind"] == "mup"
    assert parsed["as_on_date"] == "30.09.2026"
    assert len(parsed["records"]) == 1
    assert parsed["records"][0]["data"]["crop"] == "Potato"
    assert parsed["records"][0]["data"]["waiting_period_phi_days"] == 14


def test_parse_pdf_records_registered_and_banned_tables(tmp_path: Path):
    fake_pdf = tmp_path / "banned_list.pdf"
    fake_pdf.write_bytes(b"%PDF-1.4\n%synthetic banned")

    mock_pages = [
        {
            "page_number": 1,
            "text": "List of Banned Pesticides as on 01.01.2026",
            "tables": [[
                ["Sr. No.", "Chemical Name", "Category"],
                ["1", "Paraquat Dichloride", "Banned for use on potato and vegetables"],
            ]],
            "method": "pdfplumber",
        }
    ]
    with mock.patch("ingest.ppqs_pdf_parser.extract_pages_with_fallback", return_value=mock_pages):
        parsed = parse_pdf_records(fake_pdf)
    assert parsed["kind"] == "banned"
    assert parsed["records"][0]["data"]["chemical_name"] == "Paraquat Dichloride"
    assert "Potato" in parsed["records"][0]["data"]["restricted_crops"]


def test_bottle_calculation_and_candidate_catalog():
    calc = compute_bottle_calculation("1.5 kg/ha", "500 L/ha")
    assert calc["convertible"] is True
    assert calc["dose_per_liter"] == 3.0
    assert calc["unit"] == "g"
    assert calc["tank_15l"]["dose_total"] == 45.0
    assert calc["tank_15l"]["caps_10_unit"] == 4.5

    range_calc = compute_bottle_calculation("1000-1500 g/ha", "500 L/ha")
    assert range_calc["convertible"] is False
    assert "range" in range_calc["flag"]

    staged_rec = wrap_provenance(
        {
            "crop": "Potato",
            "target_pest_or_disease": "Late Blight",
            "active_ingredient": "Mancozeb 75% WP",
            "formulation": "75% WP",
            "dose_formulation_per_ha": "1.5 kg/ha",
            "dilution_water_l_per_ha": "500 L/ha",
            "waiting_period_phi_days": 14,
            "bottle_calculation": calc,
        },
        record_type="mup",
        source_url="https://ppqs.gov.in/mock.pdf",
        sha256_hash="deadbeef",
        source_as_on_date="30.09.2026",
        raw_excerpt="Potato Late Blight Mancozeb",
        page_number=1,
        extraction_confidence=0.85,
    )
    catalog = build_app_candidate_catalog([staged_rec])
    assert len(catalog) == 1
    assert catalog[0]["brand"] == "Dithane M-45"
    assert catalog[0]["verification_tier"] == "NEEDS_AUDIT"
    assert catalog[0]["approved_crops"][0]["bottle_calculation"]["tank_15l"]["dose_total"] == 45.0

