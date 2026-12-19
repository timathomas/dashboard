# Dashboard

A phone dashboard for the Jimny, whose speedometer reads km/h only. It shows
GPS speed in mph, altitude, an inclinometer, and a breadcrumb nav page, and runs
as a home-screen web app on the iPhone Duo at
<https://timathomas.github.io/dashboard/>. Add `?demo` to the address for a
simulated drive.

It is plain HTML, CSS and JS with no build step and no dependencies, and it
works with no signal after the first visit.

## Features

- **Speed dial:** mph, with km/h underneath to check against the Jimny's own
  speedo. Tap the dial to swap them. A red tick marks the speed alert, with an
  optional beep.
- **Speedometer styles:** fifteen to pick from in Settings.
  - Minimal: Dot (the app icon: one arc with a red dot riding it, the
    default), Classic (the original dial with ticks and numbers), Numeral,
    Line, Ticks, Bloom and Tape.
  - Retro, after the Void Widgets app's dot-matrix and Morse look: Matrix
    (dot-matrix digits), Grid (a hundred dots that fill), Morse, Loader (an
    old loading bar), Words (the speed spelled out) and Sweep (a two-tone
    half dial).
  - 1980s: Dial (a black clock face with one coloured hand) and Digital
    (slanted seven-segment figures over a rising bar).
  Each marks the speed alert in red.
- **Matching gauges:** the figures on the other tiles follow the speedometer:
  dot matrix with Matrix, Grid and Morse; seven-segment digital with Digital
  and Loader; thin with Dial, Words and Line; plain with the rest. The
  elevation chart follows too, as dots or bars, and so do the weather box,
  the turn-directions bar (its distance and its arrow) and the speed limit
  sign. Settings › Style of each gauge has a menu per gauge to override this
  and mix looks.
- **Weather (off by default):** Settings › Show the weather adds a small box
  to the Drive page, between altitude and heading, with a picture of the sky,
  the temperature and the wind. Tapped, it enlarges to show the weather now,
  the next six hours and the next two days, headed by warnings for the next
  12 hours worked out on the phone from the forecast: ice possible (air at or
  under 2 °C with rain, snow, fog or frost about), below freezing, gusts from
  50 km/h (red from 70), and snow. A warning gives the small box a yellow or
  red edge and nothing else. Its picture follows the gauge looks: a line
  drawing, a dot-matrix cloud whose rain falls as dots, or a blocky LCD
  pictogram. It sends the position, rounded to two decimal places (about a
  mile), to Open-Meteo. Weather data by Open-Meteo.com, CC BY 4.0.
- **Official weather alerts (off by default, United States only):** Settings ›
  Show official weather alerts adds the National Weather Service's active
  alerts for where you are (wind advisory, winter storm warning and the like)
  to the top of the warnings. It sends the same rounded position to
  api.weather.gov.
- **Turn directions (beta, off by default):** Settings › Beta, at the bottom.
  With a destination chosen, Dashboard fetches the route once, shows the next
  turn and its distance in a bar above the pages, draws the route on the Nav
  page and can speak the turns. It carries on with no signal while the car
  stays on the route; leaving it needs signal for a new one. It sends the
  start point and destination to the OSRM server FOSSGIS runs for
  OpenStreetMap. No traffic, no street map.
- **Tap a gauge to enlarge it:** any tile on the Drive, Trail, Nav and Fuel
  pages fills the page when tapped and goes back when tapped again. The
  enlarged elevation chart also shows the current altitude.
- **Speed limit (beta, off by default):** Settings › Beta. A sign in the corner
  of the speedometer shows the posted limit from OpenStreetMap and turns red
  more than about 3 mph over. One request fetches the limits for 2.5 km
  around; the road is then matched on the phone. Sends the position rounded
  to three decimal places to Private.coffee's Overpass server.
- **Vehicles:** Settings › Vehicle adds, renames and removes vehicles. Each
  keeps its own settings, level setting, trip, fuel log and fill-up photos;
  destinations and dashcam clips are shared. The Start screen has a menu to
  pick the one being driven.
- **Speedometer only:** a setting that hides the pages so the dial fills the
  screen.
- **Drive page:** altitude with its accuracy, heading (GPS course when moving,
  compass when stopped; Settings chooses whether the compass point or the
  degrees is the large figure), the trip's elevation profile, trip distance, moving
  time, average speed, and grade.
- **Trail page:** pitch and roll with warning angles, climb and drop totals,
  and grade.
- **Nav page:** a breadcrumb trail (heading-up or north-up), pinned spots, the
  straight-line distance and bearing to a destination, and one tap to hand the
  destination to Apple Maps or Google Maps for turn-by-turn.
