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

const $ = s => document.querySelector(s),
  $$ = s => [...document.querySelectorAll(s)]
const DEMO = new URLSearchParams(location.search).has('demo')
const PFX = DEMO ? 'dashdemo.' : 'dash.'
const LS = {
  get(k, d) {
    try {
      const v = localStorage.getItem(PFX + k)
      return v ? JSON.parse(v) : d
    } catch (e) {
      return d
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(PFX + k, JSON.stringify(v))
    } catch (e) {}
  },
}

/* ---------- settings & state ---------- */
const DEF = {
  units: 'imp',
  theme: 'dark',
  gauge: 'dot',
  solo: false,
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
let W = LS.get('wps', []),
  wpi = LS.get('wpi', -1)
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
function onErr(e) {
  $('#gpsT').textContent =
    e.code === 1
      ? 'Location blocked: Settings › Privacy › Location Services › Safari Websites'
      : 'GPS: ' + e.message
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
    } else $('#wake').textContent = 'Auto-Lock: Never'
  } catch (e) {
    $('#wake').textContent = 'Auto-Lock: Never'
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && started) wake()
  else LS.set('trip', T)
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
  else if ('geolocation' in navigator)
    navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000,
    })
  else onErr({ code: 0, message: 'not available' })
  wake()
  cam.resume()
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
}
const BLOOM0 = 0.22 // bloom disc size at a standstill, as a share of full
let gLit = -1,
  tapePx = 4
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
    x = ''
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
    x += `<circle id="gDot" class="gDot" cx="${f1(x0)}" cy="${f1(y0)}" r="13"/>`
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
    x += `<circle id="gBloom" class="gBloom" cx="150" cy="134" r="124"/>`
  } else if (g === 'tape') {
    // a ruler that slides under a fixed pointer, like the heading tape
    tapePx = 40 / mj
    x = '<g mask="url(#tapeMask)"><g id="gTape" class="gTape">'
    for (let v = 0; v <= max; v += mn) {
      const tx = f1(150 + v * tapePx),
        isM = v % mj === 0
      x += `<line class="tick${isM ? ' mj' : ''}" x1="${tx}" y1="212" x2="${tx}" y2="${isM ? 231 : 223}"/>`
      if (isM) x += `<text class="tl" x="${tx}" y="250">${v}</text>`
    }
    if (hasAl) {
      const tx = f1(150 + al * tapePx)
      x += `<line class="gAl" x1="${tx}" y1="210" x2="${tx}" y2="235"/>`
    }
    x += '</g></g><path class="gPtr" d="M150 207l-8-12h16z"/>'
  }
  $('#ticks').innerHTML = s
  $('#gfx').innerHTML = x
  gLit = -1
  drawGauge(live.spd * U().spd)
}
function drawGauge(v) {
  const max = gMax(),
    f = Math.max(0, Math.min(1, v / max)),
    g = $('#gauge').dataset.g,
    dash = `${(f * 1000).toFixed(1)} 1000`
  if (g === 'classic') $('#arcFg').setAttribute('stroke-dasharray', dash)
  else if (g === 'dot') $('#gDot').style.transform = `rotate(${(270 * f).toFixed(1)}deg)`
  else if (g === 'line') $('#gLine').setAttribute('stroke-dasharray', dash)
  else if (g === 'bloom')
    $('#gBloom').style.transform = `scale(${(BLOOM0 + (1 - BLOOM0) * f).toFixed(3)})`
  else if (g === 'tape')
    $('#gTape').style.transform = `translateX(${(-f * max * tapePx).toFixed(1)}px)`
  else if (g === 'ticks') {
    const n = Math.round(f * 60)
    if (n === gLit) return
    gLit = n
    ;[...$('#gTicks').children].forEach((t, i) => {
      t.classList.toggle('on', i < n)
      t.classList.toggle('cur', i === n)
    })
  }
}

