/**
 * Fuel log and economy estimate.
 *
 * Measured economy comes from fill-ups: the car's odometer (stored in km, entered
 * in km or miles as the odometer reads) and the fuel
 * added, full tank to full tank. That is exact whether or not the app was open.
 *
 * The estimate is a road-load model fed by GPS only (speed and altitude, never
 * the motion sensors, so a wobbling mount or a phone in the hand does not move
 * it). Each second it adds up the energy the wheels needed: acceleration,
 * climbing, rolling resistance and air drag. Fuel is that energy over an engine
 * efficiency, plus an idle rate for every second the engine runs. The model is
 * then scaled by one factor learned from the fill-ups, so it starts as a guess
 * and tightens as tanks are logged.
 *
 * The phone cannot see the gearbox: a 1995 kei car has no OBD port it can
 * read, so gear and revs are not recorded. Launches (time from a stop to
 * 20 mph) and the spread of speeds are, and each fill-up keeps the driving
 * sums for its tank so a finer fit can be made later.
 */

import { initFuelPix } from './fuelpix.js'

const $ = s => document.querySelector(s)
const GAL = 3.785411784,
  MI = 1.609344

// Assumed starting values for a JA22W with a driver, none of them measured.
// The fill-up factor corrects their combined error; it cannot fix their mix.
const CAR = {
  m: 1100, // kg
  crr: 0.015, // rolling resistance
  cda: 1.0, // drag area, m²
  rho: 1.2, // air, kg/m³
  eff: 0.25, // fuel energy that reaches the wheels under load
  idle: 0.5 / 3600, // L/s with the engine running
  fuelJ: 32e6, // J per litre of petrol
}
const DRIVE_V = 4.5, // m/s (10 mph): slower than this since the last stop is not yet a drive
  STOP_V = 0.45,
  LAUNCH_V = 8.94, // 20 mph
  BRISK_S = 5, // a launch quicker than this counts as brisk
  IDLE_CAP = 120, // seconds of a stop counted as idling before it is taken for parked
  BINS = [30, 45, 60] // mph edges for the miles-by-speed split

const newSeg = () => ({
  t0: Date.now(),
  dist: 0, // m driven with the app tracking
  time: 0, // s the engine is taken to be running
  idle: 0, // s of that stopped
  pos: 0, // J the wheels needed (positive part only)
  asc: 0, // m climbed
  v3: 0, // sum of v³·dt, for a later drag fit
  n: 0, // launches timed
  nSum: 0, // their total seconds
  brisk: 0,
  bins: [0, 0, 0, 0], // m in each speed band
})
const modelL = s => s.pos / (CAR.eff * CAR.fuelJ) + CAR.idle * s.time
const addSeg = (a, b) => {
  for (const k in b)
    if (k === 'bins') a.bins = a.bins.map((x, i) => x + (b.bins[i] || 0))
    else if (k !== 't0') a[k] = (a[k] || 0) + b[k]
  return a
}

