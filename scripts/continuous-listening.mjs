import { quiet } from './quiet-media.mjs'
/**
 * Run all three 55-minute tracks against an isolated production snapshot.
 * Usage: node scripts/continuous-listening.mjs (optional HIYORI_DIST for a saved build).
 * Add --full to also test the 110-minute writing clock at normal speed. A stays
 * on the sheet, B leaves and resumes, C is downloaded and completed offline.
 * No virtual clocks, seeks, profile writes or playback controls from the test.
 */
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { constants, cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, devices } from 'playwright'

if (quiet)
  throw Error('The continuous audio test requires native playback. Use test:timing for quiet UI checks.')
const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'hiyori-continuous-'))
const status = join(scratch, 'status.json')
const editions = ['N1', 'N1B', 'N1C']
const whole = process.argv.includes('--full')
const ids = process.env.HIYORI_EDITION ? [process.env.HIYORI_EDITION] : editions
assert.ok(
  ids.every((id) => editions.includes(id)),
  'Unknown edition',
)
const viewport = { width: 390, height: 844 }
const iso = (ms = Date.now()) => new Date(ms).toISOString()
const report = {
  pid: process.pid,
  started: iso(),
  viewport,
  mode: 'Isolated mobile Chromium sessions in real time',
  writtenMinutes: whole ? 110 : 0,
  runs: Object.fromEntries(ids.map((id) => [id, { state: 'preparing', errors: [] }])),
}
function save() {
  report.updated = iso()
  writeFileSync(status + '.tmp', JSON.stringify(report, null, 2) + '\n')
  renameSync(status + '.tmp', status)
}
console.log(JSON.stringify({ pid: process.pid, status }))
save()
const dist = join(scratch, 'dist')
cpSync(process.env.HIYORI_DIST || join(root, 'dist'), dist, {
  recursive: true,
  mode: constants.COPYFILE_FICLONE,
})
for (const file of ['serve.mjs', 'relay.mjs']) {
  cpSync(join(root, 'scripts', file), join(scratch, 'scripts', file))
}
const read = (file) => readFileSync(join(dist, file), 'utf8')
report.catalog = read('index.html').match(
  /name="hiyori-catalog" content="\.\/(data\/catalog-[a-f0-9]+\.json)"/,
)[1]
report.version = read('sw.js').match(/version="(hiyori-[a-f0-9]+)"/)[1]
const catalog = JSON.parse(read(report.catalog))
const baseTimeline = JSON.parse(readFileSync(join(root, 'public/aivis-clock/N1/timeline.json'), 'utf8'))

