import { quiet, quietMedia } from './quiet-media.mjs'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'

const worker = readFileSync('dist/sw.js')
const release = createHash('sha256').update(worker).digest('hex').slice(0, 16)
const version = worker.toString().match(/version="(hiyori-[0-9a-f]{16})"/)?.[1]
const phones = process.env.HIYORI_MOBILE === '1'
const phone = { width: 390, height: 844 }
const narrow = { width: 320, height: 568 }
const desktop = { width: 1440, height: 900 }
const origin = 'http://127.0.0.1:' + (Number(process.env.HIYORI_PORT) || 5198)
const folder = process.argv[2] || 'docs/evidence/endurance'
mkdirSync(folder, { recursive: true })
const lib = JSON.parse(readFileSync('public/library.json', 'utf8'))
const path = readFileSync('dist/index.html', 'utf8').match(
  /content="\.\/(data\/catalog-[a-f0-9]+\.json)"/,
)?.[1]
assert(path)
const { directory } = JSON.parse(readFileSync('dist/' + path, 'utf8'))
assert.equal(directory.length, 100)
const b = await chromium.launch({ headless: true })
const checkpoints = new Set([1, 15, 35, 60, 85, 95, 100])
const options = {
  baseURL: origin,
  viewport: phones ? phone : desktop,
  locale: 'zh-CN',
  reducedMotion: 'reduce',
  isMobile: phones,
  hasTouch: phones,
}
const ctx = await b.newContext(options)
await quietMedia(ctx)
const page = await ctx.newPage(),
  faults = [],
  t0 = performance.now()
page.setDefaultTimeout(10000)
const run = {
  media: quiet ? 'simulated' : 'native',
  release,
  version,
  phones,
  touchActions: 0,
  origin,
  browser: b.version(),
  started: new Date().toISOString(),
  offline: false,
  kana: [],
  days: [],
  faults,
}
async function watch(p) {
  p.on('pageerror', (e) => faults.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') faults.push(m.text().slice(0, 150))
  })
  p.on('response', (r) => {
    if (r.status() >= 400) faults.push(r.status() + ' ' + r.url())
  })
  await p.addInitScript(() => {
    const list = []
    addEventListener('unhandledrejection', (e) => list.push(String(e.reason)))
    Object.assign(window, { rejections: list, clips: 0, route: location.hash })
    addEventListener('hashchange', () => {
      window.route = location.hash
    })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        'playing',
        () => {
          if (this.currentSrc.startsWith('blob:') && this.duration > 0 && Number.isFinite(this.duration))
            window.clips++
        },
        { once: true },
      )
      return play.call(this)
    }
  })
}
await watch(page)
async function activate(target) {
  if (!phones) return target.click()
  // Keep low controls clear of the fixed tab bar and the sticky lesson menu.
  await target.evaluate((e) =>
    e.scrollIntoView({
      block: 'center',
      inline: 'center',
      behavior: 'instant',
    }),
  )
  await target.tap()
  run.touchActions++
}
const click = (name, p = page) => activate(p.getByRole('button', { name, exact: true }).first())
const shot = (name, p = page) =>
  p.screenshot({
    path: folder + '/' + name + '.jpg',
    quality: 68,
    scale: 'css',
    animations: 'disabled',
  })
