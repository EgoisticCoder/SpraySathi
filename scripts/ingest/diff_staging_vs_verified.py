"""Diff `data/staging/*.jsonl` against verified production JSON + explicit human promotion."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import STAGING_DIR, resolve_verified_db_path
from .safety_screen import normalize_chemical_name


def load_verified_products(path: Path | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    target = path or resolve_verified_db_path()
    if not target.exists():
        return {"metadata": {}, "products": []}, []
    with target.open("r", encoding="utf-8") as fh:
        payload = json.load(fh)
    products = payload.get("products", []) if isinstance(payload, dict) else []
    return payload, products


def load_staging_records(staging_dir: Path | None = None) -> list[dict[str, Any]]:
    target = staging_dir or STAGING_DIR
    if not target.exists():
        return []
    out: list[dict[str, Any]] = []
    for jf in sorted(target.glob("*.jsonl")):
        with jf.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                    rec["_staging_file"] = jf.name
                    out.append(rec)
                except json.JSONDecodeError:
                    continue
    return out


def compute_diff(
    staging_records: list[dict[str, Any]],
    verified_products: list[dict[str, Any]],
) -> dict[str, list[dict[str, Any]]]:
    """Classify staging records into added, changed, newly_banned, and missing_from_staging."""
    verified_by_norm: dict[str, dict[str, Any]] = {}
    for p in verified_products:
        key = normalize_chemical_name(str(p.get("active_ingredient") or p.get("chemical") or p.get("brand") or ""))
        if key:
            verified_by_norm[key] = p

    added: list[dict[str, Any]] = []
    changed: list[dict[str, Any]] = []
    newly_banned: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    for rec in staging_records:
        data = rec.get("data", {})
        rtype = rec.get("record_type", "")
        raw_name = data.get("active_ingredient") or data.get("chemical_name") or ""
        norm = normalize_chemical_name(str(raw_name))
        if not norm:
            continue
        seen_keys.add(norm)

        existing = verified_by_norm.get(norm)
        is_ban = rtype == "banned" or any(str(f).startswith("BANNED_OR_RESTRICTED_MATCH") for f in rec.get("flags", []))

        if existing is None:
            if is_ban:
                newly_banned.append({"name": raw_name, "record": rec})
            else:
                added.append({"name": raw_name, "record": rec})
        else:
            existing_status = str(existing.get("status") or "").upper()
            already_banned = "BANNED" in existing_status or "RESTRICTED_PCO" in existing_status
            if is_ban and not already_banned:
                newly_banned.append({"name": raw_name, "existing_id": existing.get("id"), "record": rec})
            elif rec.get("provenance", {}).get("source_as_on_date"):
                if str(existing.get("as_on_date") or "") != str(rec["provenance"]["source_as_on_date"]):
                    changed.append({"name": raw_name, "existing_id": existing.get("id"), "record": rec})

    removed = [
        {"id": p.get("id"), "active_ingredient": p.get("active_ingredient")}
        for k, p in verified_by_norm.items()
        if k not in seen_keys
    ]

    return {
        "added": added,
        "changed": changed,
        "newly_banned": newly_banned,
        "removed_not_seen_in_staging": removed,
    }


def format_diff_report(diff: dict[str, list[dict[str, Any]]]) -> str:
    lines = [
        "=== Spray Sathi Staging vs Verified Diff ===",
        f"Newly Banned / Restricted : {len(diff['newly_banned'])}",
        f"Added Candidates          : {len(diff['added'])}",
        f"Changed (new as-on date)  : {len(diff['changed'])}",
        f"Not seen in staging       : {len(diff['removed_not_seen_in_staging'])}",
    ]
    if diff["newly_banned"]:
        lines.append("\n[CRITICAL — NEWLY BANNED]")
        for item in diff["newly_banned"][:20]:
            lines.append(f"  ! {item['name']} (id={item.get('existing_id', 'NEW')})")
    if diff["added"]:
        lines.append("\n[ADDED CANDIDATES]")
        for item in diff["added"][:20]:
            lines.append(f"  + {item['name']}")
    if diff["changed"]:
        lines.append("\n[CHANGED AS-ON DATES]")
        for item in diff["changed"][:20]:
            lines.append(f"  ~ {item['name']} (id={item.get('existing_id')})")
    return "\n".join(lines)


def promote_records(
    ids: list[str],
    reviewer: str,
    *,
    staging_dir: Path | None = None,
    verified_path: Path | None = None,
) -> dict[str, Any]:
    """Explicit human sign-off CLI promotion helper (appends audit ledger)."""
    clean_reviewer = (reviewer or "").strip()
    if len(clean_reviewer) < 2:
        raise ValueError("Explicit --reviewer name is required for promotion.")
    if not ids:
        raise ValueError("Provide at least one staging record ID to promote.")

    staged = load_staging_records(staging_dir)
    target_path = verified_path or resolve_verified_db_path()
    ledger_path = (staging_dir or STAGING_DIR) / "promotion_ledger.jsonl"
    ledger_path.parent.mkdir(parents=True, exist_ok=True)

    wanted = {i.strip() for i in ids if i.strip()}
    matched: list[dict[str, Any]] = []
    for rec in staged:
        rec_id = str(rec.get("data", {}).get("id") or rec.get("data", {}).get("active_ingredient") or rec.get("data", {}).get("chemical_name") or "").strip()
        if rec_id in wanted:
            matched.append(rec)

    ts = datetime.now(timezone.utc).isoformat()
    with ledger_path.open("a", encoding="utf-8") as fh:
        for rec in matched:
            fh.write(json.dumps({
                "promoted_at": ts,
                "reviewer": clean_reviewer,
                "verified_db_target": str(target_path),
                "record": rec,
            }, ensure_ascii=False) + "\n")

    return {"promoted_count": len(matched), "reviewer": clean_reviewer, "ledger": str(ledger_path)}
