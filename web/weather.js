/**
 * Weather tile. Off until switched on in Settings, because it sends the position,
 * rounded to two decimal places (about a mile), to Open-Meteo's free forecast
 * service.
 *
 * Small, the tile shows the sky, the temperature and the wind. Enlarged, it adds
 * warnings for a small car (ice, cold, strong gusts, snow), the next six hours
 * and the next two days. The warnings are worked out here from the forecast, as
 * hazards() sets out; they are a guess from air temperature and moisture, not a
 * reading of the road.
 *
 * Official alerts are a second switch, also off by default, because they are a
 * second outside request: the same rounded position goes to the US National
 * Weather Service (api.weather.gov), which covers the United States only.
 *
 * Both ask again when the answer is 15 minutes old or the car has moved 8 km,
 * and only with signal. The last answer is kept, so with no signal the tile
 * shows that and how old it is. Open-Meteo is always asked for metric figures;
 * they are converted here, so a change of units needs no new request.
 *
 * Open-Meteo: free for non-commercial use, no key, data under CC BY 4.0
 * (https://open-meteo.com/en/terms, read 2026-12-09).
 * api.weather.gov: free, no key, open to browsers (checked 2026-12-19).
 */

const API = 'https://api.open-meteo.com/v1/forecast'
const NWS = 'https://api.weather.gov/alerts/active'
const FRESH = 15 * 60e3, // ask again after this long
  MOVED = 8000, // or after this many metres
  STALE = 3 * 3600e3, // older than this is marked as old
  HOUR = 3600e3,
  AHEAD = 12 * HOUR, // how far ahead the warnings look
  NH = 6, // hours shown
  ND = 2 // days shown
// When to warn, in the service's units (°C, km/h, mm). A short, light, tall car feels a
// crosswind early, so the wind marks sit below an official wind advisory.
const ICE_T = 2, // air at or under this with moisture about: the road can be colder than the air
  GUST = 50, // about 30 mph
  GUST_BAD = 70, // about 45 mph
  WIND = 40 // steady wind, about 25 mph
const FRZ = [56, 57, 66, 67] // freezing drizzle and freezing rain
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const SKY = {
  0: 'Clear',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  97: 'Heavy thunderstorm',
  99: 'Thunderstorm with hail',
}

// Which picture goes with which weather code.
const KIND = c =>
  c <= 1
    ? 'clear'
    : c === 2
      ? 'partly'
      : c === 3
        ? 'cloud'
        : c <= 48
          ? 'fog'
          : c <= 67
            ? 'rain'
            : c <= 77
              ? 'snow'
              : c <= 82
                ? 'rain'
                : c <= 86
                  ? 'snow'
                  : 'storm'

