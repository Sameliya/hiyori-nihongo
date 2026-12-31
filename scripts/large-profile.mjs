import { quietMedia } from './quiet-media.mjs'
/** Build a large local notebook through the UI and verify compression and offline restore. */
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { readFileSync as readReleaseFile } from 'node:fs'
const release = createHash('sha256').update(readReleaseFile('dist/sw.js')).digest('hex').slice(0, 16)
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const dir = process.argv[2] || 'docs/evidence/large-profile'
mkdirSync(dir, { recursive: true })
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198)
const mobile = process.env.HIYORI_MOBILE === '1'
const browser = await chromium.launch()
const result = {
  release,
  started: new Date().toISOString(),
  browser: browser.version(),
  mobile,
  viewports: [],
  saved: 0,
  records: [],
  errors: [],
}
const pattern =
  '長いあいだ、彼の言葉をどう受け取るべきか、分からずにいた。★ 译文和原文需对照。「いずれにせよ……」 <i>文本</i> 🎐\n'
const text = (n) =>
  String(n).padStart(4, '0') +
  '回目　' +
  pattern.repeat(Math.floor(5960 / pattern.length)) +
  '\n' +
  String(n)
const log = () => writeFileSync(dir + '/result.json', JSON.stringify(result, null, 2) + '\n')
async function start(width, height) {
  const ctx = await browser.newContext({
    baseURL,
    reducedMotion: 'reduce',
    ...(mobile ? { viewport: { width, height }, isMobile: true, hasTouch: true } : {}),
  })
  await quietMedia(ctx)
  const p = await ctx.newPage()
  result.viewports.push(p.viewportSize())
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => result.errors.push(e.message))
  p.on('console', (e) => {
    if (e.type() === 'error') result.errors.push(e.text())
  })
  p.on('response', (r) => {
    if (r.status() >= 400) result.errors.push(r.status() + ' ' + r.url())
  })
  await p.goto('/')
  await p.getByRole('main', { name: '旅行手帐' }).waitFor()
  await p.locator('.status-dot.ready').waitFor({ timeout: 35000 })
  await button(p, '更多').click()
  await p.getByRole('button', { name: /离线课件/ }).click()
  await p.getByLabel('下载范围').selectOption('-2')
  await button(p, '下载文字课件').click()
  await button(p, '文字课件已存好').waitFor({ timeout: 45000 })
  await ctx.setOffline(true)
  await p.reload()
  await p.getByRole('main', { name: '旅行手帐' }).waitFor()
  assert.equal((await read(p)).online, false)
  return p
}
const button = (p, name) => p.getByRole('button', { name, exact: true }).first()
const read = async (p) =>
  p.evaluate(() => {
    const raw = localStorage.getItem('hiyori.v1') || ''
    return { compressed: raw.startsWith('~'), storedUnits: raw.length, online: navigator.onLine }
  })
async function backup(p) {
  await button(p, '备份与恢复').click()
  const download = p.waitForEvent('download')
  await button(p, '导出完整 JSON').click()
  return readFileSync(await (await download).path())
}
try {
  const one = await start(390, 844)
  await button(one, '本页笔记与词汇').click()
  await button(one, '笔记').click()
  const field = one.getByPlaceholder('写下例句、辨析或疑问…')
  const sizes = []
  const total = 220
  for (let n = 1; n <= total; n++) {
    const started = Date.now()
    await field.fill(text(n))
    await button(one, '保存笔记').click()
    await one.waitForFunction((n) => document.querySelectorAll('dialog .soft.prewrap').length === n, n)
    assert.equal(await field.inputValue(), '')
    sizes.push(Date.now() - started)
    if (n % 20 === 0 || n === 210) {
      const raw = await read(one)
      console.log(n, raw)
      result.records.push({ n, ...raw })
      result.saved = n
      log()
    }
  }
  result.clickP95ms = sizes.toSorted((a, b) => a - b)[Math.floor(total * 0.95)]
  assert.equal((await read(one)).compressed, true)
  await one.reload()
  await button(one, '本页笔记与词汇').click()
  await button(one, '笔记').click()
  await one.locator('dialog .soft.prewrap').first().waitFor()
  const live = await one.locator('dialog .soft.prewrap').allTextContents()
  assert.deepEqual(
    live,
    Array.from({ length: total }, (_, i) => text(total - i)),
  )
  await button(one, '关闭').click()
  const archive = await backup(one)
  result.bytes = archive.length
  const before = JSON.parse(archive.toString('utf8')).profile
  assert.equal(Object.keys(before.items).length, total)
  await one.context().close()
  const two = await start(320, 568)
  await button(two, '备份与恢复').click()
  await two
    .locator('input[type=file]')
    .setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: archive })
  await button(two, '确认恢复').click()
  await two.locator('dialog').waitFor({ state: 'detached' })
  await two.getByTitle('回到手帐').click()
  await two.reload()
  await two.getByRole('main', { name: '旅行手帐' }).waitFor()
  result.import = await read(two)
  assert.equal(result.import.compressed, true)
  assert.equal(result.import.online, false)
  const after = JSON.parse((await backup(two)).toString('utf8')).profile
  const { revision: previous, ...original } = before,
    { revision: current, ...restored } = after
  assert.deepEqual(original, restored)
  result.identical = true
  result.payloadUnits = JSON.stringify(original).length
  await two.screenshot({ path: dir + '/imported.png' })
  assert.deepEqual(result.errors, [])
  result.passed = true
  result.finished = new Date().toISOString()
} catch (err) {
  result.passed = false
  result.failure = String(err).slice(0, 400)
  throw err
} finally {
  log()
  await browser.close()
}
