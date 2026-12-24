"""Deterministic bottle-dose & Spray Sathi schema converter for ingested govt PDF rows.

Safety invariant:
  Converts CIBRC/PPQS per-hectare dilution rates (e.g. `1500 g/ha` in `500 L/ha`)
  into per-liter, 15L/16L knapsack tank, and 10 mL/g bottle-cap measures using pure
  deterministic arithmetic. Any range, missing dilution volume, or ambiguous unit
  is flagged `NEEDS_MANUAL_DOSE_CONVERSION` instead of guessing.
"""
from __future__ import annotations

import re
from typing import Any

# Reference enrichment aligned with Spray Sathi's verified pilot register.
# Kept purely as metadata lookup — NEVER invents dosages.
KNOWN_CHEM_METADATA: dict[str, dict[str, Any]] = {
    "mancozeb": {
        "popular_brands": ["Dithane M-45", "Indofil M-45", "Uthane M-45", "Zebthane"],
        "moa_group": "FRAC M03",
        "toxicity_color": "GREEN",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": ["holud oshudh", "peeli dawa", "m45", "daithan"],
    },
    "imidacloprid": {
        "popular_brands": ["Confidor", "Media", "Tatamida", "Victor"],
        "moa_group": "IRAC 4A",
        "toxicity_color": "YELLOW",
        "rei_hours": 24,
        "bee_toxic": True,
        "aliases": ["confidor", "konfidor", "mahu dawa", "jab poka"],
    },
    "thiamethoxam": {
        "popular_brands": ["Actara", "Extra Super", "Renova"],
        "moa_group": "IRAC 4A",
        "toxicity_color": "BLUE",
        "rei_hours": 12,
        "bee_toxic": True,
        "aliases": ["actara", "aktara"],
    },
    "chlorantraniliprole": {
        "popular_brands": ["Coragen", "Cover", "Cosko"],
        "moa_group": "IRAC 28",
        "toxicity_color": "GREEN",
        "rei_hours": 12,
        "bee_toxic": False,
        "aliases": ["coragen", "korajen", "sundi dawa"],
    },
    "carbendazim": {
        "popular_brands": ["Bavistin", "Derosal", "Dhanustin"],
        "moa_group": "FRAC 1",
        "toxicity_color": "GREEN",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": ["bavistin", "safed powder"],
    },
    "tricyclazole": {
        "popular_brands": ["Beam", "Baan", "Sivic"],
        "moa_group": "FRAC 16.1",
        "toxicity_color": "YELLOW",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": ["beam", "baan", "pata dag"],
    },
    "propiconazole": {
        "popular_brands": ["Tilt", "Result", "Bumper"],
        "moa_group": "FRAC 3",
        "toxicity_color": "YELLOW",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": ["tilt"],
    },
    "azoxystrobin": {
        "popular_brands": ["Amistar", "Mirador"],
        "moa_group": "FRAC 11",
        "toxicity_color": "GREEN",
        "rei_hours": 12,
        "bee_toxic": False,
        "aliases": ["amistar"],
    },
    "emamectin benzoate": {
        "popular_brands": ["Proclaim", "EM-1", "Missile"],
        "moa_group": "IRAC 6",
        "toxicity_color": "BLUE",
        "rei_hours": 24,
        "bee_toxic": True,
        "aliases": ["proclaim", "proclem"],
    },
    "fipronil": {
        "popular_brands": ["Regent", "Jump", "Mahaveer"],
        "moa_group": "IRAC 2B",
        "toxicity_color": "YELLOW",
        "rei_hours": 24,
        "bee_toxic": True,
        "aliases": ["regent", "fipronil"],
    },
    "sulphur": {
        "popular_brands": ["Sulfex", "Cosavet", "Thiovit"],
        "moa_group": "FRAC M02",
        "toxicity_color": "GREEN",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": ["sulfex", "sulfur", "yellow powder"],
    },
    "copper oxychloride": {
        "popular_brands": ["Blitox 50", "Blue Copper"],
        "moa_group": "FRAC M01",
        "toxicity_color": "BLUE",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": ["blitox", "neela dawa"],
    },
    "lambda-cyhalothrin": {
        "popular_brands": ["Karate", "Matador", "Agent Plus"],
        "moa_group": "IRAC 3A",
        "toxicity_color": "YELLOW",
        "rei_hours": 24,
        "bee_toxic": True,
        "aliases": ["karate", "lambda"],
    },
    "monocrotophos": {
        "popular_brands": ["Monocil", "Phoskill", "Nuvacron"],
        "moa_group": "IRAC 1B",
        "toxicity_color": "RED",
        "rei_hours": 48,
        "bee_toxic": True,
        "aliases": ["lal dawa", "monocil"],
    },
    "paraquat": {
        "popular_brands": ["Gramoxone", "Paraquat"],
        "moa_group": "HRAC 22",
        "toxicity_color": "YELLOW",
        "rei_hours": 48,
        "bee_toxic": False,
        "aliases": ["gramoxone", "ghas marne wali"],
    },
}