- **Themes:** dark, light, and red for night, in the CiDR Lab palette (navy,
  cool blue, CiDR red). Four optional 1980s looks sit beside them: Studio
  (warm grey with an orange accent), LCD (grey-green with dark figures), Glow
  (blue-green on black) and Amber (instrument lighting at night). The moon button
  steps through them; Settings › Themes on the moon button picks which ones. A mirrored mode for a windshield
  reflection.
- **Your colors:** take a photo of the car's own dashboard and the app picks a
  background, boxes, writing and a highlight colour from it (grouped on the
  phone, the photo not kept), or set each colour by hand or by tapping the
  photo. The writing is checked for contrast and can be fixed in one tap;
  warning, alert and good colours stay yellow, red and green. Saved per vehicle
  and shown as Your colors under Theme and on the moon button.
- **GPX export** of the trip's track.
- **Fuel page:** log each fill-up (the Jimny's odometer in km and the fuel
  added) for measured mpg, full tank to full tank. Alongside it, an estimated
  mpg for the current tank from a model of speed, acceleration and climb, read
  from GPS only and corrected by the fill-ups logged so far. Also the miles
  the app tracked this tank, the average time from a stop to 20 mph, the share
  of brisk starts, and average moving speed.
- **Fill-up photos:** photograph the odometer and the pump from Settings ›
  Fuel. The odometer (km) is read from its photo on the phone and filled in to
  check; the pump photo is shown for typing the amount from. Both photos are
  kept with the fill-up.
- **Dashcam (Cam page):** records the road from the back camera in one-minute
  clips and keeps the last 30 (about 30 minutes, ~340 MB). **Jolt save**, on by
  default with a button to turn it off, locks the clip before, during and after
  a sudden jolt (2, 3 or 4 g, set in Settings) so it isn't overwritten.
  **Save this moment** does the same by hand. Each locked incident has a
  **Save to Photos** button. Audio is off by default. **Wide view** (Settings ›
  Dashcam, on by default) records through the ultra wide lens on iPhones that
  have one, for a wider field of view; other phones keep the ordinary back
  camera.
- **Page order:** Settings › Order of the pages moves Drive, Trail, Nav, Cam
  and Fuel into any order, with Move up and Move down buttons.
- **In-app guide:** Settings › About › How to use Dashboard, written for any
  driver and illustrated with pictures of each page. Under the button, a line
  says whether the app and the odometer photo reader are saved on the phone
  for use with no signal.
- **Add to Home Screen steps:** four illustrated steps that cover Safari with
  a Share button, Safari with only the three-dot button (the iOS 26 default),
  and the Open as Web App switch. The Start screen offers them on every launch
  until "Don't remind me again" is ticked; Settings › About and the guide
  open them too.
- **Odometer in km or miles:** Settings › Fuel, for cars other than the Jimny.
- **Suggest a change:** a button in Settings that opens a new GitHub issue on
  this repo, so a change can be dictated from the phone.

## Use on the phone

1. Open the address in Safari, then Share > **Add to Home Screen**.
2. Launch it from the icon, tap **Start**, and allow Location and Motion &
   Orientation.
3. Settings > Privacy & Security > Location Services > Safari Websites: **While
   Using**, with **Precise** on.
4. Park on level ground with the phone in its mount and tap **Set level** on
   the Trail page. If an angle reads backwards, flip **Reverse pitch** or
   **Reverse roll** in Settings.
5. If the screen still sleeps, set Auto-Lock to Never while driving.

**With Apple Maps (Split View):** unfold the Duo and turn it to landscape. Open
Apple Maps, swipe up, pause, and drag it to one edge, then tap Dashboard for the
other half. Tap the divider to lock the pair. The split is fixed at 50/50, and
iOS offers it only in landscape on the inner screen. Whether a home-screen web
app can take a side is not yet checked; Safari can.

## How it works

Speed, heading and altitude come from `navigator.geolocation`. Speeds under
about 1 mph read as 0, since GPS drifts while parked. Climb and drop count only
in 3 m steps so altitude jitter doesn't add up. Pitch and roll come from the
accelerometer's gravity vector, rotated into the screen's frame. Settings, the
trip and destinations are kept in the phone's local storage, the first
vehicle under the `dash.` prefix and each later one under `dash.v.<id>.`.

## Files

- `web/index.html` is the page; `web/app.css` holds the styles and the three
  themes; `web/app.js` holds everything else, in labelled sections, except the
  dashcam, which is `web/dashcam.js`.
- `web/colors.js` makes the Your colors theme: reads the photo, picks the
  colours and runs the screen for changing them; its header gives the rules.
- `web/fuel.js` is the fill-up log and the fuel model; its header says how the
  estimate is built and which of its numbers are assumed.
- `web/fuelpix.js` takes, reads and stores the fill-up photos, using the
  vendored Tesseract.js in `web/vendor/tesseract/` (the one dependency; see
  the README there).
