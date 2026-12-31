// Four views of every station on one disposable phone. A mixed fixture makes
// it possible to tell "learned", "visited", "cleared" and "mastered" apart.
// HIYORI_PORT=5198 node --import tsx scripts/check-stations.ts [--webkit]
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { chromium, webkit } from '@playwright/test'
import { stationPlans, planFor } from '../content/station'
import { routeFor } from '../content/journey'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'
import { writeRecord } from '../src/lib/domains'
import { taskFor } from '../src/adventure/scenes'
import { advance, start, sessionKey, type Action } from '../src/adventure/session'
import {
  changeCheckpoint,
  checkpointStatus,
  questionOrder,
  type CheckAction,
} from '../src/checkpoint/engine'
import { interval } from '../src/checkpoint/schema'
import { stationLabel } from '../src/station/terminology'
import { quiet, quietMedia } from './quiet-media.mjs'
import { readSources } from './parse'

const { values } = parseArgs({
  options: { webkit: { type: 'boolean' }, 'fixture-only': { type: 'boolean' } },
})
const lessons = readSources().courses
const phases = [
  [false, false, false],
  [true, false, false],
  [false, true, false],
  [true, true, false],
  [true, true, true],
] as const

function visit(p: Profile, day: number, at: number, count: number) {
  const d = { ...lessons[day - 1], ...routeFor(day) }
  const stop = { day, steps: 4 as const, title: d.title, task: '' }
  let session = start(day)
  function act(action: Action) {
    const next = advance(stop, session, taskFor(stop, d, session), action)
    assert.notEqual(next, session, stationLabel(day) + ' ' + action.type)
    session = next
  }
  for (let turn = 0; turn < stop.steps; turn++) {
    const task = taskFor(stop, d, session)!
    if (task.lines) act({ type: 'showText' })
    const b = task.beat
    if (b && !task.choices.length) {
      b.answer.forEach((value, row) =>
        act(b.mode === 'dial' ? { type: 'dial', row, value } : { type: 'tile', index: value }),
      )
      act({ type: 'deliver' })
    } else act({ type: 'answer', value: task.choices.find(task.accepts)! })
    assert(session.current.solved)
    act({ type: 'next' })
  }
  assert.equal(session.firstRun?.length, 4)
  writeRecord(p, sessionKey(stop), { ...session, firstAt: at, updated: at, cleared: count })
}
function check(p: Profile, day: number, at: number, transfer: boolean) {
  const plan = planFor(day)
  const act = (a: CheckAction, time = at) => {
    const revision = p.checkpoints?.[day]?.revision ?? 0
    assert(changeCheckpoint(p, plan, revision, a, time), stationLabel(day) + ' ' + a.type)
  }
  for (const index of questionOrder(p.created, day, 1)) {
    if (index === 2) act({ type: 'show' })
    act({ type: 'pick', index, value: plan.check[index].key })
    act({ type: 'next', index })
  }
  if (transfer)
    for (const phase of ['tomorrow', 'week'] as const) {
      const time = at + (phase === 'tomorrow' ? 1 : 7) * interval
      const dueId = checkpointStatus(p, day, time).dueId
      assert(dueId)
      act({ type: 'prepare', phase, dueId, value: plan[phase].key }, time)
      act({ type: 'transfer', phase, dueId }, time)
    }
  const state = checkpointStatus(p, day)
  assert.equal(state.passed, true)
  assert.equal(state.independent, false)
  assert.equal(state.mastered, transfer)
}

function sample() {
  const p = fresh()
  p.onboarding = 'skipped'
  p.created = Date.UTC(2022, 10, 5)
  assert.equal(stationPlans.length, 100)
  let visited = 0
  for (let day = 1; day <= 100; day++) {
    const [learned, practiced, passed] = phases[(day - 1) % phases.length]
    const at = p.created + day * 9 * interval
    if (learned) p.steps[day] = ['新知']
    if (practiced) visit(p, day, at, ++visited)
    if (passed) check(p, day, at + 1000, day % 10 === 0)
  }
  const saved = profileSchema.parse(p)
  assert.equal(Object.keys(saved.checkpoints ?? {}).length, 20)
  assert.equal(Object.keys(saved.domains?.adventure ?? {}).length, 60)
  assert.equal(saved.log.filter((e) => e.skill === '听力').length, 0)
  return saved
}

