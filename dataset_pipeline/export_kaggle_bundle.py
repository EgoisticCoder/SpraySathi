"""Export leak-free splits into Kaggle 2x T4 Unsloth/TRL-ready ChatML bundle."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from schemas.label_parser import SYSTEM_PROMPT_LABEL_PARSER


def to_chatml_vision_row(rec: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": rec["id"],
        "is_synthetic": bool(rec.get("is_synthetic", False)),
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT_LABEL_PARSER},
            {
                "role": "user",
                "content": [
                    {"type": "image", "image": rec["image_path"]},
                    {"type": "text", "text": "Extract the printed pesticide bottle label fields as strict JSON."},
                ],
            },
            {
                "role": "assistant",
                "content": json.dumps(rec["target"], ensure_ascii=False, separators=(",", ":")),
            },
        ],
    }


def build_kaggle_notebook() -> dict[str, Any]:
    """Generate Kaggle 2x T4 QLoRA notebook (`fp16=True`, `bf16=False`, 4-bit NF4)."""
    code = """# SpraySathi-LabelParser v0.1 — Kaggle 2x T4 QLoRA Config (fp16=True, bf16=False)
# Primary model: Qwen/Qwen3-VL-4B-Instruct  |  Lighter fallback: Qwen/Qwen2.5-VL-3B-Instruct
import json
from pathlib import Path
import torch
from transformers import AutoProcessor, BitsAndBytesConfig
from peft import LoraConfig

MODEL_ID = "Qwen/Qwen3-VL-4B-Instruct"  # Switch to Qwen/Qwen2.5-VL-3B-Instruct for smaller footprint
DATA_DIR = Path("/kaggle/input/spraysathi-labelparser-v01")

bnb_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.float16,  # T4 lacks native bf16!
)

lora_config = LoraConfig(
    r=16,
    lora_alpha=32,
    lora_dropout=0.05,
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    task_type="CAUSAL_LM",
)

TRAINING_ARGS = {
    "per_device_train_batch_size": 1,
    "gradient_accumulation_steps": 8,
    "learning_rate": 2e-4,
    "num_train_epochs": 2,
    "fp16": True,       # Mandatory on Kaggle Tesla T4 (Turing)
    "bf16": False,      # Do NOT enable bf16 on T4
    "gradient_checkpointing": True,
    "logging_steps": 10,
    "eval_strategy": "steps",
    "eval_steps": 50,
    "save_strategy": "steps",
    "save_steps": 100,
    "optim": "paged_adamw_8bit",
    "output_dir": "/kaggle/working/spraysathi-labelparser-lora",
}
print("Ready for zero-shot baseline eval followed by QLoRA SFT:", MODEL_ID)
print(json.dumps(TRAINING_ARGS, indent=2))
"""
    return {
        "cells": [
            {"cell_type": "markdown", "metadata": {}, "source": ["# SpraySathi-LabelParser v0.1 (Kaggle 2x T4 QLoRA)\n", "Run zero-shot baseline with `evaluate.py` BEFORE fine-tuning to measure hallucination reduction on occluded/expired stamps."]},
            {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": code.splitlines(keepends=True)},
        ],
        "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}},
        "nbformat": 4,
        "nbformat_minor": 5,
    }


def export_bundle(splits_dir: Path, out_dir: Path) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}
    for split in ("train", "val", "test"):
        src = splits_dir / f"{split}.jsonl"
        dst = out_dir / f"{split}.jsonl"
        if not src.exists():
            dst.write_text("", encoding="utf-8")
            counts[split] = 0
            continue
        rows = [json.loads(line) for line in src.read_text(encoding="utf-8").splitlines() if line.strip()]
        chatml = [json.dumps(to_chatml_vision_row(r), ensure_ascii=False) for r in rows]
        dst.write_text("\n".join(chatml) + ("\n" if chatml else ""), encoding="utf-8")
        counts[split] = len(chatml)

    card = """# SpraySathi-LabelParser Dataset Card

## Intended Narrow Use
Strict vision-to-JSON extraction of printed Indian pesticide bottle labels (`brand_name`, `active_ingredient`, `formulation`, `cir_reg_no`, `batch_no`, `mfg_date`, `expiry_date`, `net_content`, `toxicity_triangle`, `unreadable_fields`, `status`).

## Explicitly Out of Scope
- NEVER predicts pesticide dosages (`mL/g`), bottle caps, waiting periods, or legal ban status.
- NEVER replaces deterministic rules engines or human agronomist review.

## Splits & Leakage Prevention
- Entity-grouped by `active_ingredient + brand_layout` (~80/10/10).
- SHA-256 + perceptual dHash deduplicated before splitting.
- Includes >= 15-20% negative/refusal examples (`UNREADABLE`, `PARTIAL`, `REFUSE`, adversarial overlays).

## Licenses & Provenance
Track every real & synthetic input source in `sources/manifest.jsonl`. Synthetic samples use fictional placeholder brand names only. Target 20-30% consented real bottle photos in `val`/`test` before trusting production metrics.
"""
    (out_dir / "dataset_card.md").write_text(card, encoding="utf-8")
    (out_dir / "baseline_eval_and_train_kaggle.ipynb").write_text(json.dumps(build_kaggle_notebook(), indent=2), encoding="utf-8")
    return {"out_dir": str(out_dir), "counts": counts}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--splits", type=Path, default=Path(__file__).resolve().parent / "data" / "splits")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "kaggle_bundle")
    args = parser.parse_args()
    print(json.dumps(export_bundle(args.splits, args.out), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
