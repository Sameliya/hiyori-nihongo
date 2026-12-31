import { expect, test } from '../observe'
import { fresh, stepNames, type Profile } from '../../src/lib/profile'
import { routes } from '../../src/lib/course'
import { stationLabel } from '../../src/station/terminology'
import { stationPlans, planFor } from '../../content/station'
import { chapters } from '../../src/story/chapters'
import type { Page } from '@playwright/test'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})

async function placed(page: Page) {
  const initial = fresh()
  initial.day = 36
  initial.onboarding = 'placed'
  initial.placement = 36
  initial.steps[36] = ['新知']
  initial.steps[38] = [...stepNames]
  await page.addInitScript((p: Profile) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(p))
  }, initial)
  await page.goto('/#map/36')
  await expect(page.locator('.ticket-ordinal')).toContainText(stationLabel(36))
  return initial
}
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile)
const fit = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}

test('定级后可回看跳过的站，课程印、学完新知均不增加通关数', async ({ page }) => {
  const before = await placed(page)
  const marks = page.locator('.ticket .station-steps')
  await expect(marks).toHaveAttribute('data-current', 'practice')
  await expect(marks.locator('[data-complete=true]')).toHaveCount(1)
  await expect(marks.locator('button').last()).toBeDisabled()
  await expect(page.locator('.map-progress progress')).toHaveAttribute('value', '0')
  await expect(page.locator('.course-count')).toHaveAttribute('data-count', '1')
  await expect(page.locator('.start-lesson')).toContainText('开始委托')
  await expect(page.locator('.map-onboarding')).toHaveCount(0)
  await page.locator('.chapter-picker').tap()
  const dialog = page.getByRole('dialog')
  const find = dialog.getByLabel('查找课程')
  await expect(dialog).not.toContainText('测一下当前水平')
  await find.fill('第 ０１ 站')
  await expect(dialog.locator('.jump-row')).toHaveCount(1)
  await expect(dialog.locator('.route-badge')).toHaveText('已跳过（可回看）')
  await expect(dialog.locator('[data-done=true]')).toHaveCount(0)
  await find.fill('送回车票')
  await expect(dialog.locator('.jump-row')).toHaveCount(1)
  await dialog.locator('.jump-row').tap()
  await expect(page).toHaveURL(/#map\/1$/)
  await expect(page.locator('.ticket-body h2')).toHaveText('自我介绍')
  await expect(page.locator('.ticket-stats')).toContainText('已跳过')
  await expect(page.locator('.map-chapter [aria-current] .route-marks')).toHaveAttribute(
    'data-skipped',
    'true',
  )
  await expect(page.locator('.map-bookmark')).toContainText(stationLabel(36))
  await page.getByRole('button', { name: '寄信地', exact: true }).tap()
  await expect(page).toHaveURL(/#postmap\/1$/)
  await expect(page.locator('.postal-here')).toContainText('已跳过')
  await expect(
    page.locator('.postal-stop[aria-current] .station-steps [data-complete=true]'),
  ).toHaveCount(0)
  await expect(page.locator('.map-progress progress')).toHaveAttribute('value', '0')
  await fit(page)
  expect(await saved(page)).toEqual(before)
  await page.locator('.postal-here').tap()
  await expect(page).toHaveURL(/#lesson\/1\/0$/)
  await expect(page.locator('.lesson-heading h1')).toHaveText('自我介绍')
  await expect(page.locator('.lesson-heading .station-steps [data-complete=true]')).toHaveCount(0)
  expect((await saved(page)).steps).toEqual(before.steps)
})

test('五条课程线、十七章委托册与百站目录使用相同主题，浏览不改书签', async ({ page }) => {
  test.setTimeout(65000)
  await page.setViewportSize({ width: 390, height: 844 })
  const before = await placed(page)
  await page.locator('.chapter-picker').tap()
  const dialog = page.getByRole('dialog')
  const getRows = async (selector: string, title: string) =>
    page.locator(selector).evaluateAll(
      (rows, title) =>
        rows.map((row) => ({
          day: Number(row.getAttribute('data-day')),
          topic: row.querySelector(title)?.textContent,
          skipped: row.querySelector('.route-marks')?.getAttribute('data-skipped') === 'true',
          completed: [...row.querySelectorAll('.route-bars [data-stage]')].map(
            (n) => n.getAttribute('data-done') === 'true',
          ),
          overflow: row.scrollWidth > row.clientWidth + 1,
        })),
      title,
    )
  const rows = []
  for (const region of routes) {
    await dialog.getByRole('button', { name: region.level, exact: true }).tap()
    await expect(dialog.locator('.jump-row')).toHaveCount(region.end - region.start + 1)
    rows.push(...(await getRows('.jump-row', 'strong')))
  }
  const expected = stationPlans.map(({ day, topic }) => ({
    day,
    topic,
    skipped: day < 36,
    completed: [day === 36 || day === 38, false, false],
    overflow: false,
  }))
  expect(rows).toHaveLength(100)
  expect(rows).toEqual(expected)
  await dialog.getByLabel('查找课程').fill('第 37 课')
  await expect(dialog.locator('.jump-row strong')).toHaveText(planFor(37).topic)
  await dialog.locator('.jump-row').tap()
  await expect(page.locator('.ticket-body h2')).toHaveText(planFor(37).topic)
  await expect(page.locator('.map-chapter [aria-current] .chapter-topic')).toContainText(
    planFor(37).topic,
  )
  await page.goto('/#adventure/list/36')
  const chapterTabs = page.locator('.atlas-chapters button')
  await expect(chapterTabs).toHaveCount(17)
  const missions = []
  for (const [idx, ch] of chapters.entries()) {
    await chapterTabs.nth(idx).tap()
    await expect(page.locator('.atlas-steps li').first()).toHaveAttribute('data-day', String(ch.start))
    missions.push(...(await getRows('.atlas-steps li', '.station-entry strong')))
    await fit(page)
  }
  expect(missions).toEqual(expected)
  expect(await saved(page)).toEqual(before)
})
