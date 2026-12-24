"""Import consented, manually labeled Indian pesticide bottle photos (CSV or Label Studio JSON)."""
from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path
from typing import Any

from schemas.label_parser import LabelParserTarget
from scrub_pii import redact_phone_numbers, scrub_image_exif

MONTHS = {
    "jan": "01", "feb": "02", "mar": "03", "apr": "04", "may": "05", "jun": "06",
    "jul": "07", "aug": "08", "sep": "09", "sept": "09", "oct": "10", "nov": "11", "dec": "12",
}


def normalize_indian_date(raw: str | None) -> str | None:
    """Parse real Indian stamp formats (`MFG 04/25`, `EXP MAR 2027`, `2026-10`, `15.08.2027`)."""
    s = (raw or "").strip()
    if not s:
        return None
    s = re.sub(r"^(?:mfg|mfd|exp|expiry|use\s*before|best\s*before)[:.\s-]*", "", s, flags=re.IGNORECASE).strip()

    if re.match(r"^\d{4}-\d{2}(?:-\d{2})?$", s):
        return s

    m = re.match(r"^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$", s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{mo:02d}-{d:02d}"

    m = re.match(r"^(\d{1,2})[./-](\d{2}|\d{4})$", s)
    if m:
        mo = int(m.group(1))
        y = int(m.group(2))
        y = (2000 + y if y < 80 else 1900 + y) if y < 100 else y
        if 1 <= mo <= 12:
            return f"{y:04d}-{mo:02d}"

    m = re.match(r"^([a-z]{3,9})[\s./-]+(\d{2}|\d{4})$", s, re.IGNORECASE)
    if m:
        mo_str = MONTHS.get(m.group(1)[:4].lower()) or MONTHS.get(m.group(1)[:3].lower())
        y = int(m.group(2))
        y = (2000 + y if y < 80 else 1900 + y) if y < 100 else y
        if mo_str:
            return f"{y:04d}-{mo_str}"

    m = re.match(r"^(\d{1,2})[\s./-]+([a-z]{3,9})[\s./-]+(\d{2}|\d{4})$", s, re.IGNORECASE)
    if m:
        d = int(m.group(1))
        mo_str = MONTHS.get(m.group(2)[:4].lower()) or MONTHS.get(m.group(2)[:3].lower())
        y = int(m.group(3))
        y = (2000 + y if y < 80 else 1900 + y) if y < 100 else y
        if mo_str and 1 <= d <= 31:
            return f"{y:04d}-{mo_str}-{d:02d}"

    return None


def import_from_csv(csv_path: Path, image_dir: Path, out_dir: Path) -> list[dict[str, Any]]:
    clean_img_dir = out_dir / "images"
    clean_img_dir.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, Any]] = []

    with csv_path.open("r", encoding="utf-8") as fh:
        for idx, row in enumerate(csv.DictReader(fh), start=1):
            src = image_dir / row["filename"]
            if not src.exists():
                continue
            dst = clean_img_dir / f"real_{idx:05d}.jpg"
            scrub_image_exif(src, dst)

            unreadable = [f.strip() for f in (row.get("unreadable_fields") or "").split(",") if f.strip()]
            target = LabelParserTarget(
                status=(row.get("status") or "OK").upper(),
                brand_name=row.get("brand_name") or None,
                active_ingredient=row.get("active_ingredient") or None,
                formulation=(row.get("formulation") or "").upper() or None,
                cir_reg_no=row.get("cir_reg_no") or None,
                batch_no=row.get("batch_no") or None,
                mfg_date=normalize_indian_date(row.get("mfg_date")),
                expiry_date=normalize_indian_date(row.get("expiry_date")),
                net_content=row.get("net_content") or None,
                toxicity_triangle=(row.get("toxicity_triangle") or "").upper() or None,
                qr_url=row.get("qr_url") or None,
                unreadable_fields=unreadable,
                confidence=float(row.get("confidence") or 1.0),
            )
            records.append({
                "id": f"real_{idx:05d}",
                "image_path": str(dst),
                "is_synthetic": False,
                "entity_group": f"{(target.active_ingredient or 'unknown').lower()}::{(row.get('brand_layout_id') or target.brand_name or 'real').lower()}",
                "note": redact_phone_numbers(row.get("note") or ""),
                "target": target.model_dump(),
            })

    out_jsonl = out_dir / "real_labeled.jsonl"
    out_jsonl.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in records) + ("\n" if records else ""), encoding="utf-8")
    return records


def main() -> int:
    parser = argparse.ArgumentParser(description="Import consented real pesticide bottle photos with EXIF scrubbing")
    parser.add_argument("--csv", required=True, type=Path)
    parser.add_argument("--images", required=True, type=Path)
    parser.add_argument("--out", default=Path(__file__).resolve().parent / "work" / "real", type=Path)
    args = parser.parse_args()
    recs = import_from_csv(args.csv, args.images, args.out)
    print(f"Imported & EXIF-scrubbed {len(recs)} real photos -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
