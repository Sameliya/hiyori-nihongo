import { test, expect, record } from '../../observe'

test('D14 离线连续点击地区，五幅横图和方图均可解码，停下来的图片与车票一致', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 40000 })
  await context.setOffline(true)
  await page.reload()
  const errors: string[] = []
  const failed: string[] = []
  page.on('requestfailed', (req) => {
    if (req.url().includes('/art/')) failed.push(req.url() + ' ' + req.failure()?.errorText)
  })
  await page.exposeFunction('pictureFailure', (src: string) => errors.push(src))
  await page.evaluate(() => {
    const win = window as unknown as { pictureFailure: (value: string) => void }
    addEventListener(
      'error',
      (e) => {
        if (e.target instanceof HTMLImageElement) win.pictureFailure(e.target.src)
      },
      true,
    )
  })
  const picks = page.locator('.route-tabs button')
  const trials = []
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator('.landscape')).toHaveAttribute(
      'src',
      width < 600 ? /square\.webp$/ : /^(?!.*-square).*\.webp$/,
    )
    await page.locator('.landscape').evaluate((i: HTMLImageElement) => i.decode())
    const points = await picks.evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      }),
    )
    expect(points.length).toBe(5)
    for (let i = 0; i < 5; i++) {
      for (const n of [1, 4, 2, 0, 3, 1, 3, 2, 4, 0]) {
        const [x, y] = points[(n + i) % 5]
        await page.mouse.click(x, y)
      }
      const goal = [1, 16, 36, 61, 86][i]
      const picture =
        ['kyushu', 'kansai', 'chubu', 'kanto', 'tokyo'][i] + (width < 600 ? '-square' : '') + '.webp'
      await expect(picks.nth(i)).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.ticket-ordinal')).toContainText(String(goal).padStart(2, '0'))
      await page.waitForFunction((name) => {
        const image = document.querySelector<HTMLImageElement>('.landscape')
        return image?.complete && image.currentSrc.endsWith('/' + name)
      }, picture)
      const natural = await page.locator('.landscape').evaluate(async (el: HTMLImageElement) => {
        await el.decode()
        return [el.naturalWidth, el.naturalHeight]
      })
      expect(natural).toEqual(width < 600 ? [1440, 1440] : [2160, 1200])
      trials.push({ width, goal, picture, natural })
    }
  }
  await record(page, 'D14-switch', { trials, errors, failed })
  expect(trials).toHaveLength(10)
  expect(errors).toEqual([])
  expect(failed).toEqual([])
})