- `web/guide/` holds the pictures in the guide. `scripts/guide_shots.py`
  retakes them from the demo drive; run it after a page changes its look.
- `web/weather.js` fetches and draws the weather; its header gives the rules
  for when it asks and what it sends.
- `web/route.js` is turn directions; its header gives the service's terms
  and the rules for when a route is asked for.
- `web/limit.js` is the speed limit; its header explains how it stays light
  and why it does not use the main Overpass server.
- `web/sw.js` caches the app for offline use: every file, the page included,
  is served from the cache first and refreshed in the background, so a push
  shows on the second launch after it. Bump `CACHE` there when the file list
  changes.
- `web/manifest.webmanifest` and `web/icons/` make it installable. The icons
  are drawn from `web/icons/icon.svg`.
- `.github/workflows/deploy-pages.yml` publishes `web/` to GitHub Pages on
  every push to `main`.

To run it on the Mac: `python3 -m http.server 5199 -d web`, then open
<http://localhost:5199/?demo>. The sensors need HTTPS on the phone, so real
GPS only works from the Pages address.

## Limits

- **The speed limit has not been run against the live lookup service.** It
  was tested with a stand-in reply in Overpass's format and a moving test
  position. OpenStreetMap has no posted limit for many minor roads, and some
  are out of date.

- **Turn directions have not been run against the live routing service.** The
  build machine could not reach it, so they were tested with a stand-in route
  in OSRM's format and a moving test position. The service address and
  whether the phone's browser may call it are assumed from OSRM's
  documentation and still need a real drive. Spoken turns were tested with a
  stand-in voice, not on an iPhone. The service allows light personal use
  only: one request a second at most, no heavy use.

- **The forecast has not been run against the live service.** From the build
  machine Open-Meteo answered only "Daily API request limit exceeded" (a shared
  address), so the tile was tested with a stand-in reply in the shape its
  documentation gives. The alerts service was called for real from a browser
  (2026-12-19) and answered, with no alerts active; an alert on screen was
  tested with a stand-in reply. Open-Meteo's free service is for
  non-commercial use.
- **The ice warning is a guess.** It comes from forecast air temperature and
  moisture, not from the road, and the marks for cold and wind are judgment
  calls set at the top of `web/weather.js`.

- **Older iPhones are untested.** The layout uses features from iOS 16. Plain
  fallbacks are in the stylesheet for older versions, but they have not been
  run on one.

- **Pump digits are not read from the photo.** The reader got segmented LCD
  digits wrong on all three made-up test images, so the amount is typed. The
  odometer reading was right on two made-up images of drum digits and has not
  been tried on the Jimny's real odometer.
- **The photo reader needs one visit with signal.** It is about 7 MB, fetched
  a few seconds after Start and kept for offline use from then on.

- **The mpg estimate is a guess until tanks are logged.** The model's starting
  values (weight, drag, engine efficiency, idle use) are assumed, not measured.
  One factor from the fill-ups corrects it, using tanks where the app tracked
  at least 30% of the distance and 20 km. The phone cannot read gear or revs:
  a 1995 kei car has no OBD port for it. Slow driving that never reaches
  10 mph between stops is left out, so walking with the phone is not counted.

- iOS gives web apps no barometer, so altitude is GPS-only, typically within
  10 to 30 ft. Grade on a short climb is a rough guide.
- No voice turn-by-turn. The Nav page is a straight-line bearing and a
  breadcrumb trail with no map tiles, so it works with no signal.
- Location updates only while the app is on screen.
- **With no cell signal the first GPS fix can take a few minutes.** The
  iPhone has to find the satellites on its own. Dashboard keeps looking and
  says so in the bottom bar; it works best with a clear view of the sky.
- Dashcam footage can't go to Photos on its own: iOS only lets a web app save
  a video from a tap in the share sheet, so a jolt locks the footage and waits
  for one tap. Recording also stops when Dashboard leaves the screen, and the
  browser can clear stored clips if the phone runs short of space.
- Not yet checked on the phone in the Jimny: the inclinometer's signs,
  compass bias in the mount, the dashcam in Split View, the dashcam's Wide
  view picking the ultra wide lens, and how hard a jolt
  the mount itself gives on rough roads.

## Disclaimer — use at your own risk

Dashboard is a convenience display, not a certified speedometer or safety
system. GPS speed lags and drops out under trees, in canyons and in tunnels.
Keep eyes on the road, and treat the vehicle's own instruments and your own
judgment as authoritative. The app is provided **as is, without warranty of any
kind**, as set out in sections 15 and 16 of the GPL.

## License

GNU General Public License v3.0 (GPL-3.0-or-later). See [LICENSE](LICENSE).
