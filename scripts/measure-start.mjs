// Count every response on the wire, even worker requests outside the page's CDP target.
import { Server } from 'node:http'
import { chromium } from '@playwright/test'
import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const baseline = process.argv.includes('--baseline')
const returning = process.argv.includes('--resume')
if (baseline && existsSync('docs/rework/before.json'))
  throw Error('Do not overwrite the original 55-file baseline.')
const port = (process.env.HIYORI_PORT = '5318')
const responses = []
let server
const original = Server.prototype.emit
Server.prototype.emit = function (type, ...args) {
  if (type === 'listening') server = this
  if (type === 'request') {
    const [req, res] = args,
      socket = res.socket,
      initial = socket.bytesWritten
    res.once('finish', () =>
      responses.push({
        url: req.url,
        method: req.method,
        code: res.statusCode,
        bytes: socket.bytesWritten - initial,
        body: Number(res.getHeader('Content-Length') || 0),
      }),
    )
  }
  return original.call(this, type, ...args)
}
await import('./serve.mjs')
if (!server) await new Promise((resolve) => setImmediate(resolve))
const browser = await chromium.launch()
const results = []
try {
  let storageState
  if (returning) {
    const creating = await browser.newContext()
    const learner = await creating.newPage()
    await learner.goto('http://127.0.0.1:' + port + '/#lesson/95/3')
    await learner.waitForSelector('.reading')
    await learner.waitForFunction(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}').day === 95)
    storageState = await creating.storageState()
    await creating.close()
  }
  for (const [width, height] of baseline
    ? [[390, 844]]
    : [
        [1440, 900],
        [390, 844],
        [320, 568],
      ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      storageState,
      isMobile: width < 500,
      hasTouch: width < 500,
      locale: 'zh-CN',
    })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    responses.length = 0
    const start = performance.now()
    await page.goto('http://127.0.0.1:' + port + '/')
    await page.locator('.ticket .start-lesson').waitFor({ timeout: 15000 })
    await page.locator('.landscape[src]').waitFor()
    await page.locator('.pin-shiba[src]').waitFor()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((i) => i.decode()))
    })
    const interactiveMs = Math.round(performance.now() - start)
    const cachesInfo = await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      const out = []
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        const files = (await cache.keys()).map((k) => new URL(k.url).pathname)
        out.push({ name, files })
      }
      return out
    })
    await page.waitForLoadState('networkidle')
    const record = {
      width,
      height,
      selected: await page.locator('.ticket-ordinal').innerText(),
      interactiveMs,
      settledMs: Math.round(performance.now() - start),
      wire: responses.reduce((s, r) => s + r.bytes, 0),
      bodies: responses.reduce((s, r) => s + r.body, 0),
      errors,
      cachesInfo,
      requests: [...responses],
    }
    results.push(record)
    console.log(
      width,
      JSON.stringify({
        wire: record.wire,
        bodies: record.bodies,
        interactiveMs,
        settledMs: record.settledMs,
        errors,
        n: responses.length,
      }),
    )
    mkdirSync('docs/rework', { recursive: true })
    writeFileSync(
      'docs/rework/' + (baseline ? 'before' : returning ? 'resumed' : 'cold') + '.json',
      JSON.stringify(results, null, 2) + '\n',
    )
    await ctx.close()
    if (!baseline) {
      assert.equal(errors.length, 0)
      assert(record.selected.includes(returning ? '第 95 课' : '第 01 课'))
      const fetched = responses.filter((r) => r.url.startsWith('/data/lesson-'))
      assert.equal(fetched.length, 1)
      assert(fetched[0].url.startsWith('/data/lesson-' + (returning ? 95 : 1) + '-'))
      assert(
        !responses.some(
          (r) =>
            r.code >= 400 ||
            /\.pack|n1-listening|\/(library|furigana|glossary|dictionary)\.json/.test(r.url),
        ),
      )
      assert(record.wire <= 2000000, 'cold wire budget')
    }
  }
} finally {
  Server.prototype.emit = original
  await browser.close()
  server.close()
  server.closeAllConnections()
}
