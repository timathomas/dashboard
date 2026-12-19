/**
 * Dashboard — GPS speedometer, altitude, inclinometer and breadcrumb nav for
 * the Jimny, whose own speedometer reads km/h only.
 *
 * Everything runs in the browser: GPS from navigator.geolocation, tilt from
 * devicemotion, compass from deviceorientation. Settings, the trip and
 * destinations live in localStorage under the 'dash.' prefix (the ?demo run
 * uses 'dashdemo.' so it never touches real data).
 */

import { initDashcam } from './dashcam.js'
import { initFuel } from './fuel.js'
import { initWeather } from './weather.js'
import { initRoute } from './route.js'
import { initLimit } from './limit.js'
import { initColors, paintCustom } from './colors.js'

const $ = s => document.querySelector(s),
  $$ = s => [...document.querySelectorAll(s)]
// Writes that skip the DOM when nothing changed. render() runs eight times a second and most
// values hold still between GPS fixes; these keep it from touching the page for no reason.
// Use them only for elements that are never rebuilt, and for every write to those elements.
const elc = {},
  was = {}
const el = s => elc[s] || (elc[s] = document.querySelector(s))
const put = (s, v) => {
  v = String(v)
  if (was[s] !== v) {
    was[s] = v
    el(s).textContent = v
  }
}
const putA = (s, a, v) => {
  const k = s + '@' + a
  if (was[k] !== v) {
    was[k] = v
    el(s).setAttribute(a, v)
  }
}
// The look of the figures on the tiles. Each gauge either follows the speedometer ('match')
// or is set on its own: plain, thin, dot matrix or seven-segment digital.
const FAM = {
  matrix: 'matrix',
  grid: 'matrix',
  morse: 'matrix',
  digital: 'digital',
  loader: 'digital',
  dial: 'thin',
  words: 'thin',
  line: 'thin',
}
const TILES = {
  alt: ['#alt'],
  hdg: ['#hdgC'],
  prof: ['#prof'],
  trip: ['#trip', '#moving', '#avg'],
  grade: ['#gradeT1 .grade', '#gradeT2 .grade', '#asc', '#desc'],
  tilt: ['#pitch', '#roll'],
  fuel: ['#fAvg', '#fEst', '#fDist', '#fLaunch', '#fBrisk', '#fSpd'],
  wx: ['#wxT'],
}
const tileFam = k => {
  const t = S.tiles[k]
  return !t || t === 'match' ? FAM[S.gauge] || 'plain' : t
}
// 5 by 7 dot-matrix glyphs beyond the digits (those are DOTS, further down), a row per string
const DOTX = {
  N: '10001 11001 10101 10011 10001 10001 10001',
  E: '11111 10000 10000 11110 10000 10000 11111',
  S: '01111 10000 10000 01110 00001 00001 11110',
  W: '10001 10001 10001 10101 10101 11011 10001',
  '-': '00000 00000 00000 11111 00000 00000 00000',
  '—': '00000 00000 00000 11111 00000 00000 00000',
  '+': '00000 00100 00100 11111 00100 00100 00000',
  '.': '0 0 0 0 0 0 1',
  ':': '0 0 1 0 1 0 0',
  ',': '00 00 00 00 00 01 10',
  '°': '111 101 111 000 000 000 000',
  ' ': '00 00 00 00 00 00 00',
}
const SEGL = {
  a: 'M1.2 .7h3.6',
  b: 'M5.3 1.2v3.4',
  c: 'M5.3 5.4v3.4',
  d: 'M1.2 9.3h3.6',
  e: 'M.7 5.4v3.4',
  f: 'M.7 1.2v3.4',
  g: 'M1.2 5h3.6',
}
const glyphC = new Map()
// A figure drawn as a small picture: lit dots or segments over the unlit ones, sized in em so
// it follows the tile's own type size. Characters a style cannot show are left out.
function glyphs(text, fam) {
  const key = fam + text
  if (glyphC.has(key)) return glyphC.get(key)
  let lit = '',
    ghost = '',
    x = 0
  const sh = (path, dx) => path.replace(/M([\d.]+)/g, (m, n) => 'M' + (+n + dx).toFixed(1))
  for (const ch of text) {
    if (fam === 'matrix') {
      const rows = /\d/.test(ch) ? DOTS[ch] : DOTX[ch] && DOTX[ch].split(' ')
      if (!rows) continue
      rows.forEach((row, r) =>
        [...row].forEach((b, c) => {
          const d = `M${x + c} ${r}h0`
          if (row.length === 5) ghost += d
          if (b === '1') lit += d
        }),
      )
      x += rows[0].length + 1
    } else {
      const on = /\d/.test(ch) ? SEG7[ch] : ch === '-' || ch === '—' ? 'g' : ch === '°' ? 'abfg' : null
      if (on) {
        for (const k in SEGL) {
          ghost += sh(SEGL[k], x)
          if (on.includes(k)) lit += sh(SEGL[k], x)
        }
        x += 8
      } else if (ch === '.') {
        lit += `M${(x - 0.6).toFixed(1)} 9.3h.1`
        x += 1.4
      } else if (ch === ':') {
        lit += `M${x + 0.4} 3h.1M${x + 0.4} 7h.1`
        x += 2.4
      } else if (ch === ' ') x += 3
    }
  }
  const m = fam === 'matrix',
    w = Math.max(1, x - (m ? 1 : 2)),
    h = m ? 7 : 10
  const svg = `<svg class="gl ${m ? 'gm' : 'gs'}" viewBox="${m ? -0.5 : -0.4} ${m ? -0.5 : 0} ${w + (m ? 0 : 1.2)} ${h}" style="width:${(((w + (m ? 0 : 1.2)) / h) * 0.8).toFixed(2)}em"><path class="gh" d="${ghost}"/><path d="${lit}"/></svg>`
  if (glyphC.size > 400) glyphC.clear()
  glyphC.set(key, svg)
  return svg
}
// like put(), for a tile's main figure
function putV(s, v, key) {
  v = String(v)
  const fam = tileFam(key),
    k = fam + v
  if (was[s] === k) return
  was[s] = k
  if (fam === 'matrix' || fam === 'digital') el(s).innerHTML = glyphs(v, fam)
  else el(s).textContent = v
}
// mark each tile with its look, for the stylesheet
function applyTiles() {
  for (const k in TILES)
    TILES[k].forEach(sel => {
      const t = $(sel).closest('.tile')
      if (t) t.dataset.fam = tileFam(k)
    })
  $$('#tileSel select').forEach(e => (e.value = S.tiles[e.dataset.t] || 'match'))
  $('#gaugeSel').value = S.gauge
}
const DEMO = new URLSearchParams(location.search).has('demo')
const BASE = DEMO ? 'dashdemo.' : 'dash.'
const store = pfx => ({
  get(k, d) {
    try {
      const v = localStorage.getItem(pfx + k)
      return v ? JSON.parse(v) : d
    } catch (e) {
      return d
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(pfx + k, JSON.stringify(v))
    } catch (e) {}
  },
})
// Vehicles. Each keeps its own settings, trip, fuel log and fill-up photos under its own
// prefix; the first one uses the bare prefix, so data from before vehicles existed is its data.
// Destinations and dashcam clips are shared. GS is the shared store, LS the current vehicle's.
const GS = store(BASE)
const V = Object.assign({ cur: '', list: [{ id: '', name: 'My vehicle' }] }, GS.get('vehicles', {}))
if (!V.list.some(v => v.id === V.cur)) V.cur = V.list[0].id
const vPfx = id => BASE + (id ? 'v.' + id + '.' : '')
const PFX = vPfx(V.cur)
const LS = store(PFX)

/* ---------- settings & state ---------- */
const DEF = {
  units: 'imp',
  theme: 'dark',
  gauge: 'dot',
  solo: false,
  order: ['drive', 'trail', 'nav', 'cam', 'fuel'],
  noA2hs: false,
  odoU: 'km',
  tiles: {},
  wx: false,
  wxAlerts: false, // official alerts from the US National Weather Service
  turns: false,
  limit: false,
  hdgLead: 'card', // the large part of the heading: compass point, or degrees
  speak: true,
  cycle: null, // themes the moon button steps through; null means all of them
  custom: null, // Your colors: { bg, panel, ink, acc }, from a photo of the dashboard or chosen
  alertMs: 29.06,
  beep: false,
  gmaxImp: 80,
  gmaxMet: 130,
  pitchWarn: 20,
  rollWarn: 20,
  invPitch: false,
  invRoll: false,
  mirror: false,
  northUp: false,
  cal: null,
  camOn: false,
  jolt: true,
  joltG: '3',
  camAudio: false,
  camWide: true,
}
const S = Object.assign({}, DEF, LS.get('settings', {}))
const saveS = () => LS.set('settings', S)
const newTrip = () => ({
  dist: 0,
  moving: 0,
  max: 0,
  asc: 0,
  desc: 0,
  startT: Date.now(),
  track: [],
  alts: [],
})
let T = Object.assign(newTrip(), LS.get('trip', {}))
let W = GS.get('wps', []),
  wpi = GS.get('wpi', -1)
const live = {
  lat: null,
  lon: null,
  spd: 0,
  gpsHdg: null,
  cmp: null,
  alt: null,
  acc: null,
  altAcc: null,
  t: 0,
  lastFix: 0,
  g: null,
}
let fuel = null,
  wx = null,
  route = null,
  limit = null,
  altF = null,
  altRef = null,
  last = null,
  gradeBuf = [],
  started = false,
  prevOver = false

const R = 6371008.8,
  rad = d => (d * Math.PI) / 180,
  deg = r => (r * 180) / Math.PI
