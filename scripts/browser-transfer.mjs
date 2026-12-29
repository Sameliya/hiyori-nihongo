import { quietMedia } from './quiet-media.mjs'
/** Exercise encrypted JSON hand-off using three independent persistent browser profiles.
 * The synthetic credential, passphrase, plaintext and downloaded JSON are never logged.
 */
import { chromium, firefox } from 'playwright'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'

const out = resolve(process.argv[2] || 'docs/evidence/railway/cross-browser')
mkdirSync(out, { recursive: true })
mkdirSync('.scratch', { recursive: true })
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198)
const release = createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex').slice(0, 16)
const cacheName = readFileSync('dist/sw.js', 'utf8').match(/version="([^"]+)"/)[1]
const api = 'https://transfer.invalid/v1'
const key = 'nonlive-' + randomUUID(),
  pass = randomUUID()
const alias = '富士山下的风铃'
const record = {
  started: new Date().toISOString(),
  release,
  baseURL,
  cacheName,
  observations: [],
  errors: [],
  blocked: [],
  passed: false,
}
const save = () => writeFileSync(join(out, 'result.json'), JSON.stringify(record, null, 2) + '\n')
let baseline, archive, knownVault
const learningFields = ({ vault, revision, ...rest }) => rest
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const same = (a, b, what) => {
  // Keep differences out of the log, including wrapped credentials and user input.
  try {
    assert.deepEqual(a, b)
  } catch {
    throw Error('Records differ: ' + what)
  }
}
const flags = async (page) => page.evaluate(() => window.__audit)
async function launch(kind, profile, report) {
  const opts = {
    baseURL,
    headless: true,
    acceptDownloads: true,
    viewport: { width: 1380, height: 960 },
    reducedMotion: 'reduce',
  }
  if (kind === 'Edge') opts.channel = 'msedge'
  if (kind === 'Firefox' && process.env.HIYORI_FIREFOX_PATH)
    opts.executablePath = process.env.HIYORI_FIREFOX_PATH
  const ctx = await (kind === 'Firefox' ? firefox : chromium).launchPersistentContext(profile, opts)
  await quietMedia(ctx)
  report.browser = ctx.browser().version()
  const page = ctx.pages()[0]
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => record.errors.push(e.name))
  page.on('console', (m) => {
    if (m.type() === 'error') record.errors.push('console-error in ' + kind)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) record.errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  await page.addInitScript(() => {
    window.__audit = { policy: 0, uncaught: 0, rejections: 0 }
    window.addEventListener('securitypolicyviolation', () => window.__audit.policy++)
    window.addEventListener('error', () => window.__audit.uncaught++)
    window.addEventListener('unhandledrejection', () => window.__audit.rejections++)
  })
  const cors = {
    'access-control-allow-origin': baseURL,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
  }
  const intercept = async () =>
    ctx.route(api + '/chat/completions', async (route) => {
      const request = route.request(),
        url = request.url()
      if (url === api + '/chat/completions') {
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
        if (request.method() === 'POST') {
          const body = request.postDataJSON()
          report.matches.push(
            request.headers()['authorization'] === 'Bearer ' + key &&
              body.model === baseline.settings.model &&
              body.stream === baseline.settings.stream &&
              body.temperature === baseline.settings.temp,
          )
          return route.fulfill({ headers: cors, json: { choices: [{ message: { content: 'OK' } }] } })
        }
      }
      record.blocked.push(new URL(url).protocol)
      return route.abort()
    })
  await page.goto('/')
  await page.locator('.map-paper').waitFor()
  await page.locator('.status-dot.ready').waitFor({ timeout: 45000 })
  assert.deepEqual(await page.evaluate(() => caches.keys()), [cacheName])
  const button = (n) => page.getByRole('button', { name: n, exact: true }).first()
  const click = (n) => button(n).click()
  const fill = (text, value) => page.getByLabel(text).first().fill(value)
  const settle = () =>
    page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith('hiyori.v1.pending.')))
  const offline = async () => {
    await ctx.setOffline(true)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
  }
  return { page, ctx, click, fill, settle, offline, intercept }
}
async function seed({ page, click, fill, settle }) {
  if (await page.locator('.main-nav').getByRole('button', { name: '五十音', exact: true }).count()) {
    await page.locator('.main-nav').getByRole('button', { name: '五十音', exact: true }).click()
  } else {
    await page.locator('.main-nav').getByRole('button', { name: '工具', exact: true }).click()
    await page.locator('[aria-controls="tools-study"]').click()
    await page
      .locator('#tools-study')
      .getByRole('button', { name: /五十音/ })
      .click()
  }
  await click('片假名')
  await click('平假名')
  await click('测测记忆')
  await page.locator('.kana-choices').getByRole('button', { name: 'あ', exact: true }).click()
  await click('进入 Day 01')
  await click('加入生词本')
  await click('收藏语法')
  await click('学完新知，加入复习')
  await page.locator('.jp-input textarea').fill('わたしわりんです')
  await click('提交听写')
  await page.locator('.unit .feedback').first().waitFor()
  await page.locator('.jp-input textarea').fill('わたしはりんです。')
  await click('随手笔记')
  await page.getByPlaceholder('写下例句、辨析或疑问…').fill('「は」作话题助词时读作 wa。')
  await click('保存笔记')
  await click('关闭')
  await click('智能复习')
  await page
    .getByRole('button', { name: /开始复习/ })
    .first()
    .click()
  await click('显示答案')
  await page.locator('.rating button').nth(2).click()
  await page.goto('/#exam/N4')
  await click('自由练习')
  await page.locator('.answer-grid button').nth(2).click()
  await click('标记回看')
  await click('设置')
  await fill('旅行者昵称', alias)
  const modelOptions = page.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await modelOptions.isVisible()) await modelOptions.click()
  await fill('Base URL', api)
  await fill('日常模型 Model', 'transfer-conversation')
  await fill('深度批改模型', 'transfer-editor')
  await fill('API Key', key)
  await page.getByLabel('温度').first().press('ArrowRight')
  await page.getByLabel('流式输出').uncheck()
  await click('保存设置')
  await page.getByText(/已保存到此浏览器/).waitFor()
  await click('关闭')
  await settle()
  baseline = await state(page)
  assert.equal(Object.keys(baseline).length, 23)
  assert.ok(baseline.kanaLog.あ.includes('认读') && baseline.steps[1].includes('新知'))
  assert.equal(Object.keys(baseline.items).length, 3)
  assert.ok(Object.keys(baseline.mistakes).length > 0)
  assert.ok(Object.values(baseline.cards).some((c) => c.memory.reps > 0))
  assert.ok(baseline.attempts.N4.flagged.length && baseline.vault)
  record.baseline = {
    fields: Object.keys(baseline),
    comparedDirectly: Object.keys(learningFields(baseline)),
    items: Object.keys(baseline.items).length,
    mistakes: Object.keys(baseline.mistakes).length,
    cards: Object.keys(baseline.cards).length,
    graded: Object.values(baseline.cards).filter((c) => c.memory.reps > 0).length,
  }
}
async function restore({ page, click, fill, settle }, report) {
  assert.equal(Object.keys(await state(page)).length, 0)
  const upload = () =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name: '日和日语·跨浏览器.json', mimeType: 'application/json', buffer: archive })
  await click('备份与恢复')
  await fill('备份口令', 'not-the-password')
  await upload()
  await page.getByText(/口令不符/).waitFor()
  assert.equal(Object.keys(await state(page)).length, 0)
  report.wrongPasswordKeptTargetEmpty = true
  await fill('备份口令', pass)
  await upload()
  await click('确认恢复')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await settle()
  const data = await state(page)
  same(learningFields(data), learningFields(baseline), 'restored learning fields')
  assert.equal(data.revision, 1)
  assert.ok(data.vault && JSON.stringify(data.vault) !== knownVault)
  report.rewrapped = true
}
async function handOff(kind) {
  const profile = mkdtempSync(resolve('.scratch', 'transfer-'))
  const row = { kind, matches: [], checks: [] }
  record.observations.push(row)
  let opened = await launch(kind, profile, row)
  let snapshot
  try {
    await opened.offline()
    if (!archive) await seed(opened)
    else await restore(opened, row)
    snapshot = await state(opened.page)
    same(learningFields(snapshot), learningFields(baseline), 'learning data')
    knownVault = JSON.stringify(snapshot.vault)
    row.checks.push(await flags(opened.page))
    await opened.page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    row.controlled = true
    await opened.page.reload()
    await opened.page.locator('.site-header').waitFor()
    same(await state(opened.page), snapshot, 'offline reload')
    row.checks.push(await flags(opened.page))
    row.offline = true
  } finally {
    await opened.ctx.close()
  }
  opened = await launch(kind, profile, row)
  try {
    const { page, click, fill, offline } = opened
    same(await state(page), snapshot, 'full relaunch')
    row.reopened = true
    await click('设置')
    await page.getByLabel('旅行者昵称').waitFor()
    const modelOptions = page.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
    if (await modelOptions.isVisible()) await modelOptions.click()
    await opened.intercept()
    await click('测试连接')
    await page
      .getByText(/连接成功/)
      .first()
      .waitFor()
    assert.deepEqual(row.matches, [true])
    await click('关闭')
    await offline()
    await click('备份与恢复')
    await fill('备份口令', pass)
    const pending = page.waitForEvent('download')
    await click('导出完整 JSON')
    const result = await pending
    assert.equal(await result.failure(), null)
    const file = readFileSync(await result.path())
    assert.ok(!file.includes(key) && !file.includes(alias) && !file.includes(pass))
    assert.ok(!JSON.stringify(snapshot).includes(key))
    assert.equal(JSON.parse(file.toString('utf8')).locked, true)
    assert.ok(!archive || !file.equals(archive))
    archive = file
    row.exportBytes = file.length
    row.encrypted = true
    row.checks.push(await flags(page))
    assert.ok(row.checks.every((c) => !c.policy && !c.uncaught && !c.rejections))
    console.log(kind, row.browser, 'reopened, protected export, valid intercepted request')
    row.passed = true
    save()
  } finally {
    await opened.ctx.close()
  }
}

try {
  for (const kind of ['Chromium', 'Firefox', 'Edge']) await handOff(kind)
  assert.deepEqual(record.errors, [])
  assert.deepEqual(record.blocked, [])
  record.passed = true
} finally {
  record.finished = new Date().toISOString()
  save()
}
