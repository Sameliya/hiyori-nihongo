import { test, expect, record } from '../../observe'
test('D 泛听的当前句、翻译和正在播放的日语必须同步', async ({ page }) => {
  await page.goto('/#practice')
  const player = page.locator('.paper').filter({ hasText: '旅途电台' }).first()
  await page.getByRole('button', { name: '播放本段' }).click()
  await expect(player.locator('.sound')).toContainText('2 / 4')
  const body = await player.innerText()
  await record(page, 'D2-radio', { body })
  expect.soft(body).toContain('第 2 句')
  expect.soft(body).toContain('我姓田中')
})
