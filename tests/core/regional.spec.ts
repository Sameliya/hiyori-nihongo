import { mission, saved, tap, noOverflow, read, place, send, complete } from '../regional-actions'
import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { quiet } from '../../scripts/quiet-media.mjs'
import { regions } from '../../src/regional/registry'
import { type Mission } from '../../src/regional/types'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})
async function enter(page: Page, m: Mission) {
  // The same hash section can refer to a different lazy mission.
  await page.goto('/#finale/' + m.day)
  await expect(page.locator('.region-nav')).toContainText(m.title)
  await expect(page.locator('.region-heading h1')).toHaveText(m.rounds[0].name)
  await expect(page.locator('.region-photo[src]')).toBeVisible()
  await expect(page.locator('.region-work')).toHaveCount(0)
  await noOverflow(page)
}
for (const batch of [0, 5, 10]) {
  test(
    '逐章在手机上办理三件事 · ' + regions[batch][1] + ' 到 ' + regions[batch + 4][1],
    async ({ page }) => {
      test.setTimeout(115000)
      for (const [day, id] of regions.slice(batch, batch + 5)) {
        const m = mission(id)
        await enter(page, m)
        await complete(page, m, 0)
        const record = await saved(page)
        expect(record.regional?.[day].slips.map((s) => s.final)).toEqual(m.rounds.map((q) => q.answer))
        expect(record.scores).toEqual([])
        expect(record.steps).toEqual({})
        await expect(page.locator('.region-stamp')).toContainText('0 / 3')
        await page.locator('.region-next').tap()
        await expect(page).toHaveURL(new RegExp('#letters/' + day + '$'))
        await expect(page.locator('.region-work')).toHaveCount(0)
      }
    },
  )
}
test('拿错纸条先找原话和便签，夹错不放行，重开保留原单，换一趟不覆盖首答', async ({ page, context }) => {
  test.setTimeout(70000)
  const m = mission('kanazawa')
  const q = m.rounds[0]
  await enter(page, m)
  await read(page, q)
  await place(page, q, [6, 1, 2])
  await page.locator('.region-submit').tap()
  await expect(page.locator('.region-audit')).toContainText(q.ask)
  const choice = (n: number) => page.locator('[data-clip="' + n + '"]')
  const wrong = q.evidence.map((_, i) => i).filter((i) => !q.proof.includes(i))
  for (const n of wrong) await choice(n).tap()
  await tap(page, '核对依据')
  await expect(page.locator('.region-warning')).toBeVisible()
  await expect(page.locator('.region-proof')).toBeDisabled()
  await expect(page.locator('.region-work')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.region-warning')).toBeVisible()
  for (const n of q.proof) await choice(n).tap()
  await tap(page, '核对依据')
  await expect(page.locator('.region-fact')).toContainText(q.explain)
  await expect(page.locator('.region-submit')).toBeDisabled()
  await page.locator('.region-wire').nth(1).locator('.region-bead').nth(2).tap()
  await send(page, 0)
  await complete(page, m, 0, 1)
  const initial = (await saved(page)).regional?.[56].slips
  expect(initial?.[0].first).toEqual([6, 1, 2])
  expect(initial?.[0].misses).toBe(1)
  await context.setOffline(true)
  try {
    await page.reload()
    await tap(page, '换一张便签重玩')
    await complete(page, m, 1)
    const later = (await saved(page)).regional?.[56]
    expect(later?.original?.slips).toEqual(initial)
    expect(later?.slips[2].final).toEqual(m.rounds[2].alt!.answer)
    await page.reload()
    await expect(page.locator('.region-stamp')).toHaveText('第一次 · 首听答对 0 / 3')
  } finally {
    await context.setOffline(false)
  }
})

test('取景时重听不算首听，听完前没有可提交的画面', async ({ page }) => {
  test.skip(!quiet, '原生播放不在本次检查内')
  test.setTimeout(35000)
  const m = mission('yokohama')
  await enter(page, m)
  expect(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia'))).toBe('simulated')
  await tap(page, '听原话')
  await expect(page.locator('.region-work')).toBeVisible({ timeout: 14000 })
  await tap(page, '再听一遍')
  await expect
    .poll(async () => (await saved(page)).regional?.[70].current?.heard, { timeout: 14000 })
    .toBe(2)
  await place(page, m.rounds[0])
  await send(page, 0)
  const slip = (await saved(page)).regional?.[70].slips[0]
  expect(slip?.starts).toBe(2)
  expect(slip?.reads).toBe(false)
  expect(slip?.heard).toBe(2)
})

test('描线可以一笔过三步，取消拖动不写入，轨迹刷新后仍可提交', async ({ page, browserName }) => {
  const m = mission('naha')
  await enter(page, m)
  const q = m.rounds[0]
  await read(page, q)
  if (browserName === 'chromium') {
    const surface = page.locator('.region-surface')
    await surface.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const points = await Promise.all(
      q.answer.map((n) =>
        page
          .locator('.region-plot')
          .nth(n)
          .evaluate((el) => {
            const r = el.getBoundingClientRect()
            const x = Math.round(r.x + r.width / 2),
              y = Math.round(r.y + r.height / 2)
            if (!el.contains(document.elementFromPoint(x, y))) throw Error('棋盘格被覆盖')
            return { x, y }
          }),
      ),
    )
    const cdp = await page.context().newCDPSession(page)
    try {
      for (const cancel of [true, false]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]] })
        for (const point of points.slice(1))
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
        await cdp.send('Input.dispatchTouchEvent', {
          type: cancel ? 'touchCancel' : 'touchEnd',
          touchPoints: [],
        })
        const expected = cancel ? [q.start] : q.answer
        await expect.poll(async () => (await saved(page)).regional?.[15].current?.slots).toEqual(expected)
      }
    } finally {
      await cdp.detach()
    }
  } else await place(page, q)
  await page.reload()
  await expect(page.locator('.region-plot.visited')).toHaveCount(4)
  await send(page, 0)
})
