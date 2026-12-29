import { quietMedia } from './quiet-media.mjs'
/** Compare the previous and current offline cache at one origin in an isolated Chromium profile. */
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const prior = process.argv[2]
if (!prior) throw Error('Pass the root of a verified, previously built v1 project')
const version = (root) =>
  createHash('sha256')
    .update(readFileSync(join(root, 'dist/sw.js')))
    .digest('hex')
    .slice(0, 16)
const key = (root) => readFileSync(join(root, 'dist/sw.js'), 'utf8').match(/version="([^"]+)"/)[1]
const dir = process.argv[3] || 'docs/evidence/railway/upgrade'
mkdirSync(dir, { recursive: true })
const evidence = {
  before: version(prior),
  after: version('.'),
  oldCache: key(prior),
  newCache: key('.'),
  started: new Date().toISOString(),
  errors: [],
}
const expectedServer =
  process.env.HIYORI_PREVIOUS_SERVER_SHA256 ||
  'e92776d05f7e60e29bc55c8bb7fea960062eb3b3296870e40f129bd59795ac49'
assert.equal(
  createHash('sha256')
    .update(readFileSync(join(prior, 'scripts/serve.mjs')))
    .digest('hex'),
  expectedServer,
)
assert.notEqual(evidence.oldCache, evidence.newCache)
mkdirSync('.scratch', { recursive: true })
const profile = mkdtempSync(resolve('.scratch', 'upgrade-check-'))
const port = process.env.MIGRATION_PORT || '5264'
const baseURL = 'http://127.0.0.1:' + port
const available = async () =>
  fetch(baseURL, { method: 'HEAD', signal: AbortSignal.timeout(900) })
    .then((r) => r.status)
    .catch(() => null)
let server, ctx, p
const button = (n) => p.getByRole('button', { name: n, exact: true }).first()
const click = (n) => button(n).click()
const cache = () => p.evaluate(() => caches.keys())
const state = () => p.evaluate(() => localStorage.getItem('hiyori.v1'))
const settled = () =>
  p.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith('hiyori.v1.pending.')))
