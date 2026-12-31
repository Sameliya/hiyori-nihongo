import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { planFor } from '../../content/station'
import { readSources } from '../../scripts/parse'
import { wordId } from '../../src/lib/course'
import { fresh, type Profile } from '../../src/lib/profile'
import { start } from '../../src/adventure/session'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})
const { courses } = readSources()
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const fit = async (page: Page) =>
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready
      return document.documentElement.scrollWidth - innerWidth
    }),
  ).toBe(0)
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
const extras = (page: Page) => page.locator('.lesson-practice > summary').tap()

test('本站用词 · 选学不记成已练，只把核心词与句型带到现场，重开不重记', async ({ page, context }) => {
  await page.goto('/#lesson/1/0')
  const station = planFor(1),
    d = courses[0]
  await expect(page.getByRole('heading', { name: station.topic, exact: true })).toBeVisible()
  await expect(page.locator('.lesson .station-steps button')).toHaveCount(3)
  await expect(page.locator('.learn-list .word-card')).toHaveCount(station.words.length)
  await expect(page.locator('.learn-list .example')).toHaveCount(0)
  await expect(page.locator('.learn-extra,.recorder')).toHaveCount(0)
  await expect(page.locator('.lesson-practice')).not.toHaveAttribute('open', '')
  await expect(page.locator('.grammar-block .contrast')).not.toBeVisible()
  await expect(page.locator('.learn-example')).toContainText(d.grammar.zh)
  await expect(page.locator('.learn-example')).toContainText('跟读这句')
  await tap(page, '看例句')
  await expect(page.locator('.learn-list .example')).toHaveCount(station.words.length)
  await fit(page)
  await tap(page, '收起例句')
  await page.locator('.learn-expand').tap()
  await expect(page.locator('.learn-extra .word-card')).toHaveCount(d.words.length - station.words.length)
  await fit(page)
  await page.locator('.learn-expand').tap()
  await page.locator('.status-dot.ready').waitFor()
  await context.setOffline(true)
  try {
    await tap(page, '开始委托')
    await expect(page).toHaveURL(/#adventure\/1$/)
    await expect(page.locator('.scene-step')).toBeVisible()
    const after = await read(page)
    expect(after.steps[1]).toEqual(['新知'])
    const keys = d.words.filter((w) => station.words.includes(w.term)).map((w) => 'word:' + wordId(w))
    expect(Object.keys(after.cards).sort()).toEqual([...keys, 'grammar:1'].sort())
    expect(Object.values(after.cards).every((c) => !c.memory.reps)).toBe(true)
    expect(after.log.filter((e) => e.id === 'core:1')).toHaveLength(1)
    await page.goto('/#lesson/1/0')
    await expect(page.locator('.lesson .station-steps button').first()).toHaveAttribute(
      'data-complete',
      'true',
    )
    await page.locator('.learn-continue').tap()
    await expect(page).toHaveURL(/#adventure\/1$/)
    const repeated = await read(page)
    expect(repeated.log.filter((e) => e.id === 'core:1')).toHaveLength(1)
    expect(repeated.cards).toEqual(after.cards)
  } finally {
    await context.setOffline(false)
  }
})

test('自主加练 · 只点听力不会替人完成新知，加练中还能换项目和回新知', async ({ page }) => {
  await page.goto('/#lesson/36/0')
  await extras(page)
  await page.locator('.lesson-menu [data-section="1"]').tap()
  await expect(page).toHaveURL(/#lesson\/36\/1$/)
  await expect(page.locator('.dialogue')).toBeVisible()
  await extras(page)
  await expect(page.locator('.lesson-path button > span')).toHaveText([
    '词句',
    '听写',
    '跟读',
    '阅读',
    '写作',
    '小测',
  ])
  await page.locator('.lesson-menu [data-section="5"]').tap()
  await expect(page.locator('.unit')).toContainText('加练小测')
  await extras(page)
  await page.locator('.lesson-menu [data-section="0"]').tap()
  await expect(page).toHaveURL(/#lesson\/36\/0$/)
  await expect(page.locator('.lesson .station-steps button').first()).toHaveAttribute(
    'data-complete',
    'false',
  )
  const p = await read(page)
  expect(p.steps?.[36]).toBeUndefined()
  expect(Object.keys(p.checkpoints ?? {})).toHaveLength(0)
  expect(p.cards?.['grammar:36']).toBeUndefined()
})

test('先走过情境的旧档补学后直接去测，保留原来的委托', async ({ page }) => {
  const p = fresh()
  const s = start(198)
  s.history = Array.from({ length: 4 }, () => ({ ...s.current, solved: true, last: '已交付' }))
  s.firstRun = s.history.slice()
  s.firstAt = s.updated = Date.now() - 5000
  s.cleared = 1
  p.drafts['adventure:v1:3'] = JSON.stringify(s)
  await page.addInitScript((profile: Profile) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(profile))
  }, p)
  await page.goto('/#lesson/3/0')
  await expect(page.locator('.lesson .station-steps button').nth(1)).toHaveAttribute(
    'data-complete',
    'true',
  )
  await tap(page, '开始小测')
  await expect(page).toHaveURL(/#check\/3$/)
  const saved = await read(page)
  expect(saved.steps[3]).toContain('新知')
  expect(saved.domains?.adventure?.[3].firstRun).toEqual(s.firstRun)
  expect(saved.scores).toEqual([])
})
