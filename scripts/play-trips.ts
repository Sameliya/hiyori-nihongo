import { quietMedia } from './quiet-media.mjs'
// Run after building, e.g. tsx scripts/play-trips.ts --from=16 --to=25 --width=320
// Each viewport owns a fresh profile. Nothing is written into the page or its storage.
import assert from 'node:assert/strict'
import { planFor } from '../content/station'
import { taskLabel } from '../src/station/terminology'
import { activityLabel } from '../src/lib/feedbackLabels'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, type Browser, type Page } from '@playwright/test'
import { trips } from '../content/journey/index'
import { firstReminder } from '../src/encounter/reminders'
import type { Beat, Trip } from '../content/journey/types'
import type { Session } from '../src/adventure/session'
import { entryValue, fitsBeat, renderBoard } from '../src/adventure/boards'

const { values } = parseArgs({
  options: {
    from: { type: 'string', default: '1' },
    to: { type: 'string', default: '100' },
    width: { type: 'string' },
  },
})
const port = Number(process.env.HIYORI_PORT ?? 5196)
assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid HIYORI_PORT')
const baseURL = 'http://127.0.0.1:' + port
const from = Number(values.from),
  to = Number(values.to)
assert(
  Number.isInteger(from) && Number.isInteger(to) && 1 <= from && from <= to && to <= 100,
  'Expected 1 <= --from <= --to <= 100',
)
const routes = [
  { width: 320, height: 568, path: 0 },
  { width: 390, height: 844, path: 1 },
].filter((phone) => values.width === undefined || String(phone.width) === values.width)
assert(routes.length, 'Use --width=320 or --width=390')
assert.deepEqual(
  trips.map((t) => t.day),
  Array.from({ length: 100 }, (_, i) => i + 1).filter((i) => ![1, 2, 7, 91].includes(i)),
)
const itinerary = trips.filter((t) => t.day >= from && t.day <= to)
assert(itinerary.length, 'No regular trips in this range')

// Reuse a running instance only if it serves this exact build. Only stop our own child.
async function startServer() {
  const release = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8').match(
    /version="(hiyori-[0-9a-f]{16})"/,
  )?.[1]
  assert(release, 'Build dist before running play-trips')
  const probe = () => fetch(baseURL, { method: 'HEAD', signal: AbortSignal.timeout(2000) })
  const existing = await probe().catch(() => null)
  function verify(response: Response) {
    assert.equal(
      response.headers.get('X-Hiyori-Entry'),
      '/open.html?v=' + release,
      'Unexpected server or build at ' + baseURL,
    )
  }
  if (existing) {
    verify(existing)
    return
  }
  const child = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url))], {
    env: { ...process.env, HIYORI_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const stop = () => {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
  process.once('exit', stop)
  try {
    await Promise.race([
      once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) }),
      once(child, 'exit').then(() => {
        throw Error('Server exited before opening ' + baseURL)
      }),
    ])
    verify(await probe())
    return child
  } catch (e) {
    stop()
    throw e
  }
}
const choice = (page: Page, label: string, scope: string) =>
  page.locator(scope).getByRole('button', { name: label, exact: true })
const tap = (page: Page, label: string, scope = '.scene-step') => choice(page, label, scope).tap()
const single = (beat: Beat) => beat.mode === 'pick' || beat.mode === 'quote'
function storedValue(b: Beat, pieces: number[]) {
  return b.mode !== 'dial' && single(b) ? b.items[pieces[0]] : entryValue(b, pieces)
}
function mistake(b: Beat) {
  const wrong = [...b.answer]
  if (b.mode === 'dial') wrong[0] = (wrong[0] + 1) % (b.dials[0].length - 1)
  else if (single(b) || b.mode === 'pack') return [b.items.findIndex((_, i) => !b.answer.includes(i))]
  else [wrong[0], wrong[1]] = [wrong[1], wrong[0]]
  return wrong
}

async function submit(page: Page, b: Beat, ink: number[]) {
  if (b.mode === 'dial') {
    for (const [i, v] of ink.entries()) {
      const row = page.locator('.dial-row').nth(i)
      assert.equal(await row.locator('strong').textContent(), b.dials[i][0])
      const option = row.getByRole('button', { name: b.dials[i][v + 1], exact: true })
      // Move the dial clear of the sticky navigation before a real touch.
      await option.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await option.tap()
    }
  } else if (single(b)) {
    await tap(page, activityLabel(b.items[ink[0]]), '.decisions')
    return
  } else {
    for (const i of ink) await tap(page, b.items[i], '.piece-bank')
  }
  await page.locator('.board-submit').tap()
}

