/**
 * Dashcam — rolling road footage from the back camera.
 *
 * Records one-minute clips into IndexedDB and keeps the newest 30, about 30
 * minutes. A jolt (or the Save button) locks the clip before, the clip during
 * and the clip after, so the rolling buffer never overwrites them.
 *
 * iOS lets a web page put a video in Photos only from a tap in the share
 * sheet, so a locked incident waits for one tap on "Save to Photos". The
 * clips are read into memory ahead of that tap: navigator.share needs the tap
 * to be recent, and an IndexedDB read of three large clips can outlast it.
 *
 * Audio is off by default: Washington needs everyone's consent to record a
 * private conversation.
 *
 * Wide view records through the ultra wide lens (the Camera app's 0.5x) where
 * the phone has one, so more of the road is in the picture. Safari names the
 * cameras in the phone's language and gives no other way to tell them apart,
 * so the lens is found by the word for "ultra" in its name. A phone with no
 * such lens, or a name this does not know, keeps the ordinary back camera.
 */

const SEG_MS = 60_000
const KEEP = 30
const AFTER_MS = 30_000 // keep recording this long into the next clip after a jolt
const COOLDOWN_MS = 15_000
// "Back Ultra Wide Camera" on a phone set to English. The other words are the
// usual ones for an ultra wide lens in Chinese and Japanese (超), Korean and
// Russian; Apple's own names in those languages have not been seen.
const ULTRA = /ultra|超|울트라|сверхшир/i

const $ = s => document.querySelector(s)