async function start(root) {
  assert.equal(await available(), null)
  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, HIYORI_PORT: port },
  })
  for (let i = 0; i < 60 && (await available()) !== 200; i++) await pause(120)
  assert.equal(await available(), 200)
  ctx = await chromium.launchPersistentContext(profile, {
    baseURL,
    headless: true,
    reducedMotion: 'reduce',
  })
  await quietMedia(ctx)
  p = ctx.pages()[0]
  p.setDefaultTimeout(12000)
  p.on('console', (m) => {
    if (m.type() === 'error') evidence.errors.push(m.text().slice(0, 120))
  })
  p.on('response', (res) => {
    if (res.status() >= 400) evidence.errors.push(res.status() + ' ' + new URL(res.url()).pathname)
  })
  p.on('pageerror', (e) => evidence.errors.push(String(e)))
  const installing = root === process.cwd()
  let target = '/'
  if (installing) {
    const resp = await fetch(baseURL, { method: 'HEAD' })
    target = resp.headers.get('X-Hiyori-Entry')
    assert.equal(target, '/open.html?v=' + evidence.newCache)
    evidence.launchTarget = target
    evidence.firstPaint = []
    await p.exposeFunction('recordPaint', (value) => evidence.firstPaint.push(value))
    await p.addInitScript(() => {
      const capture = new MutationObserver(() => {
        if (document.querySelector('.map-scene')) {
          window.recordPaint(document.querySelector('.ticket-line') ? 'railway' : 'prior edition')
          capture.disconnect()
        }
      })
      capture.observe(document, { subtree: true, childList: true })
    })
  }
  await p.goto(target, { waitUntil: 'commit' })
  await p.locator('.map-scene').waitFor({ timeout: 45000 })
  if (installing) {
    for (let i = 0; i < 20 && !evidence.firstPaint.length; i++) await pause(15)
    assert.deepEqual(evidence.firstPaint, ['railway'])
    assert.equal(await p.locator('.ticket-line').count(), 1)
    await p.locator('.landscape').evaluate((el) => el.decode())
    assert.equal(await p.locator('.landscape').evaluate((el) => el.naturalWidth), 2160)
  }
}
async function close() {
  if (ctx) {
    await ctx.close()
    ctx = undefined
  }
  if (server && !server.killed && server.exitCode === null) {
    const done = once(server, 'close')
    server.kill()
    await done
  }
}
try {
  await start(prior)
  await p.locator('.status-dot.ready').waitFor({ timeout: 45000 })
  assert.ok((await cache()).includes(evidence.oldCache))
  if (await p.locator('.main-nav').getByRole('button', { name: '五十音', exact: true }).count()) {
    await p.locator('.main-nav').getByRole('button', { name: '五十音', exact: true }).click()
  } else {
    await p.locator('.main-nav').getByRole('button', { name: '工具', exact: true }).click()
    await p.locator('[aria-controls="tools-study"]').click()
    await p
      .locator('#tools-study')
      .getByRole('button', { name: /五十音/ })
      .click()
  }
  await click('片假名')
  await click('平假名')
  await click('测测记忆')
  await p.locator('.kana-choices').getByRole('button', { name: 'あ', exact: true }).click()
  await click('进入 Day 01')
  await click('加入生词本')
  await click('学完新知，加入复习')
  const input = p.locator('.jp-input textarea')
  await input.fill('わたしわりんです')
  await click('提交听写')
  await p.locator('.unit .feedback').first().waitFor()
  await input.fill('わたしはりんです。')
  await click('智能复习')
  await p
    .getByRole('button', { name: /开始复习/ })
    .first()
    .click()
  await click('显示答案')
  await p.locator('.rating button').nth(2).click()
  await p.goto('/#exam/N4')
  await click('自由练习')
  await p.locator('.answer-grid button').first().click()
  await click('标记回看')
  await click('设置')
  await p.getByLabel('旅行者昵称').fill('远山')
  const previousModelOptions = p.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await previousModelOptions.isVisible()) await previousModelOptions.click()
  await p.getByLabel('Base URL').fill('https://unit-test.invalid/v1')
  await p.getByLabel('日常模型 Model').fill('guide-dummy')
  const marker = 'fixture.' + crypto.randomUUID()
  await p.getByLabel('API Key').fill(marker)
  await p.getByLabel('流式输出').uncheck()
  await click('保存设置')
  await p.getByText(/已保存到此浏览器/).waitFor()
  await click('关闭')
  await settled()
  const raw = await state()
  const snapshot = JSON.parse(raw)
  assert.ok(
    Object.keys(snapshot.cards).length > 0 &&
      Object.keys(snapshot.mistakes).length > 0 &&
      Object.keys(snapshot.items).length > 0,
  )
  assert.equal(snapshot.name, '远山')
  assert.equal(Object.keys(snapshot).length, 23)
  assert.equal(snapshot.katakana, false)
  assert.ok(snapshot.vault && !raw.includes(marker))
  assert.ok(snapshot.kanaLog.あ)
  assert.ok(snapshot.steps[1].length)
  assert.ok(snapshot.attempts.N4.flagged.length)
  assert.ok(Object.values(snapshot.cards).some((c) => c.memory.reps > 0))
  await close()
  await start(process.cwd())
  evidence.atFirstOpen = await cache()
  const t = Date.now()
  const changes = []
  do {
    const item = await p.evaluate(async () => {
      const keys = await caches.keys()
      const sizes = await Promise.all(
        keys.map(async (key) => (await (await caches.open(key)).keys()).length),
      )
      const reg = await navigator.serviceWorker.getRegistration()
      return {
        keys,
        sizes,
        controller: navigator.serviceWorker.controller?.state,
        installing: reg?.installing?.state || null,
        waiting: reg?.waiting?.state || null,
        active: reg?.active?.state,
        screen: document.querySelector('.ticket-line') ? 'updated' : 'previous',
      }
    })
    changes.push({ ms: Date.now() - t, ...item })
    if (changes.length % 10 === 1) console.log(changes.at(-1))
    if (
      item.keys.length === 1 &&
      item.keys[0] === evidence.newCache &&
      item.controller === 'activated' &&
      item.active === 'activated' &&
      !item.installing &&
      !item.waiting
    )
      break
    await pause(100)
  } while (Date.now() - t < 45000)
  evidence.timeline = changes
  assert.deepEqual(changes.at(-1).keys, [evidence.newCache])
  assert.equal(changes.at(-1).controller, 'activated')
  assert.equal(
    changes.at(-1).sizes[0],
    JSON.parse(readFileSync('dist/sw.js', 'utf8').split('assets=')[1].split(';')[0]).length,
  )
  await ctx.setOffline(true)
  await p.reload()
  await p.locator('.ticket-line').waitFor()
  await p.locator('.landscape').evaluate((el) => el.decode())
  await settled()
  const reloaded = await state()
  assert.deepEqual(JSON.parse(reloaded), snapshot)
  assert.equal(reloaded, raw)
  const confirmed = await cache()
  assert.deepEqual(confirmed, [evidence.newCache])
  evidence.afterRefresh = confirmed
  evidence.byteIdentical = raw === reloaded
  evidence.verified = {
    fields: Object.keys(snapshot),
    kana: Object.keys(snapshot.kanaLog).length,
    enrolled: Object.keys(snapshot.steps).length,
    cards: Object.keys(snapshot.cards).length,
    graded: Object.values(snapshot.cards).filter((c) => c.memory.reps > 0).length,
    items: Object.keys(snapshot.items).length,
    mistakes: Object.keys(snapshot.mistakes).length,
    attempt: 'N4',
    model: snapshot.settings.model,
  }
  await p.screenshot({ path: dir + '/updated.png' })
  await p.goto('/#lesson/1/1')
  assert.equal(await p.locator('.jp-input textarea').inputValue(), 'わたしはりんです。')
  await p.goto('/#exam/N4')
  await p.locator('.numbers .flagged').first().waitFor()
  await click('设置')
  await p.getByLabel('旅行者昵称').waitFor()
  const modelOptions = p.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await modelOptions.isVisible()) await modelOptions.click()
  assert.equal(await p.getByLabel(/日常模型/).inputValue(), 'guide-dummy')
  let matched = false
  await p.route('https://unit-test.invalid/**', async (route) => {
    const request = route.request()
    if (request.method() === 'POST') {
      matched =
        request.headers().authorization === 'Bearer ' + marker &&
        request.url() === 'https://unit-test.invalid/v1/chat/completions' &&
        request.postDataJSON().model === snapshot.settings.model
    }
    await route.fulfill({ json: { choices: [{ message: { content: 'OK' } }] } })
  })
  await ctx.setOffline(false)
  await click('测试连接')
  await p
    .getByText(/连接成功/)
    .first()
    .waitFor()
  evidence.verified.interceptedCredentialMatches = matched
  assert.equal(matched, true)
  assert.deepEqual(evidence.errors, [])
  assert.ok(evidence.firstPaint.length >= 2 && evidence.firstPaint.every((s) => s === 'railway'))
  evidence.passed = true
} catch (e) {
  evidence.viewport = await p
    ?.evaluate(() => ({
      title: document.title,
      uri: location.hash,
      js: document.querySelector('script[src]')?.getAttribute('src'),
    }))
    .catch(() => null)
  evidence.caches = await cache().catch(() => [])
  evidence.failed = String(e).slice(0, 460)
  console.log(evidence.failed)
  throw e
} finally {
  await close()
  writeFileSync(dir + '/result.json', JSON.stringify(evidence, null, 2) + '\n')
}
console.log(
  'Previous browser profile retained on update',
  evidence.byteIdentical,
  evidence.before,
  evidence.after,
)
