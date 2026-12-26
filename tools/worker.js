// "build" is inserted by offline.mjs. Only installed at a visitor's request.
const prefix = 'lost-info-v1-'
const cacheName = prefix + build.version
const allowed = new Set(build.urls)

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(build.urls.map((url) => new Request(url, { cache: 'reload' }))),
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
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.search ||
    !allowed.has(url.pathname)
  )
    return
  event.respondWith(caches.match(request, { cacheName }).then((hit) => hit ?? fetch(request)))
})
