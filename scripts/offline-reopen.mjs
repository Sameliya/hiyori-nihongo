import { quiet, quietMedia } from './quiet-media.mjs'
/** A complete browser restart with neither a live local server nor a usable network. */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
const dir = process.argv[2] || 'docs/evidence/offline-restart'
mkdirSync(dir, { recursive: true })
mkdirSync('.scratch', { recursive: true })
const profile = mkdtempSync(resolve('.scratch', 'offline-'))
const port = Number(process.env.COLD_TEST_PORT || 5263)
const baseURL = 'http://127.0.0.1:' + port
const release = createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex').slice(0, 16)
const report = { time: new Date().toISOString(), release, baseURL, failures: [] }
const check = async () =>
  fetch(baseURL, { method: 'HEAD', signal: AbortSignal.timeout(1000) })
    .then((r) => r.headers.get('X-Hiyori') || 'other')
    .catch(() => null)
assert.equal(await check(), null)
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, HIYORI_PORT: String(port) },
})
const quit = async () => {
  if (server.exitCode !== null || server.killed) return
  const done = once(server, 'close')
  server.kill()
  await done
}
let context
const start = async (offline) => {
  context = await chromium.launchPersistentContext(profile, {
    baseURL,
    headless: true,
    offline,
    viewport: { width: 1366, height: 930 },
  })
  await quietMedia(context)
  const page = context.pages()[0]
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => report.failures.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') report.failures.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) report.failures.push(r.status() + ' ' + r.url())
  })
  await page.goto('/#lesson/1/1')
  await page.locator('.unit .jp-input textarea').waitFor()
  return page
}
const draft = 'わたしはりんです。'
try {
  for (let k = 0; k < 50 && (await check()) !== '1'; k++) await pause(100)
  assert.equal(await check(), '1')
  const first = await start(false)
  await first.locator('.status-dot.ready').waitFor({ timeout: 40000 })
  report.cacheBefore = await first.evaluate(async () => {
    const key = (await caches.keys()).find((v) => v.startsWith('hiyori-'))
    const entries = await (await caches.open(key)).keys()
    return { key, files: entries.length }
  })
  await first.locator('.unit .jp-input textarea').fill(draft)
  await first.waitForFunction(
    () => !Object.keys(localStorage).some((k) => k.startsWith('hiyori.v1.pending.')),
  )
  const before = await first.evaluate(() => localStorage.getItem('hiyori.v1'))
  assert.equal(JSON.parse(before).drafts['listen:0:1'], draft)
  await context.close()
  context = undefined
  await quit()
  assert.equal(await check(), null)
  report.localServerStopped = true
  const second = await start(true)
  const button = (name) => second.getByRole('button', { name, exact: true }).first()
  const after = await second.evaluate(() => localStorage.getItem('hiyori.v1'))
  report.sameProfile = before === after
  assert.equal(report.sameProfile, true)
  report.reopened = await second.evaluate(async () => {
    const key = (await caches.keys()).find((v) => v.startsWith('hiyori-'))
    return {
      key,
      controller: !!navigator.serviceWorker.controller,
      offline: !navigator.onLine,
      files: (await (await caches.open(key)).keys()).length,
    }
  })
  assert.ok(report.reopened.controller && report.reopened.offline)
  assert.equal(report.reopened.key, report.cacheBefore.key)
  assert.equal(report.reopened.files, report.cacheBefore.files)
  assert.equal(await second.locator('.unit .jp-input textarea').inputValue(), draft)
  await button('提交听写').click()
  await second.locator('.unit .feedback.ok').waitFor()
  await second.screenshot({ path: dir + '/restored.png' })
  await second.goto('/#lesson/95/3')
  await second.locator('.reading [data-word="録音"]').first().click()
  await second.locator('dialog .word-card').first().waitFor()
  await button('加入生词本').click()
  await button('已加入生词本').waitFor()
  await button('关闭').click()
  await second.goto('/#exam/N1')
  await second.evaluate(() => {
    const play = HTMLMediaElement.prototype.play
    window.heard = false
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('playing', () => (window.heard = true), { once: true })
      return play.call(this)
    }
  })
  await button('考前试音').click()
  await second.waitForFunction(() => window.heard)
  report.realPlayback = !quiet
  report.simulated = quiet
  await second.screenshot({ path: dir + '/audio.png' })
  assert.equal(await check(), null)
  assert.deepEqual(report.failures, [])
  report.passed = true
} catch (e) {
  report.error = String(e)
  report.passed = false
  await context
    ?.pages()[0]
    ?.screenshot({ path: dir + '/blocked.png' })
    .catch(() => {})
  throw e
} finally {
  await context?.close()
  await quit()
  console.log(report)
  writeFileSync(dir + '/result.json', JSON.stringify(report, null, 2) + '\n')
}
