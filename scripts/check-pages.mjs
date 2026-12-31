import { quiet, quietMedia } from './quiet-media.mjs'
// Production smoke test with an isolated, unauthenticated touch context.
import { chromium, expect } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const online = 'https://sameliya.github.io/hiyori-nihongo/'
const base = process.argv[2] || online
const location = new URL(base)
const local = location.protocol === 'http:' && location.hostname === '127.0.0.1'
assert((base === online || local) && base.endsWith('/'))
const key = 'hiyori.v1' + (location.pathname === '/' ? '' : ':' + location.pathname)
const proof = local ? 'docs/rework/local-pages-' : 'docs/rework/pages-'
const version = JSON.parse(readFileSync('docs/rework/delivery.json', 'utf8')).version
const browser = await chromium.launch(quiet ? { args: ['--mute-audio', '--disable-audio-output'] } : {})
const context = await browser.newContext({
  locale: 'zh-CN',
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})
const result = {
  media: quiet ? 'simulated' : 'native',
  base,
  version,
  checked: new Date().toISOString(),
  initialCookies: (await context.cookies()).length,
  requests: [],
  heard: [],
  errors: [],
  passed: false,
}
await quietMedia(context)
const page = await context.newPage()
page.setDefaultTimeout(19000)
const shot = (name) =>
  page.screenshot({
    path: proof + name + '.jpg',
    type: 'jpeg',
    quality: 68,
    scale: 'css',
    animations: 'disabled',
  })
context.on('request', (r) => {
  // Opening settings checks for a relay with a same-origin HEAD only on loopback.
  if (local && r.url() === base && r.method() === 'HEAD') return
  if (r.url().startsWith('http') && (!r.url().startsWith(base) || r.method() !== 'GET'))
    result.errors.push('External request or write: ' + new URL(r.url()).pathname)
})
context.on('response', (r) => {
  if (r.url().startsWith('http')) {
    const u = new URL(r.url())
    result.requests.push({
      method: r.request().method(),
      path: u.pathname,
      status: r.status(),
      worker: r.fromServiceWorker(),
    })
    if (r.status() >= 400) result.errors.push(r.status() + ' ' + u.pathname)
  }
})
page.on('pageerror', (e) => result.errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error') result.errors.push(m.text().slice(0, 180))
})
await page.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play
  window.voices = []
  window.rejections = []
  addEventListener('unhandledrejection', (e) => window.rejections.push(String(e.reason)))
  HTMLMediaElement.prototype.play = function (...args) {
    this.addEventListener(
      'playing',
      () => window.voices.push({ blob: this.currentSrc.startsWith('blob:'), duration: this.duration }),
      { once: true },
    )
    return play.apply(this, args)
  }
})
const hear = async (el, name) => {
  const n = await page.evaluate(() => window.voices.length)
  await el.tap()
  await page.waitForFunction((n) => window.voices.length > n, n)
  const clip = await page.evaluate(() => window.voices.at(-1))
  assert(clip.blob && Number.isFinite(clip.duration) && clip.duration > 0.15)
  result.heard.push({ name, ...clip })
}
const click = (name) => page.getByRole('button', { name, exact: true }).first().tap()
try {
  await page.goto(base)
  await expect(page.locator('.starter-strip button')).toHaveCount(3)
  await page.waitForSelector('.status-dot.ready')
  await page.waitForFunction(async (id) => (await caches.keys()).some((k) => k.endsWith(id)), version)
  assert.equal(result.requests.filter((x) => x.path.includes('/voice/')).length, 0)
  await page.locator('.start-known').tap()
  await hear(page.locator('.word-card .sound').first(), '第 01 站词头')
  await page.goto(base + '#lesson/95/3')
  await page.locator('.reading [data-word="録音"]').first().tap()
  await page.waitForSelector('.dictionary .example rt')
  await page.getByLabel('查词内容').focus()
  await shot('dictionary')
  await hear(page.locator('.dictionary .word-card .word-actions .sound').first(), '録音')
  await hear(page.locator('.dictionary .word-card .example .sound').first(), '録音例句')
  await click('加入生词本')
  await page.waitForSelector('.modal-status')
  await click('关闭')
  await click('看长句解析')
  assert.equal(await page.locator('.parsed .outer').count(), 2)
  await page.goto(base + '#sound-laws')
  await page.getByLabel('查找词语').fill('出発')
  await hear(page.getByRole('button', { name: '听出発的读音' }), '汉字音读（出発）')
  await page.goto(base + '#contrast')
  await expect(page.locator('.compare-card h2')).toHaveText('手紙')
  await hear(page.getByRole('button', { name: '听例句' }), '中日同形词（手紙例句）')
  await page.goto(base + '#exam/N1')
  await page.locator('.exam-start').waitFor()
  await hear(page.getByRole('button', { name: '考前试音' }), 'N1 试音')
  await click('更多')
  await page.getByRole('button', { name: /设置与 AI/ }).tap()
  await page.getByLabel('旅行者昵称').waitFor()
  const modelOptions = page.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await modelOptions.isVisible()) await modelOptions.tap()
  result.direct = await page.locator('.web-presets button').allTextContents()
  assert.deepEqual(result.direct, ['OpenAI', 'DeepSeek', 'Gemini', 'OpenRouter'])
  await page.locator('dialog .modal-body').evaluate((el) => {
    el.scrollTop = 0
  })
  await shot('settings')
  await click('关闭')
  await click('关闭')
  assert.deepEqual(await page.evaluate(() => window.rejections), [])
  await page.goto(base + 'open.html?v=' + version + '#lesson/95/3')
  await page.waitForSelector('.reading')
  result.entry = page.url()
  await page.waitForLoadState('networkidle')
  const count = result.requests.length
  await context.setOffline(true)
  await page.reload()
  await page.locator('.reading [data-word="録音"]').first().tap()
  const first = page.locator('.dictionary .word-card').first()
  await expect(first.getByRole('button', { name: '已加入生词本' })).toBeVisible()
  await hear(first.locator('.word-actions .sound').first(), '断网刷新后重播')
  result.offline = await page.evaluate(
    (name) => ({
      online: navigator.onLine,
      title: document.title,
      unhandled: window.rejections,
      key: !!localStorage.getItem(name),
    }),
    key,
  )
  result.offlineNetwork = result.requests.slice(count).filter((r) => !r.worker)
  assert.equal(result.offline.online, false)
  assert.equal(result.offline.key, true)
  assert.deepEqual(result.offlineNetwork, [])
  assert.deepEqual(result.offline.unhandled, [])
  assert.deepEqual(result.errors, [])
  result.passed = true
  console.log({
    status: result.passed,
    recordings: result.heard.length,
    offline: result.offline,
    errors: result.errors,
  })
} finally {
  writeFileSync(proof + 'smoke.json', JSON.stringify(result, null, 2) + '\n')
  await browser.close()
}