// Line drawings for the plain and thin looks, on a 24 by 24 grid.
const CLOUD = 'M7 15h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 6.6 4.2 4.2 0 0 0 7 15z'
const LINE = {
  clear:
    '<circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7"/>',
  partly:
    '<path d="M8.2 3v1.6M3.2 8.6h1.6M4.6 5l1.1 1.1M11.8 5l-1.1 1.1M5.4 10.6a3.4 3.4 0 0 1 5.6-4"/><path d="M9 20h8.5a3.6 3.6 0 0 0 .5-7.15A5 5 0 0 0 9.1 12.4 3.8 3.8 0 0 0 9 20z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.6 4.2 4.2 0 0 0 7 18z"/>',
  fog: '<path d="M4 7h16M6.5 11h13M4 15h13M7 19h12"/>',
  rain: `<path d="${CLOUD}"/><path d="M8.5 17.6l-1.1 3.2M12.5 17.6l-1.1 3.2M16.5 17.6l-1.1 3.2"/>`,
  snow: `<path d="${CLOUD}"/><path d="M8 19h.01M12 19h.01M16 19h.01M10 21.6h.01M14 21.6h.01" stroke-width="2.4"/>`,
  storm: `<path d="${CLOUD}"/><path d="M12.8 15.6l-2.6 3.4h3.2l-2 3"/>`,
}
// The same pictures on an 11 by 9 grid, drawn as dots for the dot-matrix look (rain and snow
// fall as dots) and as square blocks, like a pocket LCD, for the digital look.
const BITS = {
  clear:
    '.....#..... .#...#...#. ...#####... ..#######.. #.#######.# ..#######.. ...#####... .#...#...#. .....#.....',
  partly:
    '..#........ #.##.#..... .####...... .###.###... #.#.#####.. ...######## ..######### ..######### ...#######.',
  cloud:
    '........... ....###.... ...#####... .########## ########### ########### .#########. ........... ...........',
  fog: '........... .#########. ........... ###.####### ........... .######.### ........... ..#######.. ...........',
  rain: '....###.... ...#####... .########## ########### ########### .#########. ........... ..#..#..#.. .#..#..#...',
  snow: '....###.... ...#####... .########## ########### ########### .#########. ........... .#...#...#. ...#...#...',
  storm:
    '....###.... ...#####... .########## ########### .#########. .....##.... ....##..... ...####.... .....#.....',
}
const icoC = {}
function icon(kind, fam) {
  const key = fam + kind
  if (icoC[key]) return icoC[key]
  if (fam !== 'matrix' && fam !== 'digital')
    return (icoC[key] =
      `<svg class="wi" viewBox="0 0 24 24" style="width:1.05em;height:1.05em">${LINE[kind]}</svg>`)
  let lit = '',
    ghost = ''
  BITS[kind].split(' ').forEach((row, r) =>
    [...row].forEach((b, c) => {
      const d = `M${c} ${r}h${fam === 'matrix' ? 0 : 0.01}`
      if (b === '#') lit += d
      else ghost += d
    }),
  )
  return (icoC[key] =
    `<svg class="gl ${fam === 'matrix' ? 'gm' : 'gb'}" viewBox="-0.5 -0.5 11 9" style="width:1.34em;height:1.1em">` +
    (fam === 'matrix' ? `<path class="gh" d="${ghost}"/>` : '') +
    `<path d="${lit}"/></svg>`)
}

const clock = t => {
  const h = new Date(t).getHours()
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
}
const dayKey = t => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * What a driver should know about the next 12 hours, worst first. Each is
 * { lv: 'bad' | 'warn', txt }. hrs are the hourly rows (metric), deg and spd turn
 * a figure into the driver's units.
 *
 * Ice: an hour at or under ICE_T with moisture about, which is any of rain or snow
 * in the twelve hours before, a fair chance of it that hour, fog, or air within a
 * degree of its dew point (frost). Freezing rain is the one red case.
 */
function hazards(hrs, now, deg, spd, tU, sU) {
  const out = [],
    fut = hrs.filter(h => h.t > now - HOUR && h.t <= now + AHEAD)
  if (!fut.length) return out
  const when = h => (h.t <= now ? 'now' : 'from ' + clock(h.t)),
    about = h => (h.t <= now ? 'now' : 'around ' + clock(h.t)),
    wet = h =>
      h.pp >= 40 ||
      ['rain', 'snow', 'storm', 'fog'].includes(KIND(h.code)) ||
      (h.dew != null && h.temp - h.dew <= 1) ||
      hrs.reduce((s, x) => s + (x.t <= h.t && x.t > h.t - 12 * HOUR ? x.pr || 0 : 0), 0) > 0.2,
    low = fut.reduce((a, h) => (h.temp < a.temp ? h : a)),
    lowTxt = ` Low ${deg(low.temp)}${tU}.`
  const frz = fut.find(h => FRZ.includes(h.code)),
    ice = fut.find(h => h.temp <= ICE_T && wet(h)),
    cold = fut.find(h => h.temp <= 0)
  if (frz) out.push({ lv: 'bad', txt: `Freezing rain ${when(frz)}. Roads may be icy.` })
  else if (ice) out.push({ lv: 'warn', txt: `Ice possible ${when(ice)}.` + lowTxt })
  else if (cold) out.push({ lv: 'warn', txt: `Below freezing ${when(cold)}.` + lowTxt })
  const g = fut.reduce((a, h) => (h.gust > a.gust ? h : a)),
    w = fut.reduce((a, h) => (h.wind > a.wind ? h : a))
  if (g.gust >= GUST)
    out.push({
      lv: g.gust >= GUST_BAD ? 'bad' : 'warn',
      txt: `${g.gust >= GUST_BAD ? 'Strong gusts' : 'Gusts'} to ${spd(g.gust)} ${sU} ${about(g)}.`,
    })
  else if (w.wind >= WIND) out.push({ lv: 'warn', txt: `Wind ${spd(w.wind)} ${sU} ${about(w)}.` })
  const snow = fut.find(h => KIND(h.code) === 'snow')
  if (snow) out.push({ lv: 'warn', txt: `Snow ${when(snow)}.` })
  return out.sort((a, b) => (a.lv === b.lv ? 0 : a.lv === 'bad' ? -1 : 1))
}

