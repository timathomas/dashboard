/**
 * Dashboard service worker — offline app shell.
 *
 * Follows boondock_map's worker: the shell is precached at install so the
 * first visit already survives losing signal, navigations are network-first
 * so a new push lands on the next launch, and the other files are served
 * stale-while-revalidate. Nothing here is cross-origin, so nothing else is
 * cached.
 *
 * Bump CACHE on any change to the SHELL list.
 */

const CACHE = 'dashboard-shell-v6'

const SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './dashcam.js',
  './fuel.js',
  './fuelpix.js',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
]

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL))
      .catch(() => {})   // a missing entry must not block activation
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  if (url.origin !== self.location.origin) return

  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const copy = res.clone()
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {})
          return res
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true })
          .then(r => r || caches.match('./index.html')))
    )
    return
  }

  e.respondWith(
    caches.match(e.request).then(cached => {
      const network = fetch(e.request)
        .then(res => {
          if (res.ok && res.status !== 206) {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => cached)
      return cached || network
    })
  )
})
