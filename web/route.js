/**
 * Turn directions (beta). Off until switched on in Settings, because it sends
 * the start point and the destination to a routing service.
 *
 * With signal, the route to the active destination is fetched once and kept on
 * the phone. From then on the next turn is worked out from GPS alone, so the
 * directions carry on with no signal for as long as the car stays on the
 * route. Leaving it by more than 80 m for 10 seconds asks for a new route,
 * which needs signal again. There is no traffic and no street map.
 *
 * The service is the OSRM server FOSSGIS runs for OpenStreetMap
 * (routing.openstreetmap.de): one request a second at most, no heavy use,
 * requests are kept in its log, and the route must be credited to OSRM and
 * © OpenStreetMap contributors (https://routing.openstreetmap.de/about.html,
 * read 2026-12-09). This module never asks more than once in 20 seconds.
 */

const API = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'
const OFF_M = 80, // this far from the line counts as off the route
  OFF_S = 10, // for this long, before a new route is asked for
  GAP_MS = 20000, // least time between two requests
  ARRIVE_M = 40

// Google's encoded polyline, precision 5, as OSRM sends it
function decode(str) {
  const pts = []
  let i = 0,
    la = 0,
    lo = 0
  const next = () => {
    let r = 0,
      s = 0,
      b
    do {
      b = str.charCodeAt(i++) - 63
      r |= (b & 31) << s
      s += 5
    } while (b >= 32)
    return r & 1 ? ~(r >> 1) : r >> 1
  }
  while (i < str.length) {
    la += next()
    lo += next()
    pts.push([la / 1e5, lo / 1e5])
  }
  return pts
}

const side = m => (m || '').replace('sharp ', 'sharp ').replace('slight ', 'slightly ')
// One step of the route as a plain sentence.
function phrase(st, card) {
  const m = st.maneuver,
    mod = m.modifier || '',
    road = st.name || st.ref || '',
    onto = road ? ' onto ' + road : '',
    on = road ? ' on ' + road : ''
  if (m.type === 'arrive') return 'Arrive at your destination'
  if (m.type === 'depart') return `Head ${card(m.bearing_after || 0)}${on}`
  if (mod === 'uturn') return 'Make a U-turn' + onto
  if (m.type === 'roundabout' || m.type === 'rotary')
    return `At the roundabout, take exit ${m.exit || 1}${onto}`
  if (m.type === 'roundabout turn') return `At the roundabout, turn ${side(mod)}${onto}`
  if (m.type === 'exit roundabout' || m.type === 'exit rotary') return 'Leave the roundabout' + onto
  if (m.type === 'merge') return `Merge ${side(mod)}${onto}`.replace('  ', ' ')
  if (m.type === 'on ramp') return `Take the ramp${mod && mod !== 'straight' ? ' on the ' + mod.replace(/slight |sharp /, '') : ''}${onto}`
  if (m.type === 'off ramp') return `Take the exit${mod && mod !== 'straight' ? ' on the ' + mod.replace(/slight |sharp /, '') : ''}${onto}`
  if (m.type === 'fork') return `Keep ${mod.replace(/slight |sharp /, '') || 'straight'} at the fork${onto}`
  if (m.type === 'end of road') return `At the end of the road, turn ${side(mod)}${onto}`
  if (mod === 'straight' || m.type === 'new name') return 'Continue' + (road ? ' on ' + road : ' straight')
  if (mod.startsWith('slight')) return `Bear ${mod.slice(7)}${onto}`
  if (mod) return `Turn ${side(mod)}${onto}`
  return 'Continue' + on
}
// how far the arrow is turned from straight ahead, in degrees
const ANGLE = {
  left: -90,
  right: 90,
  'slight left': -40,
  'slight right': 40,
  'sharp left': -135,
  'sharp right': 135,
  uturn: 180,
  straight: 0,
}

// The arrow on a 7 by 7 grid, for the dot-matrix and digital looks. Left-hand arrows are the
// right-hand ones mirrored.
const ARROW = {
  straight: '...#... ..###.. .#.#.#. ...#... ...#... ...#... ...#...',
  right: '....... ....#.. .....#. ####### .....#. ....#.. .......',
  'slight right': '..##### .....## ....#.# ...#..# ..#.... .#..... #......',
  'sharp right': '#...... .#..... ..#.... ...#..# ....#.# .....## ..#####',
  uturn: '.###... #...#.. #...#.. #...#.. #.#.#.# #..###. #...#..',
  arrive: '....... ..###.. .#####. .#####. .#####. ..###.. .......',
}
function arrowBits(mod) {
  if (ARROW[mod]) return ARROW[mod].split(' ')
  const r = ARROW[mod.replace('left', 'right')]
  return r ? r.split(' ').map(row => [...row].reverse().join('')) : ARROW.straight.split(' ')
}

