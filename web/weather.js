/**
 * Weather tile. Off until switched on in Settings, because it is the one part of
 * Dashboard that sends anything out: the position, rounded to two decimal
 * places (about a mile), goes to Open-Meteo's free forecast service.
 *
 * It asks again when the forecast is 15 minutes old or the car has moved
 * 8 km, and only with signal. The last answer is kept, so with no signal the
 * tile shows that and how old it is. The service is always asked for metric
 * figures; they are converted here, so a change of units needs no new request.
 *
 * Open-Meteo: free for non-commercial use, no key, data under CC BY 4.0
 * (https://open-meteo.com/en/terms, read 2026-12-09).
 */

const API = 'https://api.open-meteo.com/v1/forecast'
const FRESH = 15 * 60e3, // ask again after this long
  MOVED = 8000, // or after this many metres
  STALE = 3 * 3600e3 // older than this is marked as old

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
  c <= 1 ? 'clear' : c === 2 ? 'partly' : c === 3 ? 'cloud' : c <= 48 ? 'fog' : c <= 67 ? 'rain' : c <= 77 ? 'snow' : c <= 82 ? 'rain' : c <= 86 ? 'snow' : 'storm'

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
  clear: '.....#..... .#...#...#. ...#####... ..#######.. #.#######.# ..#######.. ...#####... .#...#...#. .....#.....',
  partly: '..#........ #.##.#..... .####...... .###.###... #.#.#####.. ...######## ..######### ..######### ...#######.',
  cloud: '........... ....###.... ...#####... .########## ########### ########### .#########. ........... ...........',
  fog: '........... .#########. ........... ###.####### ........... .######.### ........... ..#######.. ...........',
  rain: '....###.... ...#####... .########## ########### ########### .#########. ........... ..#..#..#.. .#..#..#...',
  snow: '....###.... ...#####... .########## ########### ########### .#########. ........... .#...#...#. ...#...#...',
  storm: '....###.... ...#####... .########## ########### .#########. .....##.... ....##..... ...####.... .....#.....',
}
const icoC = {}
function icon(kind, fam) {
  const key = fam + kind
  if (icoC[key]) return icoC[key]
  if (fam !== 'matrix' && fam !== 'digital')
    return (icoC[key] = `<svg class="wi" viewBox="0 0 24 24" style="width:1.05em;height:1.05em">${LINE[kind]}</svg>`)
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

export function initWeather({ S, GS, live, hav, card, show, put, fam, DEMO }) {
  let W = DEMO
    ? { t: Date.now(), la: 48.75, lo: -122.48, temp: 7, feel: 4, code: 61, wind: 19, gust: 34, dir: 200, rain: 70 }
    : GS.get('wx', null)
  let busy = false,
    failed = 0

  async function fetchNow() {
    const la = +live.lat.toFixed(2),
      lo = +live.lon.toFixed(2)
    busy = true
    const ctl = new AbortController(),
      timer = setTimeout(() => ctl.abort(), 10000)
    try {
      const res = await fetch(
        `${API}?latitude=${la}&longitude=${lo}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&hourly=precipitation_probability&forecast_hours=6`,
        { signal: ctl.signal },
      )
      if (!res.ok) throw new Error(res.status)
      const j = await res.json(),
        c = j.current,
        pp = ((j.hourly && j.hourly.precipitation_probability) || []).slice(0, 3).filter(x => x != null)
      W = {
        t: Date.now(),
        la,
        lo,
        temp: c.temperature_2m,
        feel: c.apparent_temperature,
        code: c.weather_code,
        wind: c.wind_speed_10m,
        gust: c.wind_gusts_10m,
        dir: c.wind_direction_10m,
        rain: pp.length ? Math.max(...pp) : null,
      }
      GS.set('wx', W)
      failed = 0
    } catch (e) {
      failed = Date.now()
    }
    clearTimeout(timer)
    busy = false
  }

  // called once a second or so; cheap unless it is time to ask
  function tick() {
    if (!S.wx || DEMO || busy || live.lat == null || navigator.onLine === false) return
    if (failed && Date.now() - failed < 60000) return
    if (!W || Date.now() - W.t > FRESH || hav(W.la, W.lo, live.lat, live.lon) > MOVED) fetchNow()
  }

  let icoKey = ''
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
      return
    }
    const deg = v => Math.round(imp ? (v * 9) / 5 + 32 : v),
      spd = v => Math.round(imp ? v / 1.609344 : v),
      sU = imp ? 'mph' : 'km/h',
      age = Date.now() - W.t,
      mins = Math.round(age / 60000)
    show('#wxT', deg(W.temp))
    put('#wxU', imp ? '°F' : '°C')
    put('#wxSky', (SKY[W.code] || 'Weather') + (W.rain != null && W.rain >= 20
          ? `, ${W.rain}% chance of ${KIND(W.code) === 'snow' ? 'snow' : 'rain'} in 3 h`
          : ''))
    put(
      '#wxWind',
      `Feels ${deg(W.feel)}°. Wind ${spd(W.wind)} ${sU} from ${card(W.dir)}` +
        (W.gust - W.wind >= 10 ? `, gusts ${spd(W.gust)}` : ''),
    )
    put('#wxAge', mins < 2 ? 'now' : mins < 90 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago')
    const old = age > STALE ? 'old' : ''
    const tile = document.querySelector('#wxTile')
    if (tile.dataset.old !== old) tile.dataset.old = old
  }

  return { tick, render }
}
