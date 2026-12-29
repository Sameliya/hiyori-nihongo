import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../observe'
import { chapterFor, chapters } from '../../src/story/chapters'

const choice = (page: Page, name: string) =>
  page.locator('.reply-choices').getByRole('button', { name, exact: true })
const slots = (page: Page) => page.locator('.reply-slot')
const submit = (page: Page) => page.getByRole('button', { name: '寄出回信', exact: true })

async function ready(page: Page, day: number) {
  const { kind, choices } = chapterFor(day).task
  const board = page.locator('.reply-' + kind)
  await expect(board).toBeVisible()
  await expect(board.locator('.reply-choices [data-grip] img')).toHaveCount(choices.length)
  await board.evaluate(async (el) => {
    await document.fonts.ready
    await Promise.all(Array.from(el.querySelectorAll('img'), (img) => img.decode()))
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

async function center(target: Locator) {
  return target.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const x = Math.round(r.x + r.width / 2),
      y = Math.round(r.y + r.height / 2)
    if (!el.contains(document.elementFromPoint(x, y)))
      throw Error('道具或投放目标被遮挡 ' + el.outerHTML.slice(0, 120))
    return { x, y }
  })
}

// A real touch stream exercises pointer capture, browser scrolling, cancellation
// and the compatibility click. A mouse drag cannot detect a double toggle here.
async function drag(page: Page, source: Locator, target: Locator, drop: 'place' | 'outside' | 'cancel') {
  const grip = source.locator('[data-grip]')
  const start = await center(grip)
  const end = await center(target)
  const client = await page.context().newCDPSession(page)
  const hold = page.locator('.reply-hold')
  const ghost = page.locator('.floating-piece')
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    for (let step = 1; step <= 6; step++) {
      const x = start.x + ((end.x - start.x) * step) / 6
      const y = start.y + ((end.y - start.y) * step) / 6
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
    }
    await expect(ghost).toBeVisible()
    await expect(hold).toHaveClass(/\bdragging\b/)
    if (drop === 'outside') await expect(hold).not.toHaveClass(/\bover\b/)
    else {
      await expect(hold).toHaveClass(/\bover\b/)
      if ((await target.getAttribute('data-slip-slot')) !== null)
        await expect(target).toHaveClass(/\blit\b/)
    }
    await client.send('Input.dispatchTouchEvent', {
      type: drop === 'cancel' ? 'touchCancel' : 'touchEnd',
      touchPoints: [],
    })
    await expect(ghost).toHaveCount(0)
    await expect(hold).not.toHaveClass(/\b(dragging|over)\b/)
  } finally {
    await client.detach()
  }
}

