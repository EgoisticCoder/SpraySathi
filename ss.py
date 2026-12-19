import os
import re
import time
from urllib.parse import urljoin, urlparse
from playwright.sync_api import sync_playwright

def sanitize_filename(name: str) -> str:
    """Converts a URL or label into a safe filename."""
    clean = re.sub(r"[^a-zA-Z0-9_-]", "_", name).strip("_")
    return (clean or "home")[:100] + ".png"

def get_page_slug(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.strip("/").replace("/", "_") or "home"
    if parsed.query:
        path += "_" + re.sub(r"[^a-zA-Z0-9]", "_", parsed.query)
    return path

def auto_scroll(page):
    """Scrolls down incrementally to trigger lazy-loading UI elements."""
    scroll_height = page.evaluate("document.body.scrollHeight")
    viewport_height = page.viewport_size["height"]
    current_scroll = 0

    while current_scroll < scroll_height:
        current_scroll += viewport_height
        page.evaluate(f"window.scrollTo(0, {current_scroll})")
        time.sleep(0.4)
        scroll_height = page.evaluate("document.body.scrollHeight")

    page.evaluate("window.scrollTo(0, 0)")
    time.sleep(0.4)

def click_interactive_elements(page, base_slug: str, output_dir: str, clicked_labels: set):
    """Finds visible buttons/tabs, clicks them one by one, and snapshots the resulting state."""
    # Target buttons and ARIA tabs/menuitems
    locator = page.locator("button:visible, [role='tab']:visible, [role='button']:visible")
    count = locator.count()

    # Keywords to avoid triggering destructive, external, or blocking actions
    skip_keywords = ["install", "fullscreen", "sos", "108", "delete", "clear", "reset", "download"]

    for i in range(count):
        try:
            # Re-query each iteration in case DOM re-rendered
            btn = page.locator("button:visible, [role='tab']:visible, [role='button']:visible").nth(i)
            if not btn.is_visible() or not btn.is_enabled():
                continue

            raw_text = (btn.inner_text() or btn.get_attribute("aria-label") or f"btn_{i}").strip()
            clean_label = re.sub(r"\s+", " ", raw_text)

            if not clean_label or clean_label in clicked_labels:
                continue
            if any(word in clean_label.lower() for word in skip_keywords):
                print(f"    [Skip] '{clean_label}'")
                continue

            clicked_labels.add(clean_label)
            print(f"    [Click] '{clean_label}'")

            btn.click(timeout=3000)
            time.sleep(0.8)  # Wait for modals, tabs, or drawers to animate in

            filename = sanitize_filename(f"{base_slug}__click_{clean_label}")
            filepath = os.path.join(output_dir, filename)
            page.screenshot(path=filepath, full_page=True)
            print(f"      -> Saved to {filepath}")

            # Press Escape in case a modal/dropdown opened and blocks subsequent clicks
            page.keyboard.press("Escape")
            time.sleep(0.3)

        except Exception as e:
            print(f"    [Warn] Could not click button #{i}: {e}")

def snapshot_website(start_url: str, output_dir: str = "ui_snapshots", max_pages: int = 15):
    os.makedirs(output_dir, exist_ok=True)
    base_domain = urlparse(start_url).netloc
    visited = set()
    to_visit = [start_url]
    clicked_labels = set()

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        # Grant microphone permissions in case voice UI buttons are clicked
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            permissions=["microphone"]
        )
        page = context.new_page()

        while to_visit and len(visited) < max_pages:
            current_url = to_visit.pop(0)
            clean_url = current_url.split("#")[0].rstrip("/")
            if clean_url in visited:
                continue

            print(f"[{len(visited) + 1}/{max_pages}] Capturing: {clean_url}")
            visited.add(clean_url)

            try:
                page.goto(clean_url, wait_until="networkidle", timeout=20000)
                auto_scroll(page)

                base_slug = get_page_slug(clean_url)
                filepath = os.path.join(output_dir, sanitize_filename(base_slug))
                page.screenshot(path=filepath, full_page=True)
                print(f"  -> Saved base view to {filepath}")

                # Click buttons/tabs on the current page (especially useful for SPAs like Spray Sathi)
                click_interactive_elements(page, base_slug, output_dir, clicked_labels)

                # Collect internal links
                hrefs = page.eval_on_selector_all("a[href]", "elements => elements.map(e => e.href)")
                for href in hrefs:
                    full_url = urljoin(clean_url, href).split("#")[0].rstrip("/")
                    parsed = urlparse(full_url)
                    if parsed.netloc == base_domain and parsed.scheme in ["http", "https"]:
                        if full_url not in visited and full_url not in to_visit:
                            to_visit.append(full_url)

            except Exception as e:
                print(f"  -> Failed on {clean_url}: {e}")

        browser.close()
        print(f"\nDone! Captured snapshots in '{output_dir}/'.")

if __name__ == "__main__":
    TARGET_URL = "https://spray-sathi.vercel.app"
    snapshot_website(TARGET_URL, max_pages=10)