/* ---------- drawing ---------- */
function drawTape(h) {
  const el = $('#tape'),
    Wd = el.clientWidth || 300,
    c = Wd / 2,
    px = Wd / 110
  let s = ''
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
  let p = `M${X(d0)} ${H}`
  for (const q of a) p += `L${X(q.d).toFixed(1)} ${Y(q.a).toFixed(1)}`
  p += `L${X(a[a.length - 1].d).toFixed(1)} ${H}Z`
  const L = a[a.length - 1]
  el.innerHTML = `<path class="area" d="${p}"/><text class="ax" x="0" y="11">${Math.round(hi * u.alt)}</text><text class="ax" x="0" y="${H - 2}">${Math.round(lo * u.alt)}</text><circle class="now" cx="${X(L.d).toFixed(1)}" cy="${Y(L.a).toFixed(1)}" r="4"/>`
}
const css = n => getComputedStyle(document.body).getPropertyValue(n).trim()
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
  $('#spd').textContent = Math.round(v)
  $('#spdU').textContent = u.spdL
  $('#spd2').textContent = Math.round(live.spd * u.spd2) + ' ' + u.spd2L
  drawGauge(v)
  $('#maxT').textContent = 'max ' + Math.round(T.max * u.spd)
  const over = S.alertMs > 0 && live.spd > S.alertMs
  document.body.classList.toggle('over', over)
  if (over && !prevOver && S.beep) beep()
  prevOver = over

  $('#alt').textContent = altF == null ? '—' : Math.round(altF * u.alt).toLocaleString()
  $('#altAcc').textContent = live.altAcc ? '±' + Math.round(live.altAcc * u.alt) + ' ' + u.altL : ''
  const hd = curHdg()
  $('#hdgC').textContent = hd.h == null ? '—' : card(hd.h)
  $('#hdgD').textContent = hd.h == null ? '' : Math.round(hd.h) + '°'
  $('#hdgSrc').textContent = hd.src
  drawTape(hd.h)
  $('#ascT').textContent =
    `↑ ${Math.round(T.asc * u.alt)}  ↓ ${Math.round(T.desc * u.alt)} ${u.altL}`
  const td = T.dist * u.dist
  $('#trip').textContent = td < 100 ? td.toFixed(1) : Math.round(td)
  $('#moving').textContent = hm(T.moving)
  $('#avg').textContent = T.moving > 30 ? Math.round((T.dist / T.moving) * u.spd) : 0
  const gr = grade()
  $$('.grade').forEach(
    e => (e.textContent = gr == null ? '—' : (gr > 0 ? '+' : '') + gr.toFixed(0)),
  )
  $('#asc').textContent = Math.round(T.asc * u.alt)
  $('#desc').textContent = Math.round(T.desc * u.alt)

  const at = attitude()
  if (at) {
    const p = at.p,
      r = at.r,
      cl = (x, w) => (Math.abs(x) >= w * 1.5 ? 'bad' : Math.abs(x) >= w ? 'warn' : '')
    $('#pitch').textContent = Math.abs(p).toFixed(0) + '°'
    $('#pitchD').textContent = Math.abs(p) < 1 ? 'level' : p > 0 ? 'nose up' : 'nose down'
    $('#roll').textContent = Math.abs(r).toFixed(0) + '°'
    $('#rollD').textContent =
      Math.abs(r) < 1 ? 'level' : r > 0 ? 'right side down' : 'left side down'
    $('#jSide').setAttribute(
      'transform',
      `rotate(${(-Math.max(-45, Math.min(45, p))).toFixed(1)} 100 104)`,
    )
    $('#jRear').setAttribute(
      'transform',
      `rotate(${Math.max(-45, Math.min(45, r)).toFixed(1)} 100 104)`,
    )
    $('#pitchT').className = 'tile inc ' + cl(p, S.pitchWarn)
    $('#rollT').className = 'tile inc ' + cl(r, S.rollWarn)
  } else {
    $('#pitchD').textContent = started ? 'no motion sensor' : ''
    $('#rollD').textContent = ''
  }
  $('#calNote').textContent = S.cal || DEMO ? '' : 'not levelled yet'

  const w = W[wpi]
  if (w && live.lat != null) {
    const d = hav(live.lat, live.lon, w.lat, w.lon),
      b = brg(live.lat, live.lon, w.lat, w.lon)
    $('#navDist').textContent = fmtDist(d)
    $('#navSub').textContent = `${w.n}, bearing ${Math.round(b)}° ${card(b)} (straight line)`
  } else if (w) {
    $('#navDist').textContent = w.n
    $('#navSub').textContent = 'Waiting for GPS'
  } else {
    $('#navDist').textContent = 'No destination'
    $('#navSub').textContent = 'Add one under Destinations, or pin where you are'
  }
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
  if (curPage === 0) drawProf()
  if (curPage === 4 && fuel) fuel.render()
  if (curPage === 2) drawMap()

  const age = (Date.now() - live.lastFix) / 1000,
    g = $('#gps')
  if (!live.lastFix) {
    g.className = ''
  } else if (age > 10) {
    g.className = ''
    $('#gpsT').textContent = 'GPS lost ' + Math.round(age) + 's'
  } else {
    g.className = live.acc <= 10 ? 'ok' : live.acc <= 30 ? 'mid' : ''
    $('#gpsT').textContent = 'GPS ±' + Math.round(live.acc * u.small) + ' ' + u.smallL
  }
  const n = new Date()
  $('#clock').textContent = n.getHours() + ':' + String(n.getMinutes()).padStart(2, '0')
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
setInterval(() => LS.set('trip', T), 10000)