const hav = (a, b, c, d) => {
  const h =
    Math.sin(rad(c - a) / 2) ** 2 +
    Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
const brg = (a, b, c, d) => {
  const y = Math.sin(rad(d - b)) * Math.cos(rad(c)),
    x =
      Math.cos(rad(a)) * Math.sin(rad(c)) -
      Math.sin(rad(a)) * Math.cos(rad(c)) * Math.cos(rad(d - b))
  return (deg(Math.atan2(y, x)) + 360) % 360
}
const CARD = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ')
const card = h => CARD[Math.round(h / 22.5) % 16]
const U = () =>
  S.units === 'imp'
    ? {
        spd: 2.236936,
        spdL: 'mph',
        spd2: 3.6,
        spd2L: 'km/h',
        dist: 1 / 1609.344,
        distL: 'mi',
        alt: 3.28084,
        altL: 'ft',
        small: 3.28084,
        smallL: 'ft',
      }
    : {
        spd: 3.6,
        spdL: 'km/h',
        spd2: 2.236936,
        spd2L: 'mph',
        dist: 1 / 1000,
        distL: 'km',
        alt: 1,
        altL: 'm',
        small: 1,
        smallL: 'm',
      }
const gMax = () => (S.units === 'imp' ? S.gmaxImp : S.gmaxMet)
const fmtDist = m => {
  const u = U()
  const small = m * u.small
  if (small < 1000) return Math.round(small / 10) * 10 + ' ' + u.smallL
  const d = m * u.dist
  return (d < 10 ? d.toFixed(1) : Math.round(d)) + ' ' + u.distL
}
const scrAngle = () =>
  screen.orientation && typeof screen.orientation.angle === 'number'
    ? screen.orientation.angle
    : window.orientation || 0

/* ---------- GPS ---------- */
function onPos(p) {
  const c = p.coords,
    t = p.timestamp || Date.now(),
    lat = c.latitude,
    lon = c.longitude
  live.acc = c.accuracy
  live.altAcc = c.altitudeAccuracy
  live.lastFix = Date.now()
  let spd = c.speed != null && c.speed >= 0 ? c.speed : null
  const dt = live.t ? (t - live.t) / 1000 : 0
  if (spd == null && live.lat != null && dt > 0) spd = hav(live.lat, live.lon, lat, lon) / dt
  // GPS reports a metre a second or so of drift while parked; 0.45 m/s is
  // about 1 mph, below which the dial reads 0.
  if (spd == null || spd < 0.45) spd = 0
  live.spd = spd === 0 ? 0 : live.spd ? live.spd * 0.3 + spd * 0.7 : spd
  if (c.heading != null && !isNaN(c.heading) && spd > 1.5) live.gpsHdg = c.heading
  if (dt > 0 && dt < 6 && spd > 0.8) T.moving += dt
  if (c.accuracy < 25) T.max = Math.max(T.max, live.spd)
  live.lat = lat
  live.lon = lon
  live.t = t
  if (c.altitude != null) {
    live.alt = c.altitude
    altF = altF == null ? c.altitude : altF * 0.8 + c.altitude * 0.2
    if (altRef == null) altRef = altF
    const dz = altF - altRef
    // Count climb and drop only in 3 m steps, so GPS altitude jitter on a
    // flat road does not add up to hundreds of phantom feet.
    if (dz >= 3) {
      T.asc += dz
      altRef = altF
    } else if (dz <= -3) {
      T.desc -= dz
      altRef = altF
    }
  }
  if (fuel) fuel.onFix(t, live.spd, c.altitude, c.accuracy)
  if (route && c.accuracy <= 60) {
    live.lat = lat
    live.lon = lon
    route.onFix()
    limit.onFix()
  }
  // Poor fixes (indoors, under a canopy) still update speed and altitude
  // above but are kept out of the track and trip distance.
  if (c.accuracy > 60) return
  if (!last) {
    last = { lat, lon }
    pushTrack(lat, lon, t)
    return
  }
  const d = hav(last.lat, last.lon, lat, lon)
  if ((spd > 0.5 && d >= 3) || d > Math.max(20, c.accuracy * 1.5)) {
    T.dist += d
    last = { lat, lon }
    pushTrack(lat, lon, t)
    if (altF != null) {
      gradeBuf.push({ d: T.dist, a: altF })
      while (gradeBuf.length > 2 && T.dist - gradeBuf[1].d > 120) gradeBuf.shift()
    }
  }
}
function pushTrack(la, lo, t) {
  T.track.push({
    la: +la.toFixed(6),
    lo: +lo.toFixed(6),
    al: altF == null ? null : +altF.toFixed(1),
    t,
  })
  if (T.track.length > 6000) T.track = T.track.filter((p, i) => i > 3000 || i % 2 === 0)
  const a = T.alts,
    lastA = a[a.length - 1]
  if (altF != null && (!lastA || T.dist - lastA.d >= 30)) {
    a.push({ d: T.dist, a: altF })
    if (a.length > 500) T.alts = a.filter((p, i) => i % 2 === 0 || i === a.length - 1)
  }
}
function grade() {
  if (live.spd < 1 || altF == null || gradeBuf.length < 2) return null
  const ref = [...gradeBuf].reverse().find(e => T.dist - e.d >= 40)
  return ref ? ((altF - ref.a) / (T.dist - ref.d)) * 100 : null
}
// With no cell signal the iPhone finds the satellites on its own, and the
// first fix can take a few minutes. The watch has no timeout, so it keeps
// looking; any other error restarts it. Only a blocked or missing GPS stops.
let geoId = null,
  geoAt = 0,
  gpsMsg = ''
function watchGps() {
  if (geoId != null) navigator.geolocation.clearWatch(geoId)
  geoAt = geoAt || Date.now()
  geoId = navigator.geolocation.watchPosition(onPos, onErr, {
    enableHighAccuracy: true,
    maximumAge: 0,
  })
}
function onErr(e) {
  if (e.code === 1) gpsMsg = 'Location blocked: Settings › Privacy › Location Services › Safari Websites'
  else if (!('geolocation' in navigator)) gpsMsg = 'This phone has no GPS'
  else return void setTimeout(watchGps, 3000)
  put('#gpsT', gpsMsg)
}

/* ---------- compass & inclinometer ---------- */
function onOri(e) {
  let h = null
  if (e.webkitCompassHeading != null && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha
  if (h != null) live.cmp = (h + scrAngle() + 360) % 360
}
// Gravity from the accelerometer, rotated into the screen's frame so pitch
// and roll mean the same thing whichever way the phone is mounted.
function onMot(e) {
  const g = e.accelerationIncludingGravity
  if (!g || g.x == null) return
  const a = rad(scrAngle()),
    co = Math.cos(a),
    si = Math.sin(a)
  const v = { x: g.x * co - g.y * si, y: g.x * si + g.y * co, z: g.z },
    k = 0.12
  live.g = live.g
    ? {
        x: live.g.x + (v.x - live.g.x) * k,
        y: live.g.y + (v.y - live.g.y) * k,
        z: live.g.z + (v.z - live.g.z) * k,
      }
    : v
}
function rawAngles() {
  const g = live.g
  if (!g) return null
  const sign = S.cal ? S.cal.sign : g.y < 0 ? -1 : 1,
    x = g.x * sign,
    y = g.y * sign,
    z = g.z * sign
  return {
    p: deg(Math.atan2(-z, Math.hypot(x, y))),
    r: deg(Math.atan2(-x, y)),
    sign: g.y < 0 ? -1 : 1,
  }
}
let demoT = 0
function attitude() {
  if (DEMO) return { p: 9 * Math.sin(demoT / 9) + 4, r: 14 * Math.sin(demoT / 6) }
  const a = rawAngles()
  if (!a) return null
  let p = a.p - (S.cal ? S.cal.p0 : 0),
    r = a.r - (S.cal ? S.cal.r0 : 0)
  if (S.invPitch) p = -p
  if (S.invRoll) r = -r
  return { p, r }
}
function calibrate() {
  const a = rawAngles()
  if (!a) {
    flash('#cal', 'No motion sensor yet')
    return
  }
  S.cal = { sign: a.sign, p0: 0, r0: 0 }
  const b = rawAngles()
  S.cal.p0 = b.p
  S.cal.r0 = b.r
  saveS()
  flash('#cal', 'Level set')
  flash('#cal2', 'Level set')
}
function flash(sel, msg) {
  const b = $(sel),
    o = b.dataset.o || b.textContent
  b.dataset.o = o
  b.textContent = msg
  setTimeout(() => (b.textContent = o), 1800)
}

/* ---------- wake lock & start ---------- */
let wl = null
async function wake() {
  try {
    if ('wakeLock' in navigator) {
      wl = await navigator.wakeLock.request('screen')
      $('#wake').textContent = 'Screen on'
      wl.addEventListener('release', () => ($('#wake').textContent = ''))
    } else $('#wake').textContent = 'Screen may sleep'
  } catch (e) {
    $('#wake').textContent = 'Screen may sleep'
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && started) wake()
  else saveTrip()
})
function start() {
  $('#start').hidden = true
  started = true
  if (!DEMO) setTimeout(() => fuel.warm(), 8000)
  ;[window.DeviceOrientationEvent, window.DeviceMotionEvent].forEach(E => {
    // iOS asks for motion access only from a tap, which is why Start exists.
    if (E && typeof E.requestPermission === 'function') E.requestPermission().catch(() => {})
  })
  addEventListener('deviceorientation', onOri)
  addEventListener('devicemotion', onMot)
  if (DEMO) runDemo()
  else if ('geolocation' in navigator) watchGps()
  else onErr({ code: 0 })
  wake()
  cam.resume()
  route.unlock()
}
$('#go').onclick = start

/* ---------- demo drive (?demo) ---------- */
function runDemo() {
  let lat = 48.7519,
    lon = -122.4787,
    hd = 40,
    t = 0
  const base = Date.now() - 420000
  if (!W.length) {
    W = [{ n: 'Camp (demo)', lat: 48.7745, lon: -122.4282 }]
    wpi = 0
  }
  const step = ts => {
    t++
    demoT = t
    const sp = Math.max(0, 12 + 9 * Math.sin(t / 25))
    hd = (hd + 3 * Math.sin(t / 13) + 360) % 360
    lat += (sp * Math.cos(rad(hd))) / 111320
    lon += (sp * Math.sin(rad(hd))) / (111320 * Math.cos(rad(lat)))
    onPos({
      timestamp: ts,
      coords: {
        latitude: lat,
        longitude: lon,
        accuracy: 5,
        altitude: 110 + 70 * Math.sin(t / 80) + t * 0.12,
        altitudeAccuracy: 4,
        speed: sp,
        heading: hd,
      },
    })
    live.cmp = hd
  }
  if (!T.track.length) for (let i = 0; i < 420; i++) step(base + i * 1000)
  setInterval(() => step(Date.now()), 1000)
}

/* ---------- gauge ---------- */
function arcPt(ang, r) {
  return [150 + r * Math.cos(rad(ang)), 150 - r * Math.sin(rad(ang))]
}
// Speedometer styles. Per style: y and size of the big number, then y of the unit, the second
// speed and the max. 'classic' is the original dial; the rest draw into #gfx.
const GLAY = {
  dot: [176, 104, 206, 234, 280],
  classic: [176, 104, 206, 234, 280],
  numeral: [184, 150, 220, 246, 280],
  line: [150, 120, 182, 208, 284],
  ticks: [176, 104, 206, 234, 280],
  bloom: [166, 104, 196, 222, 284],
  tape: [126, 120, 156, 180, 286],
  // the retro set: dot-matrix digits, a dot grid, Morse, a loading bar, words, a two-tone sweep
  matrix: [0, 0, 186, 212, 280],
  grid: [118, 96, 146, 170, 282],
  morse: [72, 64, 96, 240, 282],
  loader: [128, 110, 158, 182, 284],
  words: [0, 0, 218, 242, 282],
  sweep: [206, 76, 230, 254, 282],
  // the 1980s pair: a clock-face dial with a hand, and a digital dash
  dial: [212, 42, 232, 268, 286],
  digital: [0, 0, 170, 262, 284],
}
// seven-segment digits: which of segments a to g are lit
const SEG7 = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd']
// 5 by 7 dot-matrix digits, a row per string
const DOTS = [
  '01110 10001 10011 10101 11001 10001 01110',
  '00100 01100 00100 00100 00100 00100 01110',
  '01110 10001 00001 00010 00100 01000 11111',
  '11110 00001 00001 01110 00001 00001 11110',
  '00010 00110 01010 10010 11111 00010 00010',
  '11111 10000 11110 00001 00001 10001 01110',
  '00110 01000 10000 11110 10001 10001 01110',
  '11111 00001 00010 00100 01000 01000 01000',
  '01110 10001 10001 01110 10001 10001 01110',
  '01110 10001 10001 01111 00001 00010 01100',
].map(d => d.split(' '))
const MORSE = '----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.'.split(' ')
const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  )
const TENS = ' twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
// a whole number under 1,000 as lines of words: [forty, two], [one hundred, seven]
function words(n) {
  const out = []
  if (n >= 100) out.push(ONES[Math.floor(n / 100)] + ' hundred')
  const r = n % 100
  if (r >= 20) {
    out.push(TENS[Math.floor(r / 10) - 1])
    if (r % 10) out.push(ONES[r % 10])
  } else if (r || !out.length) out.push(ONES[r])
  return out
}
const BLOOM0 = 0.22 // bloom disc size at a standstill, as a share of full
let gLit = -1,
  tapePx = 4,
  gStyle = 'dot',
  gNode = null,
  gLast = ''