// A made-up evening for the demo drive: rain easing, then a cold, gusty night.
function demoW() {
  const now = Date.now(),
    h0 = Math.floor(now / HOUR) * HOUR,
    temp = [9, 8, 7, 7, 6, 5, 4, 3, 2, 2, 1, 1, 0, -1, -1, -2, -2, -1, 0],
    code = [63, 61, 61, 61, 61, 61, 3, 3, 2, 2, 1, 1, 0, 0, 0, 0, 0, 1, 2],
    gust = [20, 24, 30, 34, 41, 48, 55, 58, 52, 44, 36, 30, 26, 22, 20, 18, 18, 20, 22]
  const day = n => dayKey(now + n * 24 * HOUR)
  return {
    t: now,
    la: 48.75,
    lo: -122.48,
    temp: 7,
    feel: 4,
    code: 61,
    wind: 19,
    gust: 34,
    dir: 200,
    rain: 70,
    hrs: temp.map((t, i) => ({
      t: h0 + (i - 6) * HOUR,
      temp: t,
      dew: t - 2,
      code: code[i],
      pp: code[i] > 50 ? 70 : 10,
      pr: code[i] > 50 ? 0.6 : 0,
      wind: Math.round(gust[i] * 0.55),
      gust: gust[i],
      dir: 200 + i * 5,
    })),
    days: [
      { d: day(0), code: 61, hi: 8, lo: -2, pp: 70, wind: 30, gust: 58 },
      { d: day(1), code: 2, hi: 5, lo: -3, pp: 10, wind: 14, gust: 26 },
      { d: day(2), code: 71, hi: 2, lo: -4, pp: 60, wind: 22, gust: 41 },
    ],
  }
}

