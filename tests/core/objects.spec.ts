import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../observe'
import { fileSlip } from '../encounter-helper'
import type { Session } from '../../src/adventure/session'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})

const named = (root: Locator, name: string) => root.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => named(page.locator('.scene-step'), name).tap()
const card = (page: Page, name: string) => named(page.locator('.piece-bank'), name)
const decisions = (page: Page, name: string) => named(page.locator('.decisions'), name)
const target = (page: Page, key: string) => page.locator('[data-object-target="' + key + '"]')
const current = (page: Page, day: number) =>
  page.evaluate((n) => {
    const profile = JSON.parse(localStorage.getItem('hiyori.v1')!)
    return (profile.domains!.adventure![n] as Session).current
  }, day)
async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
async function begin(page: Page, day: number) {
  await page.goto('/#adventure/' + day)
  const first = page.locator('.object-board button').first()
  await expect(first).toBeDisabled()
  await expect(page.locator('[data-object-grip]')).toHaveCount(0)
  await tap(page, '看日文')
  await expect(first).toBeEnabled()
  await checkWidth(page)
}
async function next(page: Page) {
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
  await tap(page, '继续')
}
async function arrange(page: Page, ...labels: string[]) {
  for (const label of labels) await card(page, label).tap()
  await page.locator('.board-submit').tap()
  await next(page)
}
async function center(el: Locator) {
  return el.evaluate((node) => {
    const rect = node.getBoundingClientRect()
    const x = Math.round(rect.x + rect.width / 2),
      y = Math.round(rect.y + rect.height / 2)
    if (!node.contains(document.elementFromPoint(x, y))) throw Error('物件或目标被遮住')
    return { x, y }
  })
}

// Use real touch events so scroll takeover, capture loss and click synthesis are
// tested as they are on a small phone. Read the draft before lifting the finger.
async function move(
  page: Page,
  day: number,
  source: Locator,
  to: Locator,
  end: 'cancel' | 'release' | 'miss' = 'release',
) {
  const handle = source.locator('[data-object-grip]')
  await expect(handle).toBeVisible()
  await page
    .locator('.object-board')
    .evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const start = await center(handle),
    finish = await center(to)
  const original = await current(page, day)
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    for (let i = 1; i <= 7; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          {
            x: start.x + ((finish.x - start.x) * i) / 7,
            y: start.y + ((finish.y - start.y) * i) / 7,
          },
        ],
      })
    }
    if (end === 'miss') {
      await expect(page.locator('.object-float, .object-torch.aiming')).toBeVisible()
      await expect(page.locator('[data-object-over]')).toHaveCount(0)
    } else await expect(to).toHaveAttribute('data-object-over', 'true')
    expect(await current(page, day)).toEqual(original)
    await cdp.send('Input.dispatchTouchEvent', {
      type: end === 'cancel' ? 'touchCancel' : 'touchEnd',
      touchPoints: [],
    })
    await expect(page.locator('.object-float,.object-torch.aiming,[data-object-over]')).toHaveCount(0)
    if (end !== 'release') expect(await current(page, day)).toEqual(original)
  } finally {
    await cdp.detach()
  }
}