// The layer turns about a point of the dial. The dial is fitted into its box, so that point is
// worked out in pixels, here and whenever the box changes size.
let pivot = null,
  gSc = 1 // screen pixels per unit of the dial's drawing
function setPivot() {
  const box = $('#speedBox'),
    w = box.clientWidth,
    h = box.clientHeight,
    sc = Math.min(w / 300, h / 290) || 1
  gSc = sc
  gLast = '' // the Tape's slide is in pixels, so it is worked out again at the new size
  if (!pivot) return
  $('#gLayer').style.transformOrigin =
    `${(w / 2 + (pivot[0] - 150) * sc).toFixed(1)}px ${(h / 2 + (pivot[1] - 145) * sc).toFixed(1)}px`
}
function buildGauge() {
  const g = GLAY[S.gauge] ? S.gauge : 'dot',
    L = GLAY[g],
    max = gMax(),
    r = 122,
    f1 = n => n.toFixed(1),
    [x0, y0] = arcPt(225, r),
    [x1, y1] = arcPt(-45, r)
  const d = `M${f1(x0)} ${f1(y0)} A${r} ${r} 0 1 1 ${f1(x1)} ${f1(y1)}`
  $('#gauge').dataset.g = g
  $('#spd').setAttribute('y', L[0])
  $('#spd').style.fontSize = L[1] + 'px'
  $('#spdU').setAttribute('y', L[2])
  $('#spd2').setAttribute('y', L[3])
  $('#maxT').setAttribute('y', L[4])
  $('#arcBg').setAttribute('d', d)
  $('#arcFg').setAttribute('d', d)
  const mj = S.units === 'imp' ? 10 : 20,
    mn = mj / 2,
    al = S.alertMs * U().spd,
    hasAl = al > 0 && al <= max,
    radial = (a, ra, rb, cls) => {
      const [ax, ay] = arcPt(a, ra),
        [bx, by] = arcPt(a, rb)
      return `<line class="${cls}" x1="${f1(ax)}" y1="${f1(ay)}" x2="${f1(bx)}" y2="${f1(by)}"/>`
    }
  let s = '',
    x = '',
    lay = '',
    under = false
  pivot = null
  if (g === 'classic') {
    for (let v = 0; v <= max; v += mn) {
      const a = 225 - (270 * v) / max,
        isM = v % mj === 0
      s += radial(a, r - 12, r - (isM ? 28 : 20), 'tick' + (isM ? ' mj' : ''))
      if (isM) {
        const [tx, ty] = arcPt(a, r - 44)
        s += `<text class="tl" x="${f1(tx)}" y="${f1(ty)}">${v}</text>`
      }
    }
    if (hasAl) s += radial(225 - (270 * al) / max, r + 9, r - 9, 'tick al')
  } else if (g === 'dot') {
    // the app icon: one arc, and a red dot riding it at the current speed
    x = `<path class="gArc" d="${d}"/>`
    if (hasAl) x += radial(225 - (270 * al) / max, r + 12, r + 22, 'gAl')
    lay = `<circle class="gDot" cx="${f1(x0)}" cy="${f1(y0)}" r="13"/>`
    pivot = [150, 150]
  } else if (g === 'line') {
    x = `<path class="gLineBg" d="M30 246H270"/><path id="gLine" class="gLine" pathLength="1000" stroke-dasharray="0 1000" d="M30 246H270"/>`
    if (hasAl) {
      const ax = f1(30 + (240 * al) / max)
      x += `<line class="gAl" x1="${ax}" y1="234" x2="${ax}" y2="258"/>`
    }
  } else if (g === 'ticks') {
    x = '<g id="gTicks">'
    for (let i = 0; i <= 60; i++) x += radial(225 - 4.5 * i, r - 16, r + 4, 'gT')
    x += '</g>'
    if (hasAl) {
      const [ax, ay] = arcPt(225 - (270 * al) / max, r + 14)
      x += `<circle class="gAlDot" cx="${f1(ax)}" cy="${f1(ay)}" r="4"/>`
    }
  } else if (g === 'bloom') {
    // a disc that grows with speed inside a ring marking the dial maximum
    x = `<circle class="gRing" cx="150" cy="134" r="124"/>`
    if (hasAl)
      x += `<circle class="gRing al" cx="150" cy="134" r="${f1(124 * (BLOOM0 + ((1 - BLOOM0) * al) / max))}"/>`
    lay = `<circle class="gBloom" cx="150" cy="134" r="124"/>`
    pivot = [150, 134]
    under = true
  } else if (g === 'tape') {
    // a ruler that slides under a fixed pointer, like the heading tape
    tapePx = 40 / mj
    for (let v = 0; v <= max; v += mn) {
      const tx = f1(150 + v * tapePx),
        isM = v % mj === 0
      lay += `<line class="tick${isM ? ' mj' : ''}" x1="${tx}" y1="212" x2="${tx}" y2="${isM ? 231 : 223}"/>`
      if (isM) lay += `<text class="tl" x="${tx}" y="250">${v}</text>`
    }
    if (hasAl) {
      const tx = f1(150 + al * tapePx)
      lay += `<line class="gAl" x1="${tx}" y1="210" x2="${tx}" y2="235"/>`
    }
    x = '<path class="gPtr" d="M150 207l-8-12h16z"/>'
  } else if (g === 'matrix') {
    // the speed in dot-matrix digits on a grid of unlit dots
    x = '<g id="gMx">'
    for (let i = 0; i < 119; i++)
      x += `<circle class="mx" cx="${38 + (i % 17) * 14}" cy="${58 + Math.floor(i / 17) * 14}" r="5"/>`
    x += '</g>'
  } else if (g === 'grid') {
    // a hundred dots that fill row by row; the alert speed is ringed
    const ai = hasAl ? Math.min(99, Math.round((100 * al) / max)) : -1
    x = '<g id="gGd">'
    for (let i = 0; i < 100; i++)
      x += `<circle class="gd${i === ai ? ' al' : ''}" cx="${f1(26.5 + (i % 20) * 13)}" cy="${196 + Math.floor(i / 20) * 13}" r="4.2"/>`
    x += '</g>'
  } else if (g === 'morse') {
    x = '<g id="gMs"></g>'
  } else if (g === 'loader') {
    // an old loading bar: blocks that fill left to right, fainter at the start
    x = '<rect class="ldBox" x="24" y="190" width="252" height="56" rx="10"/><g id="gLd">'
    for (let i = 0; i < 24; i++)
      x += `<rect class="ld" x="${31 + i * 10}" y="197" width="7" height="42" rx="2" style="--o:${(0.35 + (0.65 * i) / 23).toFixed(2)}"/>`
    x += '</g>'
    if (hasAl) {
      const ax = f1(31 + (240 * al) / max)
      x += `<line class="gAl" x1="${ax}" y1="184" x2="${ax}" y2="252"/>`
    }
  } else if (g === 'words') {
    x = '<g id="gWd"></g>'
  } else if (g === 'sweep') {
    // a half dial in two tones: the swept part light, the rest dark, a red hand between
    x = '<path class="swBg" d="M40 135A110 110 0 0 1 260 135Z"/><path id="gSw" class="swFg"/>'
    if (hasAl) {
      const a = rad(180 - (180 * al) / max)
      x += `<line class="gAl" x1="${f1(150 + 110 * Math.cos(a))}" y1="${f1(135 - 110 * Math.sin(a))}" x2="${f1(150 + 124 * Math.cos(a))}" y2="${f1(135 - 124 * Math.sin(a))}"/>`
    }
    x += '<line id="gSwN" class="swN" x1="150" y1="135" x2="40" y2="135"/><circle class="swHub" cx="150" cy="135" r="9"/>'
  } else if (g === 'dial') {
    // a black clock face with fine white marks and one coloured hand
    const P = (a, rr) => [150 + rr * Math.cos(rad(a)), 128 - rr * Math.sin(rad(a))]
    x = '<circle class="dlFace" cx="150" cy="128" r="120"/>'
    for (let v = 0; v <= max; v += mn) {
      const a = 225 - (270 * v) / max,
        isM = v % mj === 0,
        [ax, ay] = P(a, 111),
        [bx, by] = P(a, isM ? 97 : 104)
      x += `<line class="dlT${isM ? ' mj' : ''}" x1="${f1(ax)}" y1="${f1(ay)}" x2="${f1(bx)}" y2="${f1(by)}"/>`
      if (isM) {
        const [tx, ty] = P(a, 81)
        x += `<text class="dlN" x="${f1(tx)}" y="${f1(ty)}">${v}</text>`
      }
    }
    if (hasAl) {
      const [ax, ay] = P(225 - (270 * al) / max, 111)
      x += `<circle class="dlAl" cx="${f1(ax)}" cy="${f1(ay)}" r="4"/>`
    }
    const [hx, hy] = P(225, 96),
      [qx, qy] = P(45, 20)
    lay = `<g class="dlHand"><line x1="${f1(qx)}" y1="${f1(qy)}" x2="${f1(hx)}" y2="${f1(hy)}"/><circle cx="150" cy="128" r="8"/></g>`
    pivot = [150, 128]
  } else if (g === 'digital') {
    // a digital dash: slanted seven-segment figures over a rising bar of blocks
    const w = 54,
      h = 100,
      t = 12,
      y = 40
    x = '<g id="gDg"><g transform="skewX(-7) translate(11 0)">'
    for (let d = 0; d < 3; d++) {
      const x0 = 51 + d * 72,
        R = (a, b, c, e) => `<rect class="sg" x="${f1(a)}" y="${f1(b)}" width="${f1(c)}" height="${f1(e)}" rx="3"/>`
      x +=
        R(x0 + t * 0.7, y, w - t * 1.4, t) + // a
        R(x0 + w - t, y + t * 0.7, t, h / 2 - t) + // b
        R(x0 + w - t, y + h / 2 + t * 0.3, t, h / 2 - t) + // c
        R(x0 + t * 0.7, y + h - t, w - t * 1.4, t) + // d
        R(x0, y + h / 2 + t * 0.3, t, h / 2 - t) + // e
        R(x0, y + t * 0.7, t, h / 2 - t) + // f
        R(x0 + t * 0.7, y + h / 2 - t / 2, w - t * 1.4, t) // g
    }
    x += '</g><g>'
    const ai = hasAl ? Math.round((20 * al) / max) : 99
    for (let i = 0; i < 20; i++) {
      const bh = 14 + i * 1.7
      x += `<rect class="sb${i >= ai ? ' hot' : ''}" x="${31 + i * 12}" y="${f1(238 - bh)}" width="8" height="${f1(bh)}" rx="1.5"/>`
    }
    x += '</g></g>'
  }
  $('#ticks').innerHTML = s
  $('#gfx').innerHTML = x
  // The part that moves (dot, hand or disc) is drawn on its own layer over the dial and the
  // whole layer is turned or scaled. The browser can do that without laying the dial out
  // again on every frame, which moving a piece inside the dial's own drawing forces.
  const layer = $('#gLayer')
  layer.innerHTML = lay
  layer.style.transform = ''
  $('#gWrap').className = 'gWrap' + (under ? ' under' : '') + (g === 'tape' ? ' fade' : '')
  setPivot()
  gLit = -1
  gLast = ''
  gStyle = g
  gNode = $(
    {
      classic: '#arcFg',
      dot: '#gLayer',
      line: '#gLine',
      bloom: '#gLayer',
      tape: '#gLayer',
      ticks: '#gTicks',
      matrix: '#gMx',
      grid: '#gGd',
      morse: '#gMs',
      loader: '#gLd',
      words: '#gWd',
      sweep: '#gSw',
      dial: '#gLayer',
      digital: '#gDg',
    }[g] || '#gauge',
  )
  drawGauge(live.spd * U().spd)
}
function drawGauge(v) {
  const max = gMax(),
    f = Math.max(0, Math.min(1, v / max)),
    g = gStyle
  if (g === 'numeral') return
  if (g === 'grid' || g === 'loader') {
    const n = Math.round(f * (g === 'grid' ? 100 : 24))
    if (n === gLit) return
    gLit = n
    ;[...gNode.children].forEach((t, i) => {
      t.classList.toggle('on', i < n)
      t.classList.toggle('cur', i === n - 1)
    })
    return
  }
  if (g === 'matrix' || g === 'morse' || g === 'words') {
    const n = Math.min(999, Math.round(v))
    if (n === gLit) return
    gLit = n
    const ds = String(n)
    if (g === 'matrix') {
      // digits are 5 dots wide with a 1-dot gap, centred on the 17-dot grid
      const off = Math.floor((17 - (ds.length * 6 - 1)) / 2),
        kids = gNode.children
      for (let i = 0; i < 119; i++) {
        const c = (i % 17) - off,
          d = Math.floor(c / 6)
        kids[i].classList.toggle(
          'on',
          c >= 0 && d < ds.length && c % 6 < 5 && DOTS[ds[d]][Math.floor(i / 17)][c % 6] === '1',
        )
      }
    } else if (g === 'morse') {
      // one row per digit: a dot is 12 wide, a dash 34, with 8 between
      let s = ''
      ;[...ds].forEach((d, r) => {
        const code = MORSE[d]
        let x = 150 - ([...code].reduce((a, c) => a + (c === '-' ? 34 : 12), 0) + 32) / 2
        for (const c of code) {
          const w = c === '-' ? 34 : 12
          s += `<rect class="ms" x="${x.toFixed(1)}" y="${122 + r * 30}" width="${w}" height="12" rx="6"/>`
          x += w + 8
        }
      })
      gNode.innerHTML = s
    } else {
      const ls = words(n),
        size = Math.min(58, 280 / (Math.max(...ls.map(l => l.length)) * 0.56)),
        top = 112 - ((ls.length - 1) * size) / 2
      gNode.innerHTML = ls
        .map(
          (l, i) =>
            `<text class="wd${i ? '' : ' b'}" x="150" y="${(top + i * size * 1.02).toFixed(1)}" style="font-size:${size.toFixed(1)}px">${l}</text>`,
        )
        .join('')
    }
    return
  }
  if (g === 'sweep') {
    const a = rad(180 - 180 * f),
      ex = (150 + 110 * Math.cos(a)).toFixed(1),
      ey = (135 - 110 * Math.sin(a)).toFixed(1),
      val = ex + ' ' + ey
    if (val === gLast) return
    gLast = val
    gNode.setAttribute('d', `M150 135L40 135A110 110 0 0 1 ${val}Z`)
    const nd = $('#gSwN')
    nd.setAttribute('x2', ex)
    nd.setAttribute('y2', ey)
    return
  }
  if (g === 'digital') {
    const n = Math.min(999, Math.round(v)),
      bars = Math.round(f * 20),
      key = n * 100 + bars
    if (key === gLit) return
    gLit = key
    const ds = String(n).padStart(3, ' '),
      segs = gNode.children[0].children
    for (let i = 0; i < 21; i++) {
      const c = ds[Math.floor(i / 7)]
      segs[i].classList.toggle('on', c !== ' ' && SEG7[c].includes('abcdefg'[i % 7]))
    }
    ;[...gNode.children[1].children].forEach((b, i) => b.classList.toggle('on', i < bars))
    return
  }
  if (g === 'ticks') {
    const n = Math.round(f * 60)
    if (n === gLit) return
    gLit = n
    ;[...gNode.children].forEach((t, i) => {
      t.classList.toggle('on', i < n)
      t.classList.toggle('cur', i === n)
    })
    return
  }
  const val =
    g === 'dot' || g === 'dial'
      ? `rotate(${(270 * f).toFixed(1)}deg)`
      : g === 'bloom'
        ? `scale(${(BLOOM0 + (1 - BLOOM0) * f).toFixed(3)})`
        : g === 'tape'
          ? `translateX(${(-f * max * tapePx * gSc).toFixed(1)}px)`
          : `${(f * 1000).toFixed(1)} 1000`
  if (val === gLast) return
  gLast = val
  if (g === 'classic' || g === 'line') gNode.setAttribute('stroke-dasharray', val)
  else gNode.style.transform = val
}

