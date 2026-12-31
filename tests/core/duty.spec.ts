import { readRecord } from '../../src/lib/domains'
import { readFileSync } from 'node:fs'
import { expect, test } from '../observe'
import { listenForMP3 } from '../media'
import type { Page } from '@playwright/test'
import { dutyKey, readDuty, credit, type Assignment } from '../../src/duty/record'
import type { Profile } from '../../src/lib/profile'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off' })
const load = (id: string): Assignment => JSON.parse(readFileSync('content/duty/' + id + '.json', 'utf8'))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => button(page, name).tap()
const option = (page: Page, text: string) =>
  page.locator('.duty-actions button').filter({ has: page.getByText(text, { exact: true }) })
const read = async (page: Page, q: Assignment) => {
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
  return readDuty(readRecord(s, dutyKey(q.id)), q)
}
async function start(page: Page, q: Assignment) {
  await page.goto('/#duty/' + q.id)
  await expect(page.locator('.duty-page h1')).toHaveText(q.title)
  await expect(page.locator('.status-dot')).toHaveClass(/ready/)
  await expect(page.locator('.duty-work')).toHaveCount(0)
}
async function clip(page: Page, i: number) {
  const item = page.locator('.duty-passage').nth(i)
  await item.evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }))
  await item.tap()
  await expect(item).toHaveAttribute('aria-pressed', 'true')
}
async function check(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
test('320px 断网值班，从留言、选错证据到隔日回电，重开保留首答和填写的假名', async ({
  page,
  context,
}) => {
  test.setTimeout(95000)
  const now = Date.UTC(2027, 0, 23, 6, 15)
  const q = load('hakata')
  await context.clock.setFixedTime(now)
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page, q)
  await tap(page, '保存值班材料和录音')
  await expect(button(page, '值班材料已保存')).toBeDisabled({ timeout: 20000 })
  await context.setOffline(true)
  try {
    await page.reload()
    await page.locator('.duty-intro .post-primary').tap()
    await expect(page.locator('.duty-actions button').first()).toBeDisabled()
    await listenForMP3(page, button(page, '听录音'))
    await tap(page, '停止播放')
    await expect(page.locator('.duty-phone')).toContainText('没有听完')
    await expect(page.locator('.duty-actions button').first()).toBeDisabled()
    await page.reload()
    await listenForMP3(page, button(page, '再听一遍'))
    await expect(page.locator('.duty-phone')).toContainText('已重听', { timeout: 30000 })
    await option(page, q.call.options[q.call.correct]).tap()
    await tap(page, '照这个办')
    await expect(page.locator('.duty-reply')).toContainText('重听过，首答正确')
    await tap(page, '拆开来信')
    await check(page)
    await clip(page, q.desk.proof[1])
    await page.reload()
    await expect(page.locator('.duty-clipbar')).toContainText('选两段依据（1/2）')
    await option(page, q.desk.options[q.desk.correct]).tap()
    await expect(button(page, '交给下一班')).toBeDisabled()
    await clip(
      page,
      q.desk.lines.findIndex((_, n) => !q.desk.proof.includes(n)),
    )
    await tap(page, '交给下一班')
    await expect(page.locator('.duty-reply')).toContainText('便签无误，请核对依据')
    await tap(page, '重新核对')
    for (const n of q.desk.proof) await clip(page, n)
    await expect(page.locator('.duty-passage[aria-pressed=false]').first()).toBeDisabled()
    await tap(page, '交给下一班')
    await expect(page.locator('.duty-reply')).toContainText('首答有误，已订正')
    await tap(page, '合上交接簿')
    await expect(page.locator('.duty-wait')).toBeVisible()
    await check(page)
    await context.clock.setFixedTime(now + 86400000 - 1)
    await page.reload()
    await expect(page.locator('.duty-wait')).toBeVisible()
    await expect(page.locator('.duty-fill')).toHaveCount(0)
    await context.clock.setFixedTime(now + 86400000)
    await page.reload()
    await listenForMP3(page, button(page, '听录音'))
    const input = page.getByLabel('交接簿填空')
    await expect(input).toBeEnabled({ timeout: 30000 })
    await input.fill('くろ')
    await page.reload()
    await expect(input).toHaveValue('くろ')
    await tap(page, '假名键盘')
    await page.locator('.pad-keys').getByRole('button', { name: 'い', exact: true }).tap()
    await expect(input).toHaveValue('くろい')
    await tap(page, '写进交接簿')
    await tap(page, '收下回信')
    await expect(page.locator('.duty-receipt')).toContainText(q.end)
    await page.reload()
    await expect(page.locator('.duty-receipt')).toContainText(q.end)
    await expect.poll(async () => (await read(page, q))?.cards.map(credit)).toEqual([false, false, true])
    await tap(page, '值班簿')
    await expect(page.locator('.duty-tally dd')).toHaveText(['0/1', '0/1', '1/1'])
    await expect(page.locator('.duty-row:enabled')).toHaveCount(1)
    await check(page)
  } finally {
    await context.setOffline(false)
  }
})
test('东京值班 · 看稿、长信交叉取证与回到手帐，首次选择跨刷新保留', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const q = load('tokyo')
  await start(page, q)
  await page.locator('.duty-intro .post-primary').tap()
  await tap(page, '看原文')
  await expect(page.locator('.duty-transcript p')).toHaveText(q.call.script)
  await option(page, q.call.options[(q.call.correct + 1) % 4]).tap()
  await tap(page, '照这个办')
  await page.reload()
  await expect(page.locator('.duty-reply')).toContainText('看过原文，首答有误')
  await tap(page, '重新选择')
  await option(page, q.call.options[q.call.correct]).tap()
  await tap(page, '照这个办')
  await tap(page, '拆开来信')
  await expect(page.locator('.duty-passage')).toHaveCount(q.desk.lines.length)
  await clip(page, q.desk.proof[1])
  await tap(page, '回到手帐')
  await page.locator('.leaf-more').tap()
  await expect(page.locator('.journal-intro .duty-invite')).toContainText(q.title)
  await page.locator('.journal-intro .duty-invite').tap()
  await clip(page, q.desk.proof[0])
  await tap(page, '写便签')
  await option(page, q.desk.options[q.desk.correct]).tap()
  await tap(page, '交给下一班')
  await expect(page.locator('.duty-reply')).toContainText(q.desk.why)
  await tap(page, '合上交接簿')
  await expect(page.locator('.duty-wait')).toBeVisible()
  await expect(page.locator('.duty-fill')).toHaveCount(0)
  await check(page)
  await page.reload()
  await expect(page.locator('.duty-wait')).toBeVisible()
  await expect.poll(async () => (await read(page, q))?.cards.map(credit)).toEqual([false, true, false])
})
