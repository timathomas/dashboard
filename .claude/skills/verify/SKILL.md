---
name: verify
description: Verify Dashboard changes by driving the real page — static server + headless Brave via puppeteer-core
---

# Verify — Dashboard

There is no build, so the check is the page itself.

1. `python3 -m http.server 5199 -d web` in the background. Use http, not
   file:// — `app.js` is a module and won't load from a file URL. The service
   worker registers only on https, so localhost runs never hit a stale cache.
2. No Chrome on this Mac — **Brave** is the CDP browser (as in boondock_map).
   `npm i puppeteer-core` in the scratchpad, then
   `executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'`,
   `headless: 'new'`.
3. Fastest full run: open `http://localhost:5199/?demo`, click `#go`, wait a
   second or two. The demo feeds a simulated drive through the same `onPos`
   path real GPS uses and sweeps pitch and roll. Its data lives under the
   `dashdemo.` storage prefix, never `dash.`.
4. Real-sensor paths: stub before app code with `page.evaluateOnNewDocument`
   (replace `navigator.geolocation.watchPosition` and keep the callback on
   `window` to feed fixes). Tilt takes real events:
   `window.dispatchEvent(new DeviceMotionEvent('devicemotion',
   { accelerationIncludingGravity: { x, y, z } }))`.
5. Check the three pages (swipe = set `#track.scrollLeft` to n × its width),
   landscape 844×390 and portrait 390×844, and a half-width pane (~420×390)
   for Split View. Themes: set `data-theme` on `<html>` to `light` or `red`.
6. Dashcam: launch Chromium/Brave with `--use-fake-ui-for-media-stream
   --use-fake-device-for-media-stream` for a test-pattern camera. A jolt is
   `window.dispatchEvent(new DeviceMotionEvent('devicemotion',
   { acceleration: { x: 30, y: 20, z: 15 } }))` (about 4 g); the locked clip
   lands in IndexedDB `dashcam` 30 s later.
7. Watch `pageerror` and console errors — one script error blanks every tile.

8. Offline: the service worker registers on https, or on localhost when the
   address has `?sw`. Open `http://localhost:5199/?sw`, tap Start, wait about
   15 s (the photo reader loads 8 s after Start), then
   `context.set_offline(True)` in Playwright and load the page again. Without
   `?sw` a localhost run has no worker and never serves a stale copy.

9. Speed: on the `?demo` drive, watch 6 s per page with a MutationObserver on
   `document.body` and CDP `Performance.getMetrics` (ScriptDuration,
   LayoutDuration, RecalcStyleDuration), with `Emulation.setCPUThrottlingRate`
   at 4 to make a cost show. Expect about 12–35 page changes a second. A
   moving part animated inside `#gauge` shows up as layout time over a second
   per 6 s; put it on `#gLayer` instead (see `buildGauge`).

Only the phone in the Jimny can answer: inclinometer signs in the mount,
compass bias, GPS altitude accuracy, and Split View on the iPhone Duo. Say so
rather than calling them verified.