export function initRoute({ S, GS, live, hav, card, U, put, putA, show, fam, getDest, DEMO }) {
  let R = GS.get('route', null),
    cum = null, // metres along the route at each point
    at = 0, // index of the route point just behind the car
    offSince = 0,
    lastAsk = 0,
    busy = false,
    state = '', // '', 'on', 'off', 'arrived', 'wait', 'fail'
    along = 0,
    said = {}

  const prep = () => {
    cum = [0]
    for (let i = 1; i < R.pts.length; i++)
      cum[i] = cum[i - 1] + hav(R.pts[i - 1][0], R.pts[i - 1][1], R.pts[i][0], R.pts[i][1])
    at = 0
    said = {}
  }
  if (R) prep()
  const sameDest = d => R && d && Math.abs(R.dest[0] - d.lat) < 1e-5 && Math.abs(R.dest[1] - d.lon) < 1e-5

  async function ask(d) {
    busy = true
    lastAsk = Date.now()
    const ctl = new AbortController(),
      timer = setTimeout(() => ctl.abort(), 12000)
    try {
      const res = await fetch(
        `${API}${live.lon.toFixed(5)},${live.lat.toFixed(5)};${d.lon.toFixed(5)},${d.lat.toFixed(5)}?steps=true&overview=full&geometries=polyline`,
        { signal: ctl.signal },
      )
      if (!res.ok) throw new Error(res.status)
      const j = await res.json(),
        rt = j.routes[0],
        pts = decode(rt.geometry),
        steps = []
      // each step is pinned to the route point nearest its turn, searching forward only
      let k = 0
      rt.legs[0].steps.forEach(st => {
        const [lo, la] = st.maneuver.location
        let best = k,
          bd = Infinity
        for (let i = k; i < pts.length; i++) {
          const dd = hav(la, lo, pts[i][0], pts[i][1])
          if (dd < bd) {
            bd = dd
            best = i
          }
          if (bd < 3 && dd > 200) break
        }
        k = best
        steps.push({
          i: best,
          text: phrase(st, card),
          mod: st.maneuver.type === 'arrive' ? 'arrive' : st.maneuver.modifier || 'straight',
        })
      })
      R = { dest: [d.lat, d.lon], t: Date.now(), dist: rt.distance, dur: rt.duration, pts, steps }
      GS.set('route', R)
      prep()
      state = 'on'
    } catch (e) {
      state = R && sameDest(d) ? state : 'fail'
    }
    clearTimeout(timer)
    busy = false
  }

  // Where the car is along the route: the nearest point on the line, looking a little behind
  // and well ahead of the last place, or everywhere when it has lost the line.
  function locate() {
    const p = R.pts,
      kx = Math.cos((live.lat * Math.PI) / 180) * 111320,
      ky = 110540,
      wide = state !== 'on',
      a = wide ? 0 : Math.max(0, at - 3),
      b = wide ? p.length - 2 : Math.min(p.length - 2, at + 120)
    let best = Infinity,
      bi = at,
      bt = 0
    for (let i = a; i <= b; i++) {
      const x1 = (p[i][1] - live.lon) * kx,
        y1 = (p[i][0] - live.lat) * ky,
        x2 = (p[i + 1][1] - live.lon) * kx,
        y2 = (p[i + 1][0] - live.lat) * ky,
        dx = x2 - x1,
        dy = y2 - y1,
        L = dx * dx + dy * dy,
        t = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0,
        d = Math.hypot(x1 + t * dx, y1 + t * dy)
      if (d < best) {
        best = d
        bi = i
        bt = t
      }
    }
    return { d: best, i: bi, along: cum[bi] + bt * (cum[bi + 1] - cum[bi]) }
  }

  function speak(text) {
    if (!S.speak || !('speechSynthesis' in window)) return
    try {
      speechSynthesis.speak(new SpeechSynthesisUtterance(text))
    } catch (e) {}
  }
  const far = m => {
    const u = U(),
      big = m * u.dist
    if (S.units === 'imp') return big >= 0.1 ? (big < 10 ? big.toFixed(1) : Math.round(big)) + ' mi' : Math.max(50, Math.round((m * 3.28084) / 50) * 50) + ' ft'
    return m >= 1000 ? (big < 10 ? big.toFixed(1) : Math.round(big)) + ' km' : Math.max(10, Math.round(m / 10) * 10) + ' m'
  }
  const farSay = m =>
    far(m)
      .replace(' mi', ' miles')
      .replace(' ft', ' feet')
      .replace(' km', ' kilometers')
      .replace(/ m$/, ' meters')
      .replace(/^1\.0 miles/, '1 mile')

  // called on every GPS fix
  function onFix() {
    const d = getDest()
    if (!S.turns || !d || live.lat == null) {
      state = ''
      return
    }
    if (!sameDest(d)) {
      state = 'wait'
      return
    }
    if (hav(live.lat, live.lon, d.lat, d.lon) < ARRIVE_M) {
      if (state !== 'arrived') speak('You have arrived')
      state = 'arrived'
      return
    }
    const l = locate()
    if (l.d > OFF_M) {
      if (state === 'on' || state === 'arrived') {
        offSince = offSince || Date.now()
        if (Date.now() - offSince > OFF_S * 1000) state = 'off'
      } else state = 'off'
      return
    }
    offSince = 0
    state = 'on'
    at = l.i
    along = l.along
    // speak each turn twice: well ahead, and when it is close
    const nx = R.steps.find(s => cum[s.i] > along + 5)
    if (nx) {
      const gap = cum[nx.i] - along,
        k = R.steps.indexOf(nx),
        close = Math.max(60, live.spd * 7)
      if (gap < close && said[k] !== 2) {
        said[k] = 2
        speak(nx.text)
      } else if (gap < 900 && gap > close * 2.5 && !said[k]) {
        said[k] = 1
        speak(`In ${farSay(gap)}, ${nx.text.charAt(0).toLowerCase() + nx.text.slice(1)}`)
      }
    }
  }

  // every few seconds: fetch a route when one is needed and there is signal
  function tick() {
    const d = getDest()
    if (DEMO || !S.turns || !d || live.lat == null || busy) return
    if (navigator.onLine === false || Date.now() - lastAsk < GAP_MS) return
    if (state === 'wait' || state === 'off' || state === 'fail') ask(d)
  }

  let icoKey = ''
  function render() {
    const bar = document.querySelector('#turnBar'),
      vis = S.turns && !!getDest() && state !== ''
    if (bar.hidden === vis) bar.hidden = !vis
    if (!vis) return
    const off = navigator.onLine === false
    let dist = '',
      text = '',
      rest = '',
      mod = 'straight'
    if (state === 'arrived') {
      text = 'You have arrived'
      mod = 'arrive'
    } else if (state === 'on') {
      const nx = R.steps.find(s => cum[s.i] > along + 5) || R.steps[R.steps.length - 1],
        left = R.dist - along,
        mins = Math.max(1, Math.round((R.dur * left) / Math.max(1, R.dist) / 60))
      dist = far(Math.max(0, cum[nx.i] - along))
      text = nx.text
      mod = nx.mod
      rest = `${far(left)} to go, about ${mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min'}`
    } else if (state === 'off')
      text = off ? 'Off the route. A new one needs signal.' : 'Off the route. Finding a new one.'
    else if (state === 'fail')
      text = off ? 'Directions need signal to start.' : 'Could not get directions. Trying again.'
    else text = off ? 'Directions need signal to start.' : 'Getting directions.'
    // the figure and the arrow take the look of the other gauges
    const f = fam(),
      [num, unit] = dist.split(' ')
    show('#turnDist', num || '')
    put('#turnU', unit || '')
    put('#turnText', text)
    put('#turnRest', rest)
    putA('#turnBar', 'data-fam', f)
    const idle = state !== 'on' && mod !== 'arrive',
      key = f + mod + idle
    if (key !== icoKey) {
      icoKey = key
      let svg
      if (f === 'matrix' || f === 'digital') {
        let lit = '',
          ghost = ''
        arrowBits(mod).forEach((row, r) =>
          [...row].forEach((b, c) => {
            const d = `M${c} ${r}h${f === 'matrix' ? 0 : 0.01}`
            if (b === '#') lit += d
            else ghost += d
          }),
        )
        svg =
          `<svg class="gl ${f === 'matrix' ? 'gm' : 'gb'}" viewBox="-0.5 -0.5 7 7">` +
          (f === 'matrix' ? `<path class="gh" d="${ghost}"/>` : '') +
          `<path d="${lit}"/></svg>`
      } else
        svg =
          mod === 'arrive'
            ? '<svg class="wi" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/></svg>'
            : `<svg class="wi" viewBox="0 0 24 24"><path transform="rotate(${ANGLE[mod] || 0} 12 12)" d="M12 20V5M6 11l6-6 6 6"/></svg>`
      const box = document.querySelector('#turnIco')
      box.innerHTML = svg
      box.className = 'turnIco' + (idle ? ' idle' : '')
    }
  }

  return {
    onFix,
    tick,
    render,
    // for the map: the route line, and a key that changes when it does
    line: () => (S.turns && R && sameDest(getDest()) ? R.pts : null),
    key: () => (S.turns && R ? R.t : 0),
    // iOS lets a page speak only after a tap has started it
    unlock() {
      if (S.speak && 'speechSynthesis' in window)
        try {
          speechSynthesis.speak(new SpeechSynthesisUtterance(''))
        } catch (e) {}
    },
  }
}
