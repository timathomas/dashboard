/**
 * Dashboard service worker — offline app shell.
 *
 * The shell is precached at install so the first visit already survives
 * losing signal. Everything, the page included, is then served from the cache
 * first and refreshed in the background, so a launch never waits on a weak
 * signal; a new push shows on the second launch after it. Nothing here is
 * cross-origin, so nothing else is cached.
 *
 * Install fetches each shell file on its own. One that cannot be fetched is
 * copied from the previous cache, so a bad connection during an update never
 * leaves the phone with less than it had.
 *
 * Bump CACHE on any change to the SHELL list.
 */

const CACHE = 'dashboard-shell-v22'

const SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './dashcam.js',
  './fuel.js',
  './fuelpix.js',
  './weather.js',
  './route.js',
  './limit.js',
  './colors.js',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './guide/speedo.png',
  './guide/drive.png',
  './guide/trail.png',
  './guide/nav.png',
  './guide/cam.png',
  './guide/fuel.png',
  './guide/order.png',
  './guide/colors.png',
]

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u =>
        fetch(new Request(u, { cache: 'reload' }))
          .then(res => {
            if (!res.ok) throw new Error(res.status)
            return c.put(u, res)
          })
          .catch(() => caches.match(u).then(old => old && c.put(u, old)))
          .catch(() => {})
      )))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // files fetched after install (the photo reader) move over from the old cache
      .then(c => caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k =>
        caches.open(k)
          .then(old => old.keys().then(reqs => Promise.all(reqs.filter(r => r.url.includes('/vendor/')).map(r =>
            c.match(r).then(hit => hit || old.match(r).then(res => res && c.put(r, res)))
          ))))
          .catch(() => {})
          .then(() => caches.delete(k))
      ))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  if (url.origin !== self.location.origin) return
  const nav = e.request.mode === 'navigate'

  e.respondWith(
    caches.match(e.request, { ignoreSearch: nav, ignoreVary: true }).then(cached => {
      const network = fetch(e.request)
        .then(res => {
          if (res.ok && res.status !== 206) {
            const copy = res.clone()
            // the page is stored without its query, so ?demo and the bare address share one copy
            caches.open(CACHE).then(c => c.put(nav ? url.origin + url.pathname : e.request, copy)).catch(() => {})
          }
          return res
        })
        .catch(() =>
          cached ||
          (nav
            ? caches.match('./index.html', { ignoreVary: true }).then(r => r || caches.match('./', { ignoreVary: true }))
            : Response.error()),
        )
      if (cached) {
        e.waitUntil(network.catch(() => {}))
        return cached
      }
      return network
    })
  )
})
