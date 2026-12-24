"""Opt-in, rate-limited, robots.txt-respecting manufacturer leaflet adapter.

Only fetches explicitly allow-listed domains from `sources.yaml` (or QR-resolved
official manufacturer URLs after domain verification). Never runs in the browser.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Any
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup

from .config import REQUEST_TIMEOUT_SEC, USER_AGENT, is_allowed_by_robots, load_sources

logger = logging.getLogger("ingest.leaflet")

KEYWORD_PATTERNS = {
    "active_ingredients": re.compile(r"(?:active\s+ingredient|composition|technical)[^.\n]{0,220}", re.IGNORECASE),
    "co_formulants": re.compile(r"(?:solvent|surfactant|adjuvant|co-?formulant|inert)[^.\n]{0,220}", re.IGNORECASE),
    "antidote": re.compile(r"(?:antidote|first\s+aid|symptom[s]?\s+of\s+poisoning)[^.\n]{0,260}", re.IGNORECASE),
    "hazard_statements": re.compile(r"(?:caution|warning|danger|toxic|poison|keep\s+out\s+of\s+reach)[^.\n]{0,220}", re.IGNORECASE),
    "ppe": re.compile(r"(?:gloves|mask|goggles|protective\s+clothing|apron|respirator)[^.\n]{0,220}", re.IGNORECASE),
    "compatibility": re.compile(r"(?:compatib|do\s+not\s+mix|alkaline)[^.\n]{0,220}", re.IGNORECASE),
}


def is_allowlisted_domain(url: str, allowed_domains: list[str] | None = None) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    host = parsed.netloc.lower().split(":")[0]
    domains = allowed_domains
    if domains is None:
        cfg = load_sources()
        domains = list(cfg.get("manufacturer_leaflet_allowlist", {}).get("domains", []))
    return any(host == d.lower() or host.endswith(f".{d.lower()}") for d in domains)


def extract_leaflet_fields(html: str, url: str) -> dict[str, Any]:
    """Extract structured safety sections from official manufacturer leaflet HTML."""
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    text = soup.get_text("\n", strip=True)

    extracted: dict[str, Any] = {"source_url": url, "raw_text": text[:1200]}
    for key, pattern in KEYWORD_PATTERNS.items():
        hits = [m.group(0).strip() for m in pattern.finditer(text)]
        extracted[key] = list(dict.fromkeys(hits))[:5]
    return extracted


def fetch_manufacturer_leaflet(
    url: str,
    *,
    use_playwright: bool = False,
    rate_limit_sec: float = 3.0,
    allowed_domains: list[str] | None = None,
) -> dict[str, Any]:
    """Fetch and parse a single allow-listed manufacturer product leaflet."""
    if not is_allowlisted_domain(url, allowed_domains):
        raise ValueError(f"Domain not in manufacturer allow-list: {url}")
    if not is_allowed_by_robots(url):
        raise PermissionError(f"robots.txt disallows fetching {url}")

    if rate_limit_sec > 0:
        time.sleep(rate_limit_sec)

    html = ""
    if use_playwright:
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:
            raise RuntimeError("Playwright not installed; run without --playwright or install playwright.") from exc
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                page = browser.new_page(user_agent=USER_AGENT)
                page.goto(url, timeout=int(REQUEST_TIMEOUT_SEC * 1000), wait_until="networkidle")
                html = page.content()
            finally:
                browser.close()
    else:
        backoff = 1.0
        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                with httpx.Client(
                    headers={"User-Agent": USER_AGENT},
                    timeout=REQUEST_TIMEOUT_SEC,
                    follow_redirects=True,
                ) as client:
                    resp = client.get(url)
                    if resp.status_code in (429, 503):
                        time.sleep(backoff)
                        backoff *= 2
                        continue
                    resp.raise_for_status()
                    html = resp.text
                    break
            except Exception as exc:
                last_exc = exc
                time.sleep(backoff)
                backoff *= 2
        if not html and last_exc:
            raise last_exc

    return extract_leaflet_fields(html, url)
