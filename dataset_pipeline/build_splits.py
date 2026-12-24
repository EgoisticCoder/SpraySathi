"""Leak-free entity-grouped train/val/test splitter, perceptual dedup & QC report generator."""
from __future__ import annotations

import argparse
import hashlib
import json
import random
from collections import Counter
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from schemas.label_parser import LabelParserTarget


def compute_dhash(image_path: Path, hash_size: int = 8) -> str:
    """Compute perceptual difference hash (dHash) with Pillow (no external imagehash dep)."""
    with Image.open(image_path) as img:
        gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.BILINEAR)
        px = list(gray.getdata())
    bits = []
    for row in range(hash_size):
        offset = row * (hash_size + 1)
        for col in range(hash_size):
            bits.append("1" if px[offset + col] > px[offset + col + 1] else "0")
    return f"{int(''.join(bits), 2):0{hash_size * hash_size // 4}x}"


def deduplicate_records(records: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Drop exact SHA-256 and perceptual dHash duplicate images before splitting."""
    seen_sha: set[str] = set()
    seen_dhash: set[str] = set()
    unique: list[dict[str, Any]] = []
    dropped = 0
    for rec in records:
        p = Path(rec["image_path"])
        if not p.exists():
            dropped += 1
            continue
        sha = hashlib.sha256(p.read_bytes()).hexdigest()
        dh = compute_dhash(p)
        if sha in seen_sha or dh in seen_dhash:
            dropped += 1
            continue
        seen_sha.add(sha)
        seen_dhash.add(dh)
        rec["image_sha256"] = sha
        rec["image_dhash"] = dh
        unique.append(rec)
    return unique, dropped


def split_grouped_by_entity(
    records: list[dict[str, Any]],
    *,
    train_ratio: float = 0.8,
    val_ratio: float = 0.1,
    seed: int = 42,
) -> dict[str, list[dict[str, Any]]]:
    """Strictly group by `entity_group` (active_ingredient + brand_layout) so zero bottles leak."""
    groups: dict[str, list[dict[str, Any]]] = {}
    for rec in records:
        g = str(rec.get("entity_group") or rec["id"])
        groups.setdefault(g, []).append(rec)

    group_keys = sorted(groups.keys())
    rng = random.Random(seed)
    rng.shuffle(group_keys)

    n = len(group_keys)
    n_train = max(1, int(round(n * train_ratio)))
    n_val = max(1, int(round(n * val_ratio))) if n >= 3 else 0
    if n_train + n_val >= n and n >= 3:
        n_train = n - 2
        n_val = 1

    train_keys = set(group_keys[:n_train])
    val_keys = set(group_keys[n_train : n_train + n_val])

    splits: dict[str, list[dict[str, Any]]] = {"train": [], "val": [], "test": []}
    for g, recs in groups.items():
        if g in train_keys:
            splits["train"].extend(recs)
        elif g in val_keys:
            splits["val"].extend(recs)
        else:
            splits["test"].extend(recs)
    return splits


def build_contact_sheet(records: list[dict[str, Any]], out_path: Path, max_items: int = 25) -> None:
    """Create a 5x5 thumbnail QC contact sheet for human visual inspection."""
    sample = records[:max_items]
    if not sample:
        return
    cols, rows = 5, 5
    tw, th = 160, 200
    sheet = Image.new("RGB", (cols * tw, rows * th), (242, 240, 234))
    draw = ImageDraw.Draw(sheet)
    for i, rec in enumerate(sample):
        r, c = divmod(i, cols)
        try:
            with Image.open(rec["image_path"]) as im:
                thumb = im.convert("RGB").resize((tw - 8, th - 28), Image.Resampling.BILINEAR)
            sheet.paste(thumb, (c * tw + 4, r * th + 4))
        except Exception:
            continue
        status = rec["target"].get("status", "?")
        draw.text((c * tw + 8, r * th + th - 20), f"{rec['id']} [{status}]", fill=(20, 33, 27))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG")


def run_build_splits(
    input_jsonls: list[Path],
    out_dir: Path,
    *,
    seed: int = 42,
) -> dict[str, Any]:
    loaded: list[dict[str, Any]] = []
    schema_pass = 0
    for jf in input_jsonls:
        if not jf.exists():
            continue
        for line in jf.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            rec = json.loads(line)
            validated = LabelParserTarget(**rec["target"])
            rec["target"] = validated.model_dump()
            schema_pass += 1
            loaded.append(rec)

    unique, dropped = deduplicate_records(loaded)
    splits = split_grouped_by_entity(unique, seed=seed)

    # Assert ZERO entity_group leakage across splits
    t_g = {r["entity_group"] for r in splits["train"]}
    v_g = {r["entity_group"] for r in splits["val"]}
    e_g = {r["entity_group"] for r in splits["test"]}
    assert not (t_g & v_g) and not (t_g & e_g) and not (v_g & e_g), "Entity leakage detected across splits!"

    out_dir.mkdir(parents=True, exist_ok=True)
    for split_name, rows in splits.items():
        (out_dir / f"{split_name}.jsonl").write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + ("\n" if rows else ""),
            encoding="utf-8",
        )

    status_counts = Counter(r["target"]["status"] for r in unique)
    tri_counts = Counter(r["target"]["toxicity_triangle"] or "NULL" for r in unique)
    real_count = sum(1 for r in unique if not r.get("is_synthetic"))
    synth_count = len(unique) - real_count

    qc_lines = [
        "# SpraySathi-LabelParser QC Report",
        "",
        f"- **Total loaded records:** {len(loaded)}",
        f"- **Schema valid rate:** {schema_pass}/{len(loaded)} ({100.0 if loaded else 0:.1f}%)",
        f"- **Duplicates removed (SHA-256 + dHash):** {dropped}",
        f"- **Final unique records:** {len(unique)}",
        f"- **Split sizes:** train={len(splits['train'])}, val={len(splits['val'])}, test={len(splits['test'])}",
        f"- **Real vs Synthetic:** real={real_count}, synthetic={synth_count} ({(100 * synth_count / max(1, len(unique))):.1f}% synthetic)",
        f"- **Entity leakage check:** PASS (0 overlapping groups)",
        "",
        "## Status Distribution",
        *[f"- `{k}`: {v}" for k, v in sorted(status_counts.items())],
        "",
        "## Toxicity Triangle Distribution",
        *[f"- `{k}`: {v}" for k, v in sorted(tri_counts.items())],
    ]
    qc_path = out_dir / "qc_report.md"
    qc_path.write_text("\n".join(qc_lines) + "\n", encoding="utf-8")

    contact_sheet = out_dir / "qc_samples.png"
    build_contact_sheet(unique, contact_sheet)

    return {
        "total": len(unique),
        "dropped": dropped,
        "splits": {k: len(v) for k, v in splits.items()},
        "qc_report": str(qc_path),
        "contact_sheet": str(contact_sheet),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    base = Path(__file__).resolve().parent / "work"
    parser.add_argument("--inputs", nargs="+", type=Path, default=[base / "synthetic" / "synthetic.jsonl", base / "negatives" / "negatives.jsonl", base / "real" / "real_labeled.jsonl"])
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "data" / "splits")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    summary = run_build_splits(args.inputs, args.out, seed=args.seed)
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
