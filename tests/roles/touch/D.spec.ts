import { test, expect, artifact } from '../../observe'
import { writeFileSync } from 'node:fs'
test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test('D 拖动后立即触控地图按钮，每次只执行一次并保留键盘操作', async ({ page }) => {
  const log = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const input = await page.context().newCDPSession(page)
  const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => {
    await input.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 0.55 }],
    })
  }
  const btn = (name: string) => page.getByRole('button', { name, exact: true }).first()
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await page.locator('.map-paper').waitFor()
    for (const [name, ratio, day] of [
      ['适应窗口', 1, 1],
      ['缩小地图', 1.5, 1],
      ['放大地图', 2.5, 1],
      ['下一段路线', 1, 8],
    ] as const) {
      await page.goto('/#map/1')
      await page.reload()
      const target = btn(name)
      await target.waitFor()
      const world = page.locator('.canvas-world')
      const size = (await world.boundingBox())!.width
      await btn('放大地图').tap()
      await btn('放大地图').tap()
      await expect.poll(async () => (await world.boundingBox())!.width).toBe(size * 2)
      const initial = (await world.boundingBox())!.x
      const pt = await page.locator('.terrain').evaluate((el) => {
        const r = el.getBoundingClientRect()
        for (let i = 0; i < 16; i++) {
          const x = r.left + r.width * (0.55 + 0.05 * (i % 4)),
            y = r.top + r.height * (0.24 + 0.11 * Math.floor(i / 4))
          const hit = document.elementFromPoint(x, y)
          if (hit && el.contains(hit) && !hit.closest('button')) return { x, y }
        }
        throw Error('找不到可拖动区域')
      })
      const box = (await target.boundingBox())!
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      await send('touchStart', pt.x, pt.y)
      for (let i = 1; i <= 15; i++) await send('touchMove', pt.x - i * 4, pt.y + i * 3)
      await send('touchEnd')
      const dragEnd = Date.now()
      const moved = (await world.boundingBox())!.x
      expect(Math.abs(initial - moved)).toBeGreaterThan(25)
      const touchStart = Date.now()
      await send('touchStart', x, y)
      // Model a brief press after a fast swipe rather than waiting for the map to settle.
      await page.waitForTimeout(64)
      await send('touchEnd')
      const end = Date.now()
      await page.waitForTimeout(370)
      const actual = (await world.boundingBox())!.width / size
      const active = Number(await page.locator('.active-pin button').innerText())
      log.push({
        width,
        name,
        ratio,
        day,
        actual,
        active,
        drag: Math.round(initial - moved),
        delay: touchStart - dragEnd,
        press: end - touchStart,
      })
      writeFileSync(artifact('D10-flick.json'), JSON.stringify(log, null, 2))
      expect.soft(actual, name + ' 缩放').toBe(ratio)
      expect.soft(active, name + ' 当前日号').toBe(day)
    }
    await btn('适应窗口').focus()
    await page.keyboard.press('Enter')
    await btn('放大地图').focus()
    await page.keyboard.press('Space')
    await expect(page.locator('.canvas-world')).toHaveCSS('transform', /matrix\(1\.5,/)
  }
})
