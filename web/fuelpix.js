/**
 * Fill-up photos: take one of the odometer and one of the pump, read the
 * odometer from its photo, and keep both with the fill-up.
 *
 * The reading is done on the phone by Tesseract (web/vendor/tesseract), so no
 * photo leaves it. It reads printed digits such as the Jimny's odometer drums.
 * It does not read the segmented LCD digits on a fuel pump (0 of 3 test images
 * right), so the pump photo is only shown for typing the amount from.
 *
 * Photos are stored in IndexedDB, shrunk to 1600 px, keyed by the fill-up's time.
 */

const V = './vendor/tesseract/'
const MAXPX = 1600

let dbP = null
function db(name) {
  dbP =
    dbP ||
    new Promise((res, rej) => {
      const r = indexedDB.open(name, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('pix')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
  return dbP
}
const tx = (name, mode, fn) =>
  db(name).then(
    d =>
      new Promise((res, rej) => {
        const q = fn(d.transaction('pix', mode).objectStore('pix'))
        q.onsuccess = () => res(q.result)
        q.onerror = () => rej(q.error)
      }),
  )

let workerP = null,
  used = false,
  warmed = false
function worker() {
  workerP =
    workerP ||
    import(V + 'tesseract.esm.min.js')
      .then(m =>
        (m.default || m).createWorker('eng', 1, {
          workerPath: new URL(V + 'worker.min.js', location.href).href,
          corePath: new URL(V, location.href).href,
          langPath: new URL(V, location.href).href,
          gzip: true,
          // a real same-origin worker, so its files pass through the service worker's cache
          workerBlobURL: false,
        }),
      )
      .then(async w => {
        // digits only, scattered text: the number sits among dial markings
        await w.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '11' })
        return w
      })
      .catch(e => {
        workerP = null
        throw e
      })
  return workerP
}

export function initFuelPix({ dbName }) {
  const cam = document.querySelector('#fCam')
  // One photo from the back camera, shrunk and re-encoded as JPEG. Null if cancelled.
  const shoot = () =>
    new Promise(res => {
      cam.value = ''
      cam.onchange = async () => {
        const f = cam.files[0]
        if (!f) return res(null)
        try {
          const bm = await createImageBitmap(f),
            k = Math.min(1, MAXPX / Math.max(bm.width, bm.height)),
            c = document.createElement('canvas')
          c.width = Math.round(bm.width * k)
          c.height = Math.round(bm.height * k)
          c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height)
          c.toBlob(b => res(b), 'image/jpeg', 0.8)
        } catch (e) {
          res(null)
        }
      }
      cam.oncancel = () => res(null)
      cam.click()
    })

  // The odometer in km, or null. With a previous reading to go on, the number must sit just
  // past it; a trailing tenths drum is allowed for by also trying each number over ten.
  async function readOdo(blob, lastOdo) {
    used = true
    const w = await worker(),
      { data } = await w.recognize(blob),
      nums = (data.text.match(/\d{4,7}/g) || []).map(Number),
      cands = nums.flatMap(n => [n, n / 10])
    if (lastOdo) {
      const ok = cands.filter(n => n > lastOdo && n <= lastOdo + 3000)
      return ok.length ? ok[0] : null
    }
    const big = nums.filter(n => String(n).length >= 5 || n >= 10000)
    return big.length ? big[0] : null
  }

  return {
    shoot,
    readOdo,
    // load the reader ahead of time so it is cached for a station with no signal
    warm() {
      if (workerP || warmed) return
      warmed = true
      worker()
        .then(w => {
          if (used) return
          workerP = null
          w.terminate()
        })
        .catch(() => {})
    },
    save: (t, pix) => tx(dbName, 'readwrite', s => s.put(pix, t)).catch(() => {}),
    get: t => tx(dbName, 'readonly', s => s.get(t)).catch(() => null),
    del: t => tx(dbName, 'readwrite', s => s.delete(t)).catch(() => {}),
  }
}
