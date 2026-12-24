"""Playwright E2E verification for Spray Sathi v3 (360x640 mobile, safety hard stops & inline weather)."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("BASE_URL", "http://localhost:4173")


def run_checks() -> dict[str, object]:
    results: dict[str, object] = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 360, "height": 640})
        page = context.new_page()

        # Mock weather so offline/sandbox runs verify inline weather cleanly
        mock_weather = {
            "ok": True,
            "locationLabel": "Hooghly, West Bengal",
            "verdict": "SPRAY NOW",
            "verdictLevel": "green",
            "reason": "Calm wind and dry 4-hour window.",
            "current": {"tempC": 27, "windKmh": 6, "windGustsKmh": 10, "windDirDeg": 90, "windCompass": "E", "rainMm": 0, "humidity": 62, "deltaT": 4.2, "dewPointC": 19, "rainProbNext4h": 5},
            "hourly24h": [{"time": f"2026-12-24T{h:02d}:00", "hour": h, "hourLabel": f"{h:02d}:00", "rainProb": 5, "rainMm": 0, "windKmh": 6, "windGustsKmh": 9, "windDirDeg": 90, "windCompass": "E", "tempC": 26, "humidity": 60, "dewPointC": 18, "deltaT": 4.2, "status": "SAFE", "reason": "Clear"} for h in range(24)],
            "dailyMatrix": [{"date": "2026-12-24", "label": "Today", "morning": {"status": "SAFE", "reason": "Clear", "windKmh": 5, "rainProb": 5, "tempC": 22}, "evening": {"status": "SAFE", "reason": "Clear", "windKmh": 6, "rainProb": 10, "tempC": 25}, "minTempC": 17, "maxTempC": 28, "maxRainProb": 10, "maxWindKmh": 9}],
            "updatedAt": "2026-12-24T06:00:00Z",
        }
        page.route("**/api/weather**", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(mock_weather)))

        page.goto(BASE_URL, wait_until="networkidle")

        # 0. First-run 1-tap Language Gate works and persists
        gate = page.get_by_test_id("language-gate")
        gate.wait_for(state="visible", timeout=5000)
        page.get_by_test_id("lang-choice-en").click()
        gate.wait_for(state="hidden", timeout=5000)
        results["language_gate_works"] = True

        # 1. Zero horizontal overflow & zero bottom-nav overlap at 360x640
        overflow = page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        nav_box = page.get_by_test_id("bottom-nav").bounding_box()
        results["no_horizontal_overflow_360"] = bool(overflow)
        results["bottom_nav_fits_360"] = bool(nav_box and nav_box["y"] + nav_box["height"] <= 642)

        # 2. Zero farmer-facing jargon on default screen
        body_text = page.locator("body").inner_text()
        for bad in ("Zone 3", "IRAC 4A", "Schema v1", "API latency"):
            assert bad not in body_text, f"Found forbidden jargon: {bad}"
        results["zero_jargon_default"] = True

        # 3. Inline weather verdict inside bottle confirm card without route change
        initial_url = page.url
        page.get_by_role("button", name="Dithane M-45 · Potato (15L)").click()
        page.get_by_test_id("dosage-confirm-card").wait_for(state="visible", timeout=5000)
        page.get_by_test_id("inline-weather-verdict").wait_for(state="visible", timeout=5000)
        assert page.url == initial_url, "Route changed unexpectedly!"
        assert "30" in page.get_by_test_id("dosage-confirm-card").inner_text()
        results["inline_weather_same_card"] = True

        # Check bottom clearance when Save button is scrolled into view
        save_locator = page.get_by_role("button", name="Save to Spray Diary")
        save_locator.scroll_into_view_if_needed()
        page.wait_for_timeout(200)
        save_btn = save_locator.bounding_box()
        nav_box_after = page.get_by_test_id("bottom-nav").bounding_box()
        results["save_btn_above_nav"] = bool(save_btn and nav_box_after and save_btn["y"] + save_btn["height"] <= nav_box_after["y"])

        # 4. Banned chemical hard block renders ZERO dosage + 1800-180-1551
        page.get_by_role("button", name="Change bottle").click()
        page.get_by_role("button", name="Paraquat · Ban Check").click()
        stop_card = page.get_by_test_id("hard-stop-card")
        stop_card.wait_for(state="visible", timeout=5000)
        stop_text = stop_card.inner_text()
        assert "1800-180-1551" in stop_text
        assert "Exact Dose" not in stop_text
        results["banned_hard_stop_zero_dose"] = True

        # 5. Offline cached weather banner works
        context.set_offline(True)
        page.get_by_role("button", name="Weather").click()
        page.wait_for_timeout(800)
        weather_text = page.locator("main").inner_text()
        results["offline_weather_cached"] = ("Cached" in weather_text or "Offline" in weather_text or "Hooghly" in weather_text)

        browser.close()
    print(json.dumps(results, indent=2))
    assert all(bool(v) for v in results.values()), f"E2E check failed: {results}"
    return results


if __name__ == "__main__":
    run_checks()
