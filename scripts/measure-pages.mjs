import { quietMedia } from './quiet-media.mjs'
/** Logged-out Chromium profile, no network interception or injected responses.
 * Count socket input across the whole browser, including install-time worker
 * fetches. Keep the in-page transfer size separately so a cache hit, TLS or SW
 * request cannot be mistaken for data sent to the renderer.
 */
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
const base = process.argv[2] || 'https://sameliya.github.io/hiyori-nihongo/'
const url = new URL(base)
assert(url.href === 'https://sameliya.github.io/hiyori-nihongo/' || url.hostname === '127.0.0.1')
const local = url.hostname === '127.0.0.1'
const out = local ? '.scratch/net-smoke' : 'docs/rework'
mkdirSync(out, { recursive: true })
mkdirSync('.scratch', { recursive: true })
const log = resolve('.scratch/pages-wire-' + process.pid + '.json')
const profile = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  locale: 'zh-CN',
}
const expected = readFileSync('dist/sw.js', 'utf8').match(/version="(hiyori-[a-f0-9]+)"/)[1]
const report = {
  url: base,
  expected,
  checked: new Date().toISOString(),
  guest: true,
  profile,
  requests: [],
  errors: [],
  passed: false,
}
const save = () => writeFileSync(out + '/pages-network.json', JSON.stringify(report, null, 2) + '\n')
const browser = await chromium.launch({
  args: [
    '--disable-quic',
    '--disable-background-networking',
    '--log-net-log=' + log,
    '--net-log-capture-mode=Default',
  ],
})
const context = await browser.newContext(profile)
await quietMedia(context)
const p = await context.newPage()
report.browser = browser.version()
report.initialCookies = (await context.cookies()).length
const cdp = await context.newCDPSession(p)
const pageBytes = new Map(),
  requests = new Map()
