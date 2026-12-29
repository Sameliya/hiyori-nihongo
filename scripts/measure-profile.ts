import { migrateKnowledge } from '../src/knowledge/engine'
import { reconcileBonds } from '../src/bonds/engine'
import { readRecord, writeRecord } from '../src/lib/domains'
import { quietMedia } from './quiet-media.mjs'
/**
 * HIYORI_MOBILE=1 HIYORI_PORT=5196 node --import tsx scripts/measure-profile.ts
 * Pass --boundary to compare two nearly identical saves either side of the compression threshold.
 * Pass --complete for the large offline profile on a 320×568 phone at 4× CPU slowdown.
 * Local Chromium touch emulation, never an existing browser profile. No fixture is
 * read from a user or persisted outside the disposable test contexts.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { chromium, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { routeFor } from '../content/journey'
import { papers } from '../content/press'
import { coaching } from '../content/repair'
import { packets } from '../content/trial'
import { perform, assess, memoryKey, passport } from '../src/adventure/memory'
import { stops, type Stop } from '../src/adventure/route'
import { taskFor } from '../src/adventure/scenes'
import { resume, sessionKey, type Action } from '../src/adventure/session'
import { putPaper, questionPool, useLibrary, wordId } from '../src/lib/course'
import { fullPapers, reserves } from '../src/lib/editions'
import { fix, fresh, enqueue, logEvent, reviewCard, wordCue, type Profile } from '../src/lib/profile'
import { newSitting, updateExam } from '../src/lib/seats'
import { backup, restore, saveKey } from '../src/lib/storage'
import { officeKey, readOffice, roundSize, type Office } from '../src/postoffice/game'
import { editIssue, issueKey, readingOrder, type PrintAction } from '../src/press/desk'
import { chapters } from '../src/story/chapters'
import { letterKey, postState, sendMove } from '../src/story/post'
import { entryKey, fullSummary, parts, submitPractice, type PracticeAction } from '../src/study/progress'
import {
  changeTrial,
  readTrial,
  trialKey,
  questions,
  writtenCount,
  type Decision,
} from '../src/trial/engine'
import {
  changeRepair,
  repairKey,
  repairSession,
  repairSummary,
  type PracticeAction as RepairAction,
} from '../src/trial/repair'
import { drawerKey, loadCase, phase, promptAt, work, type TypeAction } from '../src/typecase/case'
import { buildMailbags } from './mailbags'
import { readSources } from './parse'
import { reservePaper } from './reserve'
import { buildCabinets } from './typecase'

if (process.env.HIYORI_MOBILE !== '1') throw Error('Run with HIYORI_MOBILE=1')
const complete = process.argv.includes('--complete')
const boundary = process.argv.includes('--boundary')
if (complete && boundary) throw Error('Select --complete or --boundary, not both')
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5196)
const day = 86400000
const epoch = Date.now() - 360 * day
const bags = buildMailbags()
const packet = packets[0]

// Use real keys and transitions for every mission, letter and trial. The word
// ledger represents three visits per word without driving 25,740 UI questions.
function journey() {
  const p = fresh()
  p.created = epoch
  for (const course of readSources().courses) {
    const d = { ...course, ...routeFor(course.day) }
    const stop: Stop = d.trip
      ? { day: d.day, title: d.trip.title, task: d.trip.action, steps: 4 }
      : stops.find((v) => v.day === d.day)!
    const key = sessionKey(stop)
    const when = epoch + d.day * day
    const state = () => resume(stop, readRecord(p, key), d.day)
    function send(action: Action) {
      assert.ok(perform(p, stop, d, state(), readRecord(p, key), action, when))
    }
    for (let step = 0; step < stop.steps; step++) {
      const task = taskFor(stop, d, state())!
      if (task.lines) send({ type: 'showText' })
      if (task.choices.length) send({ type: 'answer', value: task.choices.find(task.accepts)! })
      else {
        const b = task.beat!
        b.answer.forEach((value, row) =>
          send(b.mode === 'dial' ? { type: 'dial', row, value } : { type: 'tile', index: value }),
        )
        send({ type: 'deliver' })
      }
      send({ type: 'next' })
    }
    const recall = memoryKey(d.day)
    for (const [i, q] of (d.trip?.echoes ?? d.echoes!).entries()) {
      const time = when + (i + 1) * 10 * day
      assert.ok(assess(p, d, readRecord(p, recall), i, { kind: 'respond', text: q.accept[0] }, time))
      assert.ok(assess(p, d, readRecord(p, recall), i, { kind: 'close' }, time))
    }
  }
  assert.equal(passport(p).count, 100)
  for (const ch of chapters) {
    const key = letterKey(ch)
    for (const index of ch.task.answer) sendMove(p, ch, readRecord(p, key), { kind: 'pick', index })
    sendMove(p, ch, readRecord(p, key), { kind: 'check' })
    assert.ok(postState(p, ch).sent)
  }
  assert.equal(chapters.length, 17)
  for (const [i, form] of packets.entries()) {
    const key = trialKey(form.id)
    let at = epoch + (120 + i * 4) * day
    function send(action: Decision) {
      assert.ok(changeTrial(p, form, readRecord(p, key), action, (at += 10000)))
    }
    for (let n = 0; n < 3; n++) {
      send({ type: 'start', seed: 10 * i + n })
      for (const [position, q] of questions(form).entries()) {
        if (position === writtenCount) {
          send({ type: 'submit' })
          send({ type: 'listen' })
        } else if (position) send({ type: 'move', value: position })
        if (position >= writtenCount) send({ type: 'read' })
        send({ type: 'pick', value: (q.correct + Number((n + position) % 6 === 0)) % 4 })
      }
      send({ type: 'finish' })
      at += day
    }
    assert.equal(readTrial(readRecord(p, key))?.rounds, 3)
  }
  let count = 0
  for (const bag of bags) {
    const at = epoch + (bag.day + 20) * day
    const sets = 3 * Math.ceil(bag.words.length / roundSize)
    const data: Office = { sets, ledger: {} }
    for (const w of bag.words) {
      const id = wordId(w)
      const correct = count++ % 7 !== 0
      data.ledger[id] = {
        at,
        visits: 3,
        first: correct,
        mistakes: correct ? 0 : 1,
        checkedAt: at - 20000,
        lastHit: true,
        retained: 2,
      }
    }
    for (let i = 1; i <= sets; i++)
      logEvent(p, 'office:' + bag.day + ':' + i, '词汇', true, 4, bag.day, '过关', 0, at + i * 60000)
    const key = officeKey(bag.day)
    writeRecord(p, key, data)
    assert.deepEqual(readOffice(readRecord(p, key), bag), data)
  }
  assert.equal(count, 4290)
  p.day = 100
  p.log.sort((a, b) => a.at - b.at)
  return p
}

function addReviews(p: Profile) {
  for (const b of bags) for (const w of b.words) enqueue(p, wordCue(w, b.day), epoch + b.day * day)
  const ids = Object.keys(p.cards)
  assert.equal(ids.length, 4290)
  for (const offset of [155, 207, 268])
    for (const [i, id] of ids.entries()) {
      reviewCard(p, id, i % 11 === 0 ? 2 : 3, 3 + (i % 9), epoch + offset * day + i * 310000)
    }
  p.log.sort((a, b) => a.at - b.at)
  return p
}

// Simulate the same type selection / spelling / confirmation transitions as the
// game. Add only supplementary words, keeping the original 4,290 cards intact.
function addTypecase(p: Profile) {
  const trays = buildCabinets(bags).flatMap((cabinet) => cabinet.trays)
  assert.equal(trays.length, 534)
  for (const [seed, tray] of trays.entries()) {
    const key = drawerKey(tray.day, tray.index)
    let at = epoch + tray.day * day + tray.index * 600000
    function send(action: TypeAction) {
      assert.ok(work(p, tray, readRecord(p, key), action, (at += 10000)), key)
    }
    send({ type: 'begin', seed })
    for (let i = 0; i < 8; i++) {
      if (i === 4) at += day
      const item = promptAt(tray, loadCase(readRecord(p, key), tray)!)
      if (i < 4) send({ type: 'set', value: item.glyph })
      else {
        if (i === 4) send({ type: 'spell', value: 'んんん' })
        send({ type: 'spell', value: item.word.reading })
      }
      if (i < 4 && item.source === '补充') {
        const cue = wordCue(item.word, tray.day)
        const { id, front, back, audio } = cue
        assert.ok(!p.cards[id])
        p.items[id] = { id, kind: '单词', day: cue.day, front, back, audio, fav: false, tags: [], at }
        enqueue(p, cue, at)
      }
      send({ type: 'keep' })
    }
    assert.equal(phase(loadCase(readRecord(p, key), tray)!, at), 'filed')
  }
  assert.equal(Object.keys(p.items).length, 984)
}

function addPress(p: Profile) {
  for (const issue of papers) {
    const key = issueKey(issue.day)
    let at = epoch + (issue.day + 20) * day
    for (const side of ['proof', 'news'] as const) {
      if (side === 'news') at += day
      for (const n of issue.notes.keys()) {
        function send(action: PrintAction) {
          assert.ok(editIssue(p, issue, readRecord(p, key), side, n, action, (at += 10000)), key)
        }
        if (n === 1) {
          send({ type: 'answer', value: 2 })
          send({ type: 'correct' })
        }
        send({ type: 'answer', value: 0 })
        send({ type: 'advance' })
      }
    }
  }
  const totals = readingOrder(p, Date.now())
  assert.deepEqual([totals.printed, totals.answerCount, totals.freshCount], [40, 120, 120])
}

function addTrialRepairs(p: Profile) {
  for (const form of packets) {
    const paper = readRecord(p, trialKey(form.id))
    const qs = questions(form)
    const key = repairKey(form.id)
    const state = repairSession(readTrial(paper)!, qs)!
    const send = (action: RepairAction) =>
      assert.ok(changeRepair(p, form.id, qs, paper, readRecord(p, key), action), key)
    for (const index of state.group) {
      if (qs[index].tape) send({ type: 'heard' })
      send({ type: 'pick', value: qs[index].correct })
      send({ type: 'next' })
    }
    assert.equal(repairSummary(p, form.id)?.fixed, 3)
  }
}

// Worst-case error ledger. Use untimed practice, no playback credit and no
// passing score. Follow-up tasks and the original mistakes are distinct records.
function addExams(p: Profile) {
  useLibrary(readSources())
  for (const id of reserves) putPaper(id, reservePaper(id))
  for (const [i, id] of fullPapers.entries()) {
    const start = epoch + (315 + 3 * i) * day
    const paper = questionPool(id)
    const seat = newSitting(id, false, start)
    seat.answers.fill(1)
    seat.seconds.fill(60)
    seat.index = paper.length - 1
    p.attempts[id] = seat
    updateExam(p, id, start + paper.length * 60000)
    assert.equal(fullSummary(p, id).todo.length, 101)
    for (const item of coaching[id]) {
      const key = entryKey(id, item.number)
      const q = paper[item.number - 1]
      const send = (action: PracticeAction) =>
        assert.ok(submitPractice(p, id, q, item, readRecord(p, key), action), key)
      if ('choices' in item) send({ type: 'answer', position: item.correct })
      else {
        if (q.bank === '听力') send({ type: 'reveal' })
        if (q.type === '即时应答') send({ type: 'mark', position: 0 })
        else
          for (const [position, line] of parts(q, item).entries())
            if (line.target) send({ type: 'mark', position })
        send({ type: 'compare' })
        send({ type: 'finished' })
      }
    }
    assert.equal(fullSummary(p, id).todo.length, 0)
  }
  assert.equal(p.scores.length, 3)
  assert.ok(p.scores.every((s) => !s.passed))
  const errors = Object.values(p.mistakes)
  assert.equal(errors.length, 303)
  for (const [i, m] of errors.entries()) {
    const at = epoch + 325 * day + i * 60000
    logEvent(p, 'retry:' + m.id, m.skill, true, 4, m.day, '练习', 0, at)
    fix(p, m.id, at)
  }
  assert.ok(errors.every((m) => m.solved && p.cards['err:' + m.id].memory.reps === 1))
}

function completeProfile(p: Profile) {
  addReviews(p)
  addTypecase(p)
  addPress(p)
  addTrialRepairs(p)
  addExams(p)
  assert.equal(Object.keys(p.cards).length, 4290 + 984 + 303)
  p.log.sort((a, b) => a.at - b.at)
  return p
}

async function fixture(name: string, p: Profile) {
  reconcileBonds(p, Date.now())
  migrateKnowledge(p)
  const bytes = Buffer.from(await backup(p, ''), 'utf8')
  return {
    name,
    bytes,
    p,
    stats: {
      name,
      cards: Object.keys(p.cards).length,
      log: p.log.length,
      backupBytes: bytes.length,
      rawUnits: JSON.stringify(p).length,
      ...(complete && {
        savedWords: Object.keys(p.items).length,
        corrected: Object.values(p.mistakes).filter((m) => m.solved).length,
        fullPapers: p.scores.length,
        drafts: Object.keys(p.drafts).length,
      }),
    },
  }
}
type Fixture = Awaited<ReturnType<typeof fixture>>
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first()

async function offline(page: Page) {
  await page.goto('/')
  await page.getByRole('main', { name: '旅行手帐' }).waitFor()
  await page.locator('.status-dot.ready').waitFor()
  await button(page, '工具').tap()
  await page.getByRole('button', { name: /离线课件/ }).tap()
  await page.getByLabel('下载范围').selectOption('-2')
  await button(page, '下载文字课件').tap()
  await button(page, '文字课件已存好').waitFor({ timeout: 60000 })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('main', { name: '旅行手帐' }).waitFor()
  assert.equal(await page.evaluate(() => navigator.onLine), false)
}

async function importProfile(page: Page, bytes: Buffer) {
  await button(page, '备份与恢复').tap()
  const chosen = performance.now()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer: bytes })
  const accept = button(page, '确认恢复')
  await accept.waitFor()
  const start = performance.now()
  await accept.tap()
  await page.locator('dialog').waitFor({ state: 'detached' })
  const restoreMs = Math.round(performance.now() - start)
  await page.goto('/#office/100')
  await page.getByText('全程已寄 4290 / 4290 词').waitFor()
  if (complete) {
    await page.goto('/#typecase/100')
    await page.getByText('已排 2136 / 2136 字').waitFor()
    await page.goto('/#press/100')
    await page.getByText('已出刊 40 / 40 期').waitFor()
    await page.goto('/#readiness')
    await page.getByText('这套的考后练习已做完').nth(2).waitFor()
    assert.equal(await page.getByText('首卷 · 自由练习').count(), 3)
  }
  return { restoreMs, ...(complete && { chooseToConfirmMs: Math.round(start - chosen) }) }
}

async function checkResume(page: Page) {
  await page
    .locator('.trial-sheet h2')
    .filter({ hasText: '第 ' + writtenCount + ' 题' })
    .waitFor()
  await page.locator('.trial-options button[aria-pressed=true]').waitFor()
}

// Independent inflater verifies the full stream and checksum after the repeated
// single-answer writes, and again after importing the export in a clean context.
async function compressedProfile(page: Page) {
  const raw = await page.evaluate((k) => localStorage.getItem(k)!, saveKey)
  assert.equal(raw[0], '~')
  return JSON.parse(inflateSync(Buffer.from(raw.slice(1), 'base64')).toString('utf8'))
}

// Clock the site's own click handler through the write and the next rendered
// update. Playwright's tap dispatch, scrolling, and retries stay out of the metric.
type Sample = {
  kind: 'answer' | 'next'
  started: number
  persisted: number
  write: number
  dom: number
  frame: number
}
type Monitor = Window & { samples: Sample[] }
async function observe(page: Page) {
  await page.evaluate((key) => {
    const samples: Sample[] = []
    ;(window as unknown as Monitor).samples = samples
    let active: Sample | undefined
    let previous: string | undefined
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target as Element
        const answer = target.closest('.trial-options button')
        if (!answer && !target.closest('.trial-controls .primary')) return
        previous = document.querySelector('.trial-sheet h2')?.textContent ?? ''
        active = {
          kind: answer ? 'answer' : 'next',
          started: performance.now(),
          write: 0,
          persisted: 0,
          dom: 0,
          frame: 0,
        }
      },
      true,
    )
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      const t = performance.now()
      setItem.call(this, k, v)
      if (active && k === key) {
        active.persisted = performance.now() - active.started
        active.write = performance.now() - t
      }
    }
    new MutationObserver(() => {
      if (!active || !active.persisted) return
      if (
        active.kind === 'answer'
          ? !document.querySelector('.trial-options [aria-pressed=true]')
          : document.querySelector('.trial-sheet h2')?.textContent === previous
      )
        return
      const done = active
      active = undefined
      done.dom = performance.now() - done.started
      requestAnimationFrame(() => {
        done.frame = performance.now() - done.started
        samples.push(done)
      })
    }).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })
  }, saveKey)
}

function summary(samples: Sample[], kind: Sample['kind']) {
  const rows = samples.filter((s) => s.kind === kind)
  assert.equal(rows.length, kind === 'answer' ? writtenCount : writtenCount - 1)
  function stat(key: 'dom' | 'frame' | 'persisted' | 'write') {
    const ms = rows.map((s) => s[key]).sort((a, b) => a - b)
    return {
      median: +ms[Math.ceil(ms.length / 2) - 1].toFixed(1),
      p95: +ms[Math.ceil(0.95 * ms.length) - 1].toFixed(1),
    }
  }
  return {
    samples: rows.length,
    eventToSave: stat('persisted'),
    setItem: stat('write'),
    eventToDom: stat('dom'),
    eventToFrame: stat('frame'),
  }
}

async function run(browser: Browser, width: number, height: number, cpu: number, data?: Fixture) {
  const phone: BrowserContextOptions = {
    baseURL,
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  }
  const ctx = await browser.newContext(phone)
  await quietMedia(ctx)
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  try {
    await offline(page)
    const session = await ctx.newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    const times = data ? await importProfile(page, data.bytes) : { restoreMs: 0 }
    await page.goto('/#trial/' + packet.id)
    if (data) {
      await button(page, '再做一次').tap()
      await button(page, '开始重练').tap()
    } else await button(page, '开始第一次作答').tap()
    const options = page.locator('.trial-options button')
    await options.first().waitFor()
    await observe(page)
    for (let i = 0; i < writtenCount; i++) {
      await options.nth(i % 4).tap()
      await page.locator('.trial-options button[aria-pressed=true]').waitFor()
      if (i + 1 < writtenCount) {
        await button(page, '下一题').tap()
        await page
          .locator('.trial-sheet h2')
          .filter({ hasText: '第 ' + (i + 2) + ' 题' })
          .waitFor()
      }
    }
    await page.waitForFunction(
      (n) => (window as unknown as Monitor).samples.length === n,
      2 * writtenCount - 1,
    )
    const samples = await page.evaluate(() => (window as unknown as Monitor).samples)
    const started = performance.now()
    await page.reload()
    await checkResume(page)
    const reloadMs = Math.round(performance.now() - started)
    if (!complete) await session.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await button(page, '备份与恢复').tap()
    const download = page.waitForEvent('download')
    const exporting = performance.now()
    await button(page, '导出完整 JSON').tap()
    const bytes = readFileSync(await (await download).path())
    const exportMs = Math.round(performance.now() - exporting)
    const snapshot = await restore(bytes.toString('utf8'), '')
    const key = trialKey(packet.id)
    const attempt = readTrial(readRecord(snapshot, key))!
    assert.equal(attempt.current.index, writtenCount - 1)
    assert.ok(attempt.current.marks.slice(0, writtenCount).every((v) => v >= 0))
    if (data) {
      assert.equal(attempt.rounds, 3)
      assert.deepEqual(attempt.first, readTrial(readRecord(data.p, key))?.first)
      const expected = JSON.parse(data.bytes.toString('utf8')).profile
      expected.revision = snapshot.revision
      expected.domains.trial[packet.id] = snapshot.domains!.trial![packet.id]
      assert.ok(snapshot.changes?.some((e) => e.changes.includes('trial')))
      expected.changes = snapshot.changes
      assert.deepEqual(snapshot, expected)
    }
    if (complete) {
      await session.send('Emulation.setCPUThrottlingRate', { rate: 1 })
      assert.deepEqual(await compressedProfile(page), snapshot)
      const other = await browser.newContext(phone)
      try {
        await quietMedia(other)
        const destination = await other.newPage()
        destination.on('pageerror', (e) => errors.push(e.message))
        await offline(destination)
        assert.equal(await destination.evaluate((k) => localStorage.getItem(k), saveKey), null)
        await importProfile(destination, bytes)
        await destination.goto('/#trial/' + packet.id)
        await checkResume(destination)
        // A restore increments the receiving browser's local revision.
        assert.deepEqual(await compressedProfile(destination), { ...snapshot, revision: 1 })
      } finally {
        await other.close()
      }
    }
    const capacity = await page.evaluate((key) => {
      const raw = localStorage.getItem(key)!
      // Probe only in this disposable context after all round-trip assertions.
      const temporary = 'measure:remaining'
      let min = 0,
        max = 16 * 1024 * 1024
      try {
        while (max - min > 4096) {
          const mid = Math.floor((min + max) / 2)
          try {
            localStorage.setItem(temporary, 'x'.repeat(mid))
            min = mid
          } catch (e) {
            if (!(e instanceof DOMException) || e.name !== 'QuotaExceededError') throw e
            max = mid
          }
        }
      } finally {
        localStorage.removeItem(temporary)
      }
      return { storedUnits: raw.length, compressed: raw.startsWith('~'), freeUnitsAtLeast: min }
    }, saveKey)
    assert.deepEqual(errors, [])
    return {
      name: data?.name ?? 'fresh',
      width,
      height,
      cpu,
      ...times,
      reloadMs,
      ...(complete && { exportMs, transferred: true }),
      ...capacity,
      answer: summary(samples, 'answer'),
      next: summary(samples, 'next'),
    }
  } finally {
    await ctx.close()
  }
}

const accumulated = journey()
async function boundaries(source: Profile) {
  // Leave 1,000 characters of margin for the current trial's changing answers.
  const probe = structuredClone(source)
  let last = JSON.stringify(probe)
  for (const w of bags.flatMap((b) => b.words)) {
    enqueue(probe, wordCue(w, w.day), epoch + w.day * day)
    const current = JSON.stringify(probe)
    if (current.length < 1249000) last = current
    if (current.length >= 1251000) {
      assert.ok(last.length < 1250000)
      return [await fixture('below', JSON.parse(last)), await fixture('above', probe)]
    }
  }
  throw Error('Unable to cross the profile compression threshold')
}
const inputs = complete
  ? [await fixture('complete', completeProfile(accumulated))]
  : boundary
    ? await boundaries(accumulated)
    : [
        undefined,
        await fixture('journey', accumulated),
        await fixture('journey+4290 FSRS x3', addReviews(structuredClone(accumulated))),
      ]
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-audio-output'] })
try {
  console.log(
    JSON.stringify({
      browser: browser.version(),
      emulation: 'Chromium touch, offline',
      inputs: inputs.flatMap((f) => (f ? [f.stats] : [])),
    }),
  )
  for (const [width, height, cpu] of boundary || complete
    ? [[320, 568, 4]]
    : [
        [390, 844, 1],
        [320, 568, 1],
        [320, 568, 4],
      ]) {
    for (const data of inputs) {
      console.log(JSON.stringify(await run(browser, width, height, cpu, data)))
    }
  }
} finally {
  await browser.close()
}
