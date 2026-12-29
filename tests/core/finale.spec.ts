import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../observe'
import type { Profile } from '../../src/lib/profile'
import type { End } from '../../src/finale/rules'
import { quiet } from '../../scripts/quiet-media.mjs'

test.use({
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
  screenshot: 'off',
  viewport: { width: 320, height: 568 },
})
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
const profile = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const position = (page: Page, name: string) =>
  page.locator('.final-target').filter({ hasText: name }).tap()
const piece = (page: Page, name: string) =>
  page.locator('.final-stock').getByRole('button', { name: new RegExp('^' + name + '，') })
const serve = (page: Page) => page.locator('.final-submit').tap()
const lengthCheck = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
async function readOrder(page: Page, day: End) {
  await tap(page, '看日文')
  await expect(page.locator('.final-script')).toBeVisible()
  await tap(page, day === 7 ? '回到摊前' : '回到柜台')
  await expect(page.locator('.final-desk')).toBeVisible()
  await lengthCheck(page)
}
async function center(input: Locator) {
  return input.evaluate((el) => {
    const b = el.getBoundingClientRect()
    const x = Math.round(b.x + b.width / 2),
      y = Math.round(b.y + b.height / 2)
    if (!el.contains(document.elementFromPoint(x, y))) throw Error('物件或托盘被遮挡')
    return { x, y }
  })
}
async function drag(page: Page, item: Locator, cancel: boolean) {
  await page
    .locator('.final-desk')
    .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const a = await center(item.locator('[data-final-grip]'))
  const b = await center(page.locator('.final-place'))
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] })
    for (let i = 1; i <= 6; i++)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6 }],
      })
    await expect(page.locator('.final-place.lit')).toBeVisible()
    await cdp.send('Input.dispatchTouchEvent', {
      type: cancel ? 'touchCancel' : 'touchEnd',
      touchPoints: [],
    })
    await expect(page.locator('.final-float')).toHaveCount(0)
  } finally {
    await cdp.detach()
  }
}
async function hakata(page: Page, listen: boolean, dragging = false) {
  const hearOrRead = async () => {
    if (!listen) return readOrder(page, 7)
    // Only the simulated mobile harness is allowed to exercise playback here.
    expect(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia'))).toBe('simulated')
    await page.locator('.final-play').tap()
    await expect(page.locator('.final-desk')).toBeVisible({ timeout: 22000 })
  }
  await hearOrRead()
  const sent = await page.locator('.final-already b').innerText()
  if (!listen) {
    await piece(page, '饭团两只').tap()
    await serve(page)
    const quotes = page.locator('.final-lines button')
    await quotes.nth(0).tap()
    await expect(quotes.nth(0)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.final-submit')).toHaveCount(0)
    await page.reload()
    await expect(quotes.nth(0)).toHaveAttribute('aria-pressed', 'true')
    await quotes.nth(2).tap()
    await expect(page.locator('.final-fact')).toContainText('一盘饺子')
    await expect(page.locator('.final-submit')).toBeDisabled()
    await page.locator('.final-take').tap()
    await expect(page.locator('.final-take')).toHaveCount(0)
  }
  const missing = piece(page, sent === '一碗拉面' ? '饺子' : '拉面')
  if (dragging) {
    await drag(page, missing, true)
    await expect(page.locator('.final-take')).toHaveCount(0)
    await drag(page, missing, false)
  } else await missing.tap()
  await expect(page.locator('.final-take')).toHaveCount(1)
  await serve(page)
  await tap(page, '接下一桌')
  await hearOrRead()
  const high = (await page.locator('.final-prices b').innerText()).includes('2,000')
  if (high) await piece(page, '500 円').tap()
  for (let i = 0; i < 2; i++) await piece(page, '100 円').tap()
  await expect(page.locator('.final-label strong')).toContainText(high ? '700 円' : '200 円')
  await serve(page)
  await tap(page, '接下一桌')
  await hearOrRead()
  for (const [name, menu] of [
    ['妈妈', ['拉面', '热茶']],
    ['一起吃', ['饺子']],
    ['说话人', ['饭团两只', '热茶']],
  ] as const) {
    await position(page, name)
    for (const food of menu) await piece(page, food).tap()
  }
  await lengthCheck(page)
  await serve(page)
  await expect(page.locator('.final-count')).toContainText(listen ? '首听答对 3 / 3' : '首听答对 0 / 3')
  await expect(page.locator('.final-tickets article')).toHaveCount(3)
}

test('屋台补菜、收银和分餐，查错后要改原单，取消拖动与刷新均不重复落盘', async ({
  page,
  browserName,
}) => {
  await page.goto('/#finale/7')
  await hakata(page, false, browserName === 'chromium')
  const ledger = (await profile(page)).finale?.['7']
  expect(ledger?.receipts[0].misses).toBe(1)
  expect(ledger?.receipts[0].first).toEqual([[2]])
  const original = page.locator('.final-retrace')
  await original.locator('summary').tap()
  await expect(original).toContainText('饭团两只')
  await expect(original.locator('[lang=ja]')).toContainText('いいえ、一つです')
  await expect(original).toContainText('改好后')
  await page.reload()
  await expect(page.locator('.final-count')).toContainText('首听答对 0 / 3')
  expect((await profile(page)).finale?.['7']).toEqual(ledger)
  await tap(page, '翻开本章来信')
  await expect(page).toHaveURL(/#letters\/7$/)
  await page.goto('/#finale/11')
  await expect(page.locator('.final-memory')).toContainText(ledger?.seed ? '一碗面' : '一盘饺子')
})

test('云仙给纸品标地点、盖章、拨两面钟，断网重开保留刚拨好的时间', async ({ page, context }) => {
  test.setTimeout(60000)
  await page.goto('/#finale/11')
  await expect(page.locator('.status-dot.ready')).toBeAttached()
  await readOrder(page, 11)
  for (const item of ['信', '明信片', '邮票']) await piece(page, item).tap()
  await serve(page)
  await tap(page, '办下一件')
  await readOrder(page, 11)
  for (const item of ['放晴', '画框里', '山里']) await piece(page, item).tap()
  await serve(page)
  await page.locator('.final-lines button').filter({ hasText: '朝から雨でした。' }).tap()
  await position(page, '早晨的天气')
  await piece(page, '下雨').tap()
  await serve(page)
  await tap(page, '办下一件')
  await readOrder(page, 11)
  const advance = (await page.locator('.final-lead b').innerText()).includes('60') ? 2 : 1
  const clocks = page.locator('.final-clock')
  for (let i = 0; i < 6 - advance; i++) await tap(page, '明天 · 喝茶推迟半小时')
  const first = advance === 2 ? '14:00' : '14:30'
  await expect(clocks.nth(0).locator('strong')).toHaveText(first)
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(clocks.nth(0).locator('strong')).toHaveText(first)
    await expect(page.locator('.final-submit')).toBeDisabled()
    const face = clocks.nth(1).getByRole('slider')
    await face.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const box = (await face.boundingBox())!
    const theta = ((12 - advance) * Math.PI) / 12
    await page.touchscreen.tap(
      box.x + box.width * (0.5 + 0.36 * Math.sin(theta)),
      box.y + box.height * (0.5 - 0.36 * Math.cos(theta)),
    )
    await expect(clocks.nth(1).locator('strong')).toHaveText(advance === 2 ? '17:00' : '17:30')
    await serve(page)
    await expect(page.locator('.final-tickets article')).toHaveCount(3)
    const saved = await profile(page)
    expect(saved.finale?.['11']?.receipts[1].misses).toBe(1)
    expect(saved.steps).toEqual({})
    expect(saved.scores).toEqual([])
    await page.reload()
    await expect(page.locator('.final-count')).toContainText('0 / 3')
    await lengthCheck(page)
  } finally {
    await context.setOffline(false)
  }
  await tap(page, '翻开本章来信')
  await expect(page).toHaveURL(/#letters\/11$/)
})

test('首遍独立三枚印在重做时保留，交卷和课程进度保持为空', async ({ page }) => {
  test.skip(!quiet, '这组用例仅在无声模拟下检查触屏逻辑')
  test.setTimeout(65000)
  await page.goto('/#finale/7')
  await hakata(page, true)
  const first = (await profile(page)).finale?.['7']?.receipts
  await tap(page, '再来一趟')
  await readOrder(page, 7)
  await page.reload()
  await expect(page.locator('.final-already')).toBeVisible()
  const after = await profile(page)
  expect(after.finale?.['7']?.original?.receipts).toEqual(first)
  expect(after.scores).toEqual([])
  expect(after.steps).toEqual({})
})
