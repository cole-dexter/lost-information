// "build" is inserted by offline.mjs. Only installed at a visitor's request.
const prefix = 'lost-info-v1-'
const cacheName = prefix + build.version
const allowed = new Set(build.urls)
// Fetch integrity makes each addAll batch fail together if the deployment
// changes mid-install. A failed update leaves the active collection untouched.
const reload = (url) =>
  new Request(url, {
    cache: 'reload',
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    integrity: build.integrity[url],
  })

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(cacheName)
        await cache.addAll(build.urls.map(reload))
      } catch (e) {
        await caches.delete(cacheName)
        throw e
      }
    })(),
  )
})

async function valid(path, response) {
  if (!response?.ok || response.redirected) return false
  const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer())
  return `sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}` === build.integrity[path]
}

// The browser can evict cached entries while retaining the registration. Only
// the active worker knows the exact URL list for its version of the museum.
async function checkCollection(repair) {
  if (!repair && !(await caches.has(cacheName))) return false
  const cache = await caches.open(cacheName)
  const missing = []
  for (let i = 0; i < build.urls.length; i += 4) {
    const paths = build.urls.slice(i, i + 4)
    const checks = await Promise.all(
      paths.map(async (path) => valid(path, await cache.match(path, { ignoreVary: true }))),
    )
    missing.push(...paths.filter((_, j) => !checks[j]))
    if (missing.length && !repair) return false
  }
  if (missing.length === 0) return true
  await cache.addAll(missing.map(reload))
  return true
}

self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (
    !port ||
    event.origin !== self.location.origin ||
    !['museum-check', 'museum-repair'].includes(event.data)
  )
    return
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
    request.headers.has('Range') ||
    url.origin !== self.location.origin ||
    url.search ||
    !allowed.has(path)
  )
    return
  // Module and font fetches may carry a different Origin header than the
  // installation request. Every item on this same-origin allowlist is a single
  // public static file with no user-specific variation.
  event.respondWith(
    caches.match(index ? '/' : request, { cacheName, ignoreVary: true }).then(async (hit) => {
      if (hit && (await valid(path, hit.clone()))) return hit
      return fetch(reload(path))
    }),
  )
})
