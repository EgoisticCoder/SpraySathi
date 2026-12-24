"""Controlled synthetic Indian pesticide bottle label generator (fictional brands only).

Uses real CIBRC active ingredients/formulations from `ingest_verified_vocab.py` paired
strictly with fictional placeholder brand names (`is_synthetic: true`) to keep trademark
rights clean. Applies rural field degradations: cylindrical wrap distortion, harsh midday
sunlight glare, shadow bands, mud speckles, focus blur, tilt, and JPEG compression.
"""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

from ingest_verified_vocab import extract_vocab
from schemas.label_parser import LabelParserTarget

FICTIONAL_PREFIXES = ["Kisan", "Krishi", "Shakti", "Bhoomi", "Harit", "Vayu", "Sathi", "Gram"]
FICTIONAL_SUFFIXES = ["Guard", "Shield", "Plus", "Gold", "Pro", "Max", "Care", "Star"]
TRI_HEX = {"RED": "#C62828", "YELLOW": "#D97706", "BLUE": "#1565C0", "GREEN": "#166534"}
NET_OPTIONS = ["100 mL", "250 mL", "500 mL", "1 L", "100 g", "250 g", "500 g", "1 kg"]
MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    ]
    for c in candidates:
        if Path(c).exists():
            return ImageFont.truetype(c, size=size)
    return ImageFont.load_default()


def _cylindrical_warp(img: Image.Image, strength: float) -> Image.Image:
    """Apply subtle horizontal cylindrical bottle curvature warp via PIL mesh."""
    w, h = img.size
    strips = 12
    mesh = []
    for i in range(strips):
        x0 = int(i * w / strips)
        x1 = int((i + 1) * w / strips)
        mid = (i + 0.5) / strips - 0.5
        dy = int(math.cos(mid * math.pi) * strength * h * 0.08)
        top_y = max(0, dy)
        bot_y = min(h, h - dy)
        mesh.append(((x0, 0, x1, h), (x0, top_y, x0, bot_y, x1, bot_y, x1, top_y)))
    return img.transform((w, h), Image.Transform.MESH, mesh, Image.Resampling.BILINEAR)