/* ---------- drawing ---------- */
let tapeKey = null,
  profKey = null,
  mapKey = null
function drawTape(h) {
  const el = $('#tape'),
    Wd = el.clientWidth || 300,
    c = Wd / 2,
    px = Wd / 110
  let s = ''
  const key = h == null ? '' : Math.round(h * 2) + ':' + Wd
  if (key === tapeKey) return
  tapeKey = key
  if (h == null) {
    el.innerHTML = ''
    return
  }
  for (let d = Math.ceil((h - 60) / 5) * 5; d <= h + 60; d += 5) {
    const x = (c + (d - h) * px).toFixed(1),
      dd = ((d % 360) + 360) % 360,
      m = dd % 30 === 0
    s += `<line class="tk${m ? ' mj' : ''}" x1="${x}" x2="${x}" y1="${m ? 16 : 24}" y2="34"/>`
    if (m) s += `<text x="${x}" y="12">${{ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[dd] ?? dd}</text>`
  }
  s += `<path class="ptr" d="M${c - 7} 34L${c} 25L${c + 7} 34Z"/>`
  el.setAttribute('viewBox', `0 0 ${Wd} 34`)
  el.innerHTML = s
}
function drawProf() {
  const el = $('#prof'),
    Wd = el.clientWidth,
    H = el.clientHeight,
    a = T.alts,
    u = U()
  if (!Wd || !H) return
  const last = a[a.length - 1],
    fam = tileFam('prof'),
    key = [Wd, H, a.length, last ? last.d.toFixed(0) + last.a.toFixed(1) : '', S.units, fam].join()
  if (key === profKey) return
  profKey = key
  el.setAttribute('viewBox', `0 0 ${Wd} ${H}`)
  if (a.length < 2) {
    el.innerHTML = `<text class="empty" x="${Wd / 2}" y="${H / 2}">Draws as you drive</text>`
    return
  }
  let lo = Infinity,
    hi = -Infinity
  for (const p of a) {
    lo = Math.min(lo, p.a)
    hi = Math.max(hi, p.a)
  }
  if (hi - lo < 15) {
    const m = (hi + lo) / 2
    lo = m - 7.5
    hi = m + 7.5
  }
  const d0 = a[0].d,
    span = Math.max(1, a[a.length - 1].d - d0),
    X = d => 36 + ((d - d0) / span) * (Wd - 44),
    Y = v => H - 3 - ((v - lo) / (hi - lo)) * (H - 10)
  const L = a[a.length - 1]
  let p = '',
    cls = 'area'
  if (fam === 'matrix' || fam === 'digital') {
    // columns of dots, or bars: the height at each step along the trip
    const step = fam === 'matrix' ? 7 : 6,
      n = Math.max(2, Math.floor((Wd - 44) / step))
    let j = 0
    for (let i = 0; i < n; i++) {
      const d = d0 + (span * i) / (n - 1)
      while (j < a.length - 2 && a[j + 1].d < d) j++
      const q = a[j],
        q2 = a[j + 1],
        v = q.a + ((q2.a - q.a) * Math.max(0, Math.min(1, (d - q.d) / Math.max(1, q2.d - q.d)))),
        x = (38 + i * step).toFixed(1),
        y = Y(v)
      if (fam === 'matrix') for (let yy = H - 4; yy >= y; yy -= step) p += `M${x} ${yy.toFixed(1)}h0`
      else p += `M${x} ${H - 1}V${y.toFixed(1)}`
    }
    cls = fam === 'matrix' ? 'pdots' : 'pbars'
  } else {
    p = `M${X(d0)} ${H}`
    for (const q of a) p += `L${X(q.d).toFixed(1)} ${Y(q.a).toFixed(1)}`
    p += `L${X(L.d).toFixed(1)} ${H}Z`
  }
  el.innerHTML = `<path class="${cls}" d="${p}"/><text class="ax" x="0" y="11">${Math.round(hi * u.alt)}</text><text class="ax" x="0" y="${H - 2}">${Math.round(lo * u.alt)}</text><circle class="now" cx="${X(L.d).toFixed(1)}" cy="${Y(L.a).toFixed(1)}" r="4"/>`
}
// theme colours for the canvas, read once per theme rather than on every frame
const cssC = {}
const css = n => {
  const k = S.theme + n
  return cssC[k] || (cssC[k] = getComputedStyle(document.body).getPropertyValue(n).trim())
}
function niceStep(m) {
  const u = U(),
    v = m * u.small,
    steps =
      S.units === 'imp'
        ? [50, 100, 250, 500, 1000, 2640, 5280, 10560, 26400, 52800]
        : [20, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000]
  return steps.find(s => s >= v) / u.small || m
}
function drawMap() {
  const cv = $('#map'),
    r = cv.getBoundingClientRect(),
    dpr = devicePixelRatio || 1,
    Wd = Math.round(r.width * dpr),
    H = Math.round(r.height * dpr)
  if (!Wd || !H) return
  const hNow = curHdg().h,
    key = [
      Wd,
      H,
      live.lat == null ? '' : live.lat.toFixed(6) + live.lon.toFixed(6),
      hNow == null ? '' : Math.round(hNow),
      T.track.length,
      W.length,
      wpi,
      S.northUp,
      S.theme,
      S.units,
      route.key(),
    ].join()
  if (key === mapKey) return
  mapKey = key
  if (cv.width !== Wd || cv.height !== H) {
    cv.width = Wd
    cv.height = H
  }
  const x = cv.getContext('2d'),
    ink = css('--ink'),
    dim = css('--dim'),
    acc = css('--acc'),
    line = css('--line'),
    bad = css('--bad')
  x.clearRect(0, 0, Wd, H)
  if (live.lat == null) {
    x.fillStyle = dim
    x.font = `${14 * dpr}px -apple-system,sans-serif`
    x.textAlign = 'center'
    x.fillText('Waiting for GPS', Wd / 2, H / 2)
    return
  }
  const lat0 = live.lat,
    lon0 = live.lon,
    kx = (Math.cos(rad(lat0)) * R * Math.PI) / 180,
    ky = (R * Math.PI) / 180
  const h = S.northUp ? 0 : rad(curHdg().h || 0),
    co = Math.cos(h),
    si = Math.sin(h)
  const tr = T.track
  let ext = 120
  for (let i = Math.max(0, tr.length - 1500); i < tr.length; i++) {
    const e = (tr[i].lo - lon0) * kx,
      n = (tr[i].la - lat0) * ky,
      d = Math.hypot(e, n)
    if (d < 4000) ext = Math.max(ext, d)
  }
  const cx = Wd / 2,
    // Keep the rings below the distance box in the top-left corner
    top = Math.min(H * 0.3, 64 * dpr),
    cy = (H + top) / 2,
    R0 = Math.min(Wd / 2, (H - top) / 2),
    sc = (R0 - 14 * dpr) / ext
  const P = (la, lo) => {
    const e = (lo - lon0) * kx,
      n = (la - lat0) * ky
    return [cx + (e * co - n * si) * sc, cy - (e * si + n * co) * sc]
  }
  const ring = niceStep(ext * 0.5)
  x.strokeStyle = line
  x.lineWidth = 1.5 * dpr
  x.setLineDash([4 * dpr, 6 * dpr])
  for (const k of [1, 2]) {
    x.beginPath()
    x.arc(cx, cy, ring * k * sc, 0, 7)
    x.stroke()
  }
  x.setLineDash([])
  x.fillStyle = dim
  x.font = `${12 * dpr}px -apple-system,sans-serif`
  x.textAlign = 'left'
  x.fillText(fmtDist(ring), cx + ring * sc + 4 * dpr, cy - 4 * dpr)
  // the route to the destination, under the line already driven
  const rl = route.line()
  if (rl) {
    x.strokeStyle = dim
    x.lineWidth = 5 * dpr
    x.lineJoin = x.lineCap = 'round'
    x.beginPath()
    rl.forEach((q, i) => {
      const [a, b] = P(q[0], q[1])
      i ? x.lineTo(a, b) : x.moveTo(a, b)
    })
    x.stroke()
  }
  if (tr.length > 1) {
    x.strokeStyle = acc
    x.lineWidth = 4 * dpr
    x.lineJoin = x.lineCap = 'round'
    x.beginPath()
    tr.forEach((p, i) => {
      const [a, b] = P(p.la, p.lo)
      i ? x.lineTo(a, b) : x.moveTo(a, b)
    })
    x.stroke()
    const [sx, sy] = P(tr[0].la, tr[0].lo)
    x.fillStyle = ink
    x.beginPath()
    x.arc(sx, sy, 5 * dpr, 0, 7)
    x.fill()
    // Label the start only once you've moved away from it; next to the
    // position arrow it collides with the arrow (seen in Split View, 2026-12-08).
    if (Math.hypot(sx - cx, sy - cy) > 48 * dpr) {
      x.fillStyle = dim
      x.fillText('start', sx + 8 * dpr, sy + 4 * dpr)
    }
  }
  W.forEach((w, i) => {
    const [a, b] = P(w.lat, w.lon)
    if (a < 0 || a > Wd || b < 0 || b > H) return
    x.fillStyle = i === wpi ? bad : ink
    x.beginPath()
    x.moveTo(a, b - 8 * dpr)
    x.lineTo(a + 6 * dpr, b)
    x.lineTo(a, b + 8 * dpr)
    x.lineTo(a - 6 * dpr, b)
    x.fill()
  })
  const w = W[wpi]
  if (w) {
    const [a, b] = P(w.lat, w.lon)
    if (a < 0 || a > Wd || b < 0 || b > H) {
      const ang = Math.atan2(b - cy, a - cx),
        rr = R0 - 10 * dpr,
        ex = cx + Math.cos(ang) * rr,
        ey = cy + Math.sin(ang) * rr
      x.save()
      x.translate(ex, ey)
      x.rotate(ang)
      x.fillStyle = bad
      x.beginPath()
      x.moveTo(12 * dpr, 0)
      x.lineTo(-8 * dpr, -9 * dpr)
      x.lineTo(-4 * dpr, 0)
      x.lineTo(-8 * dpr, 9 * dpr)
      x.fill()
      x.restore()
    }
  }
  x.save()
  x.translate(cx, cy)
  x.rotate(S.northUp ? rad(curHdg().h || 0) : 0)
  x.fillStyle = ink
  x.strokeStyle = css('--panel')
  x.lineWidth = 3 * dpr
  x.beginPath()
  x.moveTo(0, -13 * dpr)
  x.lineTo(9 * dpr, 10 * dpr)
  x.lineTo(0, 5 * dpr)
  x.lineTo(-9 * dpr, 10 * dpr)
  x.closePath()
  x.stroke()
  x.fill()
  x.restore()
  x.fillStyle = dim
  x.font = `600 ${13 * dpr}px -apple-system,sans-serif`
  x.textAlign = 'center'
  const nr = R0 - 4 * dpr
  x.fillText('N', cx - si * nr, cy - co * nr + 5 * dpr)
}