// Reserve an unused loopback port and launch only the temporary copy of the local server.
const probe = createServer().listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
await new Promise((resolve) => probe.close(resolve))
const base = 'http://127.0.0.1:' + port + '/'
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: scratch,
  env: { ...process.env, HIYORI_PORT: String(port), HIYORI_NO_OPEN: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
process.on('exit', () => server.kill())

// Passive DOM and native media observations. The handle lives only in this document.
function observer(id) {
  const media = {
    updates: 0,
    maxDriftMs: 0,
    maxUpdateGapMs: 0,
    lastSeconds: 0,
    ranges: [],
    events: [],
    interruptions: 0,
    seeksDuringPlayback: 0,
  }
  let last = 0
  let start = 0
  function event(e) {
    const a = e.target
    if (!(a instanceof HTMLAudioElement) || !a.matches('.track audio')) return
    const now = Date.now()
    const time = +a.currentTime.toFixed(3)
    const active = start && now > start + 1000 && now < start + 3299000
    if (e.type === 'timeupdate') {
      if (!start || !a.played.length) return
      if (last) media.maxUpdateGapMs = Math.max(media.maxUpdateGapMs, now - last)
      last = now
      media.updates++
      media.lastSeconds = time
      media.maxDriftMs = Math.max(media.maxDriftMs, Math.abs(Math.round(time * 1000) - (now - start)))
      media.ranges = Array.from({ length: a.played.length }, (_, i) => [
        +a.played.start(i).toFixed(3),
        +a.played.end(i).toFixed(3),
      ])
      return
    }
    if (active && ['pause', 'waiting', 'stalled', 'error'].includes(e.type)) media.interruptions++
    if (active && e.type === 'seeking') media.seeksDuringPlayback++
    if (media.events.length < 32) media.events.push({ event: e.type, time })
  }
  for (const name of [
    'playing',
    'seeking',
    'waiting',
    'stalled',
    'pause',
    'ended',
    'error',
    'ratechange',
    'timeupdate',
  ])
    document.addEventListener(name, event, true)
  return () => {
    const profile = JSON.parse(localStorage.getItem('hiyori.v1') || '{}')
    const sitting = profile.attempts?.[id]
    if (sitting && !sitting.break && sitting.stage === 1) start = sitting.deadline - 3300000
    const a = document.querySelector('.track audio')
    return {
      now: Date.now(),
      start,
      visible: document.visibilityState === 'visible',
      completed: !!document.querySelector('[data-testid="score"]'),
      number: Number(document.querySelector('.numbers .current')?.textContent),
      label: document.querySelector('.track b')?.textContent?.trim().split(/\s/)[0],
      played: sitting?.played.length,
      answered: sitting?.answers.slice(71).filter((x) => x >= 0).length,
      clock: document.querySelector('.clock')?.textContent,
      audio: a && {
        current: +a.currentTime.toFixed(3),
        duration: a.duration,
        paused: a.paused,
        muted: a.muted || a.volume === 0,
        rate: a.playbackRate,
      },
      media,
    }
  }
}

async function run(id) {
  const result = report.runs[id]
  const edition = catalog.voice.editions[id]
  const timeline = id === 'N1' ? baseTimeline : edition.timeline
  const track = id === 'N1' ? catalog.voice.timed : edition.path
  const errors = result.errors
  const issue = (message) => {
    if (errors.length < 30 && !errors.includes(message)) errors.push(message)
  }
  let browser
  try {
    assert.equal(timeline.total, 3300)
    assert.equal(timeline.items.length, 30)
    browser = await chromium.launch({ headless: true, args: ['--mute-audio'] })
    const context = await browser.newContext({ ...devices['Pixel 5'], viewport })
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    result.chromium = browser.version()
    result.track = track
    result.paper = catalog.tests[id].path
    const loaded = new Set()
    page.on('pageerror', (error) => issue(error.message.slice(0, 200)))
    page.on('response', (r) => {
      if (r.ok()) loaded.add(r.url())
      if (r.status() >= 400) issue(r.status() + ' ' + new URL(r.url()).pathname)
    })
    const tap = (name) => page.getByRole('button', { name, exact: true }).first().tap()
    const profile = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
    // The view can advance before the pending profile write has committed.
    const persisted = (intermission) =>
      page.waitForFunction(
        ({ id, intermission }) => {
          const sitting = JSON.parse(localStorage.getItem('hiyori.v1') || '{}').attempts?.[id]
          return sitting?.stage === 1 && sitting.break === intermission
        },
        { id, intermission },
      )
    const version = await page.goto(base + '#exam/' + id)
    assert.equal(version.headers()['x-hiyori-entry'], '/open.html?v=' + report.version)
    await page.getByRole('button', { name: '开始限时作答' }).waitFor()
    assert.ok(loaded.has(base + result.paper))
    if (whole && id === 'N1C') {
      await page.locator('.status-dot.ready').waitFor()
      await tap('下载 N1 模拟考（C 卷）')
      await page.getByRole('button', { name: 'N1 模拟考（C 卷）已存好' }).waitFor({ timeout: 60000 })
      await context.setOffline(true)
      await page.reload()
      await page.getByRole('button', { name: 'N1 模拟考（C 卷）已存好' }).waitFor()
      result.offline = true
    }
    const initial = await profile()
    assert.deepEqual(Object.keys(initial.attempts ?? {}), [])
    assert.equal(initial.scores?.length ?? 0, 0)
    result.state = 'written'
    save()
    await tap('开始限时作答')
    const choices = page.locator('.answer-grid button')
    await choices.first().waitFor()
    assert.equal(await page.locator('.numbers button').count(), 71)
    await page.waitForFunction(
      (id) => !!JSON.parse(localStorage.getItem('hiyori.v1') || '{}').attempts?.[id],
      id,
    )
    const paper = (await profile()).attempts[id]
    assert.equal(paper.deadline - paper.start, 110 * 60000)
    if (whole) {
      result.writing = {
        start: iso(paper.start),
        deadline: iso(paper.deadline),
        answered: 0,
        resumed: [],
      }
      console.log(JSON.stringify({ id, ...result.writing }))
      save()
    }
    // Exercise the complete answer sheet with visible taps, without consulting the answer key.
    for (let i = 0; i < 71; i++) {
      if (whole) {
        // 34 min language, 74 min reading, 2 min review. Keep sampling close to the deadline.
        const due =
          paper.start +
          Math.round(i < 45 ? (i / 45) * 34 * 60000 : 34 * 60000 + ((i - 45) / 26) * 74 * 60000)
        await delay(Math.max(0, due - Date.now()))
        if (id === 'N1B' && [8, 32, 62].includes(i)) {
          const beforePause = (await profile()).attempts[id]
          await tap('保存并离开（继续计时）')
          await page.locator('.brand').tap()
          await page.locator('.journal-resume').waitFor()
          await page.reload()
          await page.locator('.journal-resume').tap()
          await choices.first().waitFor()
          assert.deepEqual((await profile()).attempts[id], beforePause)
          result.writing.resumed.push(i + 1)
        }
        if (id === 'N1C' && [18, 49].includes(i)) {
          await page.reload()
          await choices.first().waitFor()
          assert.equal(await page.evaluate(() => navigator.onLine), false)
          result.writing.resumed.push(i + 1)
        }
        const a = (await profile()).attempts[id]
        assert.equal(a.index, i)
        assert.equal(a.deadline, paper.deadline)
        assert.equal(a.answers.filter((n) => n >= 0).length, i)
        assert.equal(await page.locator('.main-nav').count(), 0)
        assert.equal(await page.locator('.focused-header').count(), 1)
      }
      assert.equal(await page.locator('.numbers .current').textContent(), String(i + 1))
      await choices.nth(i % 4).tap()
      if (i < 70) await tap('下一题')
      if (whole) {
        result.writing.answered = i + 1
        result.writing.clock = await page.locator('.clock').innerText()
        save()
      }
    }
    assert.equal(await page.locator('.numbers .filled').count(), 71)
    if (whole) {
      await delay(Math.max(0, paper.deadline - Date.now() - 3000))
      assert.equal((await profile()).attempts[id].stage, 0)
    } else {
      await tap('提交本场')
      await tap('确认交卷')
    }
    await page.getByRole('button', { name: '开始听解', exact: true }).waitFor()
    await persisted(true)
    const written = (await profile()).attempts[id]
    if (whole) {
      result.writing.commitLagMs = Date.now() - paper.deadline
      assert.ok(result.writing.commitLagMs >= 0 && result.writing.commitLagMs < 3000)
      save()
    }
    assert.ok(written.break && written.stage === 1 && written.played.length === 0)
    assert.ok(written.answers.slice(0, 71).every((n) => n >= 0))
    const handle = await page.evaluateHandle(observer, id)
    const sample = () => handle.evaluate((read) => read())
    const before = Date.now()
    await tap('开始听解')
    await page.locator('.track audio').waitFor({ state: 'attached' })
    await persisted(false)
    await page.waitForFunction(() => {
      const a = document.querySelector('.track audio')
      return a && !a.paused && Number.isFinite(a.duration) && a.readyState >= 2
    })
    const first = await sample()
    assert.ok(first.start >= before - 100 && first.start <= first.now)
    if (!result.offline) assert.ok(loaded.has(base + track))
    else assert.equal(await page.evaluate(() => navigator.onLine), false)
    const deadline = first.start + 3300000
    Object.assign(result, {
      state: 'listening',
      started: iso(first.start),
      deadline: iso(deadline),
      duration: first.audio.duration,
      questions: [],
      previews: [],
      answers: [],
      samples: 0,
      maxClockDriftMs: 0,
    })
    console.log(JSON.stringify({ id, started: result.started, deadline: result.deadline }))
    let saved = 0
    let previous = 0
    while (Date.now() < deadline + 10000) {
      const s = await sample()
      if (s.completed) break
      const elapsed = (s.now - first.start) / 1000
      if (s.now < deadline && s.audio) {
        const slot = timeline.items.find((q) => q.end > elapsed) ?? timeline.items.at(-1)
        const drift = Math.round(1000 * Math.abs(s.audio.current - elapsed))
        result.samples++
        result.maxClockDriftMs = Math.max(result.maxClockDriftMs, drift)
        result.last = {
          number: s.number,
          phase: s.label,
          clock: s.clock,
          elapsed: +elapsed.toFixed(3),
          track: s.audio.current,
          played: s.played,
          answered: s.answered,
        }
        result.media = s.media
        if (!s.visible) issue('Hidden tab')
        if (s.audio.muted || s.audio.rate !== 1) issue('Unexpected mute or playback speed')
        if (s.audio.paused && s.now < deadline - 1000) issue('Unexpected pause')
        if (drift > 1600) issue('Clock drift over 1.6 seconds')
        if (elapsed > slot.begin + 1.6 && s.number !== slot.index + 1)
          issue('Wrong question at ' + (slot.index + 1))
        if (s.label === '正在听题' && !result.questions.includes(s.number))
          result.questions.push(s.number)
        if (s.label === '预读选项' && !result.previews.includes(s.number)) result.previews.push(s.number)
        if (s.label === '检查答案') result.review = true
        if (s.label === '作答时间' && s.number === slot.index + 1 && !result.answers.includes(s.number)) {
          await choices.nth(s.number % 3).tap()
          result.answers.push(s.number)
        }
        if (previous !== s.number || s.now - saved >= 15000) {
          previous = s.number
          saved = s.now
          save()
        }
      }
      await delay(900)
    }
    await page.getByTestId('score').waitFor()
    const snapshot = await profile()
    const score = snapshot.scores[0]
    const sitting = score.sitting
    result.media = (await sample()).media
    result.final = {
      commitLagMs: score.at - deadline,
      answered: sitting.answers.filter((a) => a >= 0).length,
      played: sitting.played.length,
      scores: snapshot.scores.length,
    }
    await page.reload()
    await page.getByTestId('score').waitFor()
    const restored = await profile()
    result.final.afterReload = restored.scores.length
    assert.deepEqual(restored.scores, snapshot.scores)
    if (whole) {
      await tap('查看备考记录')
      const row = page.locator('.study-paper').nth(editions.indexOf(id))
      await row.getByText('首次作答（限时记录完整）', { exact: true }).waitFor()
      result.final.completeEvidence = true
    }
    assert.equal(snapshot.scores.length, 1)
    assert.equal(snapshot.attempts[id], undefined)
    assert.ok(sitting.timed && score.id === id && sitting.id === id)
    assert.ok(result.final.commitLagMs >= 0 && result.final.commitLagMs <= 2000)
    assert.equal(result.final.answered, 101)
    const indices = timeline.items.map((slot) => slot.index)
    assert.deepEqual(sitting.played, indices)
    assert.deepEqual(
      result.questions,
      indices.map((i) => i + 1),
    )
    assert.deepEqual(
      result.previews,
      timeline.items.filter((q) => q.preview != null).map((q) => q.index + 1),
    )
    assert.deepEqual(result.answers, result.questions)
    assert.ok(result.review)
    assert.ok(Math.abs(result.duration - 3300) < 0.15)
    assert.equal(result.media.interruptions, 0)
    assert.equal(result.media.seeksDuringPlayback, 0)
    assert.ok(result.media.lastSeconds >= 3298)
    assert.ok(result.media.maxDriftMs < 1600)
    assert.ok(result.media.maxUpdateGapMs < 2000)
  } catch (e) {
    issue(String(e.message).slice(0, 800))
  } finally {
    result.state = errors.length ? 'failed' : 'passed'
    result.finished = iso()
    save()
    await browser?.close()
  }
}

try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Isolated server exited')
    }),
  ])
  save()
  await Promise.all(ids.map(run))
  report.success = Object.values(report.runs).every((r) => r.state === 'passed')
  if (!report.success) process.exitCode = 1
} finally {
  report.finished = iso()
  save()
  server.kill()
  console.log(JSON.stringify({ success: report.success, status }))
}
