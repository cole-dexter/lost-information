// "build" is inserted by offline.mjs. Only installed at a visitor's request.
const prefix = 'lost-info-v1-'
const cacheName = prefix + build.version
const allowed = new Set(build.urls)
const reload = (url) => new Request(url, { cache: 'reload' })

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(build.urls.map(reload))))
})

// The browser can evict cached entries while retaining the registration. Only
// the active worker knows the exact URL list for its version of the museum.
async function checkCollection(repair) {
  if (!repair && !(await caches.has(cacheName))) return false
  const cache = await caches.open(cacheName)
  const present = new Set((await cache.keys()).map((request) => request.url))
  const missing = build.urls.filter((path) => !present.has(self.location.origin + path))
  if (missing.length === 0) return true
  if (!repair) return false
  await cache.addAll(missing.map(reload))
  return true
}

self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (!port || !['museum-check', 'museum-repair'].includes(event.data)) return
  event.waitUntil(
    checkCollection(event.data === 'museum-repair').then(
      (ok) => port.postMessage(ok),
      () => port.postMessage(false),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  const index = request.mode === 'navigate' && url.pathname === '/index.html'
  const path = index ? '/' : url.pathname
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.search ||
    !allowed.has(path)
  )
    return
  // Module and font fetches may carry a different Origin header than the
  // installation request. Every item on this same-origin allowlist is a single
  // public static file with no user-specific variation.
  event.respondWith(
    caches
      .match(index ? '/' : request, { cacheName, ignoreVary: true })
      .then((hit) => hit ?? fetch(request)),
  )
})