/* ---------- render ---------- */
function curHdg() {
  if (live.spd > 1.5 && live.gpsHdg != null) return { h: live.gpsHdg, src: 'GPS' }
  if (live.cmp != null) return { h: live.cmp, src: 'compass' }
  if (live.gpsHdg != null) return { h: live.gpsHdg, src: 'last GPS' }
  return { h: null, src: '' }
}
let beepCtx = null
function beep() {
  try {
    beepCtx = beepCtx || new AudioContext()
    const o = beepCtx.createOscillator(),
      g = beepCtx.createGain()
    o.frequency.value = 880
    g.gain.value = 0.15
    o.connect(g).connect(beepCtx.destination)
    o.start()
    o.stop(beepCtx.currentTime + 0.25)
  } catch (e) {}
}
const hm = s => {
  s = Math.round(s)
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${String(m).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}
function render() {
  const u = U(),
    v = live.spd * u.spd,
    max = gMax()
  put('#spd', Math.round(v))
  put('#spdU', u.spdL)
  put('#spd2', Math.round(live.spd * u.spd2) + ' ' + u.spd2L)
  drawGauge(v)
  put('#maxT', 'max ' + Math.round(T.max * u.spd))
  const over = S.alertMs > 0 && live.spd > S.alertMs
  if (over !== prevOver) document.body.classList.toggle('over', over)
  if (over && !prevOver && S.beep) beep()
  prevOver = over

  const altT = altF == null ? '—' : Math.round(altF * u.alt).toLocaleString()
  putV('#alt', altT, 'alt')
  putV('#altBig', altT, 'alt')
  put('#altAcc', live.altAcc ? '±' + Math.round(live.altAcc * u.alt) + ' ' + u.altL : '')
  const hd = curHdg()
  // degrees lead when asked for in Settings, and always in the digital look, since seven
  // segments cannot spell a compass point
  const hDig = S.hdgLead === 'deg' || tileFam('hdg') === 'digital',
    hDeg = hd.h == null ? '' : String(Math.round(hd.h) % 360).padStart(3, '0') + '°',
    hCard = hd.h == null ? '' : card(hd.h)
  putV('#hdgC', hd.h == null ? '—' : hDig ? hDeg : hCard, 'hdg')
  put('#hdgD', hDig ? hCard : hd.h == null ? '' : Math.round(hd.h) + '°')
  put('#hdgSrc', hd.src)
  drawTape(hd.h)
  put('#ascT', `↑ ${Math.round(T.asc * u.alt)}  ↓ ${Math.round(T.desc * u.alt)} ${u.altL}`)
  const td = T.dist * u.dist
  putV('#trip', td < 100 ? td.toFixed(1) : Math.round(td), 'trip')
  putV('#moving', hm(T.moving), 'trip')
  putV('#avg', T.moving > 30 ? Math.round((T.dist / T.moving) * u.spd) : 0, 'trip')
  const gr = grade()
  const grT = gr == null ? '—' : (gr > 0 ? '+' : '') + gr.toFixed(0)
  putV('#gradeT1 .grade', grT, 'grade')
  putV('#gradeT2 .grade', grT, 'grade')
  putV('#asc', Math.round(T.asc * u.alt), 'grade')
  putV('#desc', Math.round(T.desc * u.alt), 'grade')

  const at = attitude()
  if (at) {
    const p = at.p,
      r = at.r,
      cl = (x, w) => (Math.abs(x) >= w * 1.5 ? 'bad' : Math.abs(x) >= w ? 'warn' : '')
    putV('#pitch', Math.abs(p).toFixed(0) + '°', 'tilt')
    put('#pitchD', Math.abs(p) < 1 ? 'level' : p > 0 ? 'nose up' : 'nose down')
    putV('#roll', Math.abs(r).toFixed(0) + '°', 'tilt')
    put('#rollD', Math.abs(r) < 1 ? 'level' : r > 0 ? 'right side down' : 'left side down')
    putA('#jSide', 'transform', `rotate(${(-Math.max(-45, Math.min(45, p))).toFixed(1)} 100 104)`)
    putA('#jRear', 'transform', `rotate(${Math.max(-45, Math.min(45, r)).toFixed(1)} 100 104)`)
    putA('#pitchT', 'class', 'tile inc ' + cl(p, S.pitchWarn))
    putA('#rollT', 'class', 'tile inc ' + cl(r, S.rollWarn))
  } else {
    put('#pitchD', started ? 'no motion sensor' : '')
    put('#rollD', '')
  }
  put('#calNote', S.cal || DEMO ? '' : 'not levelled yet')

  const w = W[wpi]
  if (w && live.lat != null) {
    const d = hav(live.lat, live.lon, w.lat, w.lon),
      b = brg(live.lat, live.lon, w.lat, w.lon)
    put('#navDist', fmtDist(d))
    put('#navSub', `${w.n}, bearing ${Math.round(b)}° ${card(b)} (straight line)`)
  } else if (w) {
    put('#navDist', w.n)
    put('#navSub', 'Waiting for GPS')
  } else {
    put('#navDist', 'No destination')
    put('#navSub', 'Add one under Destinations, or pin where you are')
  }
  const wKey = w ? w.lat + ',' + w.lon : ''
  if (wKey !== was.wKey) {
    was.wKey = wKey
    const ap = $('#apple'),
      go = $('#google')
    if (w) {
      ap.href = `https://maps.apple.com/?daddr=${w.lat},${w.lon}&dirflg=d`
      go.href = `https://www.google.com/maps/dir/?api=1&destination=${w.lat},${w.lon}&travelmode=driving`
      ap.removeAttribute('disabled')
      go.removeAttribute('disabled')
    } else {
      ap.removeAttribute('href')
      go.removeAttribute('href')
      ap.setAttribute('disabled', '')
      go.setAttribute('disabled', '')
    }
  }
  route.render()
  limit.render()
  // only the page on screen is drawn, and nothing behind Settings or the guide
  if (!S.solo && $('#sheet').hidden && $('#guide').hidden) {
    const pg = S.order[curPage]
    if (pg === 'drive') {
      drawProf()
      wx.render()
    }
    else if (pg === 'fuel' && fuel) fuel.render()
    else if (pg === 'nav') drawMap()
  }

  const age = (Date.now() - live.lastFix) / 1000
  if (!live.lastFix) {
    putA('#gps', 'class', started && !DEMO && !gpsMsg ? 'finding' : '')
    if (started && !DEMO && !gpsMsg)
      put(
        '#gpsT',
        Date.now() - geoAt < 20000
          ? 'Finding GPS'
          : 'GPS may take minutes',
      )
  } else if (age > 10) {
    putA('#gps', 'class', '')
    put('#gpsT', 'GPS lost ' + Math.round(age) + 's')
  } else {
    putA('#gps', 'class', live.acc <= 10 ? 'ok' : live.acc <= 30 ? 'mid' : '')
    put('#gpsT', 'GPS ±' + Math.round(live.acc * u.small) + ' ' + u.smallL)
  }
  const n = new Date()
  put('#clock', n.getHours() + ':' + String(n.getMinutes()).padStart(2, '0'))
}
let lastR = 0
;(function loop(ts) {
  if (ts - lastR > 120) {
    lastR = ts
    try {
      render()
    } catch (e) {
      console.error(e)
    }
  }
  requestAnimationFrame(loop)
})(0)
// The track can run to a few hundred KB of JSON, so it is written only when the trip moved on.
let savedAt = ''
function saveTrip() {
  const k = T.dist.toFixed(0) + ':' + T.moving.toFixed(0) + ':' + T.track.length
  if (k === savedAt) return
  savedAt = k
  LS.set('trip', T)
}
setInterval(saveTrip, 15000)
setInterval(() => started && wx && wx.tick(), 5000)
setInterval(() => started && route && route.tick(), 3000)
setInterval(() => started && limit && limit.tick(), 5000)

/* ---------- pages ---------- */
const PAGES = { drive: 'Drive', trail: 'Trail', nav: 'Nav', cam: 'Cam', fuel: 'Fuel' }
let curPage = 0,
  dots = []
const track = $('#track')
const goPage = i => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' })
const goTo = name => goPage(S.order.indexOf(name))
// Lay the pages and their tabs out in the saved order, staying on the page in view.
function applyOrder() {
  const names = Object.keys(PAGES),
    seen = (Array.isArray(S.order) ? S.order : []).filter(
      (n, i, a) => names.includes(n) && a.indexOf(n) === i,
    ),
    showing = dots.length ? dots[curPage].dataset.p : null
  S.order = seen.concat(names.filter(n => !seen.includes(n)))
  const box = $('#dots')
  box.textContent = ''
  S.order.forEach((n, i) => {
    track.append($('.page.' + n))
    const b = document.createElement('button')
    b.textContent = PAGES[n]
    b.dataset.p = n
    b.onclick = () => goPage(i)
    box.append(b)
  })
  dots = [...box.children]
  curPage = Math.max(0, S.order.indexOf(showing))
  dots[curPage].classList.add('on')
  track.scrollLeft = curPage * track.clientWidth
  const ul = $('#orderList')
  ul.textContent = ''
  S.order.forEach((n, i) => {
    const li = document.createElement('li'),
      sp = document.createElement('span')
    sp.textContent = `${i + 1}. ${PAGES[n]}`
    li.append(sp)
    ;[
      ['▲ Move up', -1],
      ['▼ Move down', 1],
    ].forEach(([t, d]) => {
      const b = document.createElement('button')
      b.className = 'btn'
      b.textContent = t
      b.setAttribute('aria-label', `Move ${PAGES[n]} ${d < 0 ? 'earlier' : 'later'}`)
      b.disabled = i + d < 0 || i + d >= S.order.length
      b.onclick = () => {
        S.order.splice(i + d, 0, S.order.splice(i, 1)[0])
        saveS()
        applyOrder()
      }
      li.append(b)
    })
    ul.append(li)
  })
}
track.addEventListener(
  'scroll',
  () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth))
    if (i !== curPage && dots[i]) {
      curPage = i
      dots.forEach((b, j) => b.classList.toggle('on', j === i))
    }
  },
  { passive: true },
)
// Tap a gauge to make it fill the page; tap it again to bring the others back.
track.addEventListener('click', e => {
  if (e.target.closest('button, a, input, select, video')) return
  const t = e.target.closest('.tile'),
    pg = t && t.closest('.page')
  if (!t || pg.classList.contains('cam') || t.querySelector(':scope > .btn')) return
  const on = !t.classList.contains('big')
  $$('.tile.big').forEach(x => x.classList.remove('big'))
  $$('.page.zoom').forEach(x => x.classList.remove('zoom'))
  pg.classList.toggle('zoom', on)
  t.classList.toggle('big', on)
})
addEventListener('keydown', e => {
  if (!$('#sheet').hidden || !$('#guide').hidden) return
  if (e.key === 'ArrowRight') goPage(Math.min(dots.length - 1, curPage + 1))
  if (e.key === 'ArrowLeft') goPage(Math.max(0, curPage - 1))
})
addEventListener('resize', () => {
  track.scrollLeft = curPage * track.clientWidth
  setPivot()
})

