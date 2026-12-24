"""EXIF/GPS/device metadata stripper & basic privacy checks for real bottle photos."""
from __future__ import annotations

import re
from pathlib import Path
from PIL import Image, ImageOps

PHONE_RE = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}\b")


def scrub_image_exif(src_path: Path, dst_path: Path, *, max_side: int = 1280) -> Path:
    """Re-encode image without EXIF/GPS/XMP/device metadata, fixing orientation first."""
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src_path) as img:
        oriented = ImageOps.exif_transpose(img).convert("RGB")
        if max(oriented.size) > max_side:
            oriented.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        # Re-saving to a fresh Image strips all EXIF, GPS, IPTC, and camera serial tags.
        clean = Image.new("RGB", oriented.size)
        clean.paste(oriented)
        clean.save(dst_path, format="JPEG", quality=92, optimize=True)
    return dst_path


def redact_phone_numbers(text: str) -> str:
    """Redact Indian 10-digit phone numbers from free-text captions/notes."""
    return PHONE_RE.sub("[REDACTED_PHONE]", text or "")
