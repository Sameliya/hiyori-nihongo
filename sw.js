const version="hiyori-4d76724aad06a368",shell={"assets/HiyoriJP-cQNv7w6u.woff2":"d78311b58a30334b","assets/HiyoriSC-amdS1X4v.woff2":"a3eb469560b3f5f1","assets/HiyoriTitle-QsnW5FYe.woff2":"f66151171653133e","assets/index-fjJdQ2fp.css":"8940b62d2d09f2af","assets/learning-BefZANRe.js":"4d9ac05e765802ab","assets/main-ff19eeaed7d349ca.js":"ff19eeaed7d349ca","assets/react-BYqCGoBQ.js":"76131a8fdd07de85","assets/strokes-BZreEDmr.js":"83511a655869c3ff","hiyori.svg":"3cd8b67bf3be2b3b","index.html":"eae4c72115cdd941","manifest.webmanifest":"443eb14ae59c3fdb"};
/* global version, shell */
const scope = self.registration.scope
const prefix = 'hiyori-shell:' + scope + ':'
const current = prefix + version
const absolute = (file) => new URL(file, scope).href
const runtime = (type) => 'hiyori-runtime:' + scope + ':' + type
const entry = (file) => (file === 'index.html' ? scope : absolute(file))
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      const prior = (await caches.keys()).filter((k) => k.startsWith(prefix) && k !== current)
      // Only content-named files can be copied without revalidation.
      const jobs = Object.keys(shell)
      async function prepare() {
        while (jobs.length) {
          const file = jobs.shift(),
            url = absolute(file)
          let response
          if (file.startsWith('assets/')) {
            for (const name of prior) {
              response = await caches.match(url, { cacheName: name })
              if (response) break
            }
          }
          if (!response)
            response = await fetch(entry(file), {
              cache: file.startsWith('assets/') ? 'force-cache' : 'no-cache',
            })
          if (response.status !== 200 || response.redirected) throw Error('Shell unavailable: ' + file)
          const buffer = await response.clone().arrayBuffer()
          const bytes = await crypto.subtle.digest('SHA-256', buffer)
          const hash = Array.from(new Uint8Array(bytes).slice(0, 8), (n) =>
            n.toString(16).padStart(2, '0'),
          ).join('')
          if (hash !== shell[file]) throw Error('Mixed shell version: ' + file)
          await cache.put(url, response)
        }
      }
      try {
        await Promise.all(Array.from({ length: 4 }, prepare))
      } catch (e) {
        await caches.delete(current)
        throw e
      }
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      const before = 'hiyori-site:' + scope + ':'
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
        // Migrate the previous monolithic release just once. It did not share the
        // new content-addressed packs. Unchanged artwork can keep its bytes.
        if (
          key.startsWith(before) ||
          (new URL(scope).pathname === '/' && /^hiyori-[0-9a-f]{16}$/.test(key))
        ) {
          const old = await caches.open(key)
          for (const request of await old.keys()) {
            const path = request.url.slice(scope.length)
            if (!/^art\/[\w-]+\.webp$/.test(path)) continue
            try {
              const res = await old.match(request)
              const bytes = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer())
              const id = Array.from(new Uint8Array(bytes).slice(0, 8), (n) =>
                n.toString(16).padStart(2, '0'),
              ).join('')
              await (
                await caches.open(runtime('art'))
              ).put(absolute(path.replace('.webp', '-' + id + '.webp')), res)
            } catch {
              /* optional, never discard progress when storage is full */
            }
          }
          await caches.delete(key)
        }
      }
    })(),
  )
})
const inflight = new Map()
async function readOnce(req, name) {
  const cache = await caches.open(name).catch(() => null)
  const hit = await cache?.match(req)
  if (hit) return hit
  let loading = inflight.get(req.url)
  if (!loading) {
    loading = (async () => {
      const res = await fetch(req)
      if (res.status === 200 && !res.redirected && cache)
        await cache.put(req, res.clone()).catch(() => {})
      return res
    })().finally(() => inflight.delete(req.url))
    inflight.set(req.url, loading)
  }
  return (await loading).clone()
}
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(scope) || req.headers.has('Range')) return
  const file = req.url.slice(scope.length).split(/[?#]/)[0] || 'index.html'
  if (Object.hasOwn(shell, file)) {
    event.respondWith(
      caches.match(absolute(file), { cacheName: current }).then((hit) => hit || fetch(req)),
    )
    return
  }
  const match = /^(art|voice|data)\/[\w-]+-[0-9a-f]{16}\.(?:pack|mp3|webp|json)$/.exec(file)
  if (!match || req.url.includes('?')) return
  event.respondWith(
    readOnce(req, runtime(match[1] === 'voice' ? 'audio' : match[1])).catch(
      () => new Response('Offline', { status: 503 }),
    ),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'hiyori-version') event.ports[0]?.postMessage(version)
})