/* ---------- pages ---------- */
let curPage = 0
const track = $('#track'),
  dots = $$('#dots button')
const goPage = i => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' })
dots.forEach((b, i) => (b.onclick = () => goPage(i)))
track.addEventListener(
  'scroll',
  () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth))
    if (i !== curPage) {
      curPage = i
      dots.forEach((b, j) => b.classList.toggle('on', j === i))
    }
  },
  { passive: true },
)
addEventListener('keydown', e => {
  if (!$('#sheet').hidden || !$('#guide').hidden) return
  if (e.key === 'ArrowRight') goPage(Math.min(dots.length - 1, curPage + 1))
  if (e.key === 'ArrowLeft') goPage(Math.max(0, curPage - 1))
})
addEventListener('resize', () => {
  track.scrollLeft = curPage * track.clientWidth
})

/* ---------- settings UI ---------- */
function applyS() {
  document.documentElement.dataset.theme = S.theme
  document.body.classList.toggle('mirror', S.mirror)
  document.body.classList.toggle('solo', S.solo)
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
  ;['mirror', 'solo', 'northUp', 'beep', 'invPitch', 'invRoll', 'camAudio'].forEach(
    k => ($('#' + k).checked = !!S[k]),
  )
  $('#pitchWarn').value = S.pitchWarn
  $('#rollWarn').value = S.rollWarn
  buildGauge()
  if (fuel) {
    fuel.touch()
    fuel.renderList()
  }
}
$$('.seg button').forEach(
  b =>
    (b.onclick = () => {
      S[b.parentNode.dataset.k] = b.dataset.v
      saveS()
      applyS()
    }),
)
;['mirror', 'solo', 'northUp', 'beep', 'invPitch', 'invRoll', 'camAudio'].forEach(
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
$('#themeBtn').onclick = () => {
  const t = ['dark', 'light', 'red']
  S.theme = t[(t.indexOf(S.theme) + 1) % 3]
  saveS()
  applyS()
}
$('#setBtn').onclick = () => {
  $('#sheet').hidden = false
  renderWps()
  fuel.renderList()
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
// The home-screen hint shows only in a browser tab, not once it runs from the icon.
$('#a2hs').hidden =
  navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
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
    LS.set('wps', W)
    LS.set('wpi', wpi)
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
    $('#wpErr').textContent = 'Could not find a latitude, longitude pair in that.'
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
    flash('#gpx', 'No track yet')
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
})
applyS()
const cam = initDashcam({ S, saveS, live, U, goPage })
if (DEMO) {
  $('#start h1').textContent = 'Dashboard demo'
  $('#start p').textContent =
    'Simulated drive with fake GPS and motion. Remove ?demo from the address for the real thing.'
}
if ('serviceWorker' in navigator && location.protocol === 'https:')
  navigator.serviceWorker.register('sw.js').catch(() => {})
