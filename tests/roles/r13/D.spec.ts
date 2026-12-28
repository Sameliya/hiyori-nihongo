import { test, expect, record } from '../../observe'
test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 })

test('D13 在两根手指之间放大地图，捏合还原或中断时不换课', async ({ page, context }) => {
  const session = await context.newCDPSession(page)
  type Pt = [number, number]
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...fingers: Pt[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: fingers.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 4, radiusY: 4, force: 0.7 })),
    })
  await page.goto('/#map/95')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 40000 })
  await context.setOffline(true)
  const results = []
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 844 })
    await page.reload()
    const world = page.locator('.canvas-world')
    const map = page.locator('.terrain')
    const read = () =>
      world.evaluate((el) => {
        const b = el.getBoundingClientRect()
        const terrain = el.parentElement!.getBoundingClientRect()
        return {
          x: b.left,
          y: b.top,
          w: b.width,
          h: b.height,
          ratio: b.width / terrain.width,
          scale: visualViewport!.scale,
          scroll: scrollY,
          selected: document.querySelector('.active-pin button')?.textContent,
        }
      })
    await expect(page.locator('.active-pin button')).toHaveText('95')
    await page.locator('.landscape').evaluate((el: HTMLImageElement) => el.decode())
    await map.scrollIntoViewIfNeeded()
    const before = await read()
    const cx = before.x + before.w * 0.56,
      cy = before.y + before.h * 0.4
    const span = before.w * 0.105
    async function pinch(a: number, b: number, cancel = false) {
      const pair = (factor: number): Pt[] => [
        [cx - span * factor, cy],
        [cx + span * factor, cy],
      ]
      await touch('touchStart', ...pair(a))
      for (let i = 1; i <= 10; i++) await touch('touchMove', ...pair(a + ((b - a) * i) / 10))
      await touch(cancel ? 'touchCancel' : 'touchEnd')
      await page.waitForTimeout(285)
    }
    await pinch(1, 2)
    const after = await read()
    const error = Math.hypot(after.x + after.w * 0.56 - cx, after.y + after.h * 0.4 - cy)
    await record(page, 'D13-zoom-' + width, { before, after, error })
    expect(after.ratio).toBeCloseTo(2, 1)
    expect(after.scale).toBeCloseTo(before.scale, 3)
    expect(error).toBeLessThan(3)
    expect(after.scroll).toBeCloseTo(before.scroll, 0)
    expect(after.selected).toBe('95')
    await pinch(2, 0.76)
    const restored = await read()
    expect(restored.ratio).toBeCloseTo(1, 2)
    await pinch(1, 3, true)
    const capped = await read()
    expect(capped.ratio).toBeCloseTo(2.5, 1)
    await expect(page.locator('.terrain')).not.toHaveClass(/dragging/)
    await page.getByRole('button', { name: '适应窗口', exact: true }).tap()
    await expect.poll(async () => (await read()).ratio).toBeCloseTo(1, 2)
    await page.locator('.pin').first().tap()
    await expect(page.locator('.active-pin button')).toHaveText('93')
    await page.locator('.pin').nth(2).tap()
    await expect(page.locator('.active-pin button')).toHaveText('95')
    const top = await read()
    await touch('touchStart', [cx, cy])
    for (let i = 1; i <= 7; i++) await touch('touchMove', [cx, cy - i * 12])
    await touch('touchEnd')
    await page.waitForTimeout(250)
    const end = await read()
    if (
      (await page.evaluate(() => document.documentElement.scrollHeight - scrollY > innerHeight + 60)) ||
      end.scroll > top.scroll
    )
      expect(end.scroll - top.scroll).toBeGreaterThan(22)
    results.push({ width, before, after, error, restored, capped, top, end })
  }
  await record(page, 'D13-pinch', results)
})
