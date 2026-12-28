import { test, expect, record } from '../../observe'
test('D 限时考长题上下滚动仍能看到剩余时间和交卷入口', async ({ page }) => {
  await page.goto('/#exam/N1')
  await page.getByRole('button', { name: '开始限时考试' }).click()
  await page.getByLabel('跳至第 66 题').click()
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: width < 500 ? 740 : 780 })
    await page.locator('.answer-grid').evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const clock = page.locator('.clock').first()
    const button = page.getByRole('button', { name: '提交本场' }).first()
    const rect = await clock.boundingBox()
    const pos = await button.boundingBox()
    await record(page, 'D7-clock-' + width, { rect, pos })
    expect.soft(rect?.y || 0).toBeGreaterThanOrEqual(59)
    expect.soft(pos?.y || 0).toBeGreaterThanOrEqual(59)
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
