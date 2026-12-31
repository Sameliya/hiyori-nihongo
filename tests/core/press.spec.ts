import { readRecord } from '../../src/lib/domains'
import { listenForMP3 } from '../media'
import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { papers } from '../../content/press'
import { articleKey, hours24, issueKey, printed, readIssue } from '../../src/press/desk'
import type { Profile } from '../../src/lib/profile'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off' })
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const openHour = Date.UTC(2027, 1, 3, 6)
const issue = papers[0]

for (const [width, height] of [
  [320, 568],
  [390, 844],
]) {
  test(
    '沿途小报 · ' + width + 'px 校对、错后改稿、出刊、隔日来信及离线复读',
    async ({ page, context }) => {
      test.setTimeout(70000)
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ reducedMotion: width === 320 ? 'reduce' : 'no-preference' })
      await context.clock.install({ time: openHour })
      await context.clock.setFixedTime(openHour)
      const edition = async () => readIssue(readRecord(await read(page), issueKey(61)))
      const choices = page.locator('.press-choices button')
      await page.goto('/#lesson/61/0')
      await page.locator('.status-dot.ready').waitFor()
      await page.locator('.grammar-block .learn-fold > summary').tap()
      await button(page, '去小报校对三句').tap()
      await expect(page).toHaveURL('/#press/61')
      for (const [i, note] of issue.notes.entries()) {
        await expect(page.locator('.press-quote')).toHaveText(note.proof[0])
        await expect(page.locator('main.press')).not.toContainText(note.news[0])
        await expect(choices).toHaveCount(3)
        if (!i) {
          await button(page, note.proof[2]).tap()
          await expect(page.locator('.press-result')).toContainText(note.proof[4])
          await page.reload()
          await expect(page.locator('.press-result')).toContainText('这句还要改')
          await button(page, '再选一次').tap()
          await expect(choices.first()).toBeEnabled()
        }
        await button(page, note.proof[1]).tap()
        await expect(page.locator('.press-quote')).toHaveText(printed(note))
        if (i === 0) {
          await button(page, '收藏并加入复习').tap()
          await expect(button(page, '查看收藏')).toBeVisible()
          await expect
            .poll(async () => (await read(page)).cards[articleKey(61, 0)]?.front)
            .toBe(note.proof[0])
          await listenForMP3(page, button(page, '听例句'))
        }
        await button(page, i === 2 ? '开印' : '下一段').tap()
      }
      await expect(page.locator('.press-banner')).toContainText('校稿首答正确 2/3')
      const image = page.locator('.print-film img[src]')
      await expect(image).toBeVisible()
      await expect(image).toHaveClass(width === 320 ? '' : 'paw-film')
      await expect(page.locator('.published-note')).toHaveCount(3)
      const first = await edition()
      expect(first.proof.done.map((a) => a.first)).toEqual([1, 0, 0])
      expect(first.published).toBe(openHour)
      expect((await read(page)).scores).toHaveLength(0)
      await context.clock.setFixedTime(openHour + hours24 - 1)
      await page.goto('/#press/61/reply')
      await page.reload()
      await expect(page.locator('.press-time')).toBeVisible()
      await expect(choices).toHaveCount(0)
      await expect(page.locator('main.press')).not.toContainText(issue.notes[0].news[0])
      await context.clock.setFixedTime(openHour + hours24)
      await page.reload()
      await expect(choices).toHaveCount(3)
      for (const [i, note] of issue.notes.entries()) {
        await expect(page.locator('.press-quote')).toHaveText(note.news[0])
        if (i === 0) {
          await listenForMP3(page, button(page, '听这封来信'))
          await context.setOffline(true)
          await page.reload()
          await button(page, note.news[3]).tap()
          await button(page, '再选一次').tap()
        }
        await button(page, note.news[1]).tap()
        await expect(page.locator('.press-result')).toContainText(note.news[4])
        await button(page, i === 2 ? '收好回信' : '下一封信').tap()
      }
      await expect(page.locator('.desk-printed')).toContainText('首答正确 2/3')
      await expect(page.locator('.published-note details')).toHaveCount(3)
      const result = await edition()
      expect(result.news.done.map((a) => a.first)).toEqual([2, 0, 0])
      expect(result.proof).toEqual(first.proof)
      await page.locator('.published-note summary').first().tap()
      await listenForMP3(page, button(page, '听这封来信').first())
      await button(page, 'N1 备考记录').tap()
      await expect(page.locator('.study-log')).toContainText(/小报回信\s*2\/3/)
      await context.setOffline(false)
    },
  )
}
