"""Unified CLI for Spray Sathi PPQS/CIBRC ingestion, screening, diff, and promotion."""
from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path

from .bottle_calc import build_app_candidate_catalog
from .config import STAGING_DIR, load_sources
from .diff_staging_vs_verified import (
    compute_diff,
    format_diff_report,
    load_staging_records,
    load_verified_products,
    promote_records,
)
from .fetch_manufacturer_leaflet import fetch_manufacturer_leaflet
from .ppqs_pdf_parser import discover_pdf_links, download_pdf_cached, parse_pdf_records
from .quarantine_writer import wrap_provenance, write_staging_jsonl
from .safety_screen import screen_record

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("ingest.cli")


def _ingest_local_pdfs(pdf_dir: Path, staging_dir: Path | None = None) -> int:
    pdfs = sorted(pdf_dir.glob("*.pdf"))
    if not pdfs:
        logger.warning("No PDF files found in %s", pdf_dir)
        return 0

    total_written = 0
    for pdf in pdfs:
        logger.info("Parsing %s ...", pdf.name)
        parsed = parse_pdf_records(pdf)
        wrapped = []
        for row in parsed["records"]:
            flags = screen_record(row["data"])
            wrapped.append(
                wrap_provenance(
                    row["data"],
                    record_type=parsed["kind"],
                    source_url=f"file://{pdf.resolve()}",
                    sha256_hash=parsed["sha256_hash"],
                    source_as_on_date=parsed["as_on_date"],
                    raw_excerpt=row["raw_excerpt"],
                    page_number=row["page_number"],
                    extraction_confidence=row["confidence"],
                    flags=flags,
                )
            )
        out_file = write_staging_jsonl(f"{parsed['kind']}_{pdf.stem}.jsonl", wrapped, staging_dir=staging_dir)
        logger.info("Staged %d records -> %s", len(wrapped), out_file)
        total_written += len(wrapped)
    return total_written


def cmd_parse(args: argparse.Namespace) -> int:
    if args.local_pdf_dir:
        _ingest_local_pdfs(Path(args.local_pdf_dir), Path(args.staging_dir) if args.staging_dir else None)
        return 0

    if args.live:
        cfg = load_sources()
        index_urls = cfg.get("ppqs_cibrc", {}).get("index_urls", [])
        rate = float(cfg.get("ppqs_cibrc", {}).get("rate_limit_sec", 2.5))
        for url in index_urls:
            logger.info("Discovering PDFs on %s", url)
            try:
                links = discover_pdf_links(url)
            except Exception as exc:
                logger.error("Discovery failed on %s: %s", url, exc)
                continue
            for item in links[: args.max_pdfs]:
                try:
                    pdf_path, sha = download_pdf_cached(item["url"], rate_limit_sec=rate)
                    parsed = parse_pdf_records(pdf_path)
                    wrapped = [
                        wrap_provenance(
                            row["data"],
                            record_type=parsed["kind"],
                            source_url=item["url"],
                            sha256_hash=sha,
                            source_as_on_date=parsed["as_on_date"],
                            raw_excerpt=row["raw_excerpt"],
                            page_number=row["page_number"],
                            extraction_confidence=row["confidence"],
                            flags=screen_record(row["data"]),
                        )
                        for row in parsed["records"]
                    ]
                    out_file = write_staging_jsonl(f"{parsed['kind']}_{pdf_path.stem}.jsonl", wrapped)
                    logger.info("Staged %d records from %s -> %s", len(wrapped), item["url"], out_file)
                except Exception as exc:
                    logger.error("Skipped %s: %s", item["url"], exc)
        return 0

    logger.error("Specify either --local-pdf-dir PATH or --live.")
    return 1


def cmd_leaflet(args: argparse.Namespace) -> int:
    result = fetch_manufacturer_leaflet(args.url, use_playwright=args.playwright)
    flags = screen_record(result)
    print(json.dumps({"leaflet": result, "flags": flags}, ensure_ascii=False, indent=2))
    return 0


