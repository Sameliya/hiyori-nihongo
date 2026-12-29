import type { Locator } from '@playwright/test'
import { expect, test } from '../observe'

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, screenshot: 'off' })

// Do not let the automation library scroll occluded controls into view for us.
async function reachable(targets: Locator) {
  await expect
    .poll(() =>
      targets.evaluateAll((elements) => {
        const top = document.querySelector('.site-header')!.getBoundingClientRect().bottom
        const bottom = document.querySelector('.main-nav')!.getBoundingClientRect().top
        const misses = elements.filter((el) => {
          const rect = el.getBoundingClientRect()
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
          return rect.top < top || rect.bottom > bottom || !hit || !el.contains(hit)
        })
        return elements.length ? misses.map((el) => el.textContent) : ['loading']
      }),
    )
    .toEqual([])
}

test('短屏 · 听完两位旅客的介绍和展开文字后，车票按钮都在底栏上方', async ({ page }) => {
  await page.goto('/#adventure/1')
  await page.locator('.platform-card[src]').waitFor()
  const seats = page.locator('.platform-calls button')
  const actions = page.locator('.seat-options .decision')
  await reachable(seats)
  for (let i = 0; i < 2; i++) {
    await seats.nth(i).tap()
    await expect(page.locator('.platform-calls [data-heard=true]')).toHaveCount(i + 1, { timeout: 15000 })
  }
  await expect(actions.first()).toBeEnabled()
  await reachable(actions)
  await page.getByRole('button', { name: '看日文' }).tap()
  await expect(page.locator('.scene-script')).toBeVisible()
  await reachable(actions)
})

test('短屏 · 新词按钮与三张词签均可直接投递，提示不会挤掉词签', async ({ page }) => {
  await page.goto('/#office/1')
  await page.locator('.post-counter[src]').first().waitFor()
  const send = page.getByRole('button', { name: '投递 4 个新词' })
  await reachable(send)
  await send.tap()
  await page.locator('.office-tools .btn').tap()
  const choices = page.locator('.office-rack button span')
  await expect(page.locator('.office-rack button:enabled')).toHaveCount(3, { timeout: 15000 })
  await reachable(choices)
  await page.getByRole('button', { name: '看假名' }).tap()
  await expect(page.locator('.office-clue')).toBeVisible()
  await reachable(choices)
})

test('短屏 · 课号与实际寄信地分开，直接进入第三十六站', async ({ page }) => {
  await page.goto('/#journal/36')
  await expect(page.locator('.journal-place')).toContainText('仓敷')
  await page.getByRole('button', { name: '地图', exact: true }).tap()
  await expect(page.locator('.postal-panel .postal-stop').first()).toHaveAttribute(
    'aria-current',
    'location',
  )
  await page.locator('.archipelago img[src]').waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await reachable(page.locator('.island-pin'))
  await reachable(page.locator('.postal-here'))
  await page.locator('.postal-here').tap()
  await expect(page).toHaveURL(/#adventure\/36$/)
})

test('刷新启动中收到地图链接时，地址和实际页面一致', async ({ page }) => {
  await page.goto('/#journal')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  for (const day of [1, 36, 85, 7, 11, 60, 61, 100]) {
    await page.goto('/#journal')
    await page.locator('.journal-photo').first().waitFor()
    // Deliberately follow the deep link before waiting for React's passive effects.
    await page.reload()
    await page.goto('/#map/' + day)
    await expect(page.locator('.main-wrap')).toHaveAttribute('data-page', 'map')
    await expect(page.locator('.downloads.compact button').first()).toBeVisible()
    await expect(page).toHaveURL(new RegExp('#map/' + day + '$'))
  }
})