const screens = [
  {
    view: 'journal',
    title: '.journal-story h1',
    number: '.journal-day',
    steps: '.station-flow .flow-step[data-complete]',
  },
  {
    view: 'lesson',
    title: '.lesson-heading h1',
    number: '.lesson-picker > span',
    steps: '.lesson-heading .station-steps button',
  },
  {
    view: 'adventure',
    title: '.scene-sheet h1',
    number: '.scene-sheet > .row',
    steps: '.adventure .station-steps button',
  },
  {
    view: 'map',
    title: '.ticket-body h2',
    number: '.ticket-ordinal',
    steps: '.ticket .station-steps button',
  },
] as const
async function run(profile: Profile) {
  const port = Number(process.env.HIYORI_PORT ?? 5198)
  assert(Number.isInteger(port) && port > 0 && port <= 65535)
  const baseURL = 'http://127.0.0.1:' + port
  const version = readFileSync('dist/sw.js', 'utf8').match(/hiyori-[0-9a-f]{16}/)?.[0]
  assert(version)
  const online = await fetch(baseURL + '/sw.js', { redirect: 'error' })
  assert(online.ok)
  assert.equal((await online.text()).match(/hiyori-[0-9a-f]{16}/)?.[0], version)
  const engine = values.webkit ? webkit : chromium
  const viewport = values.webkit ? { width: 390, height: 844 } : { width: 320, height: 568 }
  const faults: string[] = []
  const browser = await engine.launch(
    values.webkit ? {} : { args: ['--mute-audio', '--disable-audio-output'] },
  )
  try {
    const ctx = await browser.newContext({
      baseURL,
      isMobile: true,
      hasTouch: true,
      viewport,
      locale: 'zh-CN',
      reducedMotion: 'reduce',
    })
    await quietMedia(ctx)
    await ctx.route('**/*', (route) => {
      const req = route.request()
      const url = new URL(req.url())
      if (
        url.origin !== baseURL ||
        !['GET', 'HEAD'].includes(req.method()) ||
        url.pathname.startsWith('/api/')
      ) {
        faults.push('Unexpected ' + req.method() + ' ' + url.origin)
        return route.abort()
      }
      return route.continue()
    })
    await ctx.addInitScript(
      ({ profile, baseURL }) => {
        if (location.origin === baseURL && !localStorage.getItem('hiyori.v1'))
          localStorage.setItem('hiyori.v1', JSON.stringify(profile))
      },
      { profile, baseURL },
    )
    const page = await ctx.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror', (error) => faults.push(error.message))
    page.on('console', (event) => {
      if (event.type() === 'error') faults.push(event.text().slice(0, 140))
    })
    page.on('response', (response) => {
      if (response.status() >= 400)
        faults.push(response.status() + ' ' + new URL(response.url()).pathname)
    })
    let inspected = 0
    for (let day = 1; day <= 100; day++) {
      for (const screen of screens) {
        const path = '/#' + screen.view + '/' + day + (screen.view === 'lesson' ? '/0' : '')
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await page.locator(screen.title).waitFor()
        // WebKit can expose zero maxTouchPoints in an emulated phone. Verify
        // the actual trusted touch on an inert heading, not just its capability flag.
        if (!inspected) {
          await page.evaluate(() => {
            window.addEventListener(
              'touchstart',
              (event) => {
                Reflect.set(window, '__stationTouch', event.isTrusted && event.touches.length === 1)
              },
              { once: true, passive: true, capture: true },
            )
          })
          await page.locator(screen.title).tap()
          assert.equal(await page.evaluate(() => Reflect.get(window, '__stationTouch')), true, path)
        }
        const actual = await page.evaluate(async ({ title, number, steps }) => {
          await document.fonts.ready
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          return {
            title: document.querySelector(title)?.textContent?.trim(),
            number: document.querySelector(number)?.textContent?.replace(/\s+/g, ' ').trim(),
            stage: document.querySelector<HTMLElement>(steps)?.closest<HTMLElement>('[data-current]')
              ?.dataset.current,
            mapSeal: document.querySelector<HTMLElement>('.map-chapter [aria-current] .route-marks')
              ?.dataset.mastered,
            journalSeal:
              document.querySelector<HTMLElement>('.station-flow .flow-seal')?.dataset.mastered,
            stages: Array.from(
              document.querySelectorAll<HTMLElement>(steps),
              (el) => el.dataset.complete,
            ),
            cards: Array.from(document.querySelectorAll('.station-flow .flow-step'), (card) => ({
              text: card.textContent ?? '',
              name: card.querySelector('strong')?.textContent?.trim(),
              detail: card.querySelector('small')?.textContent?.replace(/\s+/g, '') ?? '',
              action: card.querySelector('button')?.textContent?.trim() ?? '',
            })),
            overflow: document.documentElement.scrollWidth - innerWidth,
            media: Reflect.get(window, '__hiyoriTestMedia'),
            coarse: matchMedia('(pointer: coarse)').matches,
            viewport: [innerWidth, innerHeight],
            total: document.querySelector<HTMLProgressElement>('.map-progress progress')?.value,
          }
        }, screen)
        const label = stationLabel(day)
        assert.equal(actual.media, 'simulated', path)
        assert.equal(actual.coarse, true, path)
        assert.deepEqual(actual.viewport, [viewport.width, viewport.height], path)
        assert.equal(actual.overflow, 0, path)
        assert.equal(actual.title, planFor(day).topic, path)
        assert.ok(actual.number?.includes(label), path + ' ' + actual.number + ' vs ' + label)
        const expected = phases[(day - 1) % phases.length]
        assert.deepEqual(actual.stages, expected.map(String), path)
        assert.equal(
          actual.stage,
          !expected[0] ? 'learn' : !expected[1] ? 'practice' : !expected[2] ? 'test' : 'done',
          path,
        )
        if (screen.view === 'map') {
          assert.equal(actual.total, 20, path)
          assert.equal(actual.mapSeal, String(day % 10 === 0), path)
        }
        if (screen.view === 'journal') {
          assert.equal(actual.journalSeal, expected[2] ? String(day % 10 === 0) : undefined, path)
          assert.equal(actual.cards.length, 3, path)
          const [learn, practice, test] = actual.cards
          assert.equal(learn.name, '词句', path)
          assert.equal(learn.detail, planFor(day).words.length + '个词', path)
          assert.ok(practice.name && practice.name !== '开始委托', path)
          assert.equal(test.name, '小测', path)
          for (const card of actual.cards) {
            assert.ok(card.text.split('·').length <= 2, path + ' ' + card.text)
            assert.ok(card.detail && Array.from(card.detail).length <= 10, path + ' ' + card.detail)
            assert.ok(card.action && !/[。！]$/.test(card.action), path + ' ' + card.action)
          }
        }
        assert.deepEqual(faults, [], path)
        inspected++
      }
      if (day % 10 === 0)
        console.log(
          version,
          engine.name(),
          viewport.width,
          'verified',
          day,
          'stations',
          inspected,
          'screens',
        )
    }
    const last = await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile)
    assert.deepEqual(last.checkpoints, profile.checkpoints)
    assert.deepEqual(last.steps, profile.steps)
    assert.deepEqual(last.scores, [])
    assert.deepEqual(last.attempts, {})
    assert.deepEqual(faults, [])
    console.log(
      'Passed',
      engine.name(),
      '100 stations, 400 views, 5 progress patterns, 20 cleared and 10 transfer seals',
    )
  } finally {
    await browser.close()
  }
}

assert(quiet, 'This inspection only runs with simulated media.')
const fixture = sample()
if (values['fixture-only']) console.log('Verified 100 mixed station records without opening a browser')
else await run(fixture)
