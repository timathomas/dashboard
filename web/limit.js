/**
 * Posted speed limit (beta). Off until switched on in Settings, because it
 * sends the position, rounded to three decimal places (about 100 m), to an
 * OpenStreetMap lookup service.
 *
 * It is built to stay light. One request fetches every road with a posted
 * limit within 2.5 km; the road the car is on is then matched on the phone
 * from GPS, so there is no request per road. A new area is asked for only
 * after driving 1.6 km from the middle of the last one, and never more than
 * once in 30 seconds. The match is a pass over a few thousand short road
 * pieces once a second, which costs next to nothing.
 *
 * Limits come from OpenStreetMap's maxspeed tags, which are missing on many
 * minor roads and can be out of date. The service is Private.coffee's public
 * Overpass server, listed as free for any project with no rate limit
 * (https://wiki.openstreetmap.org/wiki/Overpass_API, read 2026-12-09); the
 * main Overpass server asks apps not to use it, so it is not used here.
 */

const API = 'https://overpass.private.coffee/api/interpreter'
const RADIUS = 2500,
  REFETCH = 1600,
  GAP_MS = 30000,
  NEAR_M = 30, // the road must be this close
  HOLD_MS = 12000 // keep the last limit this long through a gap in the match

// "60 mph", "50", "30 knots" to metres a second; anything else (none, signals, walk) is no limit
function toMs(tag) {
  const m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|kph|knots)?$/.exec((tag || '').trim())
  if (!m) return null
  return +m[1] * (m[2] === 'mph' ? 0.44704 : m[2] === 'knots' ? 0.514444 : 1 / 3.6)
}

export function initLimit({ S, live, hav, curHdg, show, fam, DEMO }) {
  let area = null, // { la, lo, segs: [[y1, x1, y2, x2, bearing, limit], ...] } in metres from la, lo
    busy = false,
    lastAsk = 0,
    cur = DEMO ? 15.6464 : null, // 35 mph in the demo
    curAt = 0

  async function ask() {
    busy = true
    lastAsk = Date.now()
    const la = +live.lat.toFixed(3),
      lo = +live.lon.toFixed(3),
      q = `[out:json][timeout:20];way(around:${RADIUS},${la},${lo})[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)(_link)?$"][maxspeed];out tags geom;`,
      ctl = new AbortController(),
      timer = setTimeout(() => ctl.abort(), 25000)
    try {
      const res = await fetch(API + '?data=' + encodeURIComponent(q), { signal: ctl.signal })
      if (!res.ok) throw new Error(res.status)
      const j = await res.json(),
        kx = Math.cos((la * Math.PI) / 180) * 111320,
        ky = 110540,
        segs = []
      for (const w of j.elements || []) {
        const v = toMs(w.tags && w.tags.maxspeed),
          g = w.geometry
        if (v == null || !g) continue
        for (let i = 1; i < g.length; i++) {
          const y1 = (g[i - 1].lat - la) * ky,
            x1 = (g[i - 1].lon - lo) * kx,
            y2 = (g[i].lat - la) * ky,
            x2 = (g[i].lon - lo) * kx
          segs.push([y1, x1, y2, x2, (Math.atan2(x2 - x1, y2 - y1) * 180) / Math.PI, v])
        }
      }
      area = { la, lo, kx, ky, segs }
    } catch (e) {}
    clearTimeout(timer)
    busy = false
  }

  // on every GPS fix: which road with a limit is the car on?
  function onFix() {
    if (!S.limit || DEMO || !area || live.lat == null) return
    const y = (live.lat - area.la) * area.ky,
      x = (live.lon - area.lo) * area.kx,
      h = live.spd > 3 ? curHdg().h : null
    let best = NEAR_M,
      v = null
    for (const s of area.segs) {
      const dy = s[2] - s[0],
        dx = s[3] - s[1],
        L = dx * dx + dy * dy,
        t = L ? Math.max(0, Math.min(1, ((x - s[1]) * dx + (y - s[0]) * dy) / L)) : 0,
        d = Math.hypot(x - s[1] - t * dx, y - s[0] - t * dy)
      if (d >= best) continue
      if (h != null) {
        // the road must run the way the car is going, in either direction
        const a = Math.abs(((s[4] - h + 540) % 180) - 90)
        if (a < 55) continue
      }
      best = d
      v = s[5]
    }
    if (v != null) {
      cur = v
      curAt = Date.now()
    } else if (Date.now() - curAt > HOLD_MS) cur = null
  }

  function tick() {
    if (!S.limit || DEMO || busy || live.lat == null || navigator.onLine === false) return
    if (Date.now() - lastAsk < GAP_MS) return
    if (!area || hav(area.la, area.lo, live.lat, live.lon) > REFETCH) ask()
  }

  function render() {
    const badge = document.querySelector('#limBadge'),
      vis = S.limit && cur != null
    if (badge.hidden === vis) badge.hidden = !vis
    if (!vis) return
    // the figure takes the look of the other gauges
    show('#limN', Math.round(cur * (S.units === 'imp' ? 2.236936 : 3.6)))
    const f = fam()
    if (badge.dataset.fam !== f) badge.dataset.fam = f
    // more than about 3 mph over
    const over = live.spd > cur + 1.4 ? 'over' : ''
    if (badge.dataset.over !== over) badge.dataset.over = over
  }

  return { onFix, tick, render }
}
