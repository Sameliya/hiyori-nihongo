import { expect, test } from '../observe'
import { fresh, stepNames } from '../../src/lib/profile'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off' })
for (const [width, height] of [
  [320, 568],
  [390, 844],
]) {
  test.describe('旅途地图 · ' + width + 'px', () => {
    test.use({ viewport: { width, height } })
    test('从仓敷看第 37 站，切换视图、查看书签和刷新都不改动进度', async ({ page }) => {
      const initial = fresh()
      initial.day = 8
      initial.steps[8] = [...stepNames]
      const partial = width === 320
      if (partial) initial.steps[37] = ['新知', '听力', '口语']
      initial.drafts['note:8'] = '别忘了带走伞。'
      await page.addInitScript((value) => {
        if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(value))
      }, initial)
      const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
      const tabs = page.getByRole('navigation', { name: '地图视图' })
      const post = tabs.getByRole('button', { name: '寄信地', exact: true })
      const rail = tabs.getByRole('button', { name: '课程线', exact: true })
      const selected = page.locator('.postal-stop[aria-current=location]')
      const bookmark = page.locator('.map-bookmark')
      const progress = page.getByLabel('百站进度')
      await page.goto('/#postmap/36')
      await expect(page.getByRole('heading', { name: '旅途地图', exact: true })).toBeVisible()
      await expect(post).toHaveAttribute('aria-pressed', 'true')
      await expect(selected).toContainText('仓敷')
      await expect(selected.locator('.postal-course')).toContainText('中部线 N3')
      await expect(progress).toHaveAttribute('value', '0')
      await expect(bookmark).toContainText('第 08 站')
      await rail.tap()
      await expect(page).toHaveURL(/#map\/36$/)
      await expect(rail).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.route-tabs [aria-pressed=true]')).toContainText('中部')
      await expect(page.locator('.map-chapter [aria-current]')).toContainText('36')
      // An older six-section course completion still earns its own seal.
      // No finished assignment means no new three-stage station credit.
      await expect(page.locator('.course-count')).toHaveAttribute('data-count', '1')
      await expect(progress).toHaveAttribute('value', '0')
      await page.locator('.pin').filter({ hasText: /^37$/ }).tap()
      await expect(page.locator('.ticket-ordinal')).toContainText('第 37 站')
      await expect(page).toHaveURL(/#map\/37$/)
      await post.tap()
      await expect(page).toHaveURL(/#postmap\/37$/)
      await expect(page.locator('.island-pin[aria-pressed=true]')).toContainText('西日本')
      await expect(selected.locator('.postal-course')).toContainText('第 37 站')
      await expect(selected.locator('.station-steps')).toHaveAttribute(
        'data-current',
        partial ? 'practice' : 'learn',
      )
      await expect(page.locator('.postal-here')).toContainText(partial ? '开始委托' : '开始学习')
      await bookmark.tap()
      await expect(page).toHaveURL(/#postmap\/8$/)
      await expect(selected).toContainText('云仙')
      await expect(bookmark).toHaveAttribute('aria-current', 'location')
      await page.locator('.island-pin').filter({ hasText: '西日本' }).tap()
      await expect(page).toHaveURL(/#postmap\/37$/)
      await page.reload()
      await expect(selected).toContainText('仓敷')
      await expect(progress).toHaveAttribute('value', '0')
      expect(await read()).toEqual(initial)
      await selected.locator('.postal-course').tap()
      await expect(page).toHaveURL(partial ? /#lesson\/37\/3$/ : /#lesson\/37\/0$/)
      await expect(page.getByLabel('跳转课程')).toHaveValue('37')
      await expect.poll(async () => (await read()).day).toBe(37)
      expect((await read()).steps).toEqual(initial.steps)
      expect((await read()).drafts['note:8']).toBe(initial.drafts['note:8'])
    })
  })
}
