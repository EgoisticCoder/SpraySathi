"""Harmful-chemical, high-toxicity, crop-mismatch & dose-unit screener."""
from __future__ import annotations

import re
from typing import Any

# Known nationally banned/restricted/high-hazard chemical synonyms (lowercased base forms)
BANNED_SYNONYMS: set[str] = {
    "monocrotophos",
    "paraquat",
    "paraquat dichloride",
    "phorate",
    "carbofuran",
    "endosulfan",
    "methomyl",
    "triazophos",
    "phosphamidon",
    "methyl parathion",
    "dicofol",
    "dinocap",
    "captafol",
    "aldrin",
    "chlordane",
    "ddt",
    "heptachlor",
}

RESTRICTED_CROP_RULES: dict[str, set[str]] = {
    "mancozeb": {"guava", "jowar", "tapioca"},
    "oxyfluorfen": {"potato", "groundnut"},
    "monocrotophos": {"vegetables", "tomato", "brinjal", "chilli", "okra", "cabbage", "potato"},
}

WHO_CLASS_IA_IB_TOKENS: set[str] = {
    "extremely hazardous",
    "highly hazardous",
    "class ia",
    "class ib",
    "red triangle",
    "extremely toxic",
    "poison",
}

AMBIGUOUS_UNIT_RE = re.compile(
    r"\b(?:ml|g|gm|gms|kg|l|ltr|litre|liter|%|ppm|g/ha|ml/ha|kg/ha|ml/l|g/l)\b",
    re.IGNORECASE,
)


def normalize_chemical_name(name: str) -> str:
    """Normalize salts, esters, formulation codes, hyphens, and whitespace."""
    s = (name or "").lower()
    s = re.sub(r"\b\d+(?:\.\d+)?\s*%?\s*(?:wp|wg|wdg|sg|sc|sl|ec|cg|cs|ew|od|sp)\b", " ", s)
    s = re.sub(r"\b(?:salt|ester|technical|tech|formulation|dimethylamine|isopropyl|sodium|potassium)\b", " ", s)
    s = re.sub(r"[-_/()\[\],.:;+]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def screen_record(
    record: dict[str, Any],
    *,
    banned_names: set[str] | None = None,
    verified_crop_map: dict[str, set[str]] | None = None,
) -> list[str]:
    """Return list of safety screening flags for a parsed record."""
    flags: list[str] = []
    banned_pool = set(BANNED_SYNONYMS)
    if banned_names:
        banned_pool.update(normalize_chemical_name(b) for b in banned_names if b)

    chem_raw = str(
        record.get("active_ingredient")
        or record.get("chemical_name")
        or record.get("brand_name")
        or ""
    )
    chem_norm = normalize_chemical_name(chem_raw)
    crop_norm = normalize_chemical_name(str(record.get("crop") or ""))

    # (a) Banned / Refused / Restricted chemical match
    for banned in banned_pool:
        if banned and (chem_norm == banned or banned in chem_norm.split() or f" {banned} " in f" {chem_norm} "):
            flags.append(f"BANNED_OR_RESTRICTED_MATCH:{banned}")
            break

    # (b) WHO Class Ia/Ib / Red Triangle / restricted solvent text
    text_blob = " ".join(str(record.get(k) or "") for k in ("toxicity_triangle", "effective_note", "hazard_statements", "raw_text")).lower()
    if any(tok in text_blob for tok in WHO_CLASS_IA_IB_TOKENS):
        flags.append("HIGH_TOXICITY_CLASS_FLAG")

    # (c) Crop-or-disease mismatch check
    if crop_norm:
        for chem_key, bad_crops in RESTRICTED_CROP_RULES.items():
            if chem_key in chem_norm and crop_norm in bad_crops:
                flags.append(f"CROP_RESTRICTION_MISMATCH:{chem_key}_on_{crop_norm}")
        if verified_crop_map and chem_norm in verified_crop_map:
            if crop_norm not in verified_crop_map[chem_norm]:
                flags.append(f"UNVERIFIED_OFF_LABEL_CROP:{crop_norm}")

    # (d) Malformed or ambiguous dosage units
    dose_str = str(record.get("dose_formulation_per_ha") or record.get("dose_ai_per_ha") or "").strip()
    if dose_str:
        unit_hits = {m.group(0).lower() for m in AMBIGUOUS_UNIT_RE.finditer(dose_str)}
        if not unit_hits:
            flags.append("MISSING_DOSE_UNIT")
        elif len(unit_hits) > 1 and ("ml" in unit_hits and "g" in unit_hits):
            flags.append("AMBIGUOUS_MIXED_UNITS_ML_AND_G")
        if re.search(r"-\s*\d", dose_str) and not re.search(r"\d\s*-\s*\d", dose_str):
            flags.append("NEGATIVE_OR_MALFORMED_DOSE")

    return sorted(set(flags))
