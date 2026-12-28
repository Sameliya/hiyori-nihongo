import { test, expect, record } from '../../observe'
test('A 在票面试听第一句，换站即停，不提前记入学习进度', async ({ page, context }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    const started: HTMLMediaElement[] = []
    Object.assign(window, { started })
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('playing', () => started.push(this), { once: true })
      return play.call(this)
    }
  })
  await page.goto('/')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 30000 })
  await context.setOffline(true)
  await expect(page.locator('.ticket-line p[lang=ja]')).toHaveText('私はリンです。')
  await page.getByRole('button', { name: '听本课第一句' }).click()
  await page.waitForFunction(
    () => (window as unknown as { started: HTMLMediaElement[] }).started.length === 1,
  )
  await page.locator('.pin').nth(1).click()
  await expect(page.locator('.ticket-line')).toContainText('伞')
  await expect(page.locator('.travel-progress progress')).toHaveAttribute('value', '0')
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { started: HTMLMediaElement[] }).started[0].paused),
    )
    .toBeTruthy()
  await page.getByRole('button', { name: '开始学习' }).click()
  await expect(page.locator('.lesson-no')).toContainText('02')
  await record(page, 'A11-listen-first', { heard: '私はリンです。', pausedOnChange: true })
})