/* ---------- settings UI ---------- */
function applyS() {
  document.documentElement.dataset.theme = S.theme
  paintCustom(S.custom, S.theme === 'custom')
  // the map reads its colours from the page, so a colour change must reach it
  for (const k in cssC) delete cssC[k]
  mapKey = null
  $('#cycleSel [data-v=custom]').hidden = !S.custom
  document.body.classList.toggle('mirror', S.mirror)
  document.body.classList.toggle('solo', S.solo)
  document.body.classList.toggle('wxOn', S.wx)
  $$('#cycleSel button').forEach(b => b.classList.toggle('on', cycleList().includes(b.dataset.v)))
  $$('.seg').forEach(sg =>
    $$(`.seg[data-k=${sg.dataset.k}] button`).forEach(b =>
      b.classList.toggle('on', S[sg.dataset.k] === b.dataset.v),
    ),
  )
  const u = U()
  $$('.uSpd').forEach(e => (e.textContent = u.spdL))
  $$('.uAlt').forEach(e => (e.textContent = u.altL))
  $('#altU').textContent = u.altL
  $('#tripU').textContent = u.distL
  $('#alert').value = Math.round(S.alertMs * u.spd)
  $('#gmax').value = gMax()
  ;['mirror', 'solo', 'wx', 'wxAlerts', 'turns', 'speak', 'limit', 'northUp', 'beep', 'invPitch', 'invRoll', 'camAudio', 'camWide'].forEach(
    k => ($('#' + k).checked = !!S[k]),
  )
  $('#pitchWarn').value = S.pitchWarn
  $('#rollWarn').value = S.rollWarn
  buildGauge()
  applyTiles()
  if (fuel) {
    fuel.touch()
    fuel.renderList()
  }
}
$$('#tileSel select').forEach(
  e =>
    (e.onchange = () => {
      S.tiles[e.dataset.t] = e.value
      saveS()
      applyS()
    }),
)
$('#gaugeSel').onchange = e => {
  S.gauge = e.target.value
  saveS()
  applyS()
}
$$('.seg button').forEach(
  b =>
    (b.onclick = () => {
      S[b.parentNode.dataset.k] = b.dataset.v
      saveS()
      applyS()
    }),
)
;['mirror', 'solo', 'wx', 'wxAlerts', 'turns', 'speak', 'limit', 'northUp', 'beep', 'invPitch', 'invRoll', 'camAudio', 'camWide'].forEach(
  k =>
    ($('#' + k).onchange = e => {
      S[k] = e.target.checked
      saveS()
      applyS()
    }),
)
$('#alert').onchange = e => {
  S.alertMs = Math.max(0, +e.target.value || 0) / U().spd
  saveS()
  applyS()
}
$('#gmax').onchange = e => {
  const v = Math.max(20, Math.min(300, +e.target.value || 0))
  if (S.units === 'imp') S.gmaxImp = v
  else S.gmaxMet = v
  saveS()
  applyS()
}
;['pitchWarn', 'rollWarn'].forEach(
  k =>
    ($('#' + k).onchange = e => {
      S[k] = Math.max(1, +e.target.value || 20)
      saveS()
    }),
)
$('#speedBox').onclick = () => {
  S.units = S.units === 'imp' ? 'met' : 'imp'
  saveS()
  applyS()
}
// Your colors joins the moon button only once it has been set up
const allThemes = () =>
  $$('.seg[data-k=theme] button')
    .map(b => b.dataset.v)
    .filter(v => v !== 'custom' || S.custom)
