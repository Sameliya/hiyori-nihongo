import type { Page, Locator } from '@playwright/test'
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
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const source = (page: Page, id: string) => page.locator('[data-hand-source="' + id + '"]')
const zone = (page: Page, id: string) => page.locator('[data-hand-zone="' + id + '"]')
const draft = (page: Page) =>
  page.evaluate(() => {
    const day = location.hash.split('/').pop()!
    const d = JSON.parse(localStorage.getItem('hiyori.v1')!).domains.adventure[day]
    return (d as Session).current
  })
async function start(page: Page, day: number) {
  await page.goto('/#adventure/' + day)
  await expect(page.locator('.handoff-board')).toBeVisible()
  await expect(page.locator('[data-hand-ready], .handoff-board button:enabled')).toHaveCount(0)
  await button(page, '看日文').tap()
  await expect(page.locator('[data-hand-ready]').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
async function centre(input: Locator) {
  return input.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const x = Math.round(box.left + box.width / 2),
      y = Math.round(box.top + box.height / 2)
    if (!el.contains(document.elementFromPoint(x, y))) throw Error('物件或落点被遮挡')
    return { x, y }
  })
}
async function drag(
  page: Page,
  item: Locator,
  target: Locator,
  mode: 'release' | 'cancel' | 'miss' = 'release',
) {
  await expect(item).toHaveAttribute('data-hand-ready', 'true')
  await page
    .locator('.handoff-board')
    .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const a = await centre(item),
    b = await centre(target)
  const before = await draft(page)
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] })
    for (let i = 1; i <= 6; i++)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6 }],
      })
    await expect(page.locator('.handoff-float')).toBeVisible()
    if (mode === 'miss') await expect(page.locator('[data-hand-lit]')).toHaveCount(0)
    else await expect(target).toHaveAttribute('data-hand-lit', 'true')
    expect(await draft(page)).toEqual(before)
    await cdp.send('Input.dispatchTouchEvent', {
      type: mode === 'cancel' ? 'touchCancel' : 'touchEnd',
      touchPoints: [],
    })
    await expect(page.locator('.handoff-float,[data-hand-lit]')).toHaveCount(0)
    if (mode !== 'release') {
      await expect(page.locator('.handoff-status[data-returned]')).toBeVisible()
      expect(await draft(page)).toEqual(before)
    }
  } finally {
    await cdp.detach()
  }
}
test('首站只显示车票名字，经过空座不提交，松手才交票', async ({ page, browserName }) => {
  await start(page, 1)
  const photo = page.locator('.platform-card[src]')
  await expect(photo).toBeVisible()
  const ratio = await photo.evaluate((el) => el.clientWidth / el.clientHeight)
  expect(ratio).toBeCloseTo(3, 1)
  const prompt = await page.locator('.scene-step h2').innerText()
  const owner = prompt.includes('田中') ? '田中' : 'リン'
  await expect(page.locator('.rail-ticket strong')).toHaveText(owner)
  await expect(page.locator('.seat-options')).not.toContainText(/田中|リン/)
  await expect(page.locator('.seat-options button')).toHaveCount(2)
  const tanaka = (await page.locator('.scene-script p').first().innerText()).includes('リンさん')
  const window = button(page, '交给靠窗的旅客'),
    aisle = button(page, '交给靠走道的旅客')
  await expect(window).toBeEnabled()
  await expect(aisle).toBeEnabled()
  const correct = tanaka === (owner === '田中') ? window : aisle
  if (browserName === 'chromium') {
    await drag(page, source(page, 'ticket'), window, 'cancel')
    await expect(page.locator('.handoff-status')).toContainText('车票已收回')
    await drag(page, source(page, 'ticket'), page.locator('.handoff-status'), 'miss')
    await drag(page, source(page, 'ticket'), correct)
  } else await correct.press('Enter')
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
  expect(await draft(page)).toMatchObject({ solved: true, misses: 0 })
})

