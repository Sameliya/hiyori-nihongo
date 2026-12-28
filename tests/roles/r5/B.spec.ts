import { test, expect, record } from '../../observe'
test('B 冲刺第 95 天，地图页当日任务不可和实际达成的练习环节冲突', async ({ page }) => {
  await page.goto('/#lesson/95/3')
  await page
    .locator('.answer-grid')
    .getByText(/同じ間にも複数/)
    .click()
  await expect(page.locator('.question-card .feedback')).toContainText('回答正确')
  await page.getByRole('button', { name: '返回巡礼地图' }).click()
  await expect(page.locator('.ticket-ordinal')).toContainText('95')
  const mission = page.locator('.quest').first()
  expect.soft(await mission.getAttribute('class')).toContain('achieved')
  await mission.click()
  const active = await page.locator('.lesson-path .selected').innerText()
  await page.getByRole('button', { name: '返回巡礼地图' }).click()
  await record(page, 'B5-progress', { active, ticket: await page.locator('.ticket').innerText() })
  const count = await page.locator('.ticket').innerText()
  expect.soft(count).toContain('1 / 6')
})