def apply_field_degradations(img: Image.Image, rng: random.Random) -> Image.Image:
    """Simulate real Indian outdoor mobile photography degradations."""
    out = img.convert("RGB")
    if rng.random() < 0.7:
        out = _cylindrical_warp(out, rng.uniform(0.25, 0.85))
    if rng.random() < 0.65:
        out = out.rotate(rng.uniform(-14, 14), resample=Image.Resampling.BILINEAR, expand=False, fillcolor=(210, 206, 196))

    draw = ImageDraw.Draw(out, "RGBA")
    w, h = out.size

    # Harsh sunlight glare streak
    if rng.random() < 0.6:
        gx = rng.randint(0, w - 1)
        gw = rng.randint(w // 8, w // 3)
        alpha = rng.randint(70, 155)
        draw.rectangle([gx, 0, gx + gw, h], fill=(255, 255, 248, alpha))

    # Diagonal shadow band
    if rng.random() < 0.55:
        sy = rng.randint(0, h // 2)
        draw.polygon([(0, sy), (w, sy + 70), (w, sy + 180), (0, sy + 110)], fill=(15, 25, 20, rng.randint(35, 85)))

    # Mud / stain speckles
    if rng.random() < 0.5:
        for _ in range(rng.randint(8, 28)):
            rx, ry = rng.randint(0, w), rng.randint(0, h)
            rr = rng.randint(2, 7)
            draw.ellipse([rx - rr, ry - rr, rx + rr, ry + rr], fill=(102, 76, 48, rng.randint(60, 140)))

    if rng.random() < 0.5:
        out = out.filter(ImageFilter.GaussianBlur(radius=rng.uniform(0.3, 1.35)))
    if rng.random() < 0.6:
        out = ImageEnhance.Brightness(out).enhance(rng.uniform(0.75, 1.25))
    if rng.random() < 0.5:
        out = ImageEnhance.Contrast(out).enhance(rng.uniform(0.8, 1.2))
    return out


def render_bottle_label(item: dict[str, Any], rng: random.Random) -> tuple[Image.Image, LabelParserTarget, str]:
    """Render one synthetic Indian bottle label + ground-truth target JSON."""
    w, h = 512, 640
    bg_choices = [(248, 245, 236), (242, 248, 244), (246, 243, 250), (252, 249, 235)]
    img = Image.new("RGB", (w, h), rng.choice(bg_choices))
    draw = ImageDraw.Draw(img)

    prefix = rng.choice(FICTIONAL_PREFIXES)
    suffix = rng.choice(FICTIONAL_SUFFIXES)
    layout_id = f"{prefix}_{suffix}".lower()
    brand = f"{prefix}{suffix} {item['formulation']}"

    tri = item["toxicity_triangle"]
    tri_color = TRI_HEX.get(tri, "#D97706")

    # Header band
    draw.rectangle([28, 28, w - 28, 130], fill=tri_color)
    draw.text((48, 48), brand, fill="white", font=_load_font(34))
    draw.text((48, 92), "FOR AGRICULTURAL USE ONLY (DEMO LABEL)", fill="white", font=_load_font(15))

    # Active Ingredient & Formulation
    draw.rectangle([28, 144, w - 28, 260], fill=(255, 255, 255), outline=(40, 48, 44), width=2)
    draw.text((46, 160), f"Active: {item['active_ingredient']}", fill=(20, 33, 27), font=_load_font(22))
    draw.text((46, 198), f"Formulation: {item['formulation']}", fill=(60, 75, 68), font=_load_font(19))

    net_content = rng.choice(NET_OPTIONS)
    cir_no = f"CIR-{rng.randint(10000, 99999)}/{rng.randint(2019, 2026)}"
    draw.text((46, 226), f"Reg. No.: {cir_no}   Net: {net_content}", fill=(40, 50, 44), font=_load_font(16))

    # Statutory Toxicity Diamond
    cx, cy, r = w - 102, 355, 58
    draw.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill=(255, 255, 255), outline=(20, 20, 20), width=3)
    draw.polygon([(cx - r, cy), (cx + r, cy), (cx, cy + r)], fill=tri_color)
    draw.text((cx - 34, cy - 26), "POISON", fill=(20, 20, 20), font=_load_font(14))

    # Stamp Block (Batch / Mfg / Expiry)
    batch_no = f"{rng.choice(['WB', 'MH', 'PB', 'TS', 'GJ'])}-{rng.randint(2023, 2026)}-{rng.randint(100, 999)}"
    mfg_y = rng.randint(2023, 2026)
    mfg_m = rng.randint(1, 12)
    shelf_months = rng.choice([18, 24, 36])
    tot_m = (mfg_y * 12 + (mfg_m - 1)) + shelf_months
    exp_y = tot_m // 12
    exp_m = (tot_m % 12) + 1

    mfg_display = rng.choice([f"{mfg_m:02d}/{mfg_y % 100:02d}", f"{MONTH_ABBR[mfg_m - 1]} {mfg_y}"])
    exp_display = rng.choice([f"{exp_m:02d}/{exp_y}", f"{MONTH_ABBR[exp_m - 1]} {exp_y}"])

    draw.rectangle([28, 300, 326, 460], fill=(238, 236, 228), outline=(30, 35, 32), width=2)
    draw.text((42, 318), f"BATCH: {batch_no}", fill=(20, 20, 20), font=_load_font(20))
    draw.text((42, 360), f"MFG: {mfg_display}", fill=(20, 20, 20), font=_load_font(20))
    draw.text((42, 402), f"EXP: {exp_display}", fill=(20, 20, 20), font=_load_font(20))

    # Footer caution block
    draw.rectangle([28, 492, w - 28, h - 32], fill=(250, 248, 242), outline=(120, 120, 110), width=1)
    draw.text((42, 514), "KEEP OUT OF REACH OF CHILDREN", fill=(120, 20, 20), font=_load_font(16))
    draw.text((42, 548), "Read full leaflet before spraying.", fill=(50, 60, 54), font=_load_font(15))

    degraded = apply_field_degradations(img, rng)
    target = LabelParserTarget(
        status="OK",
        brand_name=brand,
        active_ingredient=item["active_ingredient"],
        formulation=item["formulation"],
        cir_reg_no=cir_no,
        batch_no=batch_no,
        mfg_date=f"{mfg_y:04d}-{mfg_m:02d}",
        expiry_date=f"{exp_y:04d}-{exp_m:02d}",
        net_content=net_content,
        toxicity_triangle=tri,
        qr_url=None,
        unreadable_fields=[],
        confidence=0.95,
    )
    return degraded, target, layout_id


def generate_synthetic_dataset(out_dir: Path, *, count: int = 80, seed: int = 42) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    vocab = extract_vocab()
    items = vocab["items"]
    img_dir = out_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, Any]] = []

    for idx in range(count):
        item = items[idx % len(items)]
        img, target, layout_id = render_bottle_label(item, rng)
        img_path = img_dir / f"synth_{idx:05d}.jpg"
        img.save(img_path, format="JPEG", quality=rng.randint(58, 86))
        entity_group = f"{item['active_ingredient'].lower()}::{layout_id}"
        records.append({
            "id": f"synth_{idx:05d}",
            "image_path": str(img_path),
            "is_synthetic": True,
            "entity_group": entity_group,
            "target": target.model_dump(),
        })

    jsonl_path = out_dir / "synthetic.jsonl"
    jsonl_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in records) + "\n", encoding="utf-8")
    return records


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=80)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "work" / "synthetic")
    args = parser.parse_args()
    recs = generate_synthetic_dataset(args.out, count=args.count, seed=args.seed)
    print(f"Generated {len(recs)} synthetic bottle labels -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
