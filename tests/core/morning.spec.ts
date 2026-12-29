import { expect, test } from '../observe'
import { fileSlip } from '../encounter-helper'
import type { Page } from '@playwright/test'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})
const clock = (page: Page, name: string) => page.getByRole('slider', { name: name + '的闹钟' })
const setTime = (page: Page, name: string, time: string) =>
  page.getByRole('group', { name, exact: true }).getByRole('button', { name: time, exact: true }).tap()
async function begin(page: Page) {
  await page.goto('/#adventure/6')
  await expect(clock(page, '起床')).toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('button', { name: '看日文', exact: true }).tap()
  await expect(clock(page, '起床')).toHaveAttribute('aria-disabled', 'false')
  await expect(page.locator('.bedside .board-submit')).toBeDisabled()
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
test('三个铃各自定时，早饭错半小时可以保留其余两个钟', async ({ page }) => {
  await begin(page)
  await setTime(page, '起床', '六点')
  await setTime(page, '早饭开始', '六点')
  await setTime(page, '玄关碰头', '七点')
  await expect(page.locator('.bedside .board-submit')).toBeEnabled()
  await page.reload()
  await expect(clock(page, '早饭开始')).toHaveAttribute('aria-valuetext', '六点')
  await expect(clock(page, '玄关碰头')).toHaveAttribute('aria-valuetext', '七点')
  const submit = page.locator('.bedside .board-submit')
  await submit.tap()
  const reminder = page.locator('.scene-outcome .warn')
  await expect(reminder).toContainText('田中')
  await expect(reminder).not.toContainText(/早了|晚了|半小时|六点|七点/)
  await expect(page.locator('.encounter-proof')).toHaveCount(0)
  await expect(clock(page, '早饭开始')).toHaveAttribute('aria-disabled', 'false')
  await expect(submit).toBeEnabled()
  await submit.tap()
  const confirm = page.getByRole('dialog', { name: '还按刚才那样交吗？' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: '我再改改', exact: true }).tap()
  await expect(confirm).toHaveCount(0)
  await expect(page.locator('.encounter-proof')).toHaveCount(0)
  await setTime(page, '早饭开始', '七点')
  await submit.tap()
  await expect(page.locator('.encounter-proof')).toBeVisible()
  await page.reload()
  await expect(clock(page, '早饭开始')).toHaveAttribute('aria-valuetext', '七点')
  await expect(submit).toBeDisabled()
  await expect(clock(page, '早饭开始')).toHaveAttribute('aria-disabled', 'true')
  await fileSlip(page, 6)
  await expect(submit).toBeDisabled()
  await setTime(page, '早饭开始', '六点半')
  await expect(clock(page, '起床')).toHaveAttribute('aria-valuetext', '六点')
  await expect(clock(page, '玄关碰头')).toHaveAttribute('aria-valuetext', '七点')
  await submit.tap()
  await expect(page.locator('.scene-outcome .good')).toContainText('六点起床')
})
test('闹钟可拖动或按键调节，取消拖动不改动，重置清空三个铃', async ({ page, browserName }) => {
  await begin(page)
  await setTime(page, '起床', '五点半')
  const alarm = clock(page, '起床')
  // Direct touch injection is only available in Chromium. On the
  // WebKit phone, cover assistive keyboard operation of the same slider.
  if (browserName === 'webkit') {
    await alarm.press('End')
    await expect(alarm).toHaveAttribute('aria-valuetext', '六点半')
    await alarm.press('Home')
    await expect(alarm).toHaveAttribute('aria-valuetext', '五点半')
    await alarm.press('ArrowUp')
    await expect(alarm).toHaveAttribute('aria-valuetext', '六点')
  } else {
    const cdp = await page.context().newCDPSession(page)
    try {
      for (const cancel of [true, false]) {
        await alarm.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
        const box = (await alarm.boundingBox())!
        const x = Math.round(box.x + box.width * 0.5),
          y = Math.round(box.y + box.height * 0.5)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        for (const shift of [6, 12, 18, 21])
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x, y: y - shift }],
          })
        await expect(alarm).toHaveAttribute('aria-valuetext', '六点')
        await expect(
          page.locator('.little-alarm').first().locator('button[aria-pressed=true]'),
        ).toHaveText('五点半')
        await cdp.send('Input.dispatchTouchEvent', {
          type: cancel ? 'touchCancel' : 'touchEnd',
          touchPoints: [],
        })
        await expect(alarm).toHaveAttribute('aria-valuetext', cancel ? '五点半' : '六点')
      }
    } finally {
      await cdp.detach()
    }
  }
  await setTime(page, '早饭开始', '六点半')
  await setTime(page, '玄关碰头', '七点')
  await page.locator('.bedside .board-caption button').tap()
  await expect(page.locator('.alarm-face[aria-valuenow="0"]')).toHaveCount(3)
  await expect(page.locator('.bedside .board-submit')).toBeDisabled()
})
