"""Pull canonical active ingredients, formulations, toxicity triangles & bans from Spray Sathi DB."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_VERIFIED = REPO_ROOT / "data" / "verified-pesticides.json"
DEFAULT_OUT = Path(__file__).resolve().parent / "work" / "vocab.json"
MANIFEST_PATH = Path(__file__).resolve().parent / "sources" / "manifest.jsonl"


def extract_vocab(verified_path: Path = DEFAULT_VERIFIED, staging_dir: Path | None = None) -> dict[str, Any]:
    raw_bytes = verified_path.read_bytes()
    sha = hashlib.sha256(raw_bytes).hexdigest()
    payload = json.loads(raw_bytes.decode("utf-8"))
    products = payload.get("products", [])

    items: list[dict[str, Any]] = []
    banned_names: list[str] = []
    crops: set[str] = set()
    symptoms: set[str] = set()

    for p in products:
        active = str(p.get("active_ingredient") or p.get("chemical") or "").strip()
        if not active:
            continue
        status = str(p.get("status") or "APPROVED").upper()
        if "BANNED" in status or "RESTRICTED_PCO" in status:
            banned_names.append(active)
        tri = str(p.get("toxicity_color") or "YELLOW").upper()
        if tri not in ("RED", "YELLOW", "BLUE", "GREEN"):
            tri = "YELLOW"

        aliases: list[str] = []
        if isinstance(p.get("popular_brands"), list):
            aliases.extend(str(b) for b in p["popular_brands"] if b)
        if isinstance(p.get("local_aliases"), dict):
            for vals in p["local_aliases"].values():
                if isinstance(vals, list):
                    aliases.extend(str(v) for v in vals if v)

        for rule in p.get("approved_crops") or []:
            if rule.get("crop"):
                crops.add(str(rule["crop"]))
            for pest in rule.get("target_pests") or []:
                symptoms.add(str(pest))

        items.append({
            "id": p.get("id"),
            "active_ingredient": active,
            "formulation": str(p.get("formulation_type") or "SC").upper(),
            "toxicity_triangle": tri,
            "reference_brand": str(p.get("brand") or ""),
            "aliases": sorted(set(aliases)),
            "is_banned": "BANNED" in status or "RESTRICTED_PCO" in status,
            "source_citation": str(p.get("source_citation") or ""),
        })

    # Optionally inspect staged records (read-only) to capture emerging active ingredients
    staging_count = 0
    if staging_dir and staging_dir.exists():
        for jf in sorted(staging_dir.glob("*.jsonl")):
            for line in jf.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                try:
                    rec = json.loads(line)
                    staging_count += 1
                    ai = str(rec.get("data", {}).get("active_ingredient") or "").strip()
                    if ai and all(x["active_ingredient"].lower() != ai.lower() for x in items):
                        items.append({
                            "id": f"staging_{staging_count}",
                            "active_ingredient": ai,
                            "formulation": str(rec.get("data", {}).get("formulation") or "SC").upper(),
                            "toxicity_triangle": "YELLOW",
                            "reference_brand": "",
                            "aliases": [],
                            "is_banned": rec.get("record_type") == "banned",
                            "source_citation": str(rec.get("provenance", {}).get("source_url") or ""),
                        })
                except json.JSONDecodeError:
                    continue

    return {
        "source_path": str(verified_path),
        "source_sha256": sha,
        "count": len(items),
        "staging_records_inspected": staging_count,
        "banned_names": sorted(set(banned_names)),
        "crops": sorted(crops),
        "symptoms": sorted(symptoms),
        "items": items,
    }


def main() -> int:
    vocab = extract_vocab(DEFAULT_VERIFIED, REPO_ROOT / "data" / "staging")
    DEFAULT_OUT.parent.mkdir(parents=True, exist_ok=True)
    DEFAULT_OUT.write_text(json.dumps(vocab, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {vocab['count']} vocab entries (sha256={vocab['source_sha256'][:12]}...) -> {DEFAULT_OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
