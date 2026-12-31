import { test, expect } from '../observe'
import { readSources } from '../../scripts/parse'
import { useLibrary } from '../../src/lib/course'
import { fresh, type Profile } from '../../src/lib/profile'
import { newSitting } from '../../src/lib/seats'
import { listenForMP3 } from '../media'
import type { Page } from '@playwright/test'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off', viewport: { width: 320, height: 568 } })
const lib = readSources()
useLibrary(lib)
const id = 'boss7',
  w = lib.weekly[id]
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
const profile = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
test('带着旧版进行中周测升级，完成后新开一份，两个版本的成绩单按各自原题解析', async ({ page }) => {
  const p = fresh(),
    prior = (p.attempts[id] = newSitting(id, false, Date.UTC(2026, 0, 1)))
  delete prior.weekly
  prior.answers.fill(0)
  prior.index = 0
  await page.addInitScript((v) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(v))
  }, p)
  const question = page.locator('.question-card h3')
  await page.goto('/#exam/' + id)
  await expect(question).toContainText(w.previous[0].prompt)
  await expect(page.locator('.answer[aria-pressed=true]')).toHaveCount(1)
  await tap(page, '交卷')
  await tap(page, '确认交卷')
  await expect(page.getByTestId('score')).toHaveText('100/100')
  await expect(page.locator('.weekly-tally')).toContainText('旧版')
  const address = page.url()
  await tap(page, '查看周测纪念章')
  await expect(page.locator('.week-piece.received')).toHaveCount(1)
  await expect(page.locator('.week-piece.received')).toContainText(w.title)
  await page.goto(address)
  await tap(page, '查看历次成绩')
  await expect(page.locator('.eyebrow')).toContainText(w.title)
  await tap(page, '自由练习')
  await expect(question).toContainText(w.questions[0].prompt)
  await tap(page, '交卷')
  await expect(page.getByRole('dialog')).toContainText('2 段录音没听完')
  await tap(page, '确认交卷')
  await expect(page.getByTestId('score')).toHaveText('0/100')
  await expect(page.locator('.weekly-tally')).toContainText('听完 0/2')
  await expect(page.locator('.weekly-tally .pin-back')).toHaveCount(0)
  await page.getByLabel('解析筛选').selectOption('没听完')
  await expect(page.locator('.numbers button')).toHaveCount(2)
  const scores = (await profile(page)).scores
  expect(scores.map((t) => t.sitting.weekly ?? 1)).toEqual([2, 1])
  await page.goto(address)
  await page.reload()
  await expect(question).toContainText(w.previous[0].prompt)
  await expect(page.locator('.feedback')).toContainText(w.previous[0].why)
  expect((await profile(page)).scores).toEqual(scores)
})
test('周测单独下载后离线继续，两个听力位置、回去检查和周章正确', async ({ page, context }) => {
  test.setTimeout(95000)
  await page.goto('/#exam/' + id)
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await expect(page.locator('.main-wrap h1')).toHaveText('周测（第 1 周）')
  await expect(page.locator('.weekly-cover')).toContainText(w.postscript.intro)
  await expect(page.locator('.pin-back')).toHaveCount(0)
  await tap(page, '保存周测试卷和录音')
  await expect(page.getByText('周测材料已保存')).toBeDisabled()
  await context.setOffline(true)
  try {
    await page.reload()
    await tap(page, '自由练习')
    for (const [i, q] of w.questions.entries()) {
      if (i) await tap(page, '下一题')
      const card = page.locator('.question-card')
      const answer = card
        .locator('.answer')
        .filter({ has: page.getByText(q.answers[0], { exact: true }) })
      await expect(answer).toHaveCount(1)
      await answer.tap()
      await expect(answer).toHaveAttribute('aria-pressed', 'true')
    }
    const targets = w.questions.flatMap((q, i) => (q.bank === '听力' ? [i] : []))
    for (const i of targets) {
      await tap(page, '交卷')
      await tap(page, '回去检查')
      await expect(page.locator('.question-card h3')).toContainText(w.questions[i].prompt)
      await listenForMP3(page, page.getByRole('button', { name: '播放听力', exact: true }))
      await expect
        .poll(async () => (await profile(page)).attempts[id].played, { timeout: 30000 })
        .toContain(i)
    }
    await page.reload()
    await tap(page, '交卷')
    await expect(page.getByRole('dialog')).not.toContainText('没听完')
    await tap(page, '确认交卷')
    await expect(page.locator('.weekly-tally')).toContainText('新情境 7/7')
    await expect(page.locator('.weekly-tally')).toContainText('听完 2/2')
    const p = await profile(page)
    expect(p.scores[0].passed).toBe(true)
    expect(p.awards['pass:boss7']).toBe(45)
    expect(p.steps).toEqual({})
    await expect(page.locator('.week-print img[src]')).toBeVisible()
    const card = page.locator('.pin-back')
    const note = w.postscript
    await expect(card).toContainText(note.cue)
    await expect(card).not.toContainText(note.jp)
    await tap(page, '翻到背面')
    await expect(card).toContainText(note.jp)
    await expect(card.locator('mark')).toHaveText(note.focus)
    await expect(card).toContainText(note.zh)
    await expect(card).toContainText(note.reading)
    await tap(page, '收藏并加入复习')
    await expect(card.getByRole('button', { name: '已加入复习' })).toBeDisabled()
    await tap(page, '再想一次')
    await expect(card).not.toContainText(note.jp)
    const saved = await profile(page)
    expect(saved.scores).toEqual(p.scores)
    expect(saved.cards['week-pin:7'].front).toBe(note.cue)
    expect(saved.items['week-pin:7'].front).toBe(note.jp)
    expect(saved.cards['week-pin:7'].back).toContain(note.jp)
    expect(saved.cards['week-pin:7'].audio).toBe('')
    expect(saved.steps).toEqual({})
    await tap(page, '查看周测纪念章')
    await expect(page.locator('.week-piece')).toHaveCount(14)
    await expect(page.locator('.week-piece.received')).toHaveCount(1)
    await expect(page.locator('.week-piece.received img[src]')).toBeVisible()
    await page.reload()
    await expect(page.locator('.week-piece.received img[src]')).toBeVisible()
    await expect(page.locator('.week-piece.received')).toContainText(w.title)
    await expect(page.locator('.week-heading')).toContainText('已获 1/14 枚')
    await page.locator('.week-piece.received').tap()
    await expect(page.locator('.weekly-cover img[src]')).toBeVisible()
    await tap(page, '翻到背面')
    await expect(card.getByRole('button', { name: '已加入复习' })).toBeDisabled()
    await expect(card.locator('.pin-grammar')).toContainText(note.grammar)
    await card.locator('.pin-grammar').tap()
    await expect(card.getByText(note.help.example, { exact: true })).toBeVisible()
    await expect(card.getByText(note.help.meaning, { exact: true })).toBeVisible()
    expect((await profile(page)).day).toEqual(p.day)
    await page.goto('/#review')
    await tap(page, '开始复习（1 张）')
    const review = page.locator('.review-card')
    await expect(review).toContainText(note.cue)
    await expect(review).not.toContainText(note.jp)
    await tap(page, '显示答案')
    await expect(review).toContainText(note.jp)
    await expect(review).toContainText(note.grammar)
    await expect(review.getByRole('button', { name: '听提示' })).toHaveCount(0)
  } finally {
    await context.setOffline(false)
  }
})