await cdp.send('Network.enable')
cdp.on('Network.requestWillBeSent', (m) => {
  if (m.request.url.startsWith(base)) requests.set(m.requestId, m.request.url.slice(base.length) || '/')
})
cdp.on('Network.loadingFinished', (m) => {
  if (requests.has(m.requestId))
    pageBytes.set(m.requestId, { path: requests.get(m.requestId), bytes: m.encodedDataLength })
})
p.on('console', (m) => {
  if (m.type() === 'error') report.errors.push(m.text().slice(0, 200))
})
p.on('pageerror', (e) => report.errors.push(e.message))
context.on('requestfailed', (r) => {
  if (r.url().startsWith('http'))
    report.errors.push(r.failure()?.errorText + ' ' + new URL(r.url()).pathname)
})
context.on('response', (r) => {
  if (!r.url().startsWith('http')) return
  const u = new URL(r.url()),
    record = {
      host: u.host,
      path: u.pathname,
      status: r.status(),
      workerInitiated: !!r.request().serviceWorker(),
      fromWorker: r.fromServiceWorker(),
    }
  report.requests.push(record)
  if (r.status() >= 400) report.errors.push(r.status() + ' ' + u.pathname)
})
p.setDefaultTimeout(24000)
await p.addInitScript(() => {
  window.performanceMarks = {}
  window.unhandled = []
  addEventListener('unhandledrejection', (e) => window.unhandled.push(String(e.reason).slice(0, 160)))
  if (PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')) {
    new PerformanceObserver((list) => {
      window.performanceMarks.lcp = list.getEntries().at(-1)?.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  }
})
try {
  const started = performance.now()
  const nav = await p.goto(base, { waitUntil: 'domcontentloaded' })
  assert(nav?.ok())
  report.status = nav.status()
  await p.locator('.journal-action').waitFor()
  await p.locator('.journal-photo img[src]').waitFor()
  for (const choice of ['zero', 'known', 'placed'])
    await p.locator('.starter-strip .start-' + choice).waitFor()
  await p.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((i) => i.decode()))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  report.mapReadyMs = Math.round(performance.now() - started)
  await p.waitForFunction(
    async (id) =>
      (await caches.keys()).some((k) => k.endsWith(':' + id)) &&
      navigator.serviceWorker.controller?.state === 'activated',
    expected,
  )
  report.workerReadyMs = Math.round(performance.now() - started)
  await p.waitForLoadState('networkidle')
  report.settledMs = Math.round(performance.now() - started)
  Object.assign(
    report,
    await p.evaluate(async () => {
      const nav = performance.getEntriesByType('navigation')[0],
        res = performance.getEntriesByType('resource')
      const names = await caches.keys()
      const key = names.find((k) => k.startsWith('hiyori-shell:'))
      const shell = (await (await caches.open(key)).keys()).map((i) => new URL(i.url).pathname)
      return {
        unhandled: window.unhandled,
        width: innerWidth,
        height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        ttfbMs: Math.round(nav.responseStart),
        loadMs: Math.round(nav.loadEventEnd),
        fcpMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
        lcpMs: Math.round(window.performanceMarks.lcp || 0),
        cachedShell: shell,
        timingBytes: [nav, ...res].reduce((n, r) => n + r.transferSize, 0),
        catalog: document.querySelector('[name=hiyori-catalog]').content,
        title: document.title,
        buttons: document.querySelectorAll('.main-nav button').length,
        resourceTiming: [nav, ...res]
          .filter((r) => r.name.startsWith('http'))
          .map((i) => ({
            path: new URL(i.name).pathname,
            bytes: i.transferSize,
            encoded: i.encodedBodySize,
            ms: Math.round(i.duration),
          })),
      }
    }),
  )
  await p.screenshot({
    path: out + '/pages-guest-390.jpg',
    type: 'jpeg',
    quality: 68,
    scale: 'css',
    animations: 'disabled',
  })
  report.cdpPage = [...pageBytes.values()]
  report.cdpBytes = report.cdpPage.reduce((n, e) => n + e.bytes, 0)
  assert.equal(report.initialCookies, 0)
  assert.equal(report.width, 390)
  assert.equal(report.scrollWidth, 390)
  assert.equal(report.buttons, 4)
  assert(
    !report.requests.some((r) =>
      /\/voice\/|\/(?:library|dictionary|glossary|furigana)\.json$/.test(r.path),
    ),
  )
  assert.equal(
    report.cachedShell.length,
    Object.keys(
      JSON.parse(readFileSync('dist/sw.js', 'utf8').split('\n')[0].split('shell=')[1].slice(0, -1)),
    ).length,
  )
  assert.deepEqual(report.unhandled, [])
  assert.deepEqual(report.errors, [])
} finally {
  await browser.close()
  save()
}
if (!existsSync(log)) throw Error('Browser did not produce a transport log')
const netlog = JSON.parse(readFileSync(log, 'utf8'))
const kind = netlog.constants.logEventTypes
const sockets = new Map()
for (const e of netlog.events) {
  if (e.type !== kind.SOCKET_BYTES_RECEIVED) continue
  const key = e.source.id
  sockets.set(key, (sockets.get(key) || 0) + (e.params?.byte_count || 0))
}
report.receivedBySocket = [...sockets.values()]
report.allSocketBytes = report.receivedBySocket.reduce((n, x) => n + x, 0)
report.measure =
  'SOCKET_BYTES_RECEIVED, all connections including install worker and TLS, no QUIC. Page CDP and ResourceTiming shown separately.'
save()
assert(
  report.allSocketBytes > 0 && report.allSocketBytes >= report.cdpBytes * 0.97,
  'Socket accounting incomplete',
)
assert(report.allSocketBytes <= 2000000, 'Exceeded 2 MB')
report.passed = true
save()
unlinkSync(log)
console.log(
  JSON.stringify({
    status: report.status,
    initialCookies: report.initialCookies,
    mapMs: report.mapReadyMs,
    fcp: report.fcpMs,
    lcp: report.lcpMs,
    workerMs: report.workerReadyMs,
    socketBytes: report.allSocketBytes,
    cdpBytes: report.cdpBytes,
    errors: report.errors,
    paths: report.requests.length,
  }),
)
