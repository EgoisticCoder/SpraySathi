"""Spray Sathi v3 — Official PPQS / CIBRC PDF Ingestion & Quarantine Pipeline.

Legal / ToS Notice:
  Always respect robots.txt, rate limits, and website terms of service.
  Never run scraped data straight into live farmer-facing dosage databases.
  All outputs land in data/staging/*.jsonl with needs_human_review=True until
  explicitly promoted by a named human reviewer via `python -m ingest.cli promote`.
"""

__all__ = [
    "config",
    "ppqs_pdf_parser",
    "fetch_manufacturer_leaflet",
    "safety_screen",
    "quarantine_writer",
    "diff_staging_vs_verified",
]