SINGLE_VAL_UNIT_RE = re.compile(
    r"^\s*(\d+(?:\.\d+)?)\s*(kg|g|gm|gms|l|lt|ltr|litre|liter|ml)(?:\s*/\s*(?:ha|acre|l|liter|litre))?\s*$",
    re.IGNORECASE,
)
WATER_VAL_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(?:l|lt|ltr|litre|liter|litres|liters)?(?:\s*/\s*ha)?\s*$", re.IGNORECASE)
RANGE_RE = re.compile(r"\d+(?:\.\d+)?\s*(?:-|to|–)\s*\d+(?:\.\d+)?", re.IGNORECASE)


def _to_base_amount(value: float, unit: str) -> tuple[float, str] | None:
    u = unit.lower()
    if u == "kg":
        return value * 1000.0, "g"
    if u in ("g", "gm", "gms"):
        return value, "g"
    if u in ("l", "lt", "ltr", "litre", "liter"):
        return value * 1000.0, "ml"
    if u == "ml":
        return value, "ml"
    return None


def compute_bottle_calculation(
    dose_formulation_per_ha: str | None,
    dilution_water_l_per_ha: str | None,
    *,
    cap_size: float = 10.0,
    syringe_threshold: float = 2.0,
) -> dict[str, Any]:
    """Deterministically convert ha formulation rate + water volume to tank/cap math."""
    raw_dose = (dose_formulation_per_ha or "").strip()
    raw_water = (dilution_water_l_per_ha or "").strip()

    if not raw_dose:
        return {"convertible": False, "flag": "MISSING_FORMULATION_DOSE"}

    # Handle explicit per-liter rates (`2 g/L`, `0.5 ml/L`)
    if re.search(r"/\s*(?:l|liter|litre)\b", raw_dose, re.IGNORECASE):
        if RANGE_RE.search(raw_dose):
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:range_per_liter"}
        m_pl = SINGLE_VAL_UNIT_RE.match(raw_dose)
        if not m_pl:
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:unparsed_per_liter"}
        base = _to_base_amount(float(m_pl.group(1)), m_pl.group(2))
        if not base:
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:unknown_unit"}
        per_liter, unit = base
        formula = f"{per_liter:g} {unit}/L (direct label rate)"
    else:
        if not raw_water:
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:missing_water_dilution"}
        if RANGE_RE.search(raw_dose) or RANGE_RE.search(raw_water):
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:range_requires_agronomist"}

        m_d = SINGLE_VAL_UNIT_RE.match(raw_dose)
        m_w = WATER_VAL_RE.match(raw_water)
        if not m_d or not m_w:
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:unparsed_ha_rate"}

        water_l = float(m_w.group(1))
        if water_l <= 0:
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:non_positive_water"}

        base = _to_base_amount(float(m_d.group(1)), m_d.group(2))
        if not base:
            return {"convertible": False, "flag": "NEEDS_MANUAL_DOSE_CONVERSION:unknown_unit"}

        total_ha, unit = base
        per_liter = round(total_ha / water_l, 3)
        formula = f"{total_ha:g} {unit}/ha ÷ {water_l:g} L/ha = {per_liter:g} {unit}/L"

    def _for_tank(liters: int) -> dict[str, Any]:
        amt = round(per_liter * liters, 2)
        caps = round(amt / cap_size, 2)
        return {
            "tank_liters": liters,
            "dose_total": amt,
            "dose_unit": unit,
            "caps_10_unit": caps,
            "use_syringe_warning": amt < syringe_threshold,
        }

    return {
        "convertible": True,
        "dose_per_liter": per_liter,
        "unit": unit,
        "formula": formula,
        "tank_10l": _for_tank(10),
        "tank_15l": _for_tank(15),
        "tank_16l": _for_tank(16),
        "tank_20l": _for_tank(20),
    }


