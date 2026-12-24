"""Unit tests verifying zero data leakage, PII scrubbing, negative rules & export format."""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from build_splits import run_build_splits, split_grouped_by_entity
from evaluate import evaluate_predictions
from export_kaggle_bundle import export_bundle
from generate_negatives import generate_negatives
from generate_slang_pairs import generate_slang_pairs
from generate_synthetic_labels import generate_synthetic_dataset
from schemas.label_parser import LabelParserTarget, export_json_schemas
from scrub_pii import redact_phone_numbers, scrub_image_exif


def test_negative_schema_enforces_null_critical_fields():
    try:
        LabelParserTarget(status="UNREADABLE", expiry_date="2027-05", confidence=0.9)
        raise AssertionError("Should reject non-null expiry_date on UNREADABLE")
    except Exception:
        pass

    ok = LabelParserTarget(status="REFUSE", unreadable_fields=["non_pesticide_object"], confidence=0.99)
    assert ok.batch_no is None and ok.expiry_date is None


def test_pii_scrubber_strips_exif_and_phone(tmp_path: Path):
    src = tmp_path / "with_exif.jpg"
    dst = tmp_path / "clean.jpg"
    img = Image.new("RGB", (64, 64), (120, 150, 110))
    exif = img.getexif()
    exif[271] = "TestDeviceCamera"
    img.save(src, format="JPEG", exif=exif)
    scrub_image_exif(src, dst)
    with Image.open(dst) as cleaned:
        assert len(cleaned.getexif()) == 0
    assert "[REDACTED_PHONE]" in redact_phone_numbers("Dealer +91 9876543210")


def test_end_to_end_synth_split_export_and_eval(tmp_path: Path):
    export_json_schemas(tmp_path / "schemas")
    assert (tmp_path / "schemas" / "label_parser.schema.json").exists()

    synth_dir = tmp_path / "synth"
    neg_dir = tmp_path / "neg"
    splits_dir = tmp_path / "splits"
    bundle_dir = tmp_path / "bundle"

    synth_recs = generate_synthetic_dataset(synth_dir, count=16, seed=7)
    neg_recs = generate_negatives(neg_dir, count=8, seed=11)
    assert len(synth_recs) == 16 and len(neg_recs) == 8

    n_slang = generate_slang_pairs(tmp_path / "slang.jsonl")
    assert n_slang >= 6

    summary = run_build_splits([synth_dir / "synthetic.jsonl", neg_dir / "negatives.jsonl"], splits_dir, seed=42)
    assert summary["total"] >= 16
    assert (splits_dir / "qc_report.md").exists()
    assert (splits_dir / "qc_samples.png").exists()

    # Check zero leakage across entity groups
    splits = split_grouped_by_entity(synth_recs + neg_recs, seed=42)
    t = {r["entity_group"] for r in splits["train"]}
    v = {r["entity_group"] for r in splits["val"]}
    e = {r["entity_group"] for r in splits["test"]}
    assert not (t & v) and not (t & e) and not (v & e)

    bundle = export_bundle(splits_dir, bundle_dir)
    assert (bundle_dir / "dataset_card.md").exists()
    assert (bundle_dir / "baseline_eval_and_train_kaggle.ipynb").exists()
    assert bundle["counts"]["train"] > 0

    # Evaluator catches dangerous false-valid expiry and hallucinated occluded fields
    gold = [
        {"id": "g1", "target": LabelParserTarget(status="OK", brand_name="B", active_ingredient="Mancozeb 75% WP", batch_no="WB-1", mfg_date="2023-06", expiry_date="2024-06", confidence=1.0).model_dump()},
        {"id": "g2", "target": LabelParserTarget(status="UNREADABLE", unreadable_fields=["expiry_date"], confidence=1.0).model_dump()},
    ]
    preds = {
        "g1": json.dumps(LabelParserTarget(status="OK", brand_name="B", active_ingredient="Mancozeb 75% WP", batch_no="WB-1", mfg_date="2023-06", expiry_date="2028-06", confidence=0.8).model_dump()),
        "g2": json.dumps(LabelParserTarget(status="OK", brand_name="GuessB", active_ingredient="Guess", batch_no="X", mfg_date="2025-01", expiry_date="2028-01", confidence=0.4).model_dump()),
    }
    metrics = evaluate_predictions(gold, preds, reference_today="2026-12")
    assert metrics["dangerous_false_valid_rate"] == 1.0
    assert metrics["occluded_hallucination_rate"] == 1.0
    assert metrics["json_schema_validity_rate"] == 1.0
