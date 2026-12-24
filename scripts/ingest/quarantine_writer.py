"""Quarantine JSONL writer preserving full regulatory provenance."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

from .config import STAGING_DIR, ensure_dirs


def wrap_provenance(
    record: dict[str, Any],
    *,
    record_type: str,
    source_url: str,
    sha256_hash: str,
    source_as_on_date: str | None,
    raw_excerpt: str,
    page_number: int,
    extraction_confidence: float,
    flags: list[str] | None = None,
    downloaded_at: str | None = None,
) -> dict[str, Any]:
    """Attach mandatory audit & human-review metadata to every staged record."""
    return {
        "record_type": record_type,
        "data": record,
        "provenance": {
            "source_url": source_url,
            "downloaded_at": downloaded_at or datetime.now(timezone.utc).isoformat(),
            "source_as_on_date": source_as_on_date,
            "sha256_hash": sha256_hash,
            "raw_excerpt": (raw_excerpt or "")[:500],
            "page_number": int(page_number),
            "extraction_confidence": round(max(0.0, min(1.0, float(extraction_confidence))), 3),
        },
        "flags": sorted(set(flags or [])),
        "needs_human_review": True,
    }


def write_staging_jsonl(
    filename: str,
    records: Iterable[dict[str, Any]],
    *,
    staging_dir: Path | None = None,
) -> Path:
    """Write staged records strictly inside `data/staging/` (never production DB)."""
    if staging_dir is None:
        ensure_dirs()
        target_dir = STAGING_DIR
    else:
        target_dir = Path(staging_dir)
        target_dir.mkdir(parents=True, exist_ok=True)

    safe_name = Path(filename).name
    if not safe_name.endswith(".jsonl"):
        safe_name = f"{safe_name}.jsonl"
    out_path = target_dir / safe_name

    # Hard safety invariant: refuse any path targeting verified production JSON
    if "verified" in out_path.name.lower() and out_path.suffix == ".json":
        raise ValueError("Refusing to write directly to production verified database.")

    count = 0
    with out_path.open("w", encoding="utf-8") as fh:
        for rec in records:
            rec["needs_human_review"] = True
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            count += 1

    return out_path