test('船票和地图可以递给失主，重新打开仍能取回再放进包', async ({ page, browserName }) => {
  await begin(page, 3)
  const ticket = page.locator('.slot-next')
  if (browserName === 'chromium') await move(page, 3, ticket, card(page, '林的哥哥'))
  else await card(page, '林的哥哥').tap()
  await expect(card(page, '林的哥哥')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await tap(page, '取回林的哥哥')
  await expect(card(page, '林的哥哥')).toHaveAttribute('aria-pressed', 'false')
  await arrange(page, '林的哥哥', '林')
  await decisions(page, '整理哥哥的包').tap()
  await next(page)
  const umbrella = card(page, '红伞')
  if (browserName === 'chromium') {
    await move(page, 3, umbrella, target(page, 'in'))
    await move(page, 3, named(page.locator('.object-pockets'), '取回红伞'), target(page, 'back'))
  } else {
    await umbrella.tap()
    await tap(page, '取回红伞')
  }
  await expect(umbrella).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.board-submit')).toBeDisabled()
  await checkWidth(page)
})

test('贴猫和照片后，光圈经过椅旁或离开庭院不会作答，松手才照亮', async ({ page, browserName }) => {
  await begin(page, 4)
  const photo = card(page, '黑猫的照片')
  if (browserName === 'chromium') {
    await move(page, 4, photo, target(page, 'in'), 'cancel')
    await expect(photo).toHaveAttribute('aria-pressed', 'false')
    await move(page, 4, photo, target(page, 'in'))
  } else await photo.tap()
  await expect(page.locator('.slot-tray')).toContainText('黑猫的照片')
  await arrange(page, '白猫', '黑猫')
  await decisions(page, '去院子打灯').tap()
  await next(page)
  const torch = page.locator('.object-torch'),
    spot = decisions(page, '椅子旁边')
  await expect(page.locator('.object-yard .decision')).toHaveCount(4)
  await checkWidth(page)
  if (browserName === 'chromium') {
    await move(page, 4, torch, decisions(page, '椅子上面'), 'cancel')
    await move(page, 4, torch, page.locator('.object-light-guide'), 'miss')
    await move(page, 4, torch, spot)
  } else await spot.tap()
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
  expect(await current(page, 4)).toMatchObject({ last: '椅子旁边', misses: 0, solved: true })
})

test('两条换乘线不会串行，选车可以从车站拖出或从车票拖回', async ({ page, browserName }) => {
  await begin(page, 5)
  const bus = named(page.locator('.dial-row').first(), '公交车')
  const train = named(page.locator('.dial-row').nth(1), '电车')
  if (browserName === 'chromium') {
    await move(page, 5, bus, target(page, 'row-1'), 'miss')
    await move(page, 5, bus, target(page, 'row-0'))
    await move(page, 5, target(page, 'row-1'), train)
  } else {
    await bus.tap()
    await train.tap()
  }
  await expect(train).toHaveAttribute('aria-pressed', 'true')
  await tap(page, '博多站')
  await page.locator('.board-submit').tap()
  await next(page)
  await decisions(page, '替旅客画换乘线').tap()
  await next(page)
  await expect(page.locator('.counter-order')).toBeVisible()
  await arrange(page, '坐眼前这趟电车', '到下一站下车', '换乘开往机场的车')
})

test('左右邮筒可来回分信，刷新后投递草稿仍能继续', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await begin(page, 8)
  await arrange(page, '明信片', '邮票')
  await arrange(page, '郵便局', 'で', '切手を', '買います。')
  await decisions(page, '替大家投信').tap()
  await next(page)
  const letter = card(page, '一封急件')
  if (browserName === 'chromium') {
    await move(page, 8, letter, target(page, 'in'))
    await move(page, 8, letter, target(page, 'back'))
  } else {
    await letter.tap()
    await letter.tap()
  }
  await expect(letter).toHaveAttribute('aria-pressed', 'false')
  await card(page, '一封普通信').tap()
  await expect(target(page, 'in')).toContainText('左边 · 1')
  await page.reload()
  await expect(target(page, 'back')).toContainText('右边 · 4')
  await checkWidth(page)
  await card(page, '林给妈妈的明信片').tap()
  await card(page, '你给千代的明信片').tap()
  await page.locator('.board-submit').tap()
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
})

test('客房钥匙可以递到柜台，第二位客人不覆盖第一张预订', async ({ page, browserName }) => {
  await begin(page, 9)
  const key = decisions(page, '庭院旁的小房间')
  const wrong = decisions(page, '马路旁的大房间')
  await wrong.tap()
  await expect(page.locator('.scene-outcome .warn')).toContainText('千代')
  await expect(page.locator('.encounter-proof')).toHaveCount(0)
  await expect(key).toBeEnabled()
  if (browserName === 'chromium') await move(page, 9, wrong, target(page, 'give'))
  else await wrong.tap()
  const again = page.getByRole('dialog', { name: '还按刚才那样交吗？' })
  await expect(again).toBeVisible()
  expect((await current(page, 9)).misses).toBe(1)
  await again.getByRole('button', { name: '按原样再交', exact: true }).tap()
  await expect(page.locator('.encounter-proof')).toBeVisible()
  await expect(key).toBeDisabled()
  expect((await current(page, 9)).misses).toBe(2)
  await fileSlip(page, 9)
  if (browserName === 'chromium') await move(page, 9, key, target(page, 'give'))
  else await key.tap()
  await next(page)
  await arrange(page, '宽敞，夜里热闹', '小而安静')
})

test('票根贴进手帐后，上午和下午的天气有独立窗格', async ({ page, browserName }) => {
  await begin(page, 10)
  await arrange(page, '美术馆票根', '旅舍老电影票根', '海边的脚印')
  await decisions(page, '外には出ませんでした。').tap()
  await next(page)
  await decisions(page, '剪两片窗景').tap()
  await next(page)
  const rain = card(page, '上午的雨点')
  if (browserName === 'chromium') {
    await move(page, 10, rain, target(page, '下午'), 'miss')
    await move(page, 10, rain, target(page, '上午'))
  } else await rain.tap()
  await expect(target(page, '上午').getByRole('button')).toHaveCount(1)
  await expect(target(page, '下午').getByRole('button')).toHaveCount(0)
  await card(page, '下午的太阳').tap()
  await page.locator('.board-submit').tap()
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
})
test('茶会与夜景分开安排，重置行程不影响茶会记录', async ({ page, browserName }) => {
  await begin(page, 11)
  await tap(page, '明天')
  await tap(page, '下午三点')
  await tap(page, '车站前')
  await page.locator('.board-submit').tap()
  await next(page)
  const station = card(page, '六点在车站前碰头')
  if (browserName === 'chromium') await move(page, 11, station, target(page, 'in'))
  else await station.tap()
  await tap(page, '重置')
  await expect(station).toHaveAttribute('aria-pressed', 'false')
  await arrange(page, '六点在车站前碰头', '桥上看夜景', '一起吃晚饭')
  await expect(decisions(page, '回信给老师')).toBeVisible()
})