export function initWeather({ S, GS, live, hav, card, show, put, fam, DEMO }) {
  let W = DEMO ? demoW() : GS.get('wx', null)
  // official alerts, kept apart: { t, la, lo, list: [{ ev, sev, end }] }
  let A = DEMO ? null : GS.get('wxal', null)
  let busy = false,
    failed = 0,
    aBusy = false,
    aFailed = 0

  // The forecast boxes are made once and only ever written to, as put() needs.
  const cell = (k, i) =>
    `<div class="wx${k}" id="wx${k}${i}"><span id="wx${k}t${i}"></span><span class="wxI" id="wx${k}i${i}"></span>` +
    (k === 'H'
      ? `<b><span id="wxHv${i}"></span>°</b><span id="wxHw${i}"></span>`
      : `<b><span id="wxDh${i}"></span>°<small><span id="wxDl${i}"></span>°</small></b><span id="wxDw${i}"></span>`) +
    '</div>'
  const row = (k, n) => Array.from({ length: n }, (_, i) => cell(k, i)).join('')
  document.querySelector('#wxFc').innerHTML =
    `<div class="wxHs">${row('H', NH)}</div><div class="wxDs">${row('D', ND)}</div>`

  const get = async url => {
    const ctl = new AbortController(),
      timer = setTimeout(() => ctl.abort(), 10000)
    try {
      const res = await fetch(url, { signal: ctl.signal })
      if (!res.ok) throw new Error(res.status)
      return await res.json()
    } finally {
      clearTimeout(timer)
    }
  }

  async function fetchNow() {
    const la = +live.lat.toFixed(2),
      lo = +live.lon.toFixed(2)
    busy = true
    try {
      const j = await get(
        `${API}?latitude=${la}&longitude=${lo}&timezone=auto` +
          '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m' +
          '&hourly=temperature_2m,dew_point_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m' +
          '&past_hours=12&forecast_hours=14' +
          '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max' +
          '&forecast_days=3',
      )
      // hours come as local wall-clock times with the place's offset given apart
      const c = j.current,
        h = j.hourly || {},
        d = j.daily || {},
        off = (j.utc_offset_seconds || 0) * 1000,
        col = (o, k, i) => (o[k] && o[k][i] != null ? o[k][i] : null),
        now = Date.now()
      const hrs = (h.time || [])
        .map((s, i) => ({
          t: Date.parse(s + ':00Z') - off,
          temp: col(h, 'temperature_2m', i),
          dew: col(h, 'dew_point_2m', i),
          code: col(h, 'weather_code', i),
          pp: col(h, 'precipitation_probability', i),
          pr: col(h, 'precipitation', i),
          wind: col(h, 'wind_speed_10m', i),
          gust: col(h, 'wind_gusts_10m', i),
          dir: col(h, 'wind_direction_10m', i),
        }))
        .filter(x => x.t && x.temp != null)
      const pp = hrs
        .filter(x => x.t > now - HOUR && x.t <= now + 2 * HOUR && x.pp != null)
        .map(x => x.pp)
      W = {
        t: now,
        la,
        lo,
        temp: c.temperature_2m,
        feel: c.apparent_temperature,
        code: c.weather_code,
        wind: c.wind_speed_10m,
        gust: c.wind_gusts_10m,
        dir: c.wind_direction_10m,
        rain: pp.length ? Math.max(...pp) : null,
        hrs,
        days: (d.time || []).map((s, i) => ({
          d: s,
          code: col(d, 'weather_code', i),
          hi: col(d, 'temperature_2m_max', i),
          lo: col(d, 'temperature_2m_min', i),
          pp: col(d, 'precipitation_probability_max', i),
          wind: col(d, 'wind_speed_10m_max', i),
          gust: col(d, 'wind_gusts_10m_max', i),
        })),
      }
      GS.set('wx', W)
      failed = 0
    } catch (e) {
      failed = Date.now()
    }
    busy = false
  }

  async function fetchAlerts() {
    const la = +live.lat.toFixed(2),
      lo = +live.lon.toFixed(2)
    aBusy = true
    try {
      const res = await fetch(`${NWS}?point=${la},${lo}`)
      // outside the United States the service answers 400: nothing to show, and no need to hurry back
      const j = res.ok ? await res.json() : res.status === 400 ? { features: [] } : null
      if (!j) throw new Error(res.status)
      A = {
        t: Date.now(),
        la,
        lo,
        list: (j.features || [])
          .map(f => f.properties || {})
          .filter(p => p.event && p.status !== 'Test')
          .map(p => ({ ev: p.event, sev: p.severity, end: Date.parse(p.ends || p.expires) || 0 })),
      }
      GS.set('wxal', A)
      aFailed = 0
    } catch (e) {
      aFailed = Date.now()
    }
    aBusy = false
  }

  // called every few seconds; cheap unless it is time to ask
  function tick() {
    if (!S.wx || DEMO || live.lat == null || navigator.onLine === false) return
    const due = (X, bad) =>
      !(bad && Date.now() - bad < 60000) &&
      (!X || Date.now() - X.t > FRESH || hav(X.la, X.lo, live.lat, live.lon) > MOVED)
    if (!busy && due(W, failed)) fetchNow()
    if (S.wxAlerts && !aBusy && due(A, aFailed)) fetchAlerts()
  }

  let icoKey = '',
    hzKey = '',
    hz = []
  const icoWas = {}
  const ico = (id, kind, f) => {
    const k = kind ? f + kind : ''
    if (icoWas[id] === k) return
    icoWas[id] = k
    document.querySelector(id).innerHTML = kind ? icon(kind, f) : ''
  }
  const tile = document.querySelector('#wxTile'),
    hzEl = document.querySelector('#wxHz'),
    fcEl = document.querySelector('#wxFc'),
    box = (k, n) => Array.from({ length: n }, (_, i) => document.querySelector(`#wx${k}${i}`)),
    hEl = box('H', NH),
    dEl = box('D', ND)
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
  const flag = (e, k, v) => {
    if (e.dataset[k] !== v) e.dataset[k] = v
  }

  // a forecast box: hidden when there is nothing for it, its cold or its wind in the warning colour
  const mark = (e, x, cold, gusty) => {
    flag(e, 'none', x ? '' : '1')
    flag(e, 'cold', cold ? '1' : '')
    flag(e, 'gust', gusty ? '1' : '')
  }

  function render() {
    if (!S.wx) return
    const imp = S.units === 'imp',
      f = fam(),
      ik = W ? f + KIND(W.code) : ''
    if (ik !== icoKey) {
      icoKey = ik
      document.querySelector('#wxIco').innerHTML = W ? icon(KIND(W.code), f) : ''
    }
    if (!W) {
      show('#wxT', '—')
      put('#wxU', imp ? '°F' : '°C')
      put('#wxSky', navigator.onLine === false ? 'No signal yet' : 'Getting the weather')
      put('#wxWind', '')
      put('#wxAge', '')
      show('#wxW', '')
      put('#wxWU', '')
      flag(fcEl, 'n', '0')
      return
    }
    const deg = v => Math.round(imp ? (v * 9) / 5 + 32 : v),
      spd = v => Math.round(imp ? v / 1.609344 : v),
      sU = imp ? 'mph' : 'km/h',
      tU = imp ? '°F' : '°C',
      now = Date.now(),
      age = now - W.t,
      mins = Math.round(age / 60000)
    show('#wxT', deg(W.temp))
    put('#wxU', tU)
    show('#wxW', spd(W.wind))
    put('#wxWU', `${sU} ${card(W.dir)}`)
    put(
      '#wxSky',
      (SKY[W.code] || 'Weather') +
        (W.rain != null && W.rain >= 20
          ? `, ${W.rain}% chance of ${KIND(W.code) === 'snow' ? 'snow' : 'rain'} in 3 h`
          : ''),
    )
    put(
      '#wxWind',
      `Feels ${deg(W.feel)}°. Wind ${spd(W.wind)} ${sU} from ${card(W.dir)}` +
        (W.gust - W.wind >= 10 ? `, gusts ${spd(W.gust)}` : ''),
    )
    put(
      '#wxAge',
      mins < 2 ? 'now' : mins < 90 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago',
    )
    flag(tile, 'old', age > STALE ? 'old' : '')

    // warnings: worked out once a minute, or when a new report or a change of units arrives
    const hrs = W.hrs || [],
      hk = [W.t, A && S.wxAlerts ? A.t : 0, imp, Math.floor(now / 60000)].join()
    if (hk !== hzKey) {
      hzKey = hk
      const al = (S.wxAlerts && A ? A.list : [])
        .filter(a => !a.end || a.end > now)
        .map(a => ({
          lv: a.sev === 'Extreme' || a.sev === 'Severe' ? 'bad' : 'warn',
          txt:
            a.ev +
            (a.end
              ? ` until ${dayKey(a.end) === dayKey(now) ? '' : DAYS[new Date(a.end).getDay()] + ' '}${clock(a.end)}`
              : ''),
        }))
      hz = al.concat(hazards(hrs, now, deg, spd, tU, sU))
      hzEl.innerHTML = hz
        .slice(0, 3)
        .map(x => `<div class="${x.lv}">${esc(x.txt)}</div>`)
        .join('')
      flag(tile, 'hz', hz.some(x => x.lv === 'bad') ? 'bad' : hz.length ? 'warn' : '')
    }

    // the next hours, from the next full hour, then the days after today
    const nx = hrs.filter(h => h.t > now).slice(0, NH)
    flag(fcEl, 'n', nx.length ? '1' : '0')
    for (let i = 0; i < NH; i++) {
      const h = nx[i]
      mark(hEl[i], h, h && h.temp <= 0, h && h.gust >= GUST)
      if (!h) continue
      put(`#wxHt${i}`, clock(h.t))
      ico(`#wxHi${i}`, KIND(h.code), f)
      show(`#wxHv${i}`, deg(h.temp))
      put(`#wxHw${i}`, h.gust >= GUST ? `Gusts ${spd(h.gust)}` : `${spd(h.wind)} ${card(h.dir)}`)
    }
    const today = dayKey(now),
      ds = (W.days || []).filter(d => d.d > today).slice(0, ND)
    for (let i = 0; i < ND; i++) {
      const d = ds[i]
      mark(dEl[i], d, d && d.lo <= 0, d && d.gust >= GUST)
      if (!d) continue
      put(`#wxDt${i}`, DAYS[new Date(d.d + 'T12:00:00').getDay()])
      ico(`#wxDi${i}`, KIND(d.code), f)
      show(`#wxDh${i}`, deg(d.hi))
      show(`#wxDl${i}`, deg(d.lo))
      put(
        `#wxDw${i}`,
        `Gusts ${spd(d.gust)} ${sU}` +
          (d.pp >= 20 ? `, ${d.pp}% ${KIND(d.code) === 'snow' ? 'snow' : 'rain'}` : ''),
      )
    }
  }

  return { tick, render }
}
