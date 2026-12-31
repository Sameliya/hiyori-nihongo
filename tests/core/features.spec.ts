import { test, expect } from '../observe'
import { society } from '../../content/features/society'
import { society as short } from '../../content/edition/society'
import { fragments } from '../../src/edition/engine'
import { pairKey } from '../../src/edition/feature'
import type { Profile } from '../../src/lib/profile'
import type { Page } from '@playwright/test'

test.use({
  viewport: { width: 320, height: 568 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
  screenshot: 'off',
})
const book = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const narrow = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
const respond = (page: Page, label: string) =>
  page
    .locator('.ed-options button')
    .filter({ has: page.getByText(label, { exact: true }) })
    .tap()

test('跨文阅读 · 稿单按需加载，切换两篇资料、离线重开，整组交卷后错题重新入队', async ({
  page,
  context,
}) => {
  const files = new Set<string>()
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (/^\/data\/feature-[0-9]/.test(path)) files.add(path)
  })
  const row = society[0]
  await page.goto('/#edition')
  await page.getByRole('button', { name: /^跨文对读/ }).tap()
  await expect(page.locator('button[data-feature]')).toHaveCount(10)
  expect(files.size).toBe(0)
  await page.locator('[data-feature="1"]').tap()
  await expect(page.locator('.pair-sources')).toBeVisible()
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  expect(files.size).toBe(1)
  await page.locator('.pair-switch button').last().tap()
  await expect(page.locator('[data-source="B"]')).toContainText(row.sources[1].text.split('\n')[0])
  await narrow(page)
  for (const [i, q] of row.questions.entries()) {
    const actual = i === 2 ? (q.key + 1) % 4 : q.key
    await respond(page, q.options[actual])
    await expect(page.locator('.ed-options [aria-pressed=true]')).toContainText(q.options[actual])
    await expect(page.locator('.pair-task')).not.toContainText(q.why)
    if (i === 0) {
      await context.setOffline(true)
      await page.reload()
      await expect(page.locator('.ed-options [aria-pressed=true]')).toContainText(q.options[actual])
      expect((await book(page)).knowledge).toBeUndefined()
    }
    if (i < 2) await button(page, '去第 ' + (i + 2) + ' 题').tap()
    await narrow(page)
  }
  await button(page, '提交本组答案').tap()
  await expect(page.locator('.ed-stamp')).toContainText('首次交卷答对 2/3 题')
  await page.locator('.pair-numbers button').nth(2).tap()
  await expect(page.locator('.pair-notes')).toContainText(row.questions[2].why)
  await page.locator('.pair-switch button').first().tap()
  await expect(page.locator('.ed-text mark')).toHaveText(row.questions[2].quotes[0])
  await page.locator('.pair-switch button').last().tap()
  await expect(page.locator('.ed-text mark')).toHaveText(row.questions[2].quotes[1])
  const state = await book(page),
    key = pairKey(1, 2)
  expect(state.features?.[1].correct).toEqual([true, true, false])
  expect(state.knowledge?.nodes[key].weak).toBe(true)
  expect(state.scores).toEqual([])
  await context.clock.setFixedTime(Date.parse(state.knowledge!.nodes[key].memory.due) + 500)
  await button(page, '回到专题稿').tap()
  await page.locator('.reading-review').tap()
  await expect(page.locator('.read-again')).toBeVisible()
  await expect(page.locator('.read-again mark')).toHaveCount(0)
  await expect(page.locator('.read-again')).not.toContainText(row.questions[2].why)
  await respond(page, row.questions[2].options[row.questions[2].key])
  await button(page, '提交答案').tap()
  await expect(page.locator('.knowledge-drill')).toContainText('答对了')
  await narrow(page)
  const revised = await book(page)
  expect(revised.knowledge!.nodes[key].weak).toBe(false)
  expect(revised.knowledge!.nodes[key].memory.reps).toBe(2)
  expect(revised.features).toEqual(state.features)
  await context.setOffline(false)
})

test('初次核稿有误后再读原稿，复习题先隐藏原答案和高亮，不改第一次记录', async ({ page, context }) => {
  const article = short[0]
  await page.goto('/#edition/' + article.id)
  await respond(page, article.options[(article.key + 1) % 4])
  await button(page, '提交答案').tap()
  const lines = fragments(article)
  const cite = async () => {
    for (const [i, q] of lines.entries())
      if (q.proof) await page.locator('.ed-quotes button').nth(i).tap()
  }
  await cite()
  await button(page, '确认引文').tap()
  await respond(page, article.options[article.key])
  await button(page, '提交改稿').tap()
  await expect(page.locator('.ed-stamp')).toBeVisible()
  const prior = await book(page)
  const key = 'reading:edition:' + article.id
  const reading = prior.knowledge!.nodes[key]
  expect(reading.first).toBe('miss')
  await context.clock.setFixedTime(Date.parse(reading.memory.due) + 500)
  await page.goto('/#today/knowledge/' + encodeURIComponent(key))
  await expect(page.locator('.read-again')).toBeVisible()
  await expect(page.locator('.read-again mark')).toHaveCount(0)
  await expect(page.locator('.read-again')).not.toContainText(article.why)
  await respond(page, article.options[article.key])
  await expect(button(page, '提交答案')).toBeDisabled()
  await cite()
  await narrow(page)
  await button(page, '提交答案').tap()
  await expect(page.locator('.knowledge-drill')).toContainText('答对了')
  const state = await book(page)
  expect(state.edition).toEqual(prior.edition)
  expect(state.knowledge!.nodes[key].correct).toBe(1)
  expect(state.knowledge!.nodes[key].first).toBe('miss')
})