function cycleList() {
  const all = allThemes(),
    pick = all.filter(v => (S.cycle || all).includes(v))
  return pick.length ? pick : all
}
$$('#cycleSel button').forEach(
  b =>
    (b.onclick = () => {
      const now = cycleList(),
        v = b.dataset.v
      // the last one cannot be removed: the button needs somewhere to go
      if (now.includes(v) && now.length === 1) return
      S.cycle = now.includes(v) ? now.filter(x => x !== v) : allThemes().filter(x => now.includes(x) || x === v)
      saveS()
      applyS()
    }),
)
const colors = initColors({ S, saveS, applyS })
// choosing Your colors before any are set opens the screen for setting them
$('.seg[data-k=theme] [data-v=custom]').onclick = () => {
  if (!S.custom) return colors.open()
  S.theme = 'custom'
  saveS()
  applyS()
}
$('#themeBtn').onclick = () => {
  // the moon steps through the chosen themes, in the order Settings lists them; from a
  // theme outside that set it goes to the first one in it
  const t = cycleList()
  S.theme = t[(t.indexOf(S.theme) + 1) % t.length]
  saveS()
  applyS()
}
$('#setBtn').onclick = () => {
  $('#sheet').hidden = false
  renderWps()
  fuel.renderList()
  offlineNote()
}
$('#close').onclick = () => {
  $('#sheet').hidden = true
}
$('#guideBtn').onclick = () => {
  $('#guide').hidden = false
  $('#guide').scrollTop = 0
}
$('#guideX').onclick = () => {
  $('#guide').hidden = true
}
;['#howBtn', '#howBtn2', '#howBtn3'].forEach(
  b =>
    ($(b).onclick = () => {
      $('#howto').hidden = false
      $('#howto').scrollTop = 0
    }),
)
$('#howX').onclick = () => {
  $('#howto').hidden = true
}
/* ---------- vehicles ---------- */
function renderVeh() {
  ;['#vehSel', '#vehStart'].forEach(sel => {
    const e = $(sel)
    e.textContent = ''
    V.list.forEach(v => e.append(new Option(v.name, v.id, false, v.id === V.cur)))
  })
  $('#vehRm').disabled = V.list.length < 2
}
// Everything is read from the vehicle's own storage at launch, so a change of vehicle reloads.
function switchVeh(id) {
  saveTrip()
  V.cur = id
  GS.set('vehicles', V)
  location.reload()
}
;['#vehSel', '#vehStart'].forEach(sel => ($(sel).onchange = e => switchVeh(e.target.value)))
const vehName = () => $('#vehName').value.trim().slice(0, 30)
$('#vehAdd').onclick = () => {
  const name = vehName()
  if (!name) {
    $('#vehErr').textContent = 'Please type a name for the new vehicle first.'
    return
  }
  // the new vehicle starts with this one's look and units, but its own level setting,
  // trip and fuel log
  const id = Date.now().toString(36)
  store(vPfx(id)).set('settings', Object.assign({}, S, { cal: null }))
  V.list.push({ id, name })
  switchVeh(id)
}
$('#vehRen').onclick = () => {
  const name = vehName()
  if (!name) {
    $('#vehErr').textContent = 'Please type the new name first.'
    return
  }
  V.list.find(v => v.id === V.cur).name = name
  GS.set('vehicles', V)
  $('#vehName').value = ''
  $('#vehErr').textContent = ''
  renderVeh()
}
$('#vehRm').onclick = e => {
  const b = e.target
  if (!b.dataset.arm) {
    b.dataset.arm = 1
    b.textContent = 'Tap again to remove it and its fuel log'
    setTimeout(() => {
      b.dataset.arm = ''
      b.textContent = 'Remove this vehicle'
    }, 3500)
    return
  }
  const pfx = vPfx(V.cur)
  LS.set = () => {} // nothing more is saved for it, not even on the way out
  // the first vehicle shares its prefix with everything else, so only its own keys go
  Object.keys(localStorage)
    .filter(k => (V.cur ? k.startsWith(pfx) : ['settings', 'trip', 'fuel'].includes(k.slice(pfx.length))))
    .forEach(k => localStorage.removeItem(k))
  try {
    indexedDB.deleteDatabase(pfx + 'fuelpix')
  } catch (err) {}
  V.list = V.list.filter(v => v.id !== V.cur)
  V.cur = V.list[0].id
  GS.set('vehicles', V)
  location.reload()
}
renderVeh()