function log() {
  run.seconds = +((performance.now() - t0) / 1000).toFixed(2)
  writeFileSync(folder + '/result.json', JSON.stringify(run, null, 2) + '\n')
}
const check = async (p = page) => {
  const snap = await p.evaluate(() => ({
    issues: window.rejections,
    online: navigator.onLine,
    touch: navigator.maxTouchPoints,
    overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
  }))
  assert.equal(snap.online, false)
  if (phones) assert.ok(snap.touch > 0)
  assert.deepEqual(snap.issues, [])
  assert.equal(snap.overflow, 0, p.url())
}
async function verifyRelease(p) {
  await p.locator('.status-dot.ready').waitFor()
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  const active = await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const channel = new MessageChannel()
        const timeout = setTimeout(() => reject(new Error('No service worker version')), 5000)
        channel.port1.onmessage = ({ data }) => {
          clearTimeout(timeout)
          channel.port1.close()
          resolve(data)
        }
        navigator.serviceWorker.controller.postMessage('hiyori-version', [channel.port2])
      }),
  )
  assert.equal(active, version, 'Server and local build differ')
}
// These sessions complete core study and all five extras without a single
// field mission. Their stamps must never advance the three-stage station total.
async function verifyJournal(p = page, stamps = run.days.length) {
  const count = p.locator('.course-count[data-count]')
  await count.waitFor({ state: 'attached' })
  assert.equal(await count.getAttribute('data-count'), String(stamps))
  const main = p.locator('.travel-progress progress')
  await main.waitFor({ state: 'attached' })
  assert.equal(await main.getAttribute('value'), '0')
  if (new URL(p.url()).hash.startsWith('#map/')) {
    const summary = p.locator('.journey-notes')
    await summary.waitFor({ state: 'attached' })
    assert.match(await summary.innerText(), /已掌握 0 站/)
  } else {
    await p
      .locator('.journal-progress')
      .getByText('掌握印 0', { exact: true })
      .waitFor({ state: 'attached' })
  }
}
async function expectQuote(marker, expected) {
  const text = await marker.locator('span:last-child').innerText()
  assert.equal(text, expected)
}
async function pickRight(q) {
  const choices = page.locator('.question-card .answer-grid .answer')
  await choices.first().waitFor()
  const option = (await choices.locator('span').allTextContents()).findIndex(
    (t) => q.answers[0].replace('请工坊', '请陶艺教室') === t,
  )
  assert.notEqual(option, -1, q.prompt)
  await activate(choices.nth(option))
  await page.locator('.question-card .feedback.ok').waitFor()
}
async function cue(name, text) {
  const field = page.locator('main.unit .jp-input textarea')
  if (phones) await activate(field)
  await field.fill(text)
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
  await verifyRelease(page)
  await click('更多')
  await activate(page.getByRole('button', { name: /离线课件/ }))
  await page.getByLabel('下载范围').selectOption('-1')
  await click('下载全部课件')
  await page.getByRole('button', { name: '全部课件已存好' }).waitFor({ timeout: 95000 })
  await click('关闭')
  await ctx.setOffline(true)
  await page.reload()
  run.offline = await page.evaluate(() => !navigator.onLine)
  assert.ok(run.offline)
  await verifyJournal()
  await click('更多')
  await activate(page.locator('[aria-controls="tools-study"]'))
  await activate(page.locator('#tools-study').getByText('五十音', { exact: true }))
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
      await activate(page.locator('.kana-choices').getByRole('button', { name: glyph, exact: true }))
      await page.locator('.kana-quiz .feedback.ok').waitFor()
      run.kana.push(glyph)
      if (n % 25 === 0) log()
      await click(n === total - 1 ? '回到认读' : '下一个')
    }
  }
  await page.reload()
  await page.getByText(/已练 219\/219/).waitFor()
  await shot('all-kana')
  log()
  await activate(page.locator('.site-header .brand'))
  await verifyJournal()
  for (const d of lib.courses) {
    const started = performance.now()
    const small = d.day === 7 || (d.day > 1 && checkpoints.has(d.day))
    const viewport = phones ? (small ? narrow : phone) : small ? phone : desktop
    await page.setViewportSize(viewport)
    if (phones) {
      await page
        .locator('.journal-day')
        .filter({ hasText: '第 ' + String(d.day).padStart(2, '0') + ' 站' })
        .waitFor()
      await activate(page.locator('.journal-lesson'))
      await page.waitForURL('/#lesson/' + d.day + '/0')
    } else await page.goto('/#lesson/' + d.day + '/0')
    const topic = directory[d.day - 1].topic
    assert.ok(topic)
    await page.getByRole('heading', { name: topic, exact: true }).waitFor()
    const core = page.locator('.learn-list .word-card')
    assert.ok([5, 6].includes(await core.count()), '本站用词 ' + d.day)
    await activate(page.locator('.lesson-practice > summary'))
    await activate(page.locator('.lesson-question summary'))
    await check()
    await click('学完词句，练听写')
    // Navigation also stops the previous player. Wait until the route change
    // has been dispatched before asking this lesson to start the next clip.
    await page.waitForFunction((day) => window.route === '#lesson/' + day + '/1', d.day)
    const before = await page.evaluate(() => window.clips)
    await click('播放单句')
    await page.waitForFunction((n) => window.clips > n, before)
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
    await click('去文中选句')
    const marker = page.locator('.clue-fragment').nth(d.clue.correct)
    await expectQuote(marker, d.clue.choices[d.clue.correct])
    await activate(marker)
    await click('核对依据')
    await page.locator('.clue-report .feedback.ok').waitFor()
    await check()
    await click('进入写作')
    const [writing, sample] = [
      ['作文', d.essay[2]],
      ['造句', d.grammar.example],
      ['翻译', d.translation[1]],
    ][d.day % 3]
    await activate(page.locator('.writing-tabs').getByText(writing, { exact: true }))
    await cue(writing, sample)
    for (let i = 0; i < d.quiz.length; i++) {
      await pickRight(d.quiz[i])
      if (i !== d.quiz.length - 1) await click('下一项')
    }
    await page.getByText('已收下加练御朱印').waitFor()
    const done = await page.locator('.lesson-path button.ok').count()
    assert.equal(done, 6)
    await check()
    run.days.push({
      day: d.day,
      title: d.title,
      sections: done,
      writing,
      quiz: d.quiz.length,
      fragments: parts.length,
      mobile: phones || small,
      viewport,
      played: true,
      ms: Math.round(performance.now() - started),
    })
    // Weekly checks and stage exams stay unopened. At their boundaries
    // return to the journal before flipping forward to the next lesson.
    const checkpoint = checkpoints.has(d.day)
    if (checkpoint) {
      await page.locator('.lesson-finish').scrollIntoViewIfNeeded()
      await shot('completion-' + d.day)
      await click('看路线')
      await page.reload()
      await verifyJournal()
      if (phones) await activate(page.locator('.site-header .brand'))
    } else if (phones) {
      if (d.day % 7 === 0) await click('回到手帐')
      else await click('下一站')
    }
    if (phones && d.day < 100) {
      if (checkpoint || d.day % 7 === 0) await click('下一页')
      await page.waitForURL('/#journal/' + (d.day + 1))
    }
    if (d.day % 5 === 0) {
      console.log('completed', d.day, d.title)
      log()
    }
  }
  await page.setViewportSize(phones ? phone : desktop)
  await page.goto('/')
  await verifyJournal()
  await shot('all-days')
  await click('复习')
  await click('全部复习卡')
  const header = page.locator('.review h1').last()
  await header.waitFor()
  const scheduled = await header.textContent()
  run.queue = scheduled
  // The heading counts due topics, not the entire deck. A correct lesson
  // answer schedules its grammar for later. Two kanji cards can share a topic.
  const queueAt = await page.evaluate(() => Date.now())
  const deckSummary = await page.locator('.review-intro .small').innerText()
  await shot('all-scheduled')
  await click('备份与恢复')
  const promise = page.waitForEvent('download')
  await click('导出完整 JSON')
  const dl = await promise
  const data = readFileSync(await dl.path())
  const saved = JSON.parse(data.toString('utf8')).profile
  assert.equal(Object.keys(saved.kanaLog).length, 219)
  assert.equal(Object.keys(saved.steps).length, 100)
  const marks = Object.values(saved.domains?.quiz ?? {})
  assert.equal(marks.length, 300)
  assert.ok(marks.every((m) => m.first === 0 && m.answer === 0 && !m.retrying))
  assert.ok(!Object.keys(saved.drafts).some((k) => k.startsWith('quiz:')))
  run.quizMarks = marks.length
  const steps = ['新知', '听力', '口语', '精读', '写作', '小测']
  for (const glyph of run.kana) assert.ok(saved.kanaLog[glyph].includes('认读'), glyph)
  for (const { day, writing } of run.days) {
    const completed = saved.steps[day]
    for (const mark of [...steps, '复述自评', writing, writing + '自评'])
      assert.ok(completed.includes(mark), '第 ' + day + ' 课没有保留 ' + mark)
    assert.equal(saved.awards['day:' + day], 60)
    assert.equal(saved.awards['clue:v1:' + day], 10)
  }
  run.sections = run.days.reduce((sum, d) => sum + d.sections, 0)
  assert.equal(run.sections, 600)
  assert.equal(saved.scores.length, 0)
  assert.equal(Object.keys(saved.attempts).length, 0)
  const topics = new Map(run.kana.map((glyph) => ['kana:' + glyph, 'kana:' + glyph]))
  for (const lesson of lib.courses) {
    for (const word of lesson.words) {
      const id = 'word:' + word.term + '・' + word.reading
      topics.set(id, id.normalize('NFKC'))
    }
    const name = lesson.grammar.name
      .trim()
      .normalize('NFKC')
      .replace(/^[~〜]+/u, '')
      .replace(/\s+/gu, '')
    topics.set('grammar:' + lesson.day, 'grammar:' + name)
    const character = 'kanji:' + lesson.kanji[0]
    topics.set(character + ':' + lesson.day, character.normalize('NFKC'))
  }
  const cardIds = Object.keys(saved.cards)
  assert.equal(cardIds.length, 1756)
  assert.deepEqual(cardIds.sort(), [...topics.keys()].sort())
  assert.ok(deckSummary.includes('共 ' + cardIds.length + ' 张'))
  const due = new Set()
  let deferred = 0
  for (const [id, topic] of topics) {
    const memory = saved.knowledge?.nodes[topic]?.memory ?? saved.cards[id].memory
    assert.ok(Number.isFinite(Date.parse(memory.due)), id)
    if (Date.parse(memory.due) <= queueAt) due.add(topic)
    else deferred++
  }
  run.review = {
    cards: cardIds.length,
    deferred,
    distinctDue: due.size,
    aliasesDue: cardIds.length - deferred - due.size,
  }
  assert.equal(scheduled, due.size + ' 张')
  assert.ok(deferred > 0 && run.review.aliasesDue > 0)
  log()
  run.cardCount = Object.keys(saved.cards).length
  run.backupBytes = data.length
  run.events = saved.log.length
  run.practiceStamps = Object.keys(saved.steps).length
  assert.equal(run.practiceStamps, 100)
  assert.equal(Object.keys(saved.checkpoints ?? {}).length, 0)
  assert.equal((saved.legacyStations ?? []).length, 0)
  run.stationPasses = Object.keys(saved.checkpoints ?? {}).length + (saved.legacyStations?.length ?? 0)
  run.masteryStamps = Object.values(saved.checkpoints ?? {}).filter(
    (r) => r.week?.latest?.hit || r.week?.first?.hit,
  ).length
  run.xp = Object.values(saved.awards).reduce((a, b) => a + b, 0)
  await check()
  const second = await b.newContext({
    ...options,
    viewport: phones ? narrow : desktop,
  })
  await quietMedia(second)
  const fresh = await second.newPage()
  fresh.setDefaultTimeout(15000)
  await watch(fresh)
  const press = (name) => click(name, fresh)
  await fresh.goto('/')
  await verifyRelease(fresh)
  await press('更多')
  await activate(fresh.getByRole('button', { name: /离线课件/ }))
  await fresh.getByLabel('下载范围').selectOption('-2')
  await press('下载文字课件')
  await fresh.getByRole('button', { name: '文字课件已存好' }).waitFor({ timeout: 20000 })
  await press('关闭')
  await verifyJournal(fresh, 0)
  await second.setOffline(true)
  // Cold boot on the second device, with no network and no existing save.
  // Closing the child download panel alone leaves the tools dialog open.
  await fresh.reload()
  await verifyRelease(fresh)
  await check(fresh)
  await press('备份与恢复')
  await fresh.locator('input[type=file]').setInputFiles({
    name: '百日旅程.json',
    mimeType: 'application/json',
    buffer: data,
  })
  await fresh.getByText(/已验证，确认用这份存档/).waitFor()
  await press('确认恢复')
  await fresh.locator('dialog').waitFor({ state: 'detached' })
  await fresh.getByText('已恢复进度与设置').waitFor()
  await fresh.reload()
  await verifyJournal(fresh, 100)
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
  await check(fresh)
  await shot('restored-profile', fresh)
  await second.close()
  assert.deepEqual(faults, [])
  run.finished = new Date().toISOString()
  run.passed = true
  console.log(
    'verified',
    run.practiceStamps,
    'practice stamps,',
    run.stationPasses,
    'station passes,',
    run.masteryStamps,
    'mastery stamps,',
    run.kana.length,
    'kana,',
    run.queue,
  )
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
