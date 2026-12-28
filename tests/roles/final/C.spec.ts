import { test, expect, record } from '../../observe'
test('C 小写片假名和带浊点的拗音按真实轨迹、每格笔顺完成', async ({ page }) => {
  await page.goto('/#kana')
  const b = (s: string) => page.getByRole('button', { name: s, exact: true }).first()
  await b('片假名').click()
  for (const [category, glyph, count] of [
    ['特殊拍', 'ッ', 3],
    ['拗音', 'ギャ', 7],
  ] as const) {
    await b(category).click()
    await b(glyph).click()
    await b('手写').click()
    const lines = page.locator('[data-stroke]')
    await expect(lines).toHaveCount(count)
    await page.locator('canvas').scrollIntoViewIfNeeded()
    for (let i = 0; i < count; i++) {
      const points = await lines.nth(i).evaluate((el) => {
        const path = el as SVGPathElement
        return Array.from({ length: 42 }, (_, n) => {
          const p = path
            .getPointAtLength((path.getTotalLength() * n) / 41)
            .matrixTransform(path.getScreenCTM()!)
          return { x: p.x, y: p.y }
        })
      })
      for (const [k, point] of points.entries()) {
        await page.mouse.move(point.x, point.y)
        if (k === 0) await page.mouse.down()
      }
      await page.mouse.up()
      await expect(page.locator('.ink-area .warning')).toHaveCount(0)
    }
    await expect(page.getByText('描红完成')).toBeVisible()
    await record(page, 'C8-ink-' + count, { glyph, count })
  }
})
