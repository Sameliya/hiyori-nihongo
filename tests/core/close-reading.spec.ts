import { expect, test } from '../observe'
import { readSources } from '../../scripts/parse'
import { clueKey, readClue } from '../../src/lib/closeReading'
import type { Profile } from '../../src/lib/profile'
const { courses } = readSources()
test.use({ isMobile: true, hasTouch: true, screenshot: 'off' })
for (const [width, height, day] of [
  [320, 568, 1],
  [390, 844, 100],
]) {
  test(
    '原文夹句 · ' + width + 'px，第' + day + '课首错后重开，订正不泄漏小测',
    async ({ page, context }) => {
      const d = courses[day - 1],
        key = clueKey(day)
      const click = (label: string) => page.getByRole('button', { name: label, exact: true }).tap()
      const saved = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
      await page.setViewportSize({ width, height })
      await page.goto('/#lesson/' + day + '/3')
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await expect(page.locator('.clue-entry')).toContainText(d.clue.prompt)
      await expect(page.locator('.main-wrap')).not.toContainText(d.quiz[0].prompt)
      await click('夹一句原文')
      const fragments = page.locator('.clue-fragment')
      await expect(fragments).toHaveCount(4)
      await expect(fragments.locator('span:last-child')).toHaveText(d.clue.choices)
      await expect(page.getByRole('button', { name: '核对依据' })).toBeDisabled()
      const wrong = (d.clue.correct + 1) % 4
      await fragments.nth(wrong).tap()
      await page.reload()
      await expect(fragments.nth(wrong)).toHaveAttribute('aria-pressed', 'true')
      await click('核对依据')
      await expect(page.locator('.clue-report')).toContainText(d.clue.why)
      await expect.poll(async () => (await saved()).mistakes[key]?.solved).toBe(false)
      await context.setOffline(true)
      try {
        await page.reload()
        await click('再夹一次')
        await fragments.nth(d.clue.correct).tap()
        await click('核对依据')
        await expect(page.locator('.clue-report')).toContainText('这次夹对了')
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
        await click('进入写作')
        await expect(page.locator('.writing-tabs')).toBeVisible()
        await expect.poll(async () => (await saved()).mistakes[key]?.solved).toBe(true)
        const p = await saved()
        expect(p.steps[day]).toEqual(['精读'])
        expect(p.drafts['quiz:' + day + ':0']).toBeUndefined()
        expect(readClue(p, d).first).toBe(wrong)
        await page.goto('/#lesson/' + day + '/5')
        await expect(page.locator('.question-card')).toContainText(d.quiz[0].prompt)
        await expect(page.locator('.answer[aria-pressed=true]')).toHaveCount(0)
      } finally {
        await context.setOffline(false)
      }
    },
  )
}
