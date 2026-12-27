const namespace="hiyori-site:"+self.registration.scope+":";
const version=namespace+"d0a2d412471fc809";
const assets=["art/chubu-square.webp","art/chubu.webp","art/haru.webp","art/kansai-square.webp","art/kansai.webp","art/kanto-square.webp","art/kanto.webp","art/kyushu-square.webp","art/kyushu.webp","art/tokyo-square.webp","art/tokyo.webp","assets/audio-course-CFxgriFR.js","assets/audio-reference-CI0i9xQu.js","assets/index-BcEKj215.css","assets/index-CsErNMKX.js","assets/learning-DLhOyb19.js","assets/react-BYqCGoBQ.js","assets/strokes-BZreEDmr.js","credits.txt","dictionary.json","fonts/HiyoriJP.woff2","fonts/HiyoriSC.woff2","fonts/HiyoriTitle.woff2","fonts/OFL.txt","furigana.json","glossary.json","hiyori.svg","index.html","library.json","manifest.webmanifest","voice/cue.pack","voice/day1.pack","voice/day10.pack","voice/day2.pack","voice/day3.pack","voice/day4.pack","voice/day5.pack","voice/day6.pack","voice/day7.pack","voice/day8.pack","voice/day9.pack","voice/examN1.pack","voice/examN2.pack","voice/examN3.pack","voice/examN4.pack","voice/examN5.pack","voice/gloss.pack","voice/kana.pack","voice/kanji.pack","voice/n1-listening.mp3","voice/pitch.pack","voice/talk.pack","voice/travel.pack"].map(p=>new URL(p,self.registration.scope).href);
/* global version, assets */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      // Add in small groups so the browser needn't keep every narration in flight.
      for (let i = 0; i < assets.length; i += 5) {
        await cache.addAll(assets.slice(i, i + 5).map((s) => new Request(s, { cache: 'reload' })))
      }
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((k) => k.startsWith(namespace) && k !== version)
      await Promise.all(old.map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  const target = url.origin + url.pathname
  const key = target === self.registration.scope ? self.registration.scope + 'index.html' : target
  if (!assets.includes(key)) return
  event.respondWith(
    (async () => {
      const cached = await (await caches.open(version)).match(key)
      return cached || fetch(req)
    })(),
  )
})
