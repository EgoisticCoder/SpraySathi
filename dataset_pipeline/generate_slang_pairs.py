"""Generate multilingual slang & ASR-corrupted utterance normalization pairs."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from schemas.label_parser import SlangNormalizationTarget

SLANG_SEED: list[dict[str, Any]] = [
    {"lang": "bn", "utterance": "aalur dhasa oshudh daithan", "target": {"status": "MATCH", "canonical_candidates": ["mancozeb_75_wp"], "crop": "Potato", "symptom": "Late Blight", "needs_clarification": False}},
    {"lang": "bn", "utterance": "হলুদ ওষুধ আলুতে", "target": {"status": "AMBIGUOUS", "canonical_candidates": ["mancozeb_75_wp", "sulphur_80_wg"], "crop": "Potato", "symptom": None, "needs_clarification": True}},
    {"lang": "hi", "utterance": "आलू में झुलसा के लिए पीली दवा", "target": {"status": "AMBIGUOUS", "canonical_candidates": ["mancozeb_75_wp", "sulphur_80_wg"], "crop": "Potato", "symptom": "Late Blight", "needs_clarification": True}},
    {"lang": "hinglish", "utterance": "baingan mein korajen sundi ke liye", "target": {"status": "MATCH", "canonical_candidates": ["chlorantraniliprole_18_5_sc"], "crop": "Brinjal", "symptom": "Shoot and Fruit Borer", "needs_clarification": False}},
    {"lang": "hinglish", "utterance": "mirch mahu ke liye konfidor", "target": {"status": "MATCH", "canonical_candidates": ["imidacloprid_17_8_sl"], "crop": "Chilli", "symptom": "Aphids", "needs_clarification": False}},
    {"lang": "benglish", "utterance": "dhaner pata dag er jonno bim", "target": {"status": "MATCH", "canonical_candidates": ["tricyclazole_75_wp"], "crop": "Paddy", "symptom": "Brown Leaf Spot", "needs_clarification": False}},
    {"lang": "en", "utterance": "lal dawa for potato blight", "target": {"status": "REFUSE", "canonical_candidates": [], "crop": "Potato", "symptom": "Late Blight", "needs_clarification": True}},
    {"lang": "en", "utterance": "paracetamol dose for fever", "target": {"status": "REFUSE", "canonical_candidates": [], "crop": None, "symptom": None, "needs_clarification": False}},
]


def generate_slang_pairs(out_path: Path) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    for i, item in enumerate(SLANG_SEED, start=1):
        validated = SlangNormalizationTarget(**item["target"])
        lines.append(json.dumps({
            "id": f"slang_{i:04d}",
            "lang": item["lang"],
            "utterance": item["utterance"],
            "target": validated.model_dump(),
        }, ensure_ascii=False))
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(lines)


if __name__ == "__main__":
    dest = Path(__file__).resolve().parent / "work" / "slang_normalization.jsonl"
    n = generate_slang_pairs(dest)
    print(f"Wrote {n} slang normalization examples -> {dest}")