/* ---------- storage ---------- */
let dbp = null
function db() {
  dbp =
    dbp ||
    new Promise((ok, bad) => {
      const r = indexedDB.open('dashcam', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' })
      r.onsuccess = () => ok(r.result)
      r.onerror = () => bad(r.error)
    })
  return dbp
}
async function tx(mode, fn) {
  const d = await db()
  return new Promise((ok, bad) => {
    const t = d.transaction('clips', mode)
    const res = fn(t.objectStore('clips'))
    t.oncomplete = () => ok(res && 'result' in res ? res.result : undefined)
    t.onerror = () => bad(t.error)
  })
}
const putClip = c => tx('readwrite', s => s.put(c))
const delClip = id => tx('readwrite', s => s.delete(id))
const allClips = () => tx('readonly', s => s.getAll())

/* ---------- recorder ---------- */
const MIMES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
const pickMime = () =>
  window.MediaRecorder ? MIMES.find(m => MediaRecorder.isTypeSupported(m)) || '' : null

export function initDashcam({ S, saveS, live, U, goPage }) {
  const mime = pickMime()
  let stream = null,
    rec = null,
    seg = null,
    segTimer = null,
    want = false,
    lockNext = null,
    lastJolt = 0,
    cache = new Map() // id -> File, for locked clips

  const ext = () => (mime && mime.includes('mp4') ? 'mp4' : 'webm')
  const stamp = t => {
    const d = new Date(t)
    const p = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  }

  // The back camera, or the one camera named by id.
  const open = id =>
    navigator.mediaDevices.getUserMedia({
      video: {
        ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } }),
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio: !!S.camAudio,
    })
  const shut = s => s.getTracks().forEach(t => t.stop())

  // Swap the stream for the ultra wide back lens if the phone has one. The
  // names are only filled in once the camera is allowed, hence after open().
  // iOS runs one camera at a time, so the first is shut before the next opens.
  async function widen(s) {
    let ids = []
    try {
      const cur = s.getVideoTracks()[0].getSettings().deviceId
      ids = (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === 'videoinput' && ULTRA.test(d.label))
        .map(d => d.deviceId)
      if (ids.includes(cur)) ids = []
    } catch (e) {}
    for (const id of ids) {
      shut(s)
      s = null
      try {
        const w = await open(id)
        // an iPad has an ultra wide camera on the front too
        const face = w.getVideoTracks()[0].getSettings().facingMode
        if (!face || face === 'environment') return zoomOut(w)
        shut(w)
      } catch (e) {}
    }
    return zoomOut(s || (await open()))
  }

  // A camera that can zoom is set to its widest.
  async function zoomOut(s) {
    try {
      const tr = s.getVideoTracks()[0]
      const z = tr.getCapabilities().zoom
      if (z && tr.getSettings().zoom > z.min)
        await tr.applyConstraints({ advanced: [{ zoom: z.min }] })
    } catch (e) {}
    return s
  }

  async function start() {
    if (mime === null) return status('This browser cannot record video')
    want = true
    S.camOn = true
    saveS()
    try {
      stream = await open()
      if (S.camWide) stream = await widen(stream)
    } catch (e) {
      want = false
      S.camOn = false
      saveS()
      render()
      return status(
        e.name === 'NotAllowedError'
          ? 'Camera blocked: Settings › Safari › Camera'
          : 'Camera unavailable: ' + e.message,
      )
    }
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (want) status('Camera paused by iOS. Reopen the app to resume.')
    })
    $('#camVideo').srcObject = stream
    try {
      navigator.storage && navigator.storage.persist && navigator.storage.persist()
    } catch (e) {}
    newSegment()
    render()
  }

  function stop() {
    want = false
    S.camOn = false
    saveS()
    clearTimeout(segTimer)
    if (rec && rec.state !== 'inactive') rec.stop()
    if (stream) stream.getTracks().forEach(t => t.stop())
    stream = null
    $('#camVideo').srcObject = null
    render()
  }

  function newSegment() {
    const s = { id: Date.now(), chunks: [], locked: !!lockNext, incident: lockNext }
    lockNext = null
    seg = s
    rec = mime
      ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_500_000 })
      : new MediaRecorder(stream)
    rec.ondataavailable = e => e.data && e.data.size && s.chunks.push(e.data)
    rec.onstop = () => saveSegment(s)
    rec.start(1000)
    clearTimeout(segTimer)
    segTimer = setTimeout(roll, SEG_MS)
  }

  function roll() {
    if (rec && rec.state !== 'inactive') rec.stop()
    if (want && stream && stream.active) newSegment()
  }

  async function saveSegment(s) {
    if (!s.chunks.length) return
    const blob = new Blob(s.chunks, { type: mime || s.chunks[0].type })
    const clip = {
      id: s.id,
      end: Date.now(),
      size: blob.size,
      blob,
      locked: s.locked,
      incident: s.incident,
    }
    try {
      await putClip(clip)
      await prune()
    } catch (e) {
      status('Could not save footage: ' + (e.message || e.name))
    }
    render()
  }

  // Keep the newest KEEP unlocked clips; locked ones stay until deleted.
  async function prune() {
    const clips = (await allClips()).filter(c => !c.locked).sort((a, b) => b.id - a.id)
    for (const c of clips.slice(KEEP)) await delClip(c.id)
  }

  /* ---------- incidents ---------- */
  async function incident(kind, g) {
    if (!want || !seg) return
    const inc = {
      id: Date.now(),
      kind,
      g: g ? Math.round(g * 10) / 10 : null,
      spd: live.spd,
      lat: live.lat,
      lon: live.lon,
    }
    // the clip running now, the one before it, and the next one
    seg.locked = true
    seg.incident = inc
    const prev = (await allClips()).sort((a, b) => b.id - a.id)[0]
    // only the clip that ran straight before this one, not one from an earlier drive
    if (prev && !prev.locked && seg.id - prev.end < 5000) {
      prev.locked = true
      prev.incident = inc
      await putClip(prev)
    }
    // end the current clip AFTER_MS from now so the next one starts locked
    lockNext = inc
    clearTimeout(segTimer)
    segTimer = setTimeout(roll, AFTER_MS)
    toast(inc)
    render()
  }

  function onMotion(e) {
    if (!S.jolt || !want) return
    let a = e.acceleration,
      m
    if (a && a.x != null) m = Math.hypot(a.x, a.y, a.z)
    else {
      a = e.accelerationIncludingGravity
      if (!a || a.x == null) return
      m = Math.abs(Math.hypot(a.x, a.y, a.z) - 9.81)
    }
    const g = m / 9.81
    const now = Date.now()
    if (g >= +S.joltG && now - lastJolt > COOLDOWN_MS) {
      lastJolt = now
      incident('jolt', g)
    }
  }
  addEventListener('devicemotion', onMotion)

  async function share(inc) {
    const files = [...cache.values()].filter(f => f.incident === inc)
    if (!files.length) return status('Clips still loading, try again in a moment')
    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files, title: 'Dashcam' })
        return
      }
    } catch (e) {
      if (e.name === 'AbortError') return
    }
    // fallback: download each file (lands in Files on iOS)
    for (const f of files) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(f)
      a.download = f.name
      document.body.append(a)
      a.click()
      a.remove()
    }
  }

  async function removeIncident(inc) {
    for (const c of await allClips()) if (c.incident && c.incident.id === inc) await delClip(c.id)
    render()
  }

  /* ---------- UI ---------- */
  let statusMsg = ''
  function status(msg) {
    statusMsg = msg
    $('#camMsg').textContent = msg
  }

  function toast(inc) {
    const t = $('#toast')
    $('#toastT').textContent =
      inc.kind === 'jolt' ? `Jolt ${inc.g} g. Footage locked.` : 'Footage locked.'
    t.dataset.inc = inc.id
    t.hidden = false
    clearTimeout(toast.h)
    toast.h = setTimeout(() => (t.hidden = true), 12000)
  }

  async function render() {
    const on = want && !!stream
    $('#camRec').textContent = on ? 'Stop dashcam' : 'Start dashcam'
    $('#camRec').classList.toggle('primary', !on)
    $('#camKeep').disabled = !on
    $('#camJolt').textContent = 'Jolt save: ' + (S.jolt ? 'on' : 'off')
    $('#camJolt').setAttribute('aria-pressed', S.jolt ? 'true' : 'false')
    $('#camJolt').classList.toggle('on', !!S.jolt)
    $('#camOff').hidden = on
    $('#recDot').hidden = !on

    let clips = []
    try {
      clips = await allClips()
    } catch (e) {}
    const rolling = clips.filter(c => !c.locked)
    const mb = clips.reduce((s, c) => s + c.size, 0) / 1e6
    $('#camStat').textContent = on
      ? `Recording · ${rolling.length} of ${KEEP} min kept · ${Math.round(mb)} MB`
      : clips.length
        ? `${rolling.length} min of rolling footage · ${Math.round(mb)} MB`
        : 'No footage yet'
    if (!statusMsg) $('#camMsg').textContent = ''

    // incidents, newest first, with their clips cached as Files for the share tap
    const byInc = new Map()
    for (const c of clips.filter(c => c.locked && c.incident)) {
      const id = c.incident.id
      if (!byInc.has(id)) byInc.set(id, { inc: c.incident, clips: [] })
      byInc.get(id).clips.push(c)
      if (!cache.has(c.id)) {
        const f = new File([c.blob], `dashcam-${stamp(c.id)}.${ext()}`, { type: c.blob.type })
        f.incident = id
        cache.set(c.id, f)
      }
    }
    for (const id of cache.keys()) if (!clips.some(c => c.id === id && c.locked)) cache.delete(id)

    const ul = $('#incList')
    ul.textContent = ''
    const list = [...byInc.values()].sort((a, b) => b.inc.id - a.inc.id)
    if (!list.length) {
      const li = document.createElement('li')
      li.className = 'none'
      li.textContent = 'Saved incidents appear here.'
      ul.append(li)
    }
    const u = U()
    for (const { inc, clips: cs } of list) {
      const li = document.createElement('li')
      const d = document.createElement('div')
      const b = document.createElement('b')
      const sm = document.createElement('small')
      const t = new Date(inc.id)
      b.textContent =
        t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
        ' ' +
        t.getHours() +
        ':' +
        String(t.getMinutes()).padStart(2, '0')
      sm.textContent =
        (inc.kind === 'jolt' ? `Jolt ${inc.g} g` : 'Saved by hand') +
        ` · ${Math.round((inc.spd || 0) * u.spd)} ${u.spdL} · ${cs.length} clip${cs.length > 1 ? 's' : ''}`
      d.append(b, sm)
      const sv = document.createElement('button')
      sv.className = 'btn'
      sv.textContent = 'Save to Photos'
      sv.onclick = () => share(inc.id)
      const del = document.createElement('button')
      del.className = 'btn danger'
      del.textContent = 'Delete'
      del.onclick = () => {
        if (del.dataset.arm) removeIncident(inc.id)
        else {
          del.dataset.arm = 1
          del.textContent = 'Sure?'
          setTimeout(() => {
            del.dataset.arm = ''
            del.textContent = 'Delete'
          }, 2500)
        }
      }
      li.append(d, sv, del)
      ul.append(li)
    }
  }

  $('#camRec').onclick = () => (want ? stop() : start())
  $('#camKeep').onclick = () => incident('manual')
  $('#camJolt').onclick = () => {
    S.jolt = !S.jolt
    saveS()
    render()
  }
  $('#recDot').onclick = () => goPage(3)
  $('#toastSave').onclick = () => share(+$('#toast').dataset.inc)
  $('#toastX').onclick = () => ($('#toast').hidden = true)
  $('#camClear').onclick = async e => {
    const b = e.target
    if (!b.dataset.arm) {
      b.dataset.arm = 1
      b.textContent = 'Tap again to clear'
      return setTimeout(() => {
        b.dataset.arm = ''
        b.textContent = 'Clear rolling footage'
      }, 3000)
    }
    b.dataset.arm = ''
    b.textContent = 'Clear rolling footage'
    for (const c of await allClips()) if (!c.locked) await delClip(c.id)
    render()
  }

  // Close the clip being recorded and open the camera afresh.
  function restart() {
    clearTimeout(segTimer)
    if (rec && rec.state !== 'inactive') rec.stop()
    if (stream) shut(stream)
    start()
  }

  // iOS stops the camera when the app leaves the screen; pick it back up.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !want) return
    const tr = stream && stream.getVideoTracks()[0]
    if (!tr || tr.readyState === 'ended') restart()
  })
  // app.js saves the switch; a running dashcam changes lens straight away.
  $('#camWide').addEventListener('change', () => want && restart())

  render()
  return { start, stop, render, resume: () => S.camOn && start() }
}