async function saved(page: Page, day: number): Promise<Session> {
  return page.evaluate((day) => {
    const { drafts, domains } = JSON.parse(localStorage.getItem('hiyori.v1')!)
    if (drafts['adventure:cursor'] !== String(day)) throw Error('Unexpected journey cursor')
    return domains.adventure[day]
  }, day)
}

// Check before Playwright scrolls to the next button. Wait for the app's own RAF,
// then hit-test the edges and centre of both the feedback and the forward action.
async function outcome(page: Page, text: string, success: boolean) {
  const feedback = page.locator('.scene-outcome .feedback.' + (success ? 'good' : 'warn'))
  await feedback.waitFor()
  assert.equal(await feedback.textContent(), text)
  const obstruction = await feedback.evaluate(async (el, success) => {
    await document.fonts.ready
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
    if (document.documentElement.scrollWidth > innerWidth) return 'Horizontal overflow'
    const targets = [el]
    if (success) targets.push(el.closest('.scene-outcome')!.querySelector('button')!)
    for (const target of targets) {
      const { left, right, top, bottom, width, height } = target.getBoundingClientRect()
      if (!width || !height || left < 0 || top < 0 || right > innerWidth || bottom > innerHeight)
        return target.className + ' out of viewport ' + JSON.stringify({ left, right, top, bottom })
      for (const x of [left + 12, left + width / 2, right - 12]) {
        for (const y of [top + 4, top + height / 2, bottom - 4]) {
          const hit = document.elementFromPoint(x, y)
          if (!target.contains(hit))
            return (
              target.className +
              ' hidden by ' +
              hit?.tagName +
              '.' +
              hit?.className +
              ' at ' +
              x +
              ',' +
              y
            )
        }
      }
    }
    return ''
  }, success)
  assert(!obstruction, obstruction)
}

async function checkRetry(page: Page, day: number, b: Beat) {
  const wrong = mistake(b)
  assert(
    wrong.every(Number.isInteger) && wrong.every((n) => n >= 0) && !fitsBeat(b, wrong),
    'No single wrong submission',
  )
  await submit(page, b, wrong)
  await page.locator('.scene-outcome .feedback.warn').waitFor()
  const before = await saved(page, day)
  const message = firstReminder(day, before)?.[1] ?? b.miss
  await outcome(page, activityLabel(message), false)
  const { current } = before
  assert.equal(before.history.length, 0)
  assert.equal(current.solved, false)
  assert.equal(current.first, storedValue(b, wrong))
  assert.equal(current.last, current.first)
  assert.equal(current.misses, 1)
  assert.equal(current.transcript, true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await outcome(page, activityLabel(message), false)
  assert.deepEqual(await saved(page, day), before)
  await page.locator('.scene-script').waitFor()
  assert.equal(await page.locator('.encounter-proof').count(), 0)
  assert.equal(!!firstReminder(day, before), day <= 11)
  if (b.mode !== 'dial' && single(b)) {
    const tried = page.locator('.decisions button.tried')
    assert.equal(await tried.textContent(), activityLabel(b.items[wrong[0]]))
    assert.equal(await tried.isDisabled(), day > 11)
  } else {
    assert.deepEqual(current.ink, wrong)
    assert.equal(await page.locator('.board-submit').isDisabled(), day > 11)
    const selected = page.locator('.mission-board button[aria-pressed=true]')
    assert.equal(await selected.count(), wrong.length)
    for (const [row, i] of wrong.entries()) {
      const selectedButton =
        b.mode === 'dial'
          ? page
              .locator('.dial-row')
              .nth(row)
              .getByRole('button', { name: b.dials[row][i + 1], exact: true })
          : choice(page, b.items[i], '.piece-bank')
      assert.equal(await selectedButton.getAttribute('aria-pressed'), 'true')
    }
    await tap(page, '重置', '.board-caption')
    await selected.first().waitFor({ state: 'detached' })
  }
  return current.first
}

async function receipt(page: Page, t: Trip, branch: string) {
  await page.getByRole('heading', { name: '委托完成', exact: true }).waitFor()
  const ticket = page.locator('.ticket-stub')
  assert.equal(
    await ticket.locator('small').textContent(),
    '第 ' + String(t.day).padStart(2, '0') + ' 站 ' + branch,
  )
  assert.equal(await ticket.locator('p').textContent(), t.ending)
  assert(await page.getByText(/看过日文，改了 1 次/).isVisible())
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Receipt overflow',
  )
}
async function play(page: Page, t: Trip, path: number, count: number) {
  const { day, fork } = t
  const branch = fork.paths[path]
  await page.getByRole('heading', { name: planFor(t.day).topic, exact: true }).waitFor()
  assert.equal(await page.locator('.trip-intro p').textContent(), t.intro)
  const history: string[] = []
  let firstMistake = ''
  for (const [i, original] of t.scenes.entries()) {
    if (i === fork.at) {
      await page.getByRole('heading', { name: fork.prompt, exact: true }).waitFor()
      await tap(page, branch, '.decisions')
      await outcome(page, '你选择了「' + branch + '」。', true)
      history.push(branch)
      await tap(page, '继续', '.scene-outcome')
    }
    const b = i === fork.at && path === 1 ? fork.other : original
    await page.getByRole('heading', { name: b.prompt, exact: true }).waitFor()
    if (b.note) assert.equal(await page.locator('.scene-note p').textContent(), b.note)
    if (b.audio) {
      const disabled = page.locator('.decisions button,.dial-row button,.piece-bank button').first()
      assert(await disabled.isDisabled(), 'Listening gate open before transcript')
      await tap(page, '看日文')
      await page.locator('.scene-script p').first().waitFor()
    }
    if (i === 0) firstMistake = await checkRetry(page, day, b)
    await submit(page, b, b.answer)
    await outcome(page, activityLabel(b.win), true)
    assert.equal(await page.locator('.submission span').textContent(), renderBoard(b, b.answer))
    history.push(storedValue(b, b.answer))
    await tap(page, i === 2 ? '完成委托' : '继续', '.scene-outcome')
  }
  await receipt(page, t, branch)
  const completed = await saved(page, day)
  assert.equal(completed.cleared, count)
  assert(completed.firstAt)
  assert.deepEqual(
    completed.history.map((a) => a.last),
    history,
  )
  assert.deepEqual(
    completed.history.map((a) => a.misses),
    [1, 0, 0, 0],
  )
  assert(completed.history.every((a) => a.solved))
  assert.equal(completed.history[0].first, firstMistake)
  assert.deepEqual(completed.firstRun, completed.history)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await receipt(page, t, branch)
  assert.deepEqual(await saved(page, day), completed)
}

