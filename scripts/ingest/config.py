"""Configuration, paths, robots.txt guard, and source registry loader."""
from __future__ import annotations

import logging
import os
import urllib.robotparser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import yaml

logger = logging.getLogger("ingest.config")

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = REPO_ROOT / "data"
RAW_PDF_DIR = DATA_DIR / "raw_pdfs"
STAGING_DIR = DATA_DIR / "staging"
VERIFIED_DB_PATH = DATA_DIR / "verified-pesticides.json"
LEGACY_VERIFIED_PATH = DATA_DIR / "verified_dosages.json"
SOURCES_YAML_PATH = Path(__file__).resolve().parent / "sources.yaml"

USER_AGENT = os.environ.get(
    "INGEST_USER_AGENT",
    "SpraySathi-Ingest/3.0 (+https://spray-sathi.vercel.app; contact: pilot-review@example.org)",
)
DEFAULT_RATE_LIMIT_SEC = float(os.environ.get("INGEST_RATE_LIMIT_SEC", "2.0"))
REQUEST_TIMEOUT_SEC = float(os.environ.get("INGEST_TIMEOUT_SEC", "25.0"))
OCR_CHAR_THRESHOLD = int(os.environ.get("INGEST_OCR_CHAR_THRESHOLD", "40"))

_robots_cache: dict[str, urllib.robotparser.RobotFileParser | None] = {}


def ensure_dirs() -> None:
    """Create local cache and quarantine directories if absent."""
    RAW_PDF_DIR.mkdir(parents=True, exist_ok=True)
    STAGING_DIR.mkdir(parents=True, exist_ok=True)


def load_sources(path: Path | None = None) -> dict[str, Any]:
    """Load configurable official source registry from YAML."""
    target = path or SOURCES_YAML_PATH
    with target.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return data if isinstance(data, dict) else {}


def is_allowed_by_robots(url: str, user_agent: str = USER_AGENT) -> bool:
    """Check site robots.txt before any live HTTP fetch.

    Fails conservatively to True only if robots.txt returns HTTP 404/unreachable
    after logging a warning; strictly honors explicit Disallow rules.
    """
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    origin = f"{parsed.scheme}://{parsed.netloc}"
    if origin not in _robots_cache:
        rp = urllib.robotparser.RobotFileParser()
        robots_url = f"{origin}/robots.txt"
        rp.set_url(robots_url)
        try:
            rp.read()
            _robots_cache[origin] = rp
        except Exception as exc:
            logger.warning("Could not read %s (%s); proceeding cautiously.", robots_url, exc)
            _robots_cache[origin] = None
            return True

    rp = _robots_cache[origin]
    if rp is None:
        return True
    allowed = rp.can_fetch(user_agent, url)
    if not allowed:
        logger.warning("Blocked by robots.txt: %s", url)
    return allowed


def resolve_verified_db_path() -> Path:
    """Return active verified database path (`verified-pesticides.json` primary)."""
    if VERIFIED_DB_PATH.exists():
        return VERIFIED_DB_PATH
    if LEGACY_VERIFIED_PATH.exists():
        return LEGACY_VERIFIED_PATH
    return VERIFIED_DB_PATH
