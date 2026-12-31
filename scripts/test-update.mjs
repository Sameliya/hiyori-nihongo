import { quiet, quietMedia } from './quiet-media.mjs'
// Test an actual Vite rebuild without modifying the writer's workspace or the published dist.
import { appIcons } from './app-icons.mjs'
import { build } from 'vite'
import { createServer } from 'node:http'
import { readFileSync, existsSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { makeShell, shellNotices } from './shell.mjs'
const root = resolve('dist'),
  tmp = resolve('.scratch/css-rebuild')
const css = '.ticket{--update-check:revised}'
let changed = 0
await build({
  logLevel: 'error',
  build: { outDir: tmp, sourcemap: false },
  plugins: [
    {
      name: 'css-change-probe',
      enforce: 'pre',
      transform(text, id) {
        if (id.endsWith('/src/base.css')) {
          changed++
          return text + '\n' + css + '\n'
        }
      },
    },
  ],
})
assert.equal(changed, 1)
mkdirSync(resolve(tmp, 'icons'), { recursive: true })
mkdirSync(resolve(tmp, 'licenses/kanjivg'), { recursive: true })
for (const p of ['hiyori.svg', 'manifest.webmanifest', ...appIcons, ...shellNotices])
  copyFileSync(resolve(root, p), resolve(tmp, p))
const html = readFileSync(resolve(root, 'index.html'), 'utf8')
const meta = html.match(/content="\.\/(data\/catalog-[a-f0-9]+\.json)"/)[1]
const after = makeShell(tmp, meta)
const before = JSON.parse(
  readFileSync(resolve(root, 'sw.js'), 'utf8').split('\n')[0].split('shell=')[1].slice(0, -1),
)
const diff = Object.keys(after.shell).filter((f) => before[f] !== after.shell[f])
assert.equal(
  diff.length,
  2,
  'Rebuild changed more than an HTML entry and one CSS file: ' + diff.join(','),
)
assert(diff.some((f) => f.endsWith('.css')))
const entries = []
const type = {
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}
let updated = false
const server = createServer((req, res) => {
  const sock = req.socket
  let base = sock.bytesWritten
  if (!res.socket)
    res.once('socket', () => {
      base = sock.bytesWritten
    })
  res.on('finish', () =>
    entries.push({ url: req.url, code: res.statusCode, bytes: sock.bytesWritten - base }),
  )
  const url = new URL(req.url, 'http://localhost')
  const name = url.pathname.slice(1) || 'index.html'
  const file = updated && existsSync(resolve(tmp, name)) ? resolve(tmp, name) : resolve(root, name)
  if (!(file.startsWith(tmp + sep) || file.startsWith(root + sep)) || !existsSync(file)) {
    res.writeHead(404)
    res.end()
    return
  }
  const ext = extname(file)
  let body = readFileSync(file)
  if (['.html', '.js', '.css', '.svg', '.json', '.webmanifest'].includes(ext)) {
    body = gzipSync(body, { level: 4 })
    res.setHeader('Content-Encoding', 'gzip')
  }
  res.setHeader('Content-Length', body.length)
  res.setHeader('Content-Type', type[ext] || 'application/octet-stream')
  res.setHeader(
    'Cache-Control',
    /^(?:art|voice|data|assets)\//.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache',
  )
  res.end(body)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port + '/'
const browser = await chromium.launch()
const totals = (rows) => rows.reduce((s, r) => s + r.bytes, 0)
const info = {
  media: quiet ? 'simulated' : 'native',
  sourceLine: css,
  changed: diff,
  shellBytes: after.size,
  errors: [],
}
try {
  const ctx = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await quietMedia(ctx)
  const page = await ctx.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => info.errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') info.errors.push(m.text())
  })
  await page.addInitScript(() => {
    window.played = []
    document.addEventListener('playing', (e) => window.played.push(e.target.currentSrc), true)
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('playing', () => window.played.push(this.currentSrc), { once: true })
      return play.call(this)
    }
  })
  await page.goto(origin)
  await page.waitForSelector('.start-known')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.waitForLoadState('networkidle')
  assert(!entries.some((r) => r.url.startsWith('/voice/')))
  entries.length = 0
  await page.getByRole('button', { name: '从第 1 站出发 已经认识假名', exact: true }).tap()
  await page.locator('.word-card').first().locator('button.sound').first().click()
  await page.waitForFunction(() => window.played.some((url) => url.startsWith('blob:')))
  info.word = { bytes: totals(entries), requests: entries.splice(0) }
  assert.equal(info.word.requests.filter((r) => /^\/voice\/a-.*\.pack$/.test(r.url)).length, 1)
  assert.equal(info.word.requests.filter((r) => /^\/data\/v\d+-.*\.pack$/.test(r.url)).length, 1)
  assert(info.word.bytes < 90000)
  await page.locator('.learn-continue').tap()
  await page.waitForURL(origin + '#adventure/1')
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem('hiyori.v1') || '{}').steps?.['1']?.includes('新知'),
  )
  const progress = () =>
    page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('hiyori.v1'))
      return { steps: p.steps, cards: Object.keys(p.cards).sort(), log: p.log, awards: p.awards }
    })
  const learned = await progress()
  assert(learned.cards.length > 0)
  await page.goto(origin + '#map')
  await page.locator('.downloads.compact button').click()
  await page.locator('.downloads.compact button:disabled').waitFor({ timeout: 30000 })
  info.region = {
    count: entries.length,
    bytes: totals(entries),
    packs: entries.filter((r) => /^\/voice\/a-.*\.pack$/.test(r.url)).length,
  }
  assert(info.region.packs > 0 && info.region.bytes < 13000000)
  const media = () =>
    page.evaluate(async () => {
      const keys = await caches.keys()
      const urls = []
      for (const k of keys.filter((k) => k.endsWith(':audio') || k.endsWith(':art'))) {
        for (const req of await (await caches.open(k)).keys()) urls.push(new URL(req.url).pathname)
      }
      return urls.sort()
    })
  const beforeURLs = await media()
  info.savedMedia = beforeURLs.length
  entries.length = 0
  updated = true
  await page.evaluate(async (id) => {
    const reg = await navigator.serviceWorker.ready
    const controlled = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('No acknowledgement of updated worker')), 6000)
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        const worker = navigator.serviceWorker.controller,
          port = new MessageChannel()
        port.port1.onmessage = (event) => {
          if (event.data !== 'hiyori-' + id) return
          const done = () => {
            if (worker.state === 'activated') {
              clearTimeout(timer)
              resolve(true)
              port.port1.close()
            }
          }
          worker.addEventListener('statechange', done)
          done()
        }
        worker.postMessage('hiyori-version', [port.port2])
      })
    })
    await reg.update()
    return controlled
  }, after.version)
  info.transition = await page.evaluate(async () => {
    const snapshots = []
    for (const n of await caches.keys()) {
      if (n.includes('shell')) {
        const resp = await (await caches.open(n)).match('./index.html')
        snapshots.push({ n, css: (await resp?.text())?.match(/(?:style|index)-[\w-]+\.css/)[0] })
      }
    }
    return snapshots
  })
  const nav = await page.reload()
  info.served = {
    worker: nav.fromServiceWorker(),
    css: (await nav.text()).match(/(?:style|index)-[\w-]+\.css/)?.[0],
  }
  info.pageSheet = await page.evaluate(() =>
    [...document.styleSheets].map((x) => x.href?.split('/').at(-1)),
  )
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('.ticket') || document.body)
        .getPropertyValue('--update-check')
        .trim() === 'revised',
  )
  await page.waitForSelector('.landscape[src]')
  await page.waitForLoadState('networkidle')
  info.update = { bytes: totals(entries), requests: entries.splice(0) }
  assert(!info.update.requests.some((r) => /\/(?:voice|art)\//.test(r.url) || r.code !== 200))
  assert.deepEqual(await media(), beforeURLs)
  info.beforeOffline = await page.evaluate(async () => ({
    url: location.href,
    cacheNames: (await caches.keys()).map((k) => k.replace(location.origin, '')),
    state: navigator.serviceWorker.controller?.state,
    entry: !!(await caches.match('./index.html')),
  }))
  await ctx.setOffline(true)
  await page.reload()
  const mission = page.locator('.ticket .start-lesson')
  assert.match(await mission.innerText(), /(?:开始|继续)委托/)
  await page.locator('.ticket .ticket-resume').tap()
  await page.waitForURL(origin + '#lesson/1/1')
  await page.locator('.lesson-practice > summary').tap()
  await page.locator('.lesson-path button').first().tap()
  await page.waitForURL(origin + '#lesson/1/0')
  await page.locator('.word-card').first().locator('button.sound').first().click()
  await page.waitForFunction(() => window.played.some((url) => url.startsWith('blob:')))
  await page.goto(origin + '#lesson/15/1')
  await page.waitForFunction(
    () =>
      document.querySelector('.unit')?.key ||
      document.querySelector('.unit .mask-wave') ||
      document.querySelector('.unit .dialogue') ||
      document.querySelector('.unit')?.textContent?.includes('听写'),
  )
  info.offline = {
    resumedStep: '听力',
    wordEvent: quiet ? 'simulated' : 'native',
    day15: await page
      .locator('.unit')
      .innerText()
      .then((s) => s.slice(0, 65)),
    requests: entries.splice(0),
  }
  assert(!info.offline.requests.length)
  assert.deepEqual(await progress(), learned)
  info.offline.progress = { unchanged: true, cards: learned.cards.length, steps: learned.steps }
  assert(!info.errors.length, info.errors.join('\n'))
  console.log(JSON.stringify(info, null, 2))
} catch (err) {
  info.lastRequests = entries.slice(-10)
  throw err
} finally {
  writeFileSync('docs/rework/update.json', JSON.stringify(info, null, 2) + '\n')
  await browser.close()
  server.close()
  server.closeAllConnections()
}
