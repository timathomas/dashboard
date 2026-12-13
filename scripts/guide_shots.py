"""Retake the pictures used in the in-app guide (web/guide/*.png).

Run after a change to how a page looks:

    python3 -m http.server 5199 -d web &
    python3 scripts/guide_shots.py

Needs Python with playwright and Pillow. It drives the ?demo drive, so no real
data is touched. Then bump CACHE in web/sw.js so phones fetch the new pictures.
"""
import math
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parent.parent / 'web' / 'guide'
URL = 'http://localhost:5199/?demo'
STYLES = ['dot', 'classic', 'numeral', 'line', 'ticks', 'bloom', 'tape',
          'matrix', 'grid', 'morse', 'loader', 'words', 'sweep', 'dial', 'digital']
# a tank and a half of made-up driving, so the Fuel page has numbers to show
FUEL = """() => {
  const seg = (k) => ({t0: Date.now(), dist: 300000*k, time: 20000*k, idle: 1500*k, pos: 168e6*k,
    asc: 900*k, v3: 0, n: 40*k, nSum: 300*k, brisk: 6*k, bins: [60000*k, 90000*k, 150000*k, 0]})
  const day = 864e5, now = Date.now()
  localStorage.setItem('dashdemo.fuel', JSON.stringify({
    fills: [{t: now - 20*day, odo: 65600, L: 27.3, full: true, seg: seg(0.1)},
            {t: now - 9*day, odo: 65960, L: 29.9, full: true, seg: seg(1)}],
    seg: seg(0.45)}))
}"""


def dash_photo(path):
    """A made-up dashboard for the Your colors picture: black plastic, grey trim,
    white tick marks and orange needles."""
    im = Image.new('RGB', (1200, 800), (22, 22, 24))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 1200, 140], fill=(60, 62, 66))
    for cx in (380, 820):
        d.ellipse([cx - 220, 180, cx + 220, 620], fill=(12, 12, 14), outline=(200, 200, 195), width=6)
        for k in range(9):
            a = math.radians(225 - k * 33.75)
            d.line([cx + 190 * math.cos(a), 400 - 190 * math.sin(a),
                    cx + 160 * math.cos(a), 400 - 160 * math.sin(a)], fill=(235, 235, 228), width=10)
        a = math.radians(140)
        d.line([cx, 400, cx + 170 * math.cos(a), 400 - 170 * math.sin(a)], fill=(245, 110, 20), width=14)
    d.rectangle([520, 680, 680, 740], fill=(245, 110, 20))
    im.save(path, quality=90)


def colors_shot(b):
    """Settings › Your colors after reading a photo, in a phone-sized portrait window."""
    pg = b.new_context(viewport={'width': 390, 'height': 760}, device_scale_factor=2).new_page()
    pg.goto(URL)
    pg.click('#go')
    pg.wait_for_timeout(800)
    pg.click('#setBtn')
    pg.click('#cOpen')
    with tempfile.TemporaryDirectory() as t:
        f = Path(t) / 'dash.jpg'
        dash_photo(f)
        pg.set_input_files('#cLib', str(f))
        pg.wait_for_function("!document.querySelector('#cPhoto').hidden")
    pg.evaluate("document.querySelector('#cNote').scrollIntoView()")
    pg.wait_for_timeout(300)
    top = pg.evaluate("document.querySelector('#cNote').getBoundingClientRect().top")
    bot = pg.evaluate("document.querySelector('#cRoles').getBoundingClientRect().bottom")
    pg.screenshot(path=str(OUT / 'colors.png'),
                  clip={'x': 0, 'y': top - 8, 'width': 390, 'height': min(760 - top + 8, bot - top + 16)})
    im = Image.open(OUT / 'colors.png')
    im.resize((im.width * 3 // 4, im.height * 3 // 4), Image.LANCZOS).save(OUT / 'colors.png')
    pg.context.close()


def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2).new_page()
        pg.goto(URL)
        pg.evaluate(FUEL)
        pg.reload()
        pg.click('#go')
        pg.wait_for_timeout(1500)
        pg.wait_for_function("+document.querySelector('#spd').textContent >= 36", timeout=170000)

        tiles = []
        for g in STYLES:
            pg.click('#setBtn')
            pg.click(f'.seg.styles button[data-v={g}]')
            pg.click('#close')
            pg.wait_for_timeout(600)
            f = OUT / f'_{g}.png'
            pg.locator('#speedBox').screenshot(path=str(f))
            tiles.append(f)
        ims = [Image.open(f).resize((200, 182)) for f in tiles]
        sheet = Image.new('RGB', (1000, 546), '#10151c')
        for i, im in enumerate(ims):
            sheet.paste(im, ((i % 5) * 200, (i // 5) * 182))
        sheet.save(OUT / 'speedo.png', optimize=True)
        for f in tiles:
            f.unlink()

        pg.click('#setBtn')
        pg.click('.seg.styles button[data-v=dot]')
        pg.click('#close')
        for name in ['drive', 'trail', 'nav', 'cam', 'fuel']:
            pg.click(f'#dots button[data-p={name}]')
            pg.wait_for_timeout(1200)
            pg.locator('.pages').screenshot(path=str(OUT / f'{name}.png'))

        pg.click('#setBtn')
        pg.locator('#orderList').scroll_into_view_if_needed()
        pg.evaluate("document.querySelector('#orderList').previousElementSibling.previousElementSibling.scrollIntoView()")
        pg.wait_for_timeout(300)
        box = pg.locator('#orderList').bounding_box()
        top = pg.evaluate("document.querySelector('#orderList').previousElementSibling.previousElementSibling.getBoundingClientRect().top")
        pg.screenshot(path=str(OUT / 'order.png'),
                      clip={'x': box['x'] - 12, 'y': top - 8, 'width': box['width'] + 24,
                            'height': min(390 - top + 8, box['y'] + box['height'] - top + 16)})
        colors_shot(b)
        b.close()
    for f in sorted(OUT.glob('*.png')):
        im = Image.open(f).convert('P', palette=Image.ADAPTIVE, colors=128)
        im.save(f, optimize=True)
        print(f.name, im.size, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
