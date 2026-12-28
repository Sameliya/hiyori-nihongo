import { test, expect, record } from '../../observe'
test('D 地图缩放后用关卡选择器跳到同段另一端，不可选中屏幕外的站点', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width > 500 ? 950 : 844 })
    await page.goto('/#map/1')
    await page.reload()
    const zoom = page.getByRole('button', { name: '放大地图' })
    for (let i = 0; i < 3; i++) await zoom.click()
    await page.getByRole('button', { name: '全部关卡', exact: true }).click()
    await page.getByLabel('查找关卡').fill('7')
    await page.locator('.jump-row').first().click()
    await expect(page.locator('.ticket-ordinal')).toContainText('07')
    const hit = await page.locator('.active-pin .pin').evaluate((el) => {
      const box = el.getBoundingClientRect()
      return {
        left: box.x,
        top: box.y,
        visible: el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)),
      }
    })
    await record(page, 'D5-zoom-jump-' + width, { hit })
    expect.soft(hit.visible).toBe(true)
  }
})
