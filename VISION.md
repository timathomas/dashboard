# Dashboard — backlog

Every request is logged here when it is asked, with the date. Shipped rows
carry the date and evidence.

| # | Asked | Request | Status |
|---|---|---|---|
| 1 | 2026-12-08 | Speedometer in mph (the Jimny shows km/h only) | Shipped 2026-12-08 — dial in mph with km/h beneath; demo run, headless |
| 2 | 2026-12-08 | Elevation | Shipped 2026-12-08 — altitude tile, trip elevation profile, climb/drop |
| 3 | 2026-12-08 | Navigation | Shipped 2026-12-08 — breadcrumb nav page, destinations, pins, hand-off to Apple Maps / Google Maps |
| 4 | 2026-12-08 | Editable here, changes pushed from Claude | Shipped 2026-12-08 — repo `timathomas/dashboard` created, Claude app given access, first push 97b3c4c |
| 5 | 2026-12-08 | Apple Maps navigation inside the app | Not possible in a web app; hand-off link shipped (row 3) |
| 6 | 2026-12-08 | A speedometer visible while driving on a map | Open — options: Split View beside Apple Maps (row 7); Google Maps' own speedometer setting; a GPS HUD |
| 7 | 2026-12-08 | Split screen with Apple Maps on the iPhone Duo | Documented in README — landscape only, 50/50; not yet tried on the phone |
| 8 | 2026-12-08 | Split in portrait, top to bottom | Not offered by iOS for two apps (only video Picture in Picture) |
| 9 | 2026-12-08 | Compact layout for the half-screen Split View pane (proposed by Claude) | Open |
| 10 | 2026-12-08 | Floating speed over Apple Maps via Picture in Picture (proposed by Claude) | Open — experimental; iOS likely pauses GPS for a backgrounded page |
| 11 | 2026-12-08 | Rename from Jimny Dash to Dashboard | Shipped 2026-12-08 |
| 12 | 2026-12-08 | Match the layout and conventions of the timathomas repos | Shipped 2026-12-08 — `web/` + Pages workflow, CLAUDE.md, verify skill, GPL-3.0, boondock_map JS style |
| 13 | 2026-12-08 | Edit the app by talking to Claude on the phone, with changes pushed live | Shipped 2026-12-08 — repo connected to Claude; Pages deploys on push; Suggest-a-change button opens an issue |
| 14 | 2026-12-08 | Dashcam: record the road while driving | Shipped 2026-12-08 with row 16 |
| 15 | 2026-12-08 | Fix overlapping text in the Split View pane (screenshot from the Duo) | Shipped 2026-12-08 — nav buttons wrap 2×2, distance text on its own backing, map moved below it, "start" label hidden next to the arrow, full-height pane via 100dvh; checked headless at 380×545, not yet on the Duo |
| 16 | 2026-12-08 | Dashcam with rolling 30 minutes; save to Photos on a significant jolt; jolt detection as an on/off button, default on | Shipped 2026-12-08 — Cam page, 1-min clips in IndexedDB, newest 30 kept; jolt locks clips before/during/after and offers Save to Photos (one tap: iOS allows no automatic save); headless check with a fake camera: recording, simulated 4 g jolt, locked clip, toggle saved. Not yet on the Duo |
| 17 | 2026-12-08 | Dashcam recording forward and backward at once (both cameras) | Not possible in Safari: WebKit bug 238492, "getUserMedia does not support multiple cameras simultaneously", open as last checked 2026-12-08. Options: a spare phone running the Cam page facing back, a dual-channel dashcam, or a native app |
| 18 | 2026-12-08 | Use the CiDR Lab colour scheme; yellow only as an accent, purple only in special cases | Shipped 2026-12-08 — tokens from boondock_map's global.css (dark, light, night red), speed arc cool blue, CiDR red for accents/alerts, new icon; checked headless in all three themes |
| 19 | 2026-12-08 | One button to open Apple Maps and Dashboard side by side in landscape | Answered — iOS app pair (tap the Split View divider); not yet confirmed that a home-screen web app can join a pair |
| 20 | 2026-12-08 | Make the app icon more minimalist | Shipped 2026-12-08 — single cool-blue gauge arc and a CiDR red dot on navy; dropped the track, needle and hub; full-bleed square (iOS rounds it); checked at 512 and 32 px; CACHE bumped to v3 |
| 21 | 2026-12-08 | Make the speedometer look like the new icon, keep the old one as an option, and add about five other minimalist designs | Shipped 2026-12-08 — Settings › Speedometer style: Dot (default), Classic, Numeral, Line, Ticks, Bloom, Tape; checked headless on the demo drive in dark, light and night red, with the alert tripped, landscape and portrait; not yet seen on the phone |
| 22 | 2026-12-08 | Option to show just the speedometer | Shipped 2026-12-08 — Settings › Show only the speedometer hides the pages; checked headless at 844×390 and 390×844; not yet seen on the phone |
| 23 | 2026-12-08 | Gather fuel info and average mpg; record how he starts, cruises and shifts, and estimate mpg from speed, incline and the rest once fill-ups build up. Allow for the phone being carried off or a wobbly mount | Shipped 2026-12-08 as a first cut — Fuel page and Settings › Fuel fill-up log (measured mpg, full to full); GPS-only road-load model scaled by one fill-up factor; launches (0–20 mph), speed bands, climb and idle kept per tank. Checked headless: form, list, calibration with seeded tank, and the model in node (steady 55 mph 32.8 mpg, 3 mph walk counts nothing). Shifting not recorded: no way to read gear or revs. Not yet run on the phone or against a real tank |
| 24 | 2026-12-08 | Photograph the fuel pump and the odometer to record a fill-up; the Jimny reads km | Part shipped 2026-12-08 — Settings › Fuel takes both photos and keeps them with the fill-up; odometer read on the phone with vendored Tesseract.js and filled in to confirm (right on 2 of 2 made-up drum-digit images, headless). Pump amount still typed: Tesseract read 0 of 3 made-up segmented-LCD images. Open: a reader for pump digits, built against real pump photos; the real odometer and the iPhone camera flow are untested |
| 25 | 2026-12-08 | At start-up, say how to save the app to the home screen; a link in Settings about all the features | Shipped 2026-12-08 — Start screen hint (Safari Share › Add to Home Screen), hidden when launched from the icon; Settings › About › What Dashboard can do opens an in-app guide. Checked headless in landscape and portrait; the hidden-when-installed case rests on navigator.standalone and is not yet seen on the phone |