// The home-screen reminder shows on every launch until its box is ticked.
$('#a2hs').hidden = S.noA2hs
$('#a2hsOff').onchange = e => {
  S.noA2hs = e.target.checked
  saveS()
}
// Whether the phone already holds what it needs to run with no signal.
async function offlineNote() {
  const note = $('#offNote')
  if (!('caches' in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) {
    note.textContent = 'Not saved on this phone yet. Open Dashboard once more while you have signal.'
    return
  }
  const has = async list =>
    (await Promise.all(list.map(u => caches.match(new URL(u, location.href).href)))).every(Boolean)
  const app = await has([
      './',
      'app.js',
      'app.css',
      'dashcam.js',
      'fuel.js',
      'fuelpix.js',
      'weather.js',
      'route.js',
      'limit.js',
      'colors.js',
    ]),
    ocr = await has(['vendor/tesseract/worker.min.js', 'vendor/tesseract/eng.traineddata.gz'])
  note.textContent =
    (app
      ? 'Dashboard is saved on this phone and runs with no signal.'
      : 'Not fully saved on this phone yet. Open Dashboard once more while you have signal.') +
    (ocr
      ? ' The part that reads odometer photos is saved too.'
      : ' The part that reads odometer photos is not saved yet. It downloads a few seconds after you tap Start, when you have signal.')
}
$('#cal').onclick = calibrate
$('#cal2').onclick = calibrate

/* ---------- destinations ---------- */
function parseCoord(s) {
  const m = String(s).match(/(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)/)
  if (!m) return null
  const la = +m[1],
    lo = +m[2]
  return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? { lat: la, lon: lo } : null
}
function saveW() {
  if (!DEMO) {
    GS.set('wps', W)
    GS.set('wpi', wpi)
  }
}
function renderWps() {
  const ul = $('#wpList')
  ul.textContent = ''
  if (!W.length) {
    const li = document.createElement('li')
    li.textContent = 'No destinations yet.'
    ul.append(li)
  }
  W.forEach((w, i) => {
    const li = document.createElement('li')
    if (i === wpi) li.className = 'on'
    const d = document.createElement('div'),
      nm = document.createElement('span'),
      sm = document.createElement('small')
    nm.textContent = w.n
    sm.textContent =
      `${w.lat.toFixed(5)}, ${w.lon.toFixed(5)}` +
      (live.lat != null ? '  ·  ' + fmtDist(hav(live.lat, live.lon, w.lat, w.lon)) : '')
    d.append(nm, sm)
    const go = document.createElement('button')
    go.className = 'btn'
    go.textContent = i === wpi ? 'Clear' : 'Go'
    go.onclick = () => {
      wpi = i === wpi ? -1 : i
      saveW()
      renderWps()
    }
    const del = document.createElement('button')
    del.className = 'btn danger'
    del.textContent = 'Delete'
    del.onclick = () => {
      if (del.dataset.arm) {
        W.splice(i, 1)
        if (wpi === i) wpi = -1
        else if (wpi > i) wpi--
        saveW()
        renderWps()
      } else {
        del.dataset.arm = 1
        del.textContent = 'Sure?'
        setTimeout(() => {
          del.dataset.arm = ''
          del.textContent = 'Delete'
        }, 2500)
      }
    }
    li.append(d, go, del)
    ul.append(li)
  })
}
$('#wpAdd').onclick = () => {
  const c = parseCoord($('#wpCoord').value)
  if (!c) {
    $('#wpErr').textContent = 'Could not find a place in that. Paste coordinates such as 48.7519, -122.4787, or a link from a maps app.'
    return
  }
  $('#wpErr').textContent = ''
  W.push({ n: $('#wpName').value.trim() || 'Destination ' + (W.length + 1), ...c })
  wpi = W.length - 1
  saveW()
  $('#wpName').value = $('#wpCoord').value = ''
  renderWps()
}
$('#openDests').onclick = () => {
  $('#sheet').hidden = false
  renderWps()
  $('#dests').scrollIntoView()
}
$('#pin').onclick = () => {
  if (live.lat == null) {
    flash('#pin', 'No GPS yet')
    return
  }
  const n = new Date()
  W.push({
    n:
      'Pin ' +
      n.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
      ' ' +
      n.getHours() +
      ':' +
      String(n.getMinutes()).padStart(2, '0'),
    lat: +live.lat.toFixed(6),
    lon: +live.lon.toFixed(6),
  })
  saveW()
  flash('#pin', 'Pinned')
}

/* ---------- trip ---------- */
$('#reset').onclick = e => {
  const b = e.target
  if (b.dataset.arm) {
    T = newTrip()
    last = null
    altRef = altF
    gradeBuf = []
    LS.set('trip', T)
    b.dataset.arm = ''
    b.textContent = 'Trip cleared'
    setTimeout(() => (b.textContent = 'Reset trip'), 1800)
  } else {
    b.dataset.arm = 1
    b.textContent = 'Tap again to clear'
    setTimeout(() => {
      if (b.dataset.arm) {
        b.dataset.arm = ''
        b.textContent = 'Reset trip'
      }
    }, 3000)
  }
}
$('#gpx').onclick = () => {
  if (T.track.length < 2) {
    flash('#gpx', 'Nothing recorded yet')
    return
  }
  const pts = T.track
    .map(
      p =>
        `<trkpt lat="${p.la}" lon="${p.lo}">${p.al != null ? `<ele>${p.al}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time></trkpt>`,
    )
    .join('\n')
  const d = new Date(T.startT),
    stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Dashboard" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Drive ${stamp}</name><trkseg>\n${pts}\n</trkseg></trk></gpx>`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }))
  a.download = `drive-${stamp}.gpx`
  document.body.append(a)
  a.click()
  a.remove()
}

fuel = initFuel({
  LS,
  S,
  U,
  openSheet: () => ($('#sheet').hidden = false),
  dbName: PFX + 'fuelpix',
  show: (sel, v) => putV(sel, v, 'fuel'),
})
limit = initLimit({
  S,
  live,
  hav,
  curHdg,
  DEMO,
  fam: () => tileFam('limit'),
  show: (sel, v) => putV(sel, v, 'limit'),
})
route = initRoute({
  S,
  GS,
  live,
  hav,
  card,
  U,
  put,
  putA,
  DEMO,
  getDest: () => W[wpi],
  fam: () => tileFam('turn'),
  show: (sel, v) => putV(sel, v, 'turn'),
})
wx = initWeather({
  S,
  GS,
  live,
  hav,
  card,
  put,
  DEMO,
  fam: () => tileFam('wx'),
  show: (sel, v) => putV(sel, v, 'wx'),
})
applyOrder()
applyS()
const cam = initDashcam({ S, saveS, live, U, goPage: () => goTo('cam') })
if (DEMO) {
  $('#start h1').textContent = 'Dashboard demo'
  $('#start p').textContent =
    'A pretend drive, so you can look around without moving. Nothing here is real. Remove ?demo from the address to use it properly.'
}
// Not on plain localhost, so a dev run never serves a stale copy; ?sw turns it on there to test.
if (
  'serviceWorker' in navigator &&
  (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))
)
  navigator.serviceWorker.register('sw.js').catch(() => {})
// Ask the browser not to clear the saved app, trip and photos when storage runs short.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {})
