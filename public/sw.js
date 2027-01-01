const SHELL = 'fb-shell-v1'
const CHAPTERS = 'fb-chapters-v1' // under 500 verses, at most 14 days (api.bible's caching guidance)
const DATA = 'fb-data-v1' // plan, highlights, notes; cleared on sign out
const MAX_VERSES = 499
const MAX_AGE = 14 * 24 * 60 * 60 * 1000

// Save the app's main page and its files as soon as this is installed, so one
// online visit is enough.
async function precache() {
  const cache = await caches.open(SHELL)
  const res = await fetch('/', { cache: 'reload' })
  if (!res.ok || res.redirected) return // not signed in yet
  const html = await res.clone().text()
  await cache.put('/', res)
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\\s]+?\.(?:js|css)/g) || [])]
  await Promise.all(assets.map((a) => cache.add(a).catch(() => {})))
}

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(precache().catch(() => {}))
})
self.addEventListener('activate', (event) => event.waitUntil(clients.claim()))

async function networkFirst(request, name) {
  const cache = await caches.open(name)
  try {
    const res = await fetch(request)
    if (res.ok && !res.redirected) await cache.put(request, res.clone())
    return res
  } catch (e) {
    const hit = await cache.match(request, { ignoreVary: true })
    if (hit) return hit
    throw e
  }
}

// The main page is always stored under '/', however it was opened.
async function page(request) {
  const cache = await caches.open(SHELL)
  try {
    const res = await fetch(request)
    if (res.ok && !res.redirected) await cache.put('/', res.clone())
    return res
  } catch (e) {
    const hit = await cache.match('/', { ignoreVary: true })
    if (hit) return hit
    throw e
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL)
  const hit = await cache.match(request, { ignoreVary: true })
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok || res.type === 'opaque') await cache.put(request, res.clone())
  return res
}

async function trim(cache) {
  let total = 0
  for (const key of (await cache.keys()).reverse()) { // newest first
    const res = await cache.match(key)
    total += Number(res.headers.get('x-verses'))
    if (total > MAX_VERSES || Date.now() - Number(res.headers.get('x-saved')) > MAX_AGE) await cache.delete(key)
  }
}

async function chapter(request) {
  const cache = await caches.open(CHAPTERS)
  await trim(cache)
  try {
    const res = await fetch(request)
    const data = await res.clone().json().catch(() => null)
    if (res.ok && data?.verses?.length) {
      await cache.delete(request)
      await cache.put(request, new Response(JSON.stringify(data), {
        headers: { 'content-type': 'application/json', 'x-verses': String(data.verses.length), 'x-saved': String(Date.now()) },
      }))
      await trim(cache)
    }
    return res
  } catch (e) {
    const hit = await cache.match(request)
    if (hit) return hit
    throw e
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  const own = url.origin === self.location.origin
  if (own && url.pathname === '/api/bible' && url.searchParams.has('chapter')) event.respondWith(chapter(request))
  else if (own && request.mode === 'navigate' && url.pathname === '/') event.respondWith(page(request))
  else if ((own && url.pathname.startsWith('/_next/static/')) || url.hostname.startsWith('fonts.g')) event.respondWith(cacheFirst(request))
  else if (url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/v1/')) event.respondWith(networkFirst(request, DATA))
})

self.addEventListener('push', (event) => {
  const d = event.data ? event.data.json() : {}
  event.waitUntil(self.registration.showNotification(d.title || 'Family Bible', { body: d.body, icon: '/icon.png', data: { url: d.url || '/' } }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url || '/'
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    if (list.length) { list[0].postMessage({ open: url }); return list[0].focus() }
    return clients.openWindow(url)
  }))
})
