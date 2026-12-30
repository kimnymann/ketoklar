"""Optional browser smoke test; requires Python Playwright and local Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright

html = Path(__file__).with_name('preview.html').read_text(encoding='utf-8')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for width, height in [(1280, 900), (390, 844)]:
        page = browser.new_page(viewport={'width': width, 'height': height})
        external, errors = [], []
        page.on('request', lambda r: external.append(r.url) if r.url.startswith(('http://', 'https://')) else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_content(html)
        assert page.locator('input[type=checkbox]:checked').count() == 0
        assert page.locator('#empty').is_visible()
        page.locator('#submit').click()
        assert 'mindst én' in page.locator('#message').inner_text()
        page.locator('input[value=recipes]').check()
        assert page.locator('[data-group=recipes]').is_visible()
        assert not page.locator('[data-group=anecdotes]').is_visible()
        page.locator('input[value=articles]').check()
        assert page.locator('[data-group=articles]').is_visible()
        page.locator('#consent').check()
        page.locator('#submit').click()
        assert 'ingen mail sendt' in page.locator('#message').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not external and not errors, (external, errors)
        print(f'PASS {width}x{height}: empty choices, preview, consent, mock status, no overflow, no HTTP(S), no JS errors')
        page.close()
    browser.close()
