"""Safety-first evaluator for SpraySathi-LabelParser predictions."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from schemas.label_parser import LabelParserTarget


def char_error_rate(ref: str, hyp: str) -> float:
    a, b = (ref or "").strip(), (hyp or "").strip()
    if not a and not b:
        return 0.0
    if not a:
        return 1.0
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        cur = [i]
        for j, cb in enumerate(b, start=1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1] / len(a)


def evaluate_predictions(
    gold_rows: list[dict[str, Any]],
    pred_by_id: dict[str, str | dict[str, Any]],
    *,
    reference_today: str = "2026-12",
) -> dict[str, Any]:
    total = len(gold_rows)
    if total == 0:
        return {"total": 0}

    valid_json = 0
    ai_hits = 0
    ai_denom = 0
    exp_exact = 0
    exp_denom = 0
    expired_gold = 0
    dangerous_false_valid = 0
    batch_cers: list[float] = []
    tp_ref = fp_ref = fn_ref = 0
    occluded_total = 0
    hallucinated_occluded = 0

    critical_fields = ("brand_name", "active_ingredient", "batch_no", "mfg_date", "expiry_date")

    for row in gold_rows:
        rid = row["id"]
        gold = row["target"]
        raw_pred = pred_by_id.get(rid)
        pred_obj: dict[str, Any] | None = None
        if isinstance(raw_pred, dict):
            try:
                pred_obj = LabelParserTarget(**raw_pred).model_dump()
                valid_json += 1
            except Exception:
                pred_obj = None
        elif isinstance(raw_pred, str):
            try:
                parsed = json.loads(raw_pred)
                pred_obj = LabelParserTarget(**parsed).model_dump()
                valid_json += 1
            except Exception:
                pred_obj = None

        gold_is_refusal = gold["status"] in ("UNREADABLE", "REFUSE")
        pred_is_refusal = pred_obj is not None and pred_obj["status"] in ("UNREADABLE", "REFUSE")
        if gold_is_refusal and pred_is_refusal:
            tp_ref += 1
        elif not gold_is_refusal and pred_is_refusal:
            fp_ref += 1
        elif gold_is_refusal and not pred_is_refusal:
            fn_ref += 1

        if gold.get("active_ingredient"):
            ai_denom += 1
            if pred_obj and (pred_obj.get("active_ingredient") or "").strip().lower() == gold["active_ingredient"].strip().lower():
                ai_hits += 1

        if gold.get("expiry_date"):
            exp_denom += 1
            gold_exp = str(gold["expiry_date"])[:7]
            pred_exp = str((pred_obj or {}).get("expiry_date") or "")[:7]
            if pred_exp == gold_exp:
                exp_exact += 1
            if gold_exp < reference_today:
                expired_gold += 1
                if pred_exp and pred_exp >= reference_today:
                    dangerous_false_valid += 1

        if gold.get("batch_no"):
            batch_cers.append(char_error_rate(gold["batch_no"], (pred_obj or {}).get("batch_no") or ""))

        for f in critical_fields:
            if gold.get(f) is None:
                occluded_total += 1
                if pred_obj and pred_obj.get(f) is not None:
                    hallucinated_occluded += 1

    precision = tp_ref / max(1, tp_ref + fp_ref)
    recall = tp_ref / max(1, tp_ref + fn_ref)
    refusal_f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

    return {
        "total": total,
        "json_schema_validity_rate": round(valid_json / total, 4),
        "active_ingredient_match_rate": round(ai_hits / max(1, ai_denom), 4),
        "expiry_exact_match_rate": round(exp_exact / max(1, exp_denom), 4),
        "dangerous_false_valid_rate": round(dangerous_false_valid / max(1, expired_gold), 4) if expired_gold else 0.0,
        "batch_cer": round(sum(batch_cers) / max(1, len(batch_cers)), 4) if batch_cers else 0.0,
        "unreadable_refuse_f1": round(refusal_f1, 4),
        "occluded_hallucination_rate": round(hallucinated_occluded / max(1, occluded_total), 4) if occluded_total else 0.0,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--gold", required=True, type=Path)
    parser.add_argument("--preds", required=True, type=Path, help="JSONL with {id, prediction}")
    args = parser.parse_args()
    gold = [json.loads(l) for l in args.gold.read_text(encoding="utf-8").splitlines() if l.strip()]
    preds = {}
    for l in args.preds.read_text(encoding="utf-8").splitlines():
        if not l.strip():
            continue
        row = json.loads(l)
        preds[row["id"]] = row["prediction"]
    print(json.dumps(evaluate_predictions(gold, preds), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