test('首站先提醒，快速连点不算两次，取消重交后可重选，确认原样重交才找原句', async ({
  page,
  browserName,
}) => {
  await start(page, 1)
  const tanaka = (await page.locator('.scene-script p').first().innerText()).includes('リンさん')
  const teacher = (await page.locator('.scene-step h2').innerText()).includes('田中')
  const good = tanaka === teacher ? '靠窗' : '靠走道'
  const bad = tanaka === teacher ? '靠走道' : '靠窗'
  const right = button(page, '交给' + good + '的旅客')
  const wrong = button(page, '交给' + bad + '的旅客')
  const desk = page.locator('.encounter-proof')
  const confirm = page.getByRole('dialog', { name: '还按刚才那样交吗？' })
  await wrong.click({ clickCount: 2, delay: 8 })
  await expect.poll(async () => (await draft(page)).misses).toBe(1)
  await expect(desk).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.scene-outcome .warn')).toContainText('小晴')
  await expect(page.locator('.scene-outcome .warn')).not.toContainText(/靠窗|靠走道|です|さん/)
  await expect(right).toBeEnabled()
  await expect(wrong).toBeEnabled()
  await wrong.tap()
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: '我再改改' }).tap()
  await expect(confirm).toHaveCount(0)
  await expect(desk).toHaveCount(0)
  expect(await draft(page)).toMatchObject({ first: bad, last: bad, misses: 1 })
  if (browserName === 'chromium') await drag(page, source(page, 'ticket'), wrong)
  else await wrong.press('Enter')
  await confirm.getByRole('button', { name: '按原样再交' }).tap()
  await expect(desk).toBeVisible()
  await expect(right).toBeDisabled()
  await page.reload()
  await expect(desk).toBeVisible()
  await fileSlip(page, teacher ? '田中です。' : '私はリンです。')
  await expect(wrong).toBeDisabled()
  await expect(right).toBeEnabled()
  await right.tap()
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
  expect(await draft(page)).toMatchObject({ solved: true, misses: 2, first: bad, last: good })
})

test('直接从伞架交伞，手势取消和滑过另一把伞都不交付', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page, 2)
  const text = await page.locator('.scene-script').innerText()
  const wanted = text.includes('白') ? '白伞' : '黑伞'
  const right = button(page, wanted)
  const rack = page.locator('.umbrella-rack')
  await expect(rack.locator('button')).toHaveText(['红伞', '黑伞', '白伞'])
  if (browserName === 'chromium') {
    await drag(page, button(page, '红伞'), zone(page, 'lin'), 'cancel')
    await expect(page.locator('.handoff-status')).toContainText('放回架上')
    await drag(page, right, button(page, '红伞'), 'miss')
    await drag(page, right, zone(page, 'lin'))
  } else await right.press('Space')
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
  expect(await draft(page)).toMatchObject({ solved: true, misses: 0, last: wanted })
})

test('拉面和饺子六种托盘画面同步，可增减、拖回和重开，端上桌才判分', async ({ page, browserName }) => {
  await start(page, 7)
  const tray = zone(page, 'tray')
  const serve = button(page, '端上桌')
  const frame = async (index: number) => {
    await expect(tray).toHaveAttribute('data-tray-frame', String(index))
    await expect(tray.locator(':scope > img[src]')).toBeVisible()
    expect(
      await tray.evaluate((el) => {
        const b = el.getBoundingClientRect(),
          img = el.querySelector('img')!.getBoundingClientRect()
        return Math.round((b.x - img.x) / b.width) + 3 * Math.round((b.y - img.y) / b.height)
      }),
    ).toBe(index)
    expect(await draft(page)).toMatchObject({ solved: false, misses: 0 })
  }
  await frame(0)
  const useDrag = browserName === 'chromium'
  const add = async (kind: string) =>
    useDrag ? drag(page, source(page, kind), tray) : source(page, kind).tap()
  if (useDrag) await drag(page, source(page, 'noodles'), tray, 'cancel')
  await add('dumplings')
  await frame(3)
  await expect(serve).toBeDisabled()
  await add('noodles')
  await frame(4)
  if (useDrag) await drag(page, source(page, 'return-0'), zone(page, 'dumplings'), 'miss')
  await button(page, '加一碗面').tap()
  await frame(5)
  await expect(button(page, '加一碗面')).toBeDisabled()
  if (useDrag) await drag(page, source(page, 'return-2'), zone(page, 'dumplings'))
  else await button(page, '已加一盘').tap()
  await frame(2)
  await button(page, '少一碗面').tap()
  await frame(1)
  if (useDrag) await drag(page, source(page, 'return-0'), zone(page, 'noodles'))
  else await button(page, '取下第1碗面').tap()
  await frame(0)
  await button(page, '加一碗面').tap()
  await button(page, '加一盘').tap()
  await frame(4)
  await page.reload()
  await frame(4)
  await serve.tap()
  await expect(page.locator('.scene-outcome .feedback.good')).toBeVisible()
  expect(await draft(page)).toMatchObject({ last: '一碗面和一盘饺子', solved: true, misses: 0 })
})
