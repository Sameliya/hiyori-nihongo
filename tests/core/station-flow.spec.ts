import { test, expect } from '../observe'
import type { Profile } from '../../src/lib/profile'
import { planFor } from '../../content/station'
import { stationLabel } from '../../src/station/terminology'

test.use({ isMobile: true, hasTouch: true, reducedMotion: 'reduce', screenshot: 'off' })

test('起点、站名和三步卡片在窄屏手帐中使用同一套文案', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const entry = page.locator('.starter-strip')
  await expect(entry.locator('button b')).toHaveText(['从五十音开始', '从第 1 站出发', '测一下当前水平'])
  await expect(entry.locator('button small')).toHaveText(['零基础入门', '已经认识假名', '跳到合适进度'])
  await expect(page.locator('.journal-story h1')).toHaveText('自我介绍')
  await expect(page.locator('.leaf-more')).toHaveText('本页笔记与词汇')
  await entry.getByRole('button', { name: '从第 1 站出发 已经认识假名', exact: true }).tap()
  await expect(page.locator('.lesson-heading h1')).toHaveText('自我介绍')
  await page.getByRole('button', { name: '回到手帐', exact: true }).tap()
  const flow = page.getByRole('group', { name: '本站学习进度', exact: true })
  await expect(flow).toHaveClass(/station-flow/)
  await expect(flow.locator('.flow-badge')).toHaveText(['01 学', '02 练', '03 测'])
  await expect(flow.locator('.flow-copy strong')).toHaveText(['词句', '送回车票', '小测'])
  await expect(flow.locator('.flow-copy small')).toHaveText(['6 个词', '博多站', '完成学与练后解锁'])
  await expect(flow.locator('.flow-step button')).toHaveText(['开始学习', '开始', '开始小测'])
  await expect(flow.getByRole('button', { name: '开始小测' })).toBeDisabled()
  await expect(flow).not.toContainText('·')
  await page.getByRole('button', { name: '下一页', exact: true }).tap()
  await expect(page.locator('.journal-story h1')).toHaveText('这把伞，那把伞')
  await expect(flow.locator('.flow-copy strong').nth(1)).toHaveText('取回雨伞')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

// Take the same path as someone opening the product for the first time. No
// injected localStorage, no staged course completion and no linked account.
for (const [level, day, width, height] of [
  ['N3', 36, 320, 568],
  ['N2', 61, 390, 844],
] as const) {
  test(
    level + ' 起点 · 从新手入口手选、重开、回看跳过站，仍从推荐站的第一步继续',
    async ({ page, context }) => {
      await page.setViewportSize({ width, height })
      const record = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile)
      const fit = async () =>
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
      await page.goto('/')
      await expect(page.locator('.starter-strip button')).toHaveCount(3)
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await page.locator('.start-placed').tap()
      await expect(page).toHaveURL(/#departure$/)
      await page
        .locator('.departure-skip button')
        .filter({ has: page.getByText(level, { exact: true }) })
        .tap()
      const heading = page.locator('.journal-story h1')
      await expect(heading).toHaveText(planFor(day).topic)
      await expect(page.locator('.journal-day')).toHaveText(stationLabel(day))
      await expect(page.locator('.station-flow')).toHaveAttribute('data-current', 'learn')
      await expect(page.locator('.starter-strip,.zero-return,.starter-trail')).toHaveCount(0)
      await expect(page.locator('.station-flow [data-complete=true]')).toHaveCount(0)
      await expect(page.getByLabel('百站进度')).toHaveAttribute('value', '0')
      await fit()
      await page.getByRole('button', { name: '目录', exact: true }).tap()
      const picker = page.getByRole('dialog')
      await picker.getByLabel('查找课程').fill('第 01 站')
      await expect(picker.locator('.route-badge')).toHaveText('已跳过（可回看）')
      await picker.locator('.jump-row').tap()
      await expect(heading).toHaveText(planFor(1).topic)
      await expect(page.locator('.flow-skipped')).toContainText('已跳过，可随时补学')
      await expect(page.locator('.starter-strip,.zero-return')).toHaveCount(0)
      const old = await record()
      expect(old.onboarding).toBe('placed')
      expect(old.placement).toBe(day)
      expect(old.day).toBe(day)
      expect(old.steps).toEqual({})
      expect(old.scores).toEqual([])
      expect(old.checkpoints ?? {}).toEqual({})
      // A successful return visit must also load the photograph. Closing
      // while the browser is still decoding the Blob only tests teardown.
      const photo = page.locator('.journal-photo img[src]')
      await expect(photo).toBeVisible()
      await photo.evaluate((el) => (el as HTMLImageElement).decode())
      await page.close()
      const next = await context.newPage()
      await next.setViewportSize({ width, height })
      await next.goto('/')
      await expect(next.locator('.journal-story h1')).toHaveText(planFor(day).topic)
      await expect(next.locator('.starter-strip,.zero-return,.starter-trail')).toHaveCount(0)
      await next.locator('.journal-lesson').tap()
      await expect(next).toHaveURL(new RegExp('#lesson/' + day + '/0$'))
      await expect(next.locator('.lesson-heading h1')).toHaveText(planFor(day).topic)
      await expect(next.locator('.learn-list .word-card')).toHaveCount(6)
      await expect(next.locator('.station-steps [data-complete=true]')).toHaveCount(0)
      await next.locator('.learn-continue').tap()
      await expect(next).toHaveURL(new RegExp('#adventure/' + day + '$'))
      await expect(next.locator('.scene-sheet h1')).toHaveText(planFor(day).topic)
      await expect(next.locator('.station-steps')).toHaveAttribute('data-current', 'practice')
      await expect(next.locator('.station-steps [data-complete=true]')).toHaveCount(1)
      await expect(next.locator('.station-steps button').last()).toBeDisabled()
      await expect(next.locator('.prestudy-cue')).toHaveCount(0)
    },
  )
}
