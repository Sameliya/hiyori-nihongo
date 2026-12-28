import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { readFileSync as readReleaseFile } from 'node:fs'
const release = createHash('sha256').update(readReleaseFile('dist/sw.js')).digest('hex').slice(0, 16)
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'

const origin = 'http://127.0.0.1:' + (Number(process.env.HIYORI_PORT) || 5198)
const folder = process.argv[2] || 'docs/evidence/endurance'
mkdirSync(folder, { recursive: true })
const lib = JSON.parse(readFileSync('public/library.json', 'utf8'))
const b = await chromium.launch({ headless: true })
const ctx = await b.newContext({
  baseURL: origin,
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
const page = await ctx.newPage(),
  faults = [],
  t0 = performance.now()
page.setDefaultTimeout(10000)
const run = {
  release,
  origin,
  browser: b.version(),
  started: new Date().toISOString(),
  offline: false,
  kana: [],
  days: [],
  faults,
}
page.on('pageerror', (e) => faults.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') faults.push(m.text().slice(0, 150))
})
page.on('response', (r) => {
  if (r.status() >= 400) faults.push(r.status() + ' ' + r.url())
})
await page.addInitScript(() => {
  const list = []
  addEventListener('unhandledrejection', (e) => list.push(String(e.reason)))
  Object.assign(window, { rejections: list })
})
const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
const shot = (name) => page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' })
function log() {
  run.seconds = +((performance.now() - t0) / 1000).toFixed(2)
  writeFileSync(folder + '/result.json', JSON.stringify(run, null, 2) + '\n')
}
const check = async () => {
  const snap = await page.evaluate(() => ({
    issues: window.rejections,
    overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
  }))
  assert.deepEqual(snap.issues, [])
  assert.equal(snap.overflow, 0, page.url())
}
const verifyJournal = async () => {
  await page.locator('.travel-progress progress').waitFor()
  const cleared = +(await page.locator('.travel-progress progress').getAttribute('value'))
  assert.equal(cleared, run.days.length)
  return cleared
}
async function pickRight(q) {
  const choices = page.locator('.question-card .answer-grid .answer')
  await choices.first().waitFor()
  const option = (await choices.locator('span').allTextContents()).findIndex((t) => q.answers[0] === t)
  assert.notEqual(option, -1, q.prompt)
  await choices.nth(option).click()
  await page.locator('.question-card .feedback.ok').waitFor()
}
async function cue(name, text) {
  await page.locator('main.unit .jp-input textarea').fill(text)
  await click('提交' + name)
  const result = page.locator('.unit .feedback').first()
  await result.waitFor()
  assert.match(
    await result.innerText(),
    /拼写正确|已找到结构线索/,
    name + ' ' + text.slice(0, 60) + ' ' + (await result.innerText()),
  )
  await click(name === '作文' ? '自评后记录练习' : '完成，继续')
}
try {
  await page.goto('/')
  await page.locator('.status-dot.ready').waitFor()
  await click('工具')
  await page.getByRole('button', { name: /离线课件/ }).click()
  await page.getByLabel('下载范围').selectOption('-1')
  await click('下载全部课件')
  await page.getByRole('button', { name: '全部课件已存好' }).waitFor({ timeout: 35000 })
  await click('关闭')
  await ctx.setOffline(true)
  await page.reload()
  run.offline = await page.evaluate(() => !navigator.onLine)
  assert.ok(run.offline)
  await click('五十音')
  for (const [kat, total] of [
    [false, 110],
    [true, 109],
  ]) {
    if (kat) {
      await click('片假名')
      await click('清音与拨音')
    }
    for (let n = 0; n < total; n++) {
      const glyph = await page.locator('.kana-face span').first().innerText()
      assert.ok(!run.kana.includes(glyph), glyph)
      await click('测测记忆')
      await page.locator('.kana-choices').getByRole('button', { name: glyph, exact: true }).click()
      await page.locator('.kana-quiz .feedback.ok').waitFor()
      run.kana.push(glyph)
      if (n % 25 === 0) log()
      await click(n === total - 1 ? '回到认读' : '下一个')
    }
  }
  await page.reload()
  await page.getByText(/已练 219 \/ 219/).waitFor()
  await shot('all-kana')
  log()
  for (const d of lib.courses) {
    const started = performance.now()
    const mobile = [7, 15, 35, 60, 85, 95, 100].includes(d.day)
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 })
    await page.goto('/#lesson/' + d.day + '/0')
    await page.locator('h1').filter({ hasText: d.title }).waitFor()
    await click('看参考思路')
    await check()
    await page
      .locator('.unit')
      .getByRole('button', { name: /学完新知/ })
      .first()
      .click()
    await cue('听写', d.listen[0].jp)
    await cue('复述', d.speak[1])
    await page.locator('.parsed').waitFor()
    const parts = await page.locator('.parsed .fragment>span[lang]').evaluateAll((list) =>
      list.map((el) => {
        const text = el.cloneNode(true)
        text.querySelectorAll('rt').forEach((x) => x.remove())
        return text.textContent
      }),
    )
    assert.ok(parts.length > 2 && d.japanese.includes(parts.join('')))
    await check()
    await pickRight(d.quiz[0])
    await click('进入写作')
    const [writing, sample] = [
      ['作文', d.essay[2]],
      ['造句', d.grammar.example],
      ['翻译', d.translation[1]],
    ][d.day % 3]
    await page.locator('.writing-tabs').getByText(writing, { exact: true }).click()
    await cue(writing, sample)
    for (let i = 0; i < d.quiz.length; i++) {
      await pickRight(d.quiz[i])
      if (i !== d.quiz.length - 1) await click('下一项')
    }
    await page.getByText('已获得本课御朱印').waitFor()
    const done = await page
      .locator('.lesson-path .ok,.lesson-path button:has(small:text-is("已练"))')
      .count()
    assert.equal(done, 6)
    await check()
    run.days.push({
      day: d.day,
      title: d.title,
      sections: done,
      writing,
      quiz: d.quiz.length,
      fragments: parts.length,
      mobile,
      ms: Math.round(performance.now() - started),
    })
    if ([1, 15, 35, 60, 85, 95, 100].includes(d.day)) {
      await page.locator('.lesson-finish').scrollIntoViewIfNeeded()
      await shot('completion-' + d.day)
      await click('返回巡礼地图')
      await page.reload()
      await verifyJournal()
    }
    if (d.day % 5 === 0) {
      console.log('completed', d.day, d.title)
      log()
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await verifyJournal()
  await shot('all-days')
  await click('复习')
  const header = page.locator('.review h1').last()
  await header.waitFor()
  const scheduled = await header.textContent()
  run.queue = scheduled
  assert.ok(parseInt(scheduled) >= lib.courses.flatMap((c) => c.words).length + 200 + 219)
  await shot('all-scheduled')
  await click('备份与恢复')
  const promise = page.waitForEvent('download')
  await click('导出完整 JSON')
  const dl = await promise
  const data = readFileSync(await dl.path())
  const saved = JSON.parse(data.toString('utf8')).profile
  assert.equal(Object.keys(saved.kanaLog).length, 219)
  assert.equal(Object.keys(saved.steps).length, 100)
  assert.equal(Object.keys(saved.cards).length, 1756)
  run.backupBytes = data.length
  run.events = saved.log.length
  run.mastered = Object.keys(saved.steps).length
  run.xp = Object.values(saved.awards).reduce((a, b) => a + b, 0)
  await check()
  const second = await b.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  const fresh = await second.newPage()
  fresh.setDefaultTimeout(15000)
  fresh.on('pageerror', (e) => faults.push(e.message))
  fresh.on('console', (m) => {
    if (m.type() === 'error') faults.push(m.text().slice(0, 150))
  })
  fresh.on('response', (r) => {
    if (r.status() >= 400) faults.push(r.status() + ' ' + r.url())
  })
  const press = (name) => fresh.getByRole('button', { name, exact: true }).first().click()
  await fresh.goto('/')
  await fresh.locator('.status-dot.ready').waitFor()
  await press('工具')
  await fresh.getByRole('button', { name: /离线课件/ }).click()
  await fresh.getByLabel('下载范围').selectOption('-2')
  await press('下载文字课件')
  await fresh.getByRole('button', { name: '文字课件已存好' }).waitFor({ timeout: 20000 })
  await press('关闭')
  assert.equal(await fresh.locator('.travel-progress progress').getAttribute('value'), '0')
  await second.setOffline(true)
  await press('备份与恢复')
  await fresh
    .locator('input[type=file]')
    .setInputFiles({ name: '百日旅程.json', mimeType: 'application/json', buffer: data })
  await fresh.getByText(/已验证，确认用这份存档/).waitFor()
  await press('确认恢复')
  await fresh.locator('dialog').waitFor({ state: 'detached' })
  await fresh.reload()
  await fresh.locator('.travel-progress progress').waitFor()
  assert.equal(await fresh.locator('.travel-progress progress').getAttribute('value'), '100')
  await press('备份与恢复')
  const exported = fresh.waitForEvent('download')
  await press('导出完整 JSON')
  const restored = JSON.parse(readFileSync(await (await exported).path(), 'utf8')).profile
  const { revision: priorRevision, ...prior } = saved
  const { revision: restoredRevision, ...migrated } = restored
  assert.deepEqual(migrated, prior)
  run.reimported = {
    separateContext: true,
    offline: await fresh.evaluate(() => !navigator.onLine),
    equalFields: Object.keys(migrated),
    before: priorRevision,
    after: restoredRevision,
    studentDataIdentical: true,
    draftCount: Object.keys(migrated.drafts).length,
  }
  assert.ok(run.reimported.offline)
  await fresh.screenshot({ path: folder + '/restored-profile.png', animations: 'disabled' })
  await second.close()
  assert.deepEqual(faults, [])
  run.finished = new Date().toISOString()
  run.passed = true
  console.log('verified', run.mastered, run.kana.length, run.queue)
} catch (error) {
  run.passed = false
  run.interrupted = page.url()
  run.error = String(error)
  await shot('interruption').catch(() => {})
  throw error
} finally {
  log()
  await b.close()
}
