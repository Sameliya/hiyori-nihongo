import { test, expect, record } from '../../observe'
import chart from '../../../src/data/railway.json' with { type: 'json' }
test('D 逐区检查两种相机、站点中心、离线中日文字体及触控栏', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 30000 })
  await context.setOffline(true)
  const names = ['kyushu', 'kansai', 'chubu', 'kanto', 'tokyo']
  const widths = [1440, 390, 320]
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 844 })
    for (const [i, day] of [1, 16, 36, 61, 86].entries()) {
      await page.goto('/#map/' + day)
      const asset = names[i] + (width < 600 ? '-square' : '') + '.webp'
      await expect(page.locator('.landscape')).toHaveAttribute('src', '/art/' + asset)
      await page.locator('.landscape').evaluate((el: HTMLImageElement) => el.decode())
      const data = await page.evaluate(async () => {
        await document.fonts.ready
        const img = document.querySelector<HTMLImageElement>('.landscape')!
        const r = img.getBoundingClientRect()
        const tools = Array.from(document.querySelectorAll('.map-foot button')).map(
          (btn) => btn.getBoundingClientRect().top - r.bottom,
        )
        const stops = Array.from(document.querySelectorAll('.pin')).map((el) => {
          const pos = el.getBoundingClientRect()
          return [
            ((pos.left + pos.width / 2 - r.left) * 100) / r.width,
            ((pos.top + pos.height / 2 - r.top) * 100) / r.height,
          ]
        })
        const faces = Array.from(document.fonts)
          .filter((x) => x.status === 'loaded')
          .map((x) => x.family)
        const header = document.querySelector('.journey-head h1')!
        return {
          stops,
          controls: Math.min(...tools),
          ratio: r.width / r.height,
          assetRatio: img.naturalWidth / img.naturalHeight,
          faces,
          header: getComputedStyle(header).fontFamily,
        }
      })
      expect.soft(data.ratio).toBeCloseTo(data.assetRatio, 2)
      expect.soft(data.controls).toBeGreaterThanOrEqual(0)
      expect.soft(data.faces).toEqual(expect.arrayContaining(['HiyoriSC', 'HiyoriJP', 'HiyoriTitle']))
      const reference = width < 600 ? chart.compact : chart.wide[i]
      for (const [n, point] of data.stops.entries()) {
        expect.soft(point[0]).toBeCloseTo(reference[n][0], 1)
        expect.soft(point[1]).toBeCloseTo(reference[n][1], 1)
      }
      await record(page, 'D11-' + names[i] + '-' + width, data)
    }
  }
})