async function selected(page: Page, names: string[]) {
  const upper = page.locator('.reply-slot button')
  await expect(upper).toHaveCount(names.length)
  await expect(page.locator('.reply-choices [aria-pressed=true]')).toHaveCount(names.length)
  for (const [i, name] of names.entries()) {
    await expect(upper.nth(i)).toHaveAccessibleName('取回 ' + name)
    await expect(choice(page, name)).toHaveAttribute('aria-pressed', 'true')
  }
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
]) {
  test.describe('回信道具 · ' + viewport.width + 'px', () => {
    test.use({ viewport, isMobile: true, hasTouch: true })

    test('17 章道具均可放入再取回，打乱按钮后文字和插图仍对应', async ({ page, browserName }) => {
      test.setTimeout(75000)
      expect(chapters).toHaveLength(17)
      for (const ch of chapters) {
        await test.step(ch.place, async () => {
          await page.goto('/#letters/' + ch.end)
          if (ch.end === 100) {
            await page.getByRole('button', { name: 'ゆっくりでいいですよ。' }).tap()
            await page.getByRole('button', { name: '回去前，陪他找能给母亲打电话的地方' }).tap()
          }
          await expect(page.locator('main h1')).toHaveText(ch.title)
          await ready(page, ch.end)
          const { choices, answer, kind } = ch.task
          const sprites = await page.locator('.reply-choices button').evaluateAll((buttons) =>
            buttons.map((b) => {
              const img = b.querySelector('img')!
              return [b.querySelector('.piece-copy')!.textContent, img.style.left, img.style.top]
            }),
          )
          expect(sprites).toHaveLength(choices.length)
          for (const [i, label] of choices.entries())
            expect(sprites).toContainEqual([label, -100 * (i % 3) + '%', -100 * Math.floor(i / 3) + '%'])
          const label = choices[answer[0]]
          const item = choice(page, label)
          await item.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
          if (browserName === 'chromium') {
            const target = kind === 'pack' ? page.locator('.reply-track') : slots(page).first()
            await drag(page, item, target, 'place')
          } else await item.tap()
          await selected(page, [label])
          await slots(page).first().getByRole('button').tap()
          await selected(page, [])
          await expect(submit(page)).toBeDisabled()
        })
      }
    })

    test('云仙 · 装袋、误投、取消、取回和点选，刷新后仍能一次寄出', async ({ page, browserName }) => {
      await page.goto('/#letters/8')
      await ready(page, 8)
      const bag = page.locator('.reply-track')
      const key = choice(page, '房间钥匙')
      const towel = choice(page, '毛巾')
      await expect(submit(page)).toBeDisabled()
      if (browserName === 'chromium') await drag(page, key, bag, 'place')
      else await key.tap()
      await selected(page, ['房间钥匙'])
      if (browserName === 'chromium') {
        await drag(page, choice(page, '篮子'), choice(page, '明信片'), 'outside')
        await selected(page, ['房间钥匙'])
        await drag(page, towel, bag, 'cancel')
        await selected(page, ['房间钥匙'])
      }
      await page.reload()
      await ready(page, 8)
      await selected(page, ['房间钥匙'])
      await towel.tap()
      await selected(page, ['房间钥匙', '毛巾'])
      await slots(page).first().getByRole('button').tap()
      await selected(page, ['毛巾'])
      await key.tap()
      await selected(page, ['毛巾', '房间钥匙'])
      await submit(page).tap()
      await expect(page.locator('.post-receipt')).toContainText('首次答对')
      await expect(page.locator('.post-receipt')).toContainText('晒干的明信片')
      await expect(key).toBeDisabled()
      await expect(towel).toBeDisabled()
    })

    test('那霸 · 部分和满槽都能改序，误拖不抹掉退回提示，刷新后接着寄出', async ({
      page,
      browserName,
    }) => {
      const entry = '把行李放在玄关',
        photo = '在庭院拍照',
        tea = '进店喝茶'
      const top = slots(page)
      const warn = page.locator('.post-warn')
      await page.goto('/#letters/12')
      await ready(page, 12)
      await choice(page, tea).tap()
      await choice(page, photo).tap()
      await selected(page, [tea, photo])
      await expect(submit(page)).toBeDisabled()
      if (browserName === 'chromium') await drag(page, top.nth(1), top.first(), 'place')
      else {
        await top.first().getByRole('button').tap()
        await selected(page, [photo])
        await choice(page, tea).tap()
      }
      await selected(page, [photo, tea])
      await choice(page, entry).tap()
      await selected(page, [photo, tea, entry])
      await submit(page).tap()
      await expect(warn).toContainText('まず')
      await expect(submit(page)).toBeDisabled()
      await ready(page, 12)
      if (browserName === 'chromium') {
        await drag(page, top.last(), choice(page, photo), 'outside')
        await selected(page, [photo, tea, entry])
        await expect(warn).toBeVisible()
        await drag(page, top.last(), top.first(), 'cancel')
        await selected(page, [photo, tea, entry])
        await expect(warn).toBeVisible()
      }
      await page.reload()
      await ready(page, 12)
      await selected(page, [photo, tea, entry])
      await expect(warn).toBeVisible()
      if (browserName === 'chromium') await drag(page, top.last(), top.first(), 'place')
      else {
        await top.first().getByRole('button').tap()
        await selected(page, [tea, entry])
        await top.first().getByRole('button').tap()
        await selected(page, [entry])
        await choice(page, photo).tap()
        await choice(page, tea).tap()
      }
      await selected(page, [entry, photo, tea])
      await expect(warn).toHaveCount(0)
      await page.reload()
      await ready(page, 12)
      await selected(page, [entry, photo, tea])
      for (const [i, name] of [entry, photo, tea].entries())
        await expect(choice(page, name).locator('.picked-mark')).toHaveText(String(i + 1))
      await submit(page).tap()
      await expect(page.locator('.post-receipt')).toContainText('修改 1 次')
      await expect(page.locator('.post-receipt')).toContainText('蓝鱼碗的拓样')
      await expect(page.locator('.reply-slot button:disabled')).toHaveCount(3)
    })
  })
}

test.describe('长选项的回信', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 } })
  test('群马 · 最底一件道具和投放区要能同时触达', async ({ page }) => {
    await page.goto('/#letters/85')
    await ready(page, 85)
    const last = page.locator('.reply-choices button').last()
    await last.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const target = await center(slots(page).first())
    const grip = await center(last.locator('[data-grip]'))
    expect(target.y).toBeGreaterThan(50)
    expect(target.y).toBeLessThan(grip.y)
    expect(grip.y).toBeLessThan(500)
  })
})
