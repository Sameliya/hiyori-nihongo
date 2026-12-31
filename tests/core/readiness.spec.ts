import { readRecord } from '../../src/lib/domains'
import { quietMedia, quiet } from '../../scripts/quiet-media.mjs'
import type { Page } from '@playwright/test'
import type { Profile } from '../../src/lib/profile'
import type { Update } from '../../src/study/progress'
import { test, expect } from '../observe'

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
test.use({ ...phone, screenshot: 'off' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const entry = async (page: Page, number: number): Promise<Update> =>
  JSON.parse(readRecord(await read(page), 'revisit:v1:N1B:' + number)!)
const paper = (page: Page) => page.locator('.study-paper').filter({ hasText: 'N1 B 卷' })

async function blocked(page: Page) {
  await expect(page.locator('main.study-log')).toContainText('首次交卷后')
  await expect(page.locator('.study-page, .evidence-lines, .coach-feedback, .old-answer')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('縁台将棋')
}

// One wrong, one right, the rest unanswered. A free attempt should count as a first paper,
// but never be reported as a completed timed sitting.
async function submit(page: Page) {
  await button(page, '自由练习').tap()
  const answers = page.locator('.question-card button.answer')
  await answers.filter({ hasText: 'こうらん' }).tap()
  await button(page, '下一题').tap()
  await answers.filter({ hasText: 'たずさわって' }).tap()
  await expect(page.locator('.exam-sheet button.filled')).toHaveCount(2)
  await button(page, '交卷').tap()
  await expect(page.getByRole('dialog')).toContainText('99 题未答')
  await button(page, '确认交卷').tap()
  await expect(page.getByTestId('score')).toBeVisible()
  const first = await read(page)
  expect(first.scores).toHaveLength(1)
  expect(first.scores[0]).toMatchObject({ id: 'N1B', right: 1, sitting: { timed: false } })
  expect(first.scores[0].sitting.answers).toHaveLength(101)
  expect(first.mistakes['exam:N1B:N1B-1'].given).toBe('こうらん')
  return first
}

test('N1 B 卷 · 未交卷不公开原文。换句订正和错题本重做各自保留首答', async ({ page }) => {
  const resources: string[] = []
  page.on('request', (r) => {
    if (/\/data\/(test|revisit)-N1B-/.test(r.url())) resources.push(r.url())
  })
  await page.goto('/#revisit/N1B/55')
  await blocked(page)
  expect(resources).toEqual([])
  await button(page, '查看试卷').tap()
  await expect(page).toHaveURL(/#exam\/N1B$/)
  const first = await submit(page)
  await button(page, '查看备考记录').tap()
  await expect(page).toHaveURL(/#readiness$/)
  await expect(paper(page)).toContainText('首次作答（自由练习）')
  await expect(paper(page)).toContainText('已答 2/101 题')
  await expect(paper(page).locator('.study-task')).toContainText('考后练习（剩 100 题）')
  await page.locator('.next-practice button').tap()
  await expect(page).toHaveURL(/#revisit\/N1B\/1$/)
  const choices = page.locator('.study-page .trial-options button')
  await expect(choices).toHaveCount(3)
  await expect(page.locator('.old-answer')).toHaveCount(0)
  await choices.filter({ hasText: 'こうえつ・たって' }).tap()
  await expect(page.locator('.coach-feedback .warn')).toBeVisible()
  const miss = await entry(page, 1)
  expect(miss.first).toBe(miss.picked)
  await page.reload()
  await expect(choices.filter({ hasText: 'こうえつ・たって' })).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.coach-feedback .btn.secondary').tap()
  await choices.filter({ hasText: 'こうえつ・へて' }).tap()
  await expect(page.locator('.coach-feedback .good')).toBeVisible()
  const fixed = await entry(page, 1)
  expect(fixed).toMatchObject({ first: miss.first, done: true })
  expect(fixed.picked).not.toBe(miss.first)
  expect((await read(page)).mistakes['exam:N1B:N1B-1'].solved).toBe(false)
  await page.locator('.old-answer summary').tap()
  await expect(page.locator('.old-answer')).toContainText('首次选择　こうらん')
  await button(page, '到错题本重做原题').tap()
  const retry = page.getByRole('dialog')
  await expect(retry).toContainText('校閲')
  await retry.locator('button.answer').filter({ hasText: 'こうえつ' }).tap()
  await expect(retry.getByRole('status')).toContainText('已订正')
  await retry.getByRole('button', { name: /换个场景再答/ }).tap()
  await expect(retry).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.coach-feedback .good')).toBeVisible()
  expect(await entry(page, 1)).toEqual(fixed)
  const after = await read(page)
  expect(after.mistakes['exam:N1B:N1B-1'].solved).toBe(true)
  expect(after.scores).toEqual(first.scores)
  await button(page, '备考记录').tap()
  await expect(paper(page).locator('.study-task')).toContainText('考后练习（剩 99 题）')
  await expect(page.locator('.study-categories button').first()).toContainText('1/25')
  await paper(page).getByRole('button', { name: '查看首次答卷' }).tap()
  await expect(page.locator('.question-card .answer.incorrect')).toContainText('こうらん')
})

async function goTo(page: Page, n: number) {
  await page.goto('/#revisit/N1B/' + n)
  await expect(page.locator('.study-log header')).toContainText('第 ' + n + ' 题')
  await expect(page.locator('.coach-feedback, .old-answer, .reference')).toHaveCount(0)
}

async function acknowledge(page: Page, n: number) {
  await page.locator('.coach-feedback .btn.primary').tap()
  await expect(page.locator('.coach-feedback .good')).toBeVisible()
  const saved = await entry(page, n)
  expect(saved).toMatchObject({ seen: true, done: true })
  await page.reload()
  await expect(page.locator('.coach-feedback .good')).toBeVisible()
  expect(await entry(page, n)).toEqual(saved)
}

test('N1 B 卷 · 窄屏保留阅读圈选、按播放顺序应答、重听多处关键原话', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 320, height: 740 })
  // Require genuine end events in native runs. A quiet run checks only
  // the UI response to synthetic events and the metadata for each file.
  await page.addInitScript((simulated) => {
    const play = HTMLMediaElement.prototype.play
    const clips: number[] = []
    Object.assign(window, { completedClips: clips })
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement && this.src.startsWith('blob:')) {
        this.playbackRate = 8
        this.addEventListener(
          'ended',
          (event) => {
            if (event.isTrusted === !simulated && this.duration > 0) clips.push(this.duration)
          },
          // The normal onended handler releases src and resets duration.
          { once: true, capture: true },
        )
      }
      return play.call(this)
    }
  }, quiet)
  const ended = () =>
    page.evaluate(() => (window as unknown as { completedClips: number[] }).completedClips.length)
  await page.goto('/#exam/N1B')
  const first = await submit(page)
  const rows = page.locator('.evidence-lines button')
  const compare = page.locator('.compare-selection')
  await goTo(page, 46)
  await expect(compare).toBeDisabled()
  await rows.filter({ hasText: '切り取り線の内側' }).tap()
  await expect(compare).toBeEnabled()
  await page.reload()
  await expect(rows.filter({ hasText: '切り取り線の内側' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.evidence-lines .reference')).toHaveCount(0)
  await compare.tap()
  await expect(page.locator('.evidence-lines .reference')).toHaveCount(3)
  await expect(page.locator('.coach-quotes')).toContainText('品番の脇')
  await acknowledge(page, 46)

  for (const n of [88, 72]) {
    await goTo(page, n)
    const options = page.locator('.trial-options button')
    await expect(page.locator('.trial-options, .evidence-lines, .compare-selection')).toHaveCount(0)
    const turns = first.mistakes['exam:N1B:N1B-' + n].material!.split('\n').length
    const count = turns + (n === 88 ? 3 : 1)
    const start = await ended()
    await page.locator('article.study-page > .row button.sound').tap()
    await expect(compare).toBeDisabled({ timeout: 40000 })
    expect(await ended()).toBe(start + count)
    expect(await entry(page, n)).toMatchObject({ heard: true, replay: false, seen: false })
    if (n === 88) {
      await expect(options.locator('span:last-child')).toHaveText([
        '第 1 个回答',
        '第 2 个回答',
        '第 3 个回答',
      ])
      await options.nth(1).tap()
      await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true')
      await page.reload()
      await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.study-page')).not.toContainText('電話を入れましょうか')
    } else {
      for (const clue of ['手で挟み込んで', '売り物と同じライン', 'どの箱のか']) {
        const line = rows.filter({ hasText: clue })
        await line.tap()
        await expect(line).toHaveAttribute('aria-pressed', 'true')
      }
      await expect(page.locator('.evidence-lines .reference')).toHaveCount(0)
    }
    await compare.tap()
    const keyLines = n === 88 ? 1 : 3
    await expect(page.locator('.coach-quotes p')).toHaveCount(keyLines)
    if (n === 88) {
      await expect(page.locator('.coach-quotes strong')).toContainText('電話を入れましょうか')
      await expect(options.filter({ hasText: '電話を入れましょうか' })).toHaveCount(1)
    } else await expect(page.locator('.reference[aria-pressed=true]')).toHaveCount(3)
    const before = await ended()
    await page.locator('.coach-feedback button.sound').tap()
    await expect.poll(ended, { timeout: 20000 }).toBe(before + keyLines)
    await acknowledge(page, n)
    expect((await read(page)).scores).toEqual(first.scores)
  }
  await button(page, '备考记录').tap()
  await expect(paper(page)).toContainText('考后练习（剩 97 题）')
  await expect(paper(page)).toContainText('完整播放 0/30')
})

test('N1 B 卷 · 损坏练习草稿不能改写原卷，缺失、截短或错配的答卷不能解锁题解', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/#exam/N1B')
  const first = await submit(page)
  const source = await page.context().storageState()
  for (const kind of ['draft', 'missing', 'truncated', 'mismatch', 'invalid']) {
    // Corrupt disposable copies of the UI-created profile, never the running page's storage.
    const copy = structuredClone(source)
    const file = copy.origins[0].localStorage.find((row) => row.name === 'hiyori.v1')!
    const p: Profile = JSON.parse(file.value)
    const seat = p.scores[0].sitting
    if (kind === 'draft') p.drafts['revisit:v1:N1B:55'] = '{"done":true,'
    if (kind === 'missing') p.scores = []
    if (kind === 'truncated') {
      seat.index = 0
      seat.answers.length = seat.seconds.length = 1
    }
    if (kind === 'mismatch') seat.id = 'N1C'
    file.value = kind === 'invalid' ? '{"scores":[' : JSON.stringify(p)
    const isolated = await browser.newContext({ ...phone, storageState: copy, baseURL })
    const errors: string[] = []
    try {
      await quietMedia(isolated)
      const check = await isolated.newPage()
      check.on('pageerror', (e) => errors.push(e.message))
      await check.goto('/#revisit/N1B/55')
      if (kind === 'draft') {
        await expect(check.locator('.compare-selection')).toBeDisabled()
        await expect(check.locator('.reference, .coach-feedback')).toHaveCount(0)
        await check.locator('.evidence-lines button').first().tap()
        await expect(check.locator('.compare-selection')).toBeEnabled()
        expect((await read(check)).scores).toEqual(first.scores)
      } else {
        await blocked(check)
        expect(await check.evaluate(() => localStorage.getItem('hiyori.v1'))).toBe(file.value)
      }
      expect(errors, kind).toEqual([])
    } finally {
      await isolated.close()
    }
  }
})
