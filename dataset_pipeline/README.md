# SpraySathi-LabelParser Dataset Pipeline (`dataset_pipeline/`)

Builds a leak-free, schema-strict fine-tuning dataset for **`SpraySathi-LabelParser`** — a narrow **4-bit NF4 QLoRA VLM** (`Qwen3-VL-4B-Instruct` primary, `Qwen2.5-VL-3B-Instruct` fallback) trained on **Kaggle 2× T4 GPUs (`fp16=True`, `bf16=False`)**.

## Strict Task Boundary
- **IN scope:** Read noisy Indian pesticide bottle photos (or regional slang transcripts) and output strict JSON (`brand_name`, `active_ingredient`, `formulation`, `cir_reg_no`, `batch_no`, `mfg_date`, `expiry_date`, `net_content`, `toxicity_triangle`, `qr_url`, `unreadable_fields`, `status`), or `UNREADABLE` / `REFUSE`.
- **OUT of scope:** ZERO dosage math (`mL/g`), bottle caps, waiting periods, weather verdicts, or legal ban status. Deterministic code in `lib/matcher.js` & `src/lib/dosage.ts` owns all math.

## Step-by-Step Local Generation (v0.1 Bundle)

```bash
cd dataset_pipeline
python3 -m pip install -r requirements.txt

# 1. Export JSON Schemas
python3 -m schemas.label_parser

# 2. Extract canonical vocabulary from verified Spray Sathi DB
python3 ingest_verified_vocab.py

# 3. (Optional) Import consented real bottle photos (EXIF GPS stripped automatically)
# python3 import_labeled_photos.py --csv /path/labels.csv --images /path/photos/

# 4. Generate fictional-brand synthetic labels + field degradations
python3 generate_synthetic_labels.py --count 80 --seed 42

# 5. Generate negative, occluded & prompt-injection refusal examples (>= 15-20%)
python3 generate_negatives.py --count 32 --seed 101

# 6. Generate multilingual slang normalization pairs (EN/HI/Hinglish/BN/Benglish)
python3 generate_slang_pairs.py

# 7. Deduplicate (SHA-256 + dHash), entity-group split (80/10/10), generate QC report & contact sheet
python3 build_splits.py

# 8. Export Unsloth/TRL ChatML JSONL + Kaggle 2x T4 QLoRA notebook
python3 export_kaggle_bundle.py
```

## Evaluate Zero-Shot Baseline vs Fine-Tuned

```bash
python3 evaluate.py --gold data/splits/test.jsonl --preds my_preds.jsonl
```

Always score **base zero-shot `Qwen3-VL-4B-Instruct`** BEFORE fine-tuning and record the reduction in **dangerous false-valid expiry errors** and **occluded-field hallucinations**.