let screenshotTaken = false
async function travel(browser: Browser, { width, height, path }: (typeof routes)[number]) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  })
  await quietMedia(context)
  const page = await context.newPage()
  page.setDefaultTimeout(5500)
  page.setDefaultNavigationTimeout(10000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  let day = 0
  try {
    for (const [i, t] of itinerary.entries()) {
      const consecutive = day === t.day - 1
      day = t.day
      if (consecutive) {
        // Node has no browser catalog for unrenamed task titles.
        const label = taskLabel(t.day)
        await tap(page, '下一站 ' + (label === '开始委托' ? t.action : label), '.route-onward')
      } else await page.goto('/#adventure/' + day, { waitUntil: 'domcontentloaded' })
      await play(page, t, path, i + 1)
      assert.deepEqual(errors, [])
      if (i === 0 || (i + 1) % 10 === 0 || i === itinerary.length - 1)
        console.log(
          width + '×' + height,
          'day',
          day,
          i + 1 + '/' + itinerary.length,
          'elapsed',
          Math.round((performance.now() - start) / 1000) + 's',
        )
    }
    const cleared = await page.evaluate(() => {
      const { domains } = JSON.parse(localStorage.getItem('hiyori.v1')!)
      return Object.keys(domains.adventure)
        .filter((k) => domains.adventure[k].firstRun)
        .map(Number)
        .sort((a, b) => a - b)
    })
    assert.deepEqual(
      cleared,
      itinerary.map((t) => t.day),
    )
  } catch (e) {
    if (!screenshotTaken && !page.isClosed()) {
      screenshotTaken = true
      const file = join(tmpdir(), 'hiyori-trips-' + process.pid + '-' + width + '-' + day + '.jpg')
      console.error({
        width,
        day,
        errors,
        location: page.url(),
        file,
        step: await page
          .locator('.scene-step h2')
          .first()
          .textContent({ timeout: 300 })
          .catch(() => null),
      })
      await page.screenshot({ path: file, type: 'jpeg', quality: 40, timeout: 2500 }).catch(() => {})
    }
    throw e
  } finally {
    await context.close()
  }
}

const start = performance.now()
const child = await startServer()
try {
  const browser = await chromium.launch({
    args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  })
  try {
    await Promise.all(routes.map((r) => travel(browser, r)))
    console.log(
      'Passed',
      itinerary.length * routes.length,
      'trips,',
      itinerary.length * routes.length * 4,
      'successful steps,',
      itinerary.length * routes.length,
      'retries',
    )
  } finally {
    await browser.close()
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    const closed = once(child, 'exit')
    child.kill()
    await closed
  }
}