export function initFuel({ LS, S, U, openSheet, dbName }) {
  const pix = initFuelPix({ dbName }),
    shots = {} // photos waiting for the fill-up being entered: odo, pump
  const F = Object.assign({ fills: [], seg: newSeg() }, LS.get('fuel', {}))
  F.seg = Object.assign(newSeg(), F.seg)
  const save = () => LS.set('fuel', F)
  let prev = null,
    altS = null,
    stopT = 0,
    driving = false,
    pend = null,
    launchT = 0,
    dirty = true

  function onFix(t, v, alt, acc) {
    if (acc > 60 || !prev || t <= prev.t || t - prev.t > 6000) {
      prev = acc > 60 ? null : { t, v, alt: altS }
      if (alt != null && altS == null) altS = alt
      return
    }
    const dt = (t - prev.t) / 1000
    // altitude smoothed over about 10 s, so GPS jitter is not read as hills
    if (alt != null) altS = altS == null ? alt : altS + (alt - altS) * Math.min(1, dt / 10)
    const vm = (v + prev.v) / 2
    if (vm < STOP_V) {
      // stopped: a drive that never reached 10 mph is dropped (walking with the phone)
      pend = null
      if (driving) {
        stopT += dt
        if (stopT <= IDLE_CAP) {
          F.seg.idle += dt
          F.seg.time += dt
        } else driving = false
      }
    } else {
      const d = vm * dt,
        dz = altS != null && prev.alt != null ? altS - prev.alt : 0,
        e =
          (CAR.m * (v * v - prev.v * prev.v)) / 2 +
          CAR.m * 9.81 * dz +
          CAR.m * 9.81 * CAR.crr * d +
          0.5 * CAR.rho * CAR.cda * vm ** 3 * dt,
        mph = vm * 2.236936,
        s = { dist: d, time: dt, pos: Math.max(0, e), asc: Math.max(0, dz), v3: vm ** 3 * dt }
      s.bins = BINS.concat(Infinity).map((b, i) => (mph < b && mph >= (BINS[i - 1] || 0) ? d : 0))
      if (driving && stopT === 0) addSeg(F.seg, s)
      else {
        pend = addSeg(pend || { bins: [0, 0, 0, 0] }, s)
        if (v >= DRIVE_V) {
          addSeg(F.seg, pend)
          pend = null
          driving = true
          stopT = 0
        }
      }
    }
    // launches: time from the last standstill to 20 mph
    if (v < STOP_V) launchT = t
    else if (launchT && v >= LAUNCH_V) {
      const s = (t - launchT) / 1000
      if (s <= 40) {
        F.seg.n++
        F.seg.nSum += s
        if (s < BRISK_S) F.seg.brisk++
      }
      launchT = 0
    }
    prev = { t, v, alt: altS }
    dirty = true
  }

  // Full tank to full tank: distance from the odometer, fuel from every fill in between.
  function tanks() {
    const out = []
    let from = null,
      L = 0,
      seg = null
    F.fills.forEach((f, i) => {
      if (from != null) {
        L += f.L
        seg = addSeg(seg || newSeg(), f.seg || {})
      }
      if (f.full) {
        if (from != null && f.odo > from.odo)
          out.push({ i, km: f.odo - from.odo, L, seg, mod: modelL(seg) })
        from = f
        L = 0
        seg = null
      }
    })
    return out
  }
  // One factor: fuel actually burned over the tracked share of each tank, over the model's figure.
  function factor() {
    let a = 0,
      m = 0,
      n = 0
    tanks().forEach(t => {
      const cov = t.seg.dist / 1000 / t.km
      if (t.seg.dist >= 20000 && cov >= 0.3 && cov <= 1.15 && t.mod > 0) {
        a += t.L * Math.min(1, cov)
        m += t.mod
        n++
      }
    })
    return { k: n ? a / m : 1, n }
  }
  const econ = (km, L) =>
    !(km > 0 && L > 0)
      ? '—'
      : S.units === 'imp'
        ? (km / MI / (L / GAL)).toFixed(1)
        : ((100 * L) / km).toFixed(1)
  const econL = () => (S.units === 'imp' ? 'mpg' : 'L/100 km')
  // The odometer is typed and shown in its own unit and stored in km.
  const oK = () => (S.odoU === 'mi' ? MI : 1),
    oShow = km => (Math.round((km / oK()) * 10) / 10).toLocaleString() + ' ' + S.odoU

  function render() {
    if (!dirty) return
    dirty = false
    const u = U(),
      tk = tanks(),
      { k, n } = factor(),
      s = F.seg,
      km = tk.reduce((a, t) => a + t.km, 0),
      L = tk.reduce((a, t) => a + t.L, 0),
      lastT = tk[tk.length - 1]
    $('#fAvg').textContent = econ(km, L)
    $('#fAvgS').textContent = tk.length
      ? `${tk.length} tank${tk.length > 1 ? 's' : ''}, last ${econ(lastT.km, lastT.L)}`
      : F.fills.length
        ? 'Add one more full fill-up'
        : 'Needs two full fill-ups'
    const far = s.dist >= 1500
    $('#fEst').textContent = far ? econ(s.dist / 1000, k * modelL(s)) : '—'
    $('#fEstS').textContent = !far
      ? 'Drive a mile or so first'
      : n
        ? `Corrected using ${n} tank${n > 1 ? 's' : ''}`
        : 'A rough guess until you log a tank'
    document.querySelectorAll('.uEcon').forEach(e => (e.textContent = econL()))
    const td = s.dist * u.dist
    $('#fDist').textContent = td < 100 ? td.toFixed(1) : Math.round(td)
    $('#fDistU').textContent = u.distL
    $('#fLaunch').textContent = s.n ? (s.nSum / s.n).toFixed(1) : '—'
    $('#fBrisk').textContent = s.n ? Math.round((100 * s.brisk) / s.n) : '—'
    const mov = s.time - s.idle
    $('#fSpd').textContent = mov > 30 ? Math.round((s.dist / mov) * u.spd) : '—'
  }

  function renderList() {
    $('#fOdo').placeholder = `Odometer (${S.odoU})`
    $('#fAmt').placeholder = S.units === 'imp' ? 'Gallons' : 'Litres'
    const ul = $('#fList'),
      tk = tanks()
    ul.textContent = ''
    if (!F.fills.length) {
      const li = document.createElement('li')
      li.textContent = 'No fill-ups yet.'
      ul.append(li)
    }
    F.fills
      .map((f, i) => [f, i])
      .reverse()
      .forEach(([f, i]) => {
        const li = document.createElement('li'),
          d = document.createElement('div'),
          a = document.createElement('span'),
          b = document.createElement('small'),
          t = tk.find(x => x.i === i),
          amt = S.units === 'imp' ? (f.L / GAL).toFixed(2) + ' gal' : f.L.toFixed(1) + ' L'
        a.textContent = `${new Date(f.t).toLocaleDateString()}  ·  ${oShow(f.odo)}  ·  ${amt}`
        b.textContent = t
          ? `${econ(t.km, t.L)} ${econL()} over ${Math.round(t.km / (S.units === 'imp' ? MI : 1))} ${S.units === 'imp' ? 'mi' : 'km'}, Dashboard was open for ${Math.round(Math.min(100, t.seg.dist / 10 / t.km))}% of it`
          : f.full
            ? 'First fill-up: the starting point'
            : 'Not filled to the top: counted with the next full tank'
        d.append(a, b)
        const del = document.createElement('button')
        del.className = 'btn danger'
        del.textContent = 'Delete'
        del.onclick = () => {
          if (del.dataset.arm) {
            // its driving sums go to the next fill, or back to the current tank
            const nx = F.fills[i + 1]
            if (nx) nx.seg = addSeg(Object.assign(newSeg(), nx.seg), f.seg || {})
            else F.seg = addSeg(F.seg, f.seg || {})
            F.fills.splice(i, 1)
            if (f.pix) pix.del(f.t)
            save()
            dirty = true
            renderList()
          } else {
            del.dataset.arm = 1
            del.textContent = 'Sure?'
            setTimeout(() => {
              del.dataset.arm = ''
              del.textContent = 'Delete'
            }, 2500)
          }
        }
        li.append(d, del)
        if (f.pix) {
          const show = document.createElement('button')
          show.className = 'btn'
          show.textContent = 'Photos'
          show.onclick = async () => {
            const old = li.querySelector('.fPix')
            if (old) return old.remove()
            const p = (await pix.get(f.t)) || {},
              box = document.createElement('div')
            box.className = 'fPix'
            showPix(box, p)
            li.append(box)
          }
          li.insertBefore(show, del)
        }
        ul.append(li)
      })
    const s = F.seg,
      tot = s.bins.reduce((x, y) => x + y, 0)
    $('#fBins').textContent = tot
      ? 'This tank by speed: ' +
        ['under 30 mph', '30–45', '45–60', 'over 60']
          .map((l, j) => `${l} ${Math.round((100 * s.bins[j]) / tot)}%`)
          .join(', ') +
        `. Climbed ${Math.round(s.asc * U().alt).toLocaleString()} ${U().altL}, idled ${Math.round(s.idle / 60)} min.`
      : ''
  }

  function showPix(box, p) {
    box.textContent = ''
    ;['odo', 'pump'].forEach(k => {
      if (!p[k]) return
      const im = document.createElement('img')
      im.src = URL.createObjectURL(p[k])
      im.alt = k === 'odo' ? 'Odometer photo' : 'Pump photo'
      im.onload = () => URL.revokeObjectURL(im.src)
      box.append(im)
    })
  }
  $('#fShotO').onclick = async () => {
    const b = await pix.shoot(),
      st = $('#fShotS')
    if (!b) return
    shots.odo = b
    showPix($('#fPix'), shots)
    st.textContent = 'Reading the odometer…'
    try {
      const lastF = F.fills[F.fills.length - 1],
        n = await pix.readOdo(b, lastF && lastF.odo / oK())
      if (shots.odo !== b) return
      if (n) $('#fOdo').value = n
      st.textContent = n
        ? `Read ${n.toLocaleString()} ${S.odoU}. Check it against the photo.`
        : 'Could not read the odometer. Please type the number from the photo.'
    } catch (e) {
      st.textContent = 'The photo reader is not available. Please type the number from the photo.'
    }
  }
  $('#fShotP').onclick = async () => {
    const b = await pix.shoot()
    if (!b) return
    shots.pump = b
    showPix($('#fPix'), shots)
    $('#fShotS').textContent =
      `Please type the ${S.units === 'imp' ? 'gallons' : 'liters'} shown in the photo. Pump numbers cannot be read automatically yet.`
    $('#fAmt').focus()
  }
  $('#fAdd').onclick = () => {
    const odo = parseFloat($('#fOdo').value) * oK(),
      amt = parseFloat($('#fAmt').value),
      lastF = F.fills[F.fills.length - 1],
      err = $('#fErr')
    if (!(odo > 0) || !(amt > 0)) {
      err.textContent = 'Please enter the odometer reading and the amount of fuel.'
      return
    }
    if (lastF && odo <= lastF.odo) {
      err.textContent = `The odometer reading must be higher than at the last fill-up (${oShow(lastF.odo)}).`
      return
    }
    err.textContent = ''
    const t = Date.now(),
      hasPix = !!(shots.odo || shots.pump)
    if (hasPix) pix.save(t, { odo: shots.odo, pump: shots.pump })
    delete shots.odo
    delete shots.pump
    $('#fPix').textContent = ''
    $('#fShotS').textContent = ''
    F.fills.push({
      t,
      pix: hasPix,
      odo,
      L: S.units === 'imp' ? amt * GAL : amt,
      full: $('#fFull').checked,
      seg: F.seg,
    })
    F.seg = newSeg()
    $('#fOdo').value = ''
    $('#fAmt').value = ''
    $('#fFull').checked = true
    save()
    dirty = true
    renderList()
  }
  $('#fOpen').onclick = () => {
    openSheet()
    renderList()
    $('#fuelH').scrollIntoView()
  }
  setInterval(save, 10000)

  return {
    onFix,
    render,
    renderList,
    touch: () => (dirty = true),
    warm: pix.warm,
  }
}
