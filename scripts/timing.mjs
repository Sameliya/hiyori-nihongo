import { quiet, quietMedia } from './quiet-media.mjs'
/**
 * N1 production check. Advances the page's JS clock; it does not wait out the media.
 * HIYORI_EDITION selects N1 (default), N1B or N1C. Start each edition in its own process.
 * HIYORI_URL points at an existing loopback build; otherwise a private server is used.
 * FFmpeg can come from HIYORI_FFMPEG, PATH, or Python imageio-ffmpeg.
 */
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as pause } from 'node:timers/promises'
import { chromium } from 'playwright'

const began = performance.now()
const root = fileURLToPath(new URL('../', import.meta.url))
const edition = process.env.HIYORI_EDITION || 'N1'
assert.ok(['N1', 'N1B', 'N1C'].includes(edition), 'HIYORI_EDITION must be N1, N1B or N1C')
const original = edition === 'N1'
const outputDir = process.env.HIYORI_TIMING_DIR || join(root, 'docs/rework')
const out = join(outputDir, original ? 'timing.json' : 'timing-' + edition + '.json')
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const voiceDir = 'public/reserve-voice/' + edition
const clockDir = 'public/vertex-clock/' + edition
const timeline = read(clockDir + '/timeline.json')
const external =
  process.argv[2] ||
  process.env.HIYORI_URL ||
  process.env.HIYORI_BASE_URL ||
  (process.env.HIYORI_PORT ? 'http://127.0.0.1:' + process.env.HIYORI_PORT : '')