test('收藏里只有一个周测入口，14 枚纪念章均可预览，未得章不会显示章背', async ({ page }) => {
  await page.goto('/#keepsakes')
  const entry = page.getByRole('button', { name: /周测纪念章/ })
  await expect(entry).toHaveCount(1)
  await entry.tap()
  await expect(page.getByRole('heading', { name: '周测纪念章' })).toBeVisible()
  await expect(page.locator('.week-piece')).toHaveCount(14)
  await expect(page.locator('.week-piece img[src]')).toHaveCount(14)
  await expect(page.locator('.week-piece.received')).toHaveCount(0)
  await page.locator('.week-piece').last().tap()
  await expect(page.locator('.weekly-cover')).toContainText(lib.weekly.boss98.postscript.intro)
  await expect(page.locator('.pin-back')).toHaveCount(0)
  await tap(page, '全部试卷')
  await expect(page.locator('.week-piece')).toHaveCount(14)
  await page.locator('.week-piece').first().tap()
  await expect(page.locator('.weekly-cover')).toContainText(w.postscript.intro)
})

test('从确认交卷到显示成绩，不能闪过可点击的新考试入口', async ({ page }) => {
  await page.goto('/#exam/' + id)
  await tap(page, '自由练习')
  await page.locator('.answer').first().tap()
  await tap(page, '交卷')
  const observed = await page.evaluateHandle(() => {
    const seen: string[] = []
    const observer = new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) {
          if (!(node instanceof HTMLElement)) continue
          const start = node.querySelector('.exam-start-strip button:not(:disabled)')
          if (start) seen.push(start.textContent || '开考按钮')
        }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      return seen
    }
  })
  await page.getByRole('button', { name: '确认交卷', exact: true }).click({ clickCount: 8, delay: 5 })
  await expect(page.getByTestId('score')).toBeVisible()
  expect(await observed.evaluate((stop) => stop())).toEqual([])
  expect((await profile(page)).attempts).toEqual({})
  await tap(page, '查看历次成绩')
  await expect(page.locator('button.exam-block')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('button.exam-block')).toHaveCount(1)
  const after = await profile(page)
  expect(after.scores).toHaveLength(1)
  expect(after.attempts).toEqual({})
})
