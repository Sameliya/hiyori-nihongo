import { quietMedia } from './quiet-media.mjs'
import { firefox } from 'playwright'
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const out = process.argv[2] || 'docs/evidence/railway/map-swap'
mkdirSync(out, { recursive: true })
mkdirSync('.scratch', { recursive: true })
const cache = readFileSync('dist/sw.js', 'utf8').match(/version="([^"]+)"/)[1]
const report = {
  started: new Date().toISOString(),
  release: createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex').slice(0, 16),
  engine: 'Firefox',
  cache,
  errors: [],
  console: [],
  network: [],
  problems: [],
  measurements: [],
  aborted: [],
  passed: false,
}
const ctx = await firefox.launchPersistentContext(mkdtempSync(resolve('.scratch', 'ff-swap-')), {
  headless: true,
  viewport: { width: 1440, height: 960 },
  baseURL: 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198),
})
await quietMedia(ctx)
const p = ctx.pages()[0]
report.version = ctx.browser().version()
p.on('pageerror', (e) => report.errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') report.console.push(m.text())
})
p.on('response', (r) => {
  if (r.status() >= 400) report.network.push([r.status(), r.url()])
})
p.on('requestfailed', (r) => report.aborted.push([r.failure()?.errorText, new URL(r.url()).pathname]))
await p.addInitScript(() => {
  window.bad = []
  addEventListener(
    'error',
    (e) => {
      if (e.target?.tagName === 'IMG') window.bad.push(e.target.src)
    },
    true,
  )
  addEventListener('unhandledrejection', (e) => window.bad.push('Rejected promise'))
  addEventListener('securitypolicyviolation', (e) => window.bad.push(e.effectiveDirective))
})
try {
  await p.goto('/')
  await p.locator('.status-dot.ready').waitFor({ timeout: 45000 })
  assert.deepEqual(await p.evaluate(() => caches.keys()), [cache])
  await ctx.setOffline(true)
  await p.reload()
  await p.locator('.terrain').waitFor()
  report.offline = await p.evaluate(() => !navigator.onLine)
  for (const width of [375, 1366, 320, 716, 390, 1440]) {
    await p.setViewportSize({ width, height: 880 })
    await p.waitForFunction((w) => Boolean(document.querySelector('.compact-chart')) === w < 600, width)
    await p.locator('.landscape').evaluate((im) => im.decode())
    const before = Date.now()
    const metrics = await p.evaluate(async () => {
      const next = () => new Promise((r) => requestAnimationFrame(r))
      const targets = [...document.querySelectorAll('.route-tabs button')]
      const seen = new Set()
      let clicks = 0
      const outcomes = []
      const keys = ['kyushu', 'kansai', 'chubu', 'kanto', 'tokyo']
      const compact = Boolean(document.querySelector('.compact-chart'))
      for (let group = 0; group < 5; group++) {
        const order = [0, 4, 3, 1, 4, 0, 3, 2, 0, 1, 4, 3, 1, 2, 4, 1, 2, 0, 4, 2]
        for (const index of order) {
          const actual = (index + group) % 5
          targets[actual].click()
          clicks++
          await next()
          seen.add(document.querySelector('.landscape').getAttribute('src'))
        }
        const expected = keys[(order.at(-1) + group) % 5] + (compact ? '-square' : '') + '.webp'
        const img = document.querySelector('.landscape')
        const start = performance.now()
        while (
          (!img.complete || !img.currentSrc.endsWith('/' + expected)) &&
          performance.now() - start < 1500
        )
          await next()
        await img.decode()
        outcomes.push({
          expected,
          displayed: img.currentSrc.split('/').at(-1),
          width: img.naturalWidth,
          ms: Math.round(performance.now() - start),
        })
      }
      return { clicks, seen: [...seen], outcomes }
    })
    report.measurements.push({ width, duration: Date.now() - before, ...metrics })
    assert.ok(
      metrics.outcomes.every(
        (o) => o.expected === o.displayed && o.width === (width < 600 ? 1440 : 2160),
      ),
    )
    assert.equal(metrics.seen.length, 5)
  }
  report.problems = await p.evaluate(() => window.bad)
  assert.ok(report.offline)
  assert.equal(
    report.measurements.reduce((a, b) => a + b.clicks, 0),
    600,
  )
  assert.deepEqual(report.network, [])
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.problems, [])
  assert.deepEqual(report.console, [])
  assert.deepEqual(report.aborted, [])
  report.passed = true
} finally {
  report.finished = new Date().toISOString()
  console.log(
    JSON.stringify({
      passed: report.passed,
      clicks: report.measurements.reduce((n, o) => n + o.clicks, 0),
      aborted: report.aborted.length,
      failed: report.network.length,
      console: report.console.length,
      uncaught: report.errors.length,
      img: report.problems.length,
    }),
  )
  writeFileSync(out + '/rapid.json', JSON.stringify(report, null, 2) + '\n')
  await ctx.close()
}