const base = new URL(external || 'http://127.0.0.1:5340/')
assert.ok(
  ['127.0.0.1', 'localhost'].includes(base.hostname) && base.protocol === 'http:',
  'Loopback HTTP only',
)
let server, driver
const evidence = {
  edition,
  started: new Date().toISOString(),
  url: base.href,
  ownServer: !external,
  method: quiet
    ? 'Playwright clock + simulated media events + file metadata, no native audio output'
    : 'Playwright clock + native HTMLAudioElement seeking + FFmpeg metadata, no wall-clock playback test',
  capSeconds: 30,
  success: false,
  errors: [],
  phases: [],
  positions: [],
}
function save() {
  mkdirSync(outputDir, { recursive: true })
  evidence.wallMs = Math.round(performance.now() - began)
  writeFileSync(out, JSON.stringify(evidence, null, 2) + '\n')
}
const watchdog = setTimeout(() => {
  evidence.errors.push('Wall-clock cap reached')
  evidence.success = false
  server?.kill()
  driver?.process().kill()
  save()
  process.exit(1)
}, 28500)
const run = (file, args) => spawnSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 2300 })
function mediaMeta(track) {
  let binary = process.env.HIYORI_FFMPEG,
    provider = 'HIYORI_FFMPEG'
  if (!binary && run('ffmpeg', ['-version']).status === 0) {
    binary = 'ffmpeg'
    provider = 'PATH'
  }
  if (!binary) {
    try {
      binary = createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg').path
      provider = '@ffmpeg-installer/ffmpeg (dev)'
    } catch {
      /* platforms without a bundled executable can use imageio */
    }
  }
  if (!binary) {
    const candidates = [
      '.scratch/author/Scripts/python.exe',
      '.venv/Scripts/python.exe',
      '.venv/bin/python',
    ]
      .map((p) => join(root, p))
      .filter((p) => existsSync(p))
    for (const py of [...candidates, 'python', 'python3']) {
      const probe = run(py, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'])
      if (probe.status === 0) {
        binary = probe.stdout.trim()
        provider = 'imageio-ffmpeg'
        break
      }
    }
  }
  if (!binary) throw Error('Set HIYORI_FFMPEG or install FFmpeg / Python imageio-ffmpeg')
  const info = run(binary, [
    '-nostdin',
    '-hide_banner',
    '-i',
    join(root, 'dist', track),
    '-frames:a',
    '1',
    '-f',
    'null',
    '-',
  ])
  assert.equal(info.status, 0, info.stderr || 'Cannot probe MP3')
  const duration = info.stderr.match(/Duration: (\d+):(\d+):(\d+\.\d+)/)
  assert.ok(duration, 'No decoded media duration')
  const seconds = +duration[1] * 3600 + +duration[2] * 60 + +duration[3]
  const codec = info.stderr.match(/Audio: mp3[^\r\n]+/)?.[0]
  assert.ok(codec?.includes('24000 Hz'))
  assert.ok(Math.abs(seconds - 55 * 60) < 0.06)
  assert.equal(timeline.total, 55 * 60)
  evidence.media = {
    track,
    provider,
    codec,
    duration: duration[0],
    seconds,
    timelineSeconds: timeline.total,
    speechSeconds: timeline.spoken,
    reviewStarts: timeline.review,
  }
}
async function start() {
  if (!external) {
    server = spawn(process.execPath, ['scripts/serve.mjs'], {
      cwd: root,
      env: { ...process.env, HIYORI_PORT: '5340', HIYORI_NO_OPEN: '1' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.once('exit', (n) => reject(Error('Cannot open test server ' + n)))
      server.stdout.once('data', resolve)
    })
  }
  const res = await fetch(base, { signal: AbortSignal.timeout(1800), redirect: 'error' })
  assert.equal(res.status, 200)
  const catalog = (await res.text()).match(
    /name="hiyori-catalog" content="\.\/(data\/catalog-[0-9a-f]+\.json)"/,
  )?.[1]
  assert.ok(catalog, 'Missing production catalog')
  evidence.catalog = catalog
  const meta = read('dist/' + catalog)
  const recording = meta.voice.editions?.[edition]
  assert.deepEqual(recording?.timeline, timeline, 'Wrong timeline in production catalog')
  const track = original ? meta.voice.timed : recording.path
  const source = clockDir + '/listen.mp3'
  assert.ok(
    readFileSync(join(root, 'dist', track)).equals(readFileSync(join(root, source))),
    'Production recording differs from ' + source,
  )
  mediaMeta(track)
  evidence.paper = meta.tests[edition].path
  const questions = read('dist/' + evidence.paper)
  assert.equal(questions.length, 101)
  for (const [i, q] of questions.entries()) assert.equal(q.id, edition + '-' + (i + 1))
  if (!original) {
    const recorded = read(voiceDir + '/texts.json')
    for (const { id, type, material, prompt, answers } of questions.slice(71))
      assert.deepEqual(recorded[id], { type, material, prompt, answers }, 'Stale recording for ' + id)
  }
  assert.equal(timeline.items.length, 30)
  assert.equal(timeline.items[0].begin, 0)
  assert.equal(timeline.items.at(-1).end, timeline.review)
  for (const [i, item] of timeline.items.entries()) {
    assert.equal(item.index, 71 + i)
    if (i) assert.equal(item.begin, timeline.items[i - 1].end)
    assert.ok(item.begin < item.answer && item.answer < item.end)
    assert.deepEqual(
      [...item.order].sort(),
      questions[item.index].answers.map((_, i) => i),
    )
  }
  return questions
}
async function check(questions) {
  driver = await chromium.launchServer({
    headless: true,
    timeout: 5500,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const browser = await chromium.connect(driver.wsEndpoint())
  // newPage creates a fresh browser context, isolating the sitting and its media cache.
  const p = await browser.newPage({
    ...(process.env.HIYORI_MOBILE === '1'
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1366, height: 900 } }),
  })
  await quietMedia(p)
  evidence.chromium = browser.version()
  evidence.viewport = p.viewportSize()
  evidence.mediaMode = quiet ? 'simulated events and real metadata' : 'native seeking'
  p.setDefaultTimeout(2500)
  p.setDefaultNavigationTimeout(4500)
  p.on('pageerror', (err) => evidence.errors.push(err.message))
  const loaded = new Set()
  p.on('response', (r) => {
    if (r.ok()) loaded.add(r.url())
    if (r.status() >= 400) evidence.errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') evidence.errors.push(m.text().slice(0, 180))
  })
  const epoch = Date.now()
  await p.clock.install({ time: new Date(epoch) })
  await p.goto(new URL('#exam/' + edition, base).href)
  const press = (label) =>
    p.getByRole('button', { name: label, exact: true }).first().click({ force: true })
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
  const attempt = async () => (await state()).attempts?.[edition]
  const now = () => p.evaluate(() => Date.now())
  const current = () => p.locator('.numbers .current')
  const claim = async (op, label, limit = 1900) => {
    const from = performance.now()
    while (!(await op())) {
      if (performance.now() - from > limit) throw Error(label)
      await pause(14)
    }
  }
  const jump = async (at) => {
    const delta = Math.round(at - (await now()))
    assert.ok(delta > 0, 'Nonpositive clock jump ' + delta)
    await p.clock.fastForward(delta)
  }
  const pick = async (index) => {
    const q = questions[index]
    const position = await p.evaluate(
      ({ number, key, order }) => {
        const selected = document.querySelector('.numbers .current')?.textContent
        if (+selected !== number) throw Error('Wrong item ' + selected + ' vs ' + number)
        const buttons = Array.from(document.querySelectorAll('.answer-grid button'))
        const i = order
          ? order.indexOf(0)
          : buttons.findIndex((b) => b.querySelector('span')?.textContent === key)
        if (!buttons[i] || buttons[i].disabled) throw Error('Answer unavailable at ' + number)
        buttons[i].click()
        return i + 1
      },
      { number: index + 1, key: q.answers[0], order: timeline.items[index - 71]?.order },
    )
    return position
  }
  const freeze = async () => p.clock.pauseAt(new Date((await now()) + 600))
  // React Suspense can defer committing the loaded paper. Let the app clock
  // tick during navigation, then suspend it only after the view is interactive.
  const reload = async (locator) => {
    await p.clock.resume()
    await p.reload()
    await locator.waitFor()
    await freeze()
  }
  await p.getByRole('button', { name: '开始限时考试' }).waitFor()
  const initial = await state()
  assert.deepEqual(Object.keys(initial.attempts ?? {}), [])
  assert.equal(initial.scores?.length ?? 0, 0)
  assert.ok(loaded.has(new URL(evidence.paper, base).href), 'Expected paper was not loaded')
  await freeze()
  await press('开始限时考试')
  await claim(async () => Boolean(await attempt()), 'Missing save after start')
  const written = await attempt()
  assert.equal(written.id, edition)
  assert.equal((written.deadline - written.start) / 60000, 110)
  assert.equal(await p.locator('.numbers button').count(), 71)
  evidence.written = { minutes: 110, answers: [], clock: await p.locator('.clock').innerText() }
  for (let i = 0; i < 71; i++) {
    if (i) await p.evaluate((n) => document.querySelector('.numbers').children[n].click(), i)
    evidence.written.answers.push(await pick(i))
  }
  await claim(
    async () => (await attempt()).answers.slice(0, 71).every((a) => a === 0),
    'Written responses did not persist',
  )
  await jump(written.deadline - 10000)
  await reload(current())
  assert.equal(await current().textContent(), '71')
  assert.equal(await p.locator('.numbers .filled').count(), 71)
  assert.equal((await attempt()).deadline, written.deadline)
  await jump(written.deadline - 1000)
  assert.equal(await p.locator('.clock').innerText(), '00:01')
  evidence.phases.push({
    phase: 'written-before-expiry',
    remainingMs: written.deadline - (await now()),
    restoredAnswers: 71,
  })
  await jump(written.deadline)
  const rest = p.getByRole('button', { name: '开始听解', exact: true })
  await rest.waitFor()
  await p.clock.fastForward(20 * 60 * 1000)
  await reload(rest)
  assert.equal((await attempt()).break, true)
  evidence.phases.push({
    phase: 'intermission-after-reload',
    virtualSeconds: 1200,
    awaitingExplicitStart: true,
  })
  await press('开始听解')
  const startListen = await now()
  const watch = async () => {
    await claim(
      async () =>
        await p.evaluate(() => {
          const a = document.querySelector('.track audio')
          return a && Number.isFinite(a.duration) && !a.paused && a.readyState >= 2
        }),
      edition + ' recording not playing',
      3500,
    )
  }
  await watch()
  assert.ok(loaded.has(new URL(evidence.media.track, base).href), 'Expected recording was not loaded')
  const timed = await attempt()
  assert.equal(timed.deadline - startListen, 55 * 60 * 1000)
  assert.equal(await p.locator('.numbers button').count(), 30)
  evidence.listening = {
    minutes: 55,
    clock: await p.locator('.clock').innerText(),
    start: startListen,
    deadline: timed.deadline,
  }
  const position = async (slot, t, phase) => {
    const at = startListen + Math.round(t * 1000)
    if (at > (await now())) await jump(at)
    await claim(
      async () =>
        await p.evaluate(
          ({ n, t, phase }) => {
            const a = document.querySelector('.track audio')
            return (
              +document.querySelector('.numbers .current')?.textContent === n &&
              document.querySelector('.track b')?.textContent.includes(phase) &&
              !a.paused &&
              !a.seeking &&
              Math.abs(a.currentTime - t) < 1.6
            )
          },
          { n: slot.index + 1, t, phase },
        ),
      'Track or phase mismatch for ' + (slot.index + 1) + ' ' + phase,
    )
    const data = await p.evaluate(() => {
      const a = document.querySelector('.track audio')
      return {
        number: +document.querySelector('.numbers .current').textContent,
        clock: document.querySelector('.clock').textContent,
        label: document.querySelector('.track b').textContent,
        trackSeconds: +a.currentTime.toFixed(3),
        duration: a.duration,
        rate: a.playbackRate,
      }
    })
    assert.equal(data.rate, 1)
    assert.ok(Math.abs(data.duration - evidence.media.seconds) < 0.15)
    return { ...data, requested: t }
  }
  for (const slot of timeline.items) {
    // A two-second jump exceeds the player's deliberate 1.5 s drift tolerance,
    // ensuring the first probe also checks a native seek rather than the initial frame.
    const startTime = slot.begin + 2
    const found = await position(slot, startTime, '正在听题')
    if (slot.preview != null)
      found.preview = await position(slot, (slot.preview + slot.resume) / 2, '预读选项')
    found.answer = await position(slot, slot.answer + 1, '作答时间')
    found.markedPosition = await pick(slot.index)
    if (slot.index === 86) {
      await press('标记回看')
      await claim(async () => (await attempt()).flagged.includes(slot.index), 'Flag not persisted')
      await reload(p.locator('.track'))
      await p.getByRole('button', { name: '继续收听', exact: true }).waitFor()
      assert(await p.locator('.track audio').evaluate((a) => a.paused))
      await press('继续收听')
      await watch()
      const restored = await position(slot, ((await now()) - startListen) / 1000, '作答时间')
      assert.equal((await attempt()).deadline, timed.deadline)
      assert.equal(await p.locator('.answer[aria-pressed=true]').count(), 1)
      assert.equal(await p.locator('.numbers .flagged').count(), 1)
      evidence.phases.push({
        phase: 'listening-restored',
        ...restored,
        deadlineUnchanged: true,
        answer: true,
        flag: true,
      })
    }
    evidence.positions.push(found)
  }
  evidence.phases.push({
    phase: 'review',
    ...(await position(timeline.items.at(-1), timeline.review + 1, '检查答案')),
  })
  await jump(timed.deadline - 1000)
  assert.equal(await p.locator('.clock').innerText(), '00:01')
  assert.equal(await p.locator('.numbers .filled').count(), 30)
  await jump(timed.deadline)
  await p.clock.resume()
  await p.getByTestId('score').waitFor()
  const snap = await state()
  const result = snap.scores[0]
  assert.equal(result.id, edition)
  assert.equal(result.sitting.id, edition)
  assert.ok(result.sitting.played.length < 30, 'Clock jumps counted as a complete listening paper')
  assert.equal(result.sitting.answers.length, 101)
  assert.equal(result.sitting.answers.filter((a) => a === 0).length, 101)
  assert.equal(result.at, timed.deadline)
  assert.equal(snap.scores.length, 1)
  assert.equal(result.passed, false, 'Clock jumps must not earn a full-paper pass')
  assert.equal(snap.awards['pass:' + edition], undefined)
  await p.getByText('限时记录不完整', { exact: true }).waitFor()
  assert.equal(result.score, 180)
  assert.equal(snap.attempts[edition], undefined)
  const printed = await p.getByTestId('score').innerText()
  assert.match(printed, /180\s*\/\s*180/)
  await p.reload()
  await p.getByTestId('score').waitFor()
  assert.equal(await p.getByTestId('score').innerText(), printed)
  const restored = await state()
  assert.equal(restored.scores.length, 1)
  assert.deepEqual(restored.scores[0].sitting.played, result.sitting.played)
  evidence.result = {
    correct: result.right,
    played: result.sitting.played.length,
    printed,
    committedAt: result.at,
    deadlineMatches: true,
    restoredAfterReload: true,
    records: 1,
  }
  const samples = evidence.positions.flatMap((row) => [row, row.preview, row.answer].filter(Boolean))
  evidence.summary = {
    questionStarts: evidence.positions.length,
    optionPreviews: evidence.positions.filter((row) => row.preview).length,
    answerWindows: evidence.positions.filter((row) => row.answer).length,
    maxSampleDriftMs: Math.round(
      Math.max(...samples.map((s) => Math.abs(s.trackSeconds - s.requested))) * 1000,
    ),
  }
  assert.deepEqual(evidence.errors, [])
  await browser.close()
}
try {
  await check(await start())
  evidence.success = true
} catch (e) {
  evidence.errors.push(e.message?.slice(0, 500) || String(e))
  console.error(e)
  process.exitCode = 1
} finally {
  if (server) server.kill()
  if (driver) await driver.kill().catch(() => driver.process().kill())
  save()
  clearTimeout(watchdog)
  console.log(
    JSON.stringify({
      edition,
      success: evidence.success,
      wallMs: evidence.wallMs,
      seeks: evidence.positions.length,
      phases: evidence.phases.length,
      result: evidence.result,
      errors: evidence.errors,
    }),
  )
}