def enrich_metadata(active_ingredient: str) -> dict[str, Any]:
    """Match active ingredient name to known brand/MoA/toxicity/alias metadata."""
    low = (active_ingredient or "").lower()
    for key, meta in KNOWN_CHEM_METADATA.items():
        if key in low:
            return dict(meta)
    return {
        "popular_brands": [],
        "moa_group": None,
        "toxicity_color": "YELLOW",
        "rei_hours": 24,
        "bee_toxic": False,
        "aliases": [],
    }


def build_app_candidate_catalog(staging_records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate staged MUP & Banned rows into Spray Sathi `Product` candidate schema.

    Strictly for staging review (`verification_tier: NEEDS_AUDIT`, `needs_human_review: true`).
    """
    grouped: dict[str, dict[str, Any]] = {}
    for rec in staging_records:
        data = rec.get("data") or {}
        prov = rec.get("provenance") or {}
        rtype = rec.get("record_type") or ""
        raw_ai = str(data.get("active_ingredient") or data.get("chemical_name") or "").strip()
        if not raw_ai:
            continue

        slug = re.sub(r"[^a-z0-9]+", "_", raw_ai.lower()).strip("_")[:64]
        meta = enrich_metadata(raw_ai)
        flags = list(rec.get("flags") or [])
        is_banned = rtype == "banned" or any(str(f).startswith("BANNED_OR_RESTRICTED_MATCH") for f in flags)

        if slug not in grouped:
            grouped[slug] = {
                "id": slug,
                "status": "BANNED_DANGER" if is_banned else "APPROVED",
                "verification_tier": "BANNED" if is_banned else "NEEDS_AUDIT",
                "needs_human_review": True,
                "brand": meta["popular_brands"][0] if meta["popular_brands"] else raw_ai,
                "popular_brands": meta["popular_brands"],
                "active_ingredient": raw_ai,
                "chemical": raw_ai,
                "formulation_type": data.get("formulation") or None,
                "moa_group": meta["moa_group"],
                "toxicity_color": meta["toxicity_color"].lower(),
                "toxicity_triangle": meta["toxicity_color"],
                "rei_hours": meta["rei_hours"],
                "bee_toxic": meta["bee_toxic"],
                "local_aliases": {"extra": meta["aliases"]},
                "source_citation": prov.get("source_url") or "",
                "source_url": prov.get("source_url") or "",
                "as_on_date": prov.get("source_as_on_date"),
                "approved_crops": [],
                "restricted_crops": list(data.get("restricted_crops") or []),
                "flags": sorted(set(flags)),
            }

        entry = grouped[slug]
        if is_banned:
            entry["status"] = "BANNED_DANGER"
            entry["verification_tier"] = "BANNED"
            for c in data.get("restricted_crops") or []:
                if c not in entry["restricted_crops"]:
                    entry["restricted_crops"].append(c)

        if rtype == "mup" and data.get("crop"):
            calc = data.get("bottle_calculation") or {}
            crop_rule = {
                "crop": data["crop"],
                "target_pests": [data["target_pest_or_disease"]] if data.get("target_pest_or_disease") else [],
                "dose_per_liter": calc.get("dose_per_liter"),
                "unit": calc.get("unit"),
                "waiting_period_days": data.get("waiting_period_phi_days"),
                "dose_formulation_per_ha": data.get("dose_formulation_per_ha"),
                "dilution_water_l_per_ha": data.get("dilution_water_l_per_ha"),
                "bottle_calculation": calc,
                "source_as_on_date": prov.get("source_as_on_date"),
            }
            entry["approved_crops"].append(crop_rule)

        entry["flags"] = sorted(set(entry["flags"]) | set(flags))

    return list(grouped.values())
