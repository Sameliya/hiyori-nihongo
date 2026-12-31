// Run with tsx scripts/first-station.ts [--webkit] against a localhost build.
// Only the first navigation and reloads use the browser API. All decisions
// come from the visible controls or the course answer key. Never seed a save.
import assert from 'node:assert/strict'
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import { chromium, expect, webkit, type Locator } from '@playwright/test'
import { quiet, quietMedia } from './quiet-media.mjs'
import { tickets, label } from '../src/starter/itinerary'
import { planFor } from '../content/station'
import type { StationQuestion } from '../content/station/types'
import { diagnostics, type Profile } from '../src/lib/profile'
import { interval } from '../src/checkpoint/schema'
import { stationProgress } from '../src/station/progress'
import { lessonTopic, topicKey } from '../src/knowledge/schedule'

const { values } = parseArgs({
  options: { webkit: { type: 'boolean', default: false }, audit: { type: 'boolean', default: false } },
})
assert(quiet, '本流程只能在无声模式下运行')
const port = Number(process.env.HIYORI_PORT || 5496)
assert(Number.isSafeInteger(port) && port > 0 && port <= 65535, '无效的 HIYORI_PORT')
const baseURL = 'http://127.0.0.1:' + port
const view = values.webkit ? { width: 390, height: 844 } : { width: 320, height: 568 }
const engine = values.webkit ? webkit : chromium
const name = engine.name()
const out = process.env.SCREEN_DIR
if (out) mkdirSync(out, { recursive: true })
const browser = await engine.launch(
  values.webkit ? {} : { args: ['--mute-audio', '--disable-audio-output'] },
)
try {
  const ctx = await browser.newContext({
    baseURL,
    viewport: view,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  await quietMedia(ctx)
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  const plan = planFor(1),
    errors: string[] = [],
    violations: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 150))
  })
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    if (url.origin !== baseURL || /^\/(?:voice|api)\//.test(url.pathname))
      errors.push('异常请求 ' + url.pathname)
  })
  const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') ?? '{}') as Profile)
  const width = async () =>
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      0,
      page.url(),
    )
  const button = (text: string) => page.getByRole('button', { name: text, exact: true })
  let total = 0,
    seq = 0,
    photoMs = 0
  const scroll = async (node: Locator) => {
    await node.evaluate((e) => e.scrollIntoView({ behavior: 'instant', block: 'center' }))
  }
  const tap = async (node: Locator) => {
    await scroll(node)
    await node.tap()
    total++
  }
  const press = (text: string) => tap(button(text))
  const shot = async (label: string, anchor?: Locator) => {
    await width()
    if (!out && !values.audit) return
    const t0 = performance.now()
    await page.evaluate(() => document.fonts.ready)
    if (anchor) await scroll(anchor)
    if (values.audit) {
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      const issues = result.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
        detail: v.nodes[0].failureSummary,
      }))
      if (issues.length) {
        violations.push(label)
        console.error(JSON.stringify({ label, issues }))
      }
    }
    if (out)
      await page.screenshot({
        path: join(out, 'first-' + name + '-' + String(++seq).padStart(2, '0') + '-' + label + '.jpg'),
        type: 'jpeg',
        quality: 65,
        scale: 'css',
        animations: 'disabled',
      })
    photoMs += performance.now() - t0
  }
  const phases: { label: string; seconds: number; taps: number }[] = []
  const seconds = (ms: number) => Math.round(ms) / 1000
  let release: string | undefined,
    threePathsSeconds = 0
  const start = performance.now()
  async function measure(label: string, part: () => Promise<void>) {
    const then = performance.now(),
      prior = total,
      before = photoMs
    try {
      await part()
      await width()
      assert.deepEqual(errors, [])
    } catch (e) {
      console.error(name, label, new URL(page.url()).hash, errors)
      throw e
    }
    phases.push({
      label,
      seconds: seconds(performance.now() - then - (photoMs - before)),
      taps: total - prior,
    })
  }
  const markers = async (done: number, home = false) => {
    const bar = page.locator(home ? '.station-flow' : '.station-steps')
    await expect(bar).toHaveAttribute('data-station', '1')
    await expect(bar).toHaveAttribute('data-current', ['learn', 'practice', 'test', 'done'][done])
    const buttons = bar.locator(home ? '.flow-step' : 'button')
    await expect(buttons).toHaveCount(3)
    for (let i = 0; i < 3; i++)
      await expect(buttons.nth(i)).toHaveAttribute('data-complete', String(i < done))
  }
  const answer = async (item: StationQuestion) => {
    await expect(page.locator('.cp-prompt')).toHaveText(item.ask)
    await expect(page.locator('.checkpoint')).not.toContainText(item.why)
    const target = page
      .locator('.cp-options button')
      .filter({ has: page.getByText(item.options[item.key].replace(' · ', '，'), { exact: true }) })
    await tap(target)
    await expect(target).toHaveAttribute('aria-pressed', 'true')
    await tap(page.locator('.cp-submit'))
  }
  await measure('起点分流', async () => {
    const response = await page.goto('/')
    release = response?.headers()['x-hiyori-entry']?.match(/hiyori-[0-9a-f]{16}/)?.[0]
    await expect(page.locator('.starter-strip button')).toHaveCount(3)
    await expect(button('从第 1 站出发 已经认识假名')).toBeVisible()
    await expect(button('测一下当前水平 跳到合适进度')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    threePathsSeconds = seconds(performance.now() - start)
    const visible = await page.locator('.starter-strip button').evaluateAll((rows) =>
      rows.every((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.left >= 0 &&
          r.top >= 0 &&
          r.right <= innerWidth &&
          r.bottom <= innerHeight &&
          [r.top + 3, r.bottom - 3].every((y) =>
            el.contains(document.elementFromPoint(r.left + r.width / 2, y)),
          )
        )
      }),
    )
    assert(visible, '三条初始入口应完整显示在首屏')

    assert.equal(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia')), 'simulated')
    await expect(page.locator('.status-dot.ready')).toBeVisible()
    await shot('start')
    await press('从五十音开始 零基础入门')
    await expect(page.locator('.starter-study')).toBeVisible()
    const empty = await book()
    assert.equal(empty.onboarding, 'zero')
    assert.deepEqual(empty.steps, {})
    assert.equal(empty.log.length, 0)
  })
  await measure('第 0 站', async () => {
    const first = total
    for (const [i, ticket] of tickets[0].entries()) {
      await expect(page.locator('.starter-study b')).toHaveText(ticket.glyphs)
      if (i === 0) await shot('vowels')
      await press(ticket.kind === 'read' ? '遮住读音，认一认' : '拼一拼')
      for (let j = 0; j < ticket.glyphs.length; j++) {
        const request = page.locator('#starter-prompt')
        let glyph: string
        if (ticket.kind === 'spell') {
          glyph = ticket.glyphs[j]
          await expect(request).toContainText('第 ' + (j + 1) + ' 拍')
          await expect(request).toContainText(label(glyph))
          if (i === 3 && j === 1) await shot('spell', page.locator('.starter-nav'))
        } else {
          await expect(page.locator('.starter-intro')).toContainText(
            '第 ' + (j + 1) + '/' + ticket.glyphs.length + ' 题',
          )
          const cue = await page.locator('.starter-target > strong').innerText()
          const match = ticket.glyphs.find((g) => label(g) === cue)
          assert(match, cue)
          glyph = match
        }
        await tap(page.locator('.starter-picks').getByRole('button', { name: glyph, exact: true }))
      }
    }
    await expect(page.locator('.starter-stubs span')).toHaveText(['リン', 'たなか', 'はい', 'です'])
    const p = await book()
    assert.equal(total - first, 25)
    assert.equal(Object.keys(p.kanaLog).length, 10)
    assert.equal(p.starter?.[0].completed.length, 6)
    assert.deepEqual(p.steps, {})
    await shot('ready')
  })
  await measure('新词与句式', async () => {
    await press('去第 01 站')
    await expect(page).toHaveURL(/#lesson\/1\/0$/)
    await expect(page.locator('.lesson h1')).toHaveText(plan.topic)
    await markers(0)
    await expect(page.locator('.grammar-block')).toContainText('～は～です')
    const example = page.locator('.learn-example')
    await expect(example).toContainText('跟读这句')
    await press('跟读这句')
    await expect(example.locator('.recorder')).toBeVisible()
    await expect(example).toContainText('开始录音')
    await press('收起跟读')
    await expect(example.locator('.recorder')).toHaveCount(0)
    await shot('sentence', example)
    const cards = page.locator('.learn-list .word-card')
    assert.equal(plan.words.length, 6)
    await expect(cards).toHaveCount(6)
    await expect(page.locator('.learn-extra')).toHaveCount(0)
    for (const term of plan.words) {
      const card = cards.filter({ has: button('朗读' + term) })
      await scroll(card)
      await expect(card).toBeInViewport()
    }
    // Frame the start of the entire word list, including both switches.
    await page.locator('.learn-words').evaluate((node) => {
      const top = (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0) + 6
      window.scrollBy({ top: node.getBoundingClientRect().top - top, behavior: 'instant' })
    })
    await shot('words')
    await press('开始委托')
    await expect(page).toHaveURL(/#adventure\/1$/)
    await expect(page.locator('.scene-sheet h1')).toHaveText(plan.topic)
    await markers(1)
    assert.deepEqual((await book()).steps[1], ['新知'])
  })
  await measure('找车票失主', async () => {
    await press('保持安静')
    await expect(page.locator('.first-sound-choice')).toHaveCount(0)
    for (let i = 0; i < 4; i++) {
      const prompt = page.locator('.scene-step h2')
      await expect(prompt).toBeVisible()
      const text = button('看日文')
      if (await text.isVisible()) {
        await tap(text)
        await expect(page.locator('.scene-script p').first()).toBeVisible()
      }
      if (i === 0) {
        const target = await prompt.innerText()
        const words = await page.locator('.scene-script p').allTextContents()
        assert.equal(words.length, 2)
        const seat = words.find((line) => line.includes('リンさん') === target.includes('田中'))
        assert(seat)
        await shot('ticket', page.locator('.scene-script'))
        await press(seat.includes('靠窗') ? '交给靠窗的旅客' : '交给靠走道的旅客')
      } else if (i === 1) await press('听林的留言')
      else if (i === 2) await press('留学生')
      else {
        const slip = page.locator('.fill-slip')
        for (const part of ['私は', '留学生', 'です。']) {
          await tap(slip.getByRole('button', { name: part, exact: true }))
        }
        await tap(slip.locator('.primary'))
      }
      await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
      await press(i === 3 ? '完成委托' : '继续')
      await expect(page.locator('.scene-outcome .feedback.good')).toHaveCount(0)
    }
    await expect(page.locator('.scene-check')).toBeVisible()
    await markers(2)
    const first = (await book()).domains?.adventure?.[1].firstRun
    assert(first && first.length === 4 && first.some((item) => item.transcript))
    assert(first.every((r) => !r.plays && !r.misses && !r.hint))
    await shot('receipt', page.locator('.scene-check'))
  })
  await measure('三题小测', async () => {
    await tap(page.locator('.scene-check .primary'))
    await expect(page).toHaveURL(/#check\/1$/)
    await expect(page.locator('.checkpoint h1')).toHaveText(plan.topic)
    const seen = new Set<number>()
    for (let i = 0; i < 3; i++) {
      const item = page.locator('.cp-question')
      await expect(item.locator('.cp-position')).toContainText('第 ' + (i + 1) + '/3 题')
      const index = Number(await item.getAttribute('data-question'))
      assert(!seen.has(index) && plan.check[index])
      seen.add(index)
      await expect(page.locator('.cp-transcript,.cp-review,.cp-answers')).toHaveCount(0)
      if (index === 2) {
        await expect(page.locator('.cp-options')).toHaveCount(0)
        await press('用文字作答')
        await expect(page.locator('.cp-transcript')).toBeVisible()
      }
      if (!i) await shot('question', item)
      await answer(plan.check[index])
    }
    await expect(page.locator('.cp-finish')).toContainText('首次答对 3/3 题')
    await expect(page.locator('.cp-finish')).toContainText('不计独立听辨')
    await shot('passed', page.locator('.cp-finish > section').first())
  })
  const firstTrip = { seconds: seconds(performance.now() - start - photoMs), taps: total }
  const initial = await book()
  const record = initial.checkpoints![1]
  const passedAt = record.passedAt
  assert(passedAt)
  assert.deepEqual(record.first?.hits, [true, true, true])
  assert(record.first?.script && !record.first.plays && !record.first.heard && !record.first.verified)
  assert.equal(stationProgress(initial, 1, passedAt).independent, false)
  await measure('断网重开', async () => {
    await ctx.setOffline(true)
    await page.reload()
    await expect(page.locator('.cp-finish')).toBeVisible()
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    assert.deepEqual((await book()).checkpoints![1], record)
    await press('回到手帐')
    await markers(3, true)
    await expect(page.locator('.station-flow')).toContainText('已完成（有提示）')
    await expect(page.locator('.station-flow')).toContainText('已通过（有提示）')
    await expect(page.locator('.station-flow')).not.toContainText('掌握印')
    await shot('steps', page.locator('.station-flow'))
  })
  for (const [phase, hours, title] of [
    ['tomorrow', 24, '隔日测'],
    ['week', 168, '七日测'],
  ] as const) {
    await measure(title, async () => {
      const target = passedAt + (hours / 24) * interval
      await ctx.clock.setFixedTime(target - 1)
      if (phase === 'tomorrow') await tap(page.locator('.today-link'))
      await page.reload()
      await expect(page.locator('.today-paper')).toBeVisible()
      const card = page.locator('.today-list [data-task=checkpoint]')
      await expect(card).toHaveCount(0)
      await ctx.clock.setFixedTime(target)
      await page.reload()
      await expect(card).toContainText('第 01 站（' + title + '）')
      await tap(card.getByRole('button'))
      await expect(page).toHaveURL(new RegExp('#check/1/' + phase + '$'))
      await expect(page.locator('.cp-question')).toHaveAttribute('data-phase', phase)
      await shot(phase, page.locator('.cp-question'))
      await answer(plan[phase])
      await expect(page.locator('.cp-review')).toContainText('独立答对')
      const p = await book()
      assert.equal(p.checkpoints![1][phase]?.attempts, 1)
      assert.equal(p.checkpoints![1][phase]?.first?.at, target)
      assert.equal(stationProgress(p, 1, target).mastered, phase === 'week')
      assert.deepEqual(p.checkpoints![1].first, record.first)
      if (phase === 'tomorrow') await press('回到今日复习')
      else {
        await expect(page.locator('.cp-review')).toContainText('已掌握')
        await press('回到手帐')
        await markers(3, true)
        await expect(page.locator('.station-flow')).toContainText('已盖上掌握印')
        await page.reload()
        await markers(3, true)
        await expect(page.locator('.station-flow')).toContainText('已盖上掌握印')
        await shot('mastery', page.locator('.station-flow'))
      }
    })
  }
  const p = await book(),
    status = stationProgress(p, 1, passedAt + 7 * interval)
  assert(status.learned && status.practiced && status.passed && status.mastered && !status.independent)
  assert.equal(p.knowledge?.nodes[topicKey(lessonTopic(1)!)].memory.reps, 3)
  assert.deepEqual(p.scores, [])
  // A legacy scene-clear bonus may carry a skill label. It is excluded
  // from diagnostics and must never produce an independent hearing result.
  assert(!p.log.some((e) => e.skill === '听力' && e.kind !== '过关'))
  assert.equal(diagnostics(p).find((row) => row.skill === '听力')?.total, 0)
  assert(!Object.values(p.knowledge?.nodes ?? {}).some((n) => n.type === 'listening'))
  assert.deepEqual(p.attempts, {})

  assert.deepEqual(errors, [])
  assert.deepEqual(violations, [])
  console.log(
    JSON.stringify({
      release,
      engine: name,
      threePathsSeconds,
      view,
      firstTrip,
      phases,
      totalTaps: total,
      screens: seq,
      accessibility: values.audit,
      independentListening: false,
      mastered: status.mastered,
      note: '独立空存档，按课件答案触屏，无音频或录音。耗时扣除截图和虚拟等待，只表示自动操作速度，无法替代真人三分钟体验。',
    }),
  )
} finally {
  await browser.close()
}