def cmd_diff(args: argparse.Namespace) -> int:
    staging = load_staging_records(Path(args.staging_dir) if args.staging_dir else None)
    _, verified = load_verified_products()
    diff = compute_diff(staging, verified)
    print(format_diff_report(diff))
    return 0


def cmd_promote(args: argparse.Namespace) -> int:
    ids = [i.strip() for i in args.ids.split(",") if i.strip()]
    res = promote_records(ids, args.reviewer)
    print(json.dumps(res, indent=2))
    return 0


def cmd_export_candidates(args: argparse.Namespace) -> int:
    sdir = Path(args.staging_dir) if args.staging_dir else STAGING_DIR
    staging = load_staging_records(sdir)
    candidates = build_app_candidate_catalog(staging)
    out_path = sdir / "app_candidate_catalog.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(
            {
                "needs_human_review": True,
                "warning": "STAGING CANDIDATES ONLY — never copy straight into data/verified-pesticides.json without agronomist review.",
                "total_products": len(candidates),
                "products": candidates,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Exported {len(candidates)} candidate products (crops, pests, PHI, bottle math) -> {out_path}")
    return 0


def cmd_scrape_all(args: argparse.Namespace) -> int:
    """Single-command live govt website scraper + PDF parser + bottle math + staging export."""
    ns = argparse.Namespace(live=True, local_pdf_dir=None, staging_dir=args.staging_dir, max_pdfs=args.max_pdfs)
    rc = cmd_parse(ns)
    if rc != 0:
        return rc
    cmd_export_candidates(argparse.Namespace(staging_dir=args.staging_dir))
    return cmd_diff(argparse.Namespace(staging_dir=args.staging_dir))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ingest.cli", description="Spray Sathi PPQS/CIBRC quarantine ingestion CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_parse = sub.add_parser("parse", help="Fetch (--live) or parse (--local-pdf-dir) PPQS PDFs into data/staging/")
    p_parse.add_argument("--live", action="store_true", help="Discover and fetch official PDFs (respects robots.txt)")
    p_parse.add_argument("--local-pdf-dir", type=str, help="Directory of manually downloaded PPQS PDFs")
    p_parse.add_argument("--staging-dir", type=str, default=None)
    p_parse.add_argument("--max-pdfs", type=int, default=10)
    p_parse.set_defaults(func=cmd_parse)

    p_leaf = sub.add_parser("leaflet", help="Opt-in fetch of an allow-listed manufacturer leaflet")
    p_leaf.add_argument("--url", required=True)
    p_leaf.add_argument("--playwright", action="store_true")
    p_leaf.set_defaults(func=cmd_leaflet)

    p_diff = sub.add_parser("diff", help="Diff data/staging/*.jsonl against verified-pesticides.json")
    p_diff.add_argument("--staging-dir", type=str, default=None)
    p_diff.set_defaults(func=cmd_diff)

    p_prom = sub.add_parser("promote", help="Record explicit human sign-off promotion into audit ledger")
    p_prom.add_argument("--ids", required=True, help="Comma-separated record IDs or active ingredient names")
    p_prom.add_argument("--reviewer", required=True, help="Full name of approving reviewer")
    p_prom.set_defaults(func=cmd_promote)

    p_exp = sub.add_parser("export-candidates", help="Build app-schema JSON (crops, pests, medicine, bottle math) inside data/staging/")
    p_exp.add_argument("--staging-dir", type=str, default=None)
    p_exp.set_defaults(func=cmd_export_candidates)

    p_all = sub.add_parser("scrape-all", help="Discover PPQS/govt PDFs, parse crops/pests/bans, compute bottle math, export staging catalog & diff")
    p_all.add_argument("--staging-dir", type=str, default=None)
    p_all.add_argument("--max-pdfs", type=int, default=12)
    p_all.set_defaults(func=cmd_scrape_all)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
