import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { readSources } from '../../scripts/parse'
import { snapshotLine, umbrellaCaption } from '../../src/story/snapshots'
import type { Profile } from '../../src/lib/profile'

test.use({ isMobile: true, hasTouch: true })
const [first, second] = readSources().courses.slice(0, 2).map(snapshotLine)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => button(page, name).tap()
const saved = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
const heard = (page: Page) =>
  page.evaluate(() => (window as unknown as { photoClips: number[] }).photoClips)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play
    const clips: number[] = []
    Object.assign(window, { photoClips: clips })
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 4
      this.addEventListener(
        'playing',
        () => {
          if (!this.currentSrc.startsWith('blob:')) return
          const duration = this.duration
          this.addEventListener('ended', () => clips.push(duration), { once: true })
        },
        { once: true },
      )
      return original.call(this)
    }
  })
})
async function replay(page: Page, label = '再听一句') {
  const start = (await heard(page)).length
  await tap(page, label)
  await expect.poll(async () => (await heard(page)).length).toBe(start + 1)
  const length = (await heard(page))[start]
  expect(length).toBeGreaterThan(0)
  return length
}

async function sendTicket(page: Page, teacher: boolean) {
  if (teacher) {
    await page.locator('.start-known').tap()
    await expect(page).toHaveURL(/#lesson\/1\/0$/)
    await page.locator('.lesson-directions').getByRole('button', { name: /手帐/ }).tap()
    await expect(page.locator('.station-flow')).toHaveAttribute('data-current', 'learn')
    await page.locator('.journal-start').tap()
  } else await page.locator('.photo-blank button').tap()
  await expect(page).toHaveURL(/#adventure\/1$/)
  const voices = page.locator('.platform-calls button')
  for (const i of [0, 1]) {
    await voices.nth(i).tap()
    await expect(page.locator('.platform-calls [data-heard=true]')).toHaveCount(i + 1)
  }
  await tap(page, '看日文')
  const tanakaWindow = (await page.locator('.scene-script p').first().innerText()).includes('リンさん')
  const tanakaTicket = (await page.locator('.scene-step h2').innerText()).includes('田中')
  const seat = tanakaWindow === tanakaTicket ? '靠窗' : '靠走道'
  await tap(page, '交给' + seat + '的旅客')
  await tap(page, '继续')
  await tap(page, teacher ? '听田中的留言' : '听林的留言')
  await tap(page, '继续')
  await tap(page, '看日文')
  await tap(page, teacher ? '日语老师' : '留学生')
  await tap(page, '继续')
  for (const label of ['私は', '留学生', 'です。', '替林报身份', '完成委托']) await tap(page, label)
  await expect(page.locator('.ticket-stub')).toContainText('私は留学生です。')
  const recording = (await heard(page))[tanakaWindow ? 0 : 1]
  await page.locator('.site-header button.brand').tap()
  await expect(page.locator('.journal-lead')).toContainText(seat + '的旅客接过了车票')
  await expect(page.locator('.journal-lead')).toContainText(teacher ? '田中的报名卡' : '林的报名卡')
  await expect(page.locator('.journal-lesson.primary')).toBeInViewport()
  await expect(page.locator('.journal-start')).toHaveText('回看')
  await expect(page.locator('.journal-test')).toBeDisabled()
  await expect(page.locator('.journal-photo .photo-mark')).toHaveText('已收下')
  await tap(page, '已收下，翻看第 01 站的照片')
  return recording
}
async function front(page: Page, day: 1 | 2, count: number) {
  await expect(page).toHaveURL(new RegExp('#photos/' + day + '$'))
  await expect(page.locator('.photo-stats')).toContainText('已收下 ' + count + '/100 张')
  await expect(page.getByLabel('已收下的照片')).toHaveValue(String(day))
  await expect(page.locator('.photo-image span')).toHaveText('0' + day)
  const photo = page.locator('.photo-image img')
  await expect(photo).toHaveAttribute('src', /^blob:/)
  expect(
    await photo.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      return img.naturalWidth
    }),
  ).toBeGreaterThan(0)
  await expect(page.locator('.photo-cue')).toHaveText(day === 1 ? first.cue : second.cue)
  await expect(page.locator('.photo-quote')).toHaveCount(0)
  await expect(button(page, '再听一句')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
async function turnOver(page: Page, line: typeof first) {
  await tap(page, '翻看那句话')
  await expect(page.locator('.photo-quote p')).toHaveText(line.zh)
  const text = await page.locator('.photo-quote .japanese').evaluate((el) => {
    const range = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let text = ''
    while (range.nextNode())
      if (!range.currentNode.parentElement?.closest('rt')) text += range.currentNode.textContent
    return text
  })
  expect(text).toBe(line.jp)
}
// Chromium supports native swipes via CDP. For WebKit use the same touch path
// with Playwright's touch events, after checking the image really receives it.
async function swipe(page: Page, right: boolean) {
  const image = page.locator('.photo-image')
  await image.scrollIntoViewIfNeeded()
  const box = (await image.boundingBox())!
  const points = [0.25, 0.4, 0.6, 0.75].map((fraction) => ({
    x: box.x + box.width * (right ? fraction : 1 - fraction),
    y: box.y + box.height / 2,
  }))
  if (page.context().browser()?.browserType().name() !== 'chromium') {
    await expect(image).toHaveCSS('touch-action', /pan-y/)
    const target = image.locator('img')
    expect(
      await target.evaluate(
        (img, path) => path.every(({ x, y }) => document.elementFromPoint(x, y) === img),
        points,
      ),
    ).toBe(true)
    for (const [i, { x, y }] of points.entries()) {
      const finger = { identifier: 1, clientX: x, clientY: y }
      await target.dispatchEvent(i === 0 ? 'touchstart' : 'touchmove', {
        touches: [finger],
        targetTouches: [finger],
        changedTouches: [finger],
      })
      if (i === points.length - 1)
        await target.dispatchEvent('touchend', {
          touches: [],
          targetTouches: [],
          changedTouches: [finger],
        })
    }
    return
  }
  const session = await page.context().newCDPSession(page)
  try {
    for (const [i, point] of points.entries()) {
      await session.send('Input.dispatchTouchEvent', {
        type: i === 0 ? 'touchStart' : 'touchMove',
        touchPoints: [point],
      })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await session.detach()
  }
}
async function secondStop(page: Page) {
  await tap(page, '回到手帐')
  await tap(page, '下一页')
  await expect(page).toHaveURL(/#journal\/2$/)
  await expect(page.locator('.journal-action')).toContainText('取回雨伞')
  await page.locator('.journal-start').tap()
  await expect(page).toHaveURL(/#adventure\/2$/)
  await tap(page, '看日文')
  const owner = (await page.locator('.scene-script').innerText()).includes('白') ? '白伞' : '黑伞'
  await tap(page, owner)
  await tap(page, '继续')
  await tap(page, '林自己拿')
  await tap(page, '继续')
  const speaks = page.locator('.guest.talking')
  for (const label of ['继续', '完成委托']) {
    await tap(page, (await speaks.innerText()).includes('林') ? 'これ' : 'それ')
    await tap(page, label)
  }
  await tap(page, '查看本站照片')
  await front(page, 2, 2)
  await expect(page.locator('.photo-after')).toContainText(owner)
  await expect(page.locator('.photo-after blockquote')).toHaveCount(0)
  await expect(button(page, '下一张照片')).toBeDisabled()
  const caption = umbrellaCaption(readSources().courses[1], owner)
  expect(caption.jp).toContain(owner === '白伞' ? '白い傘' : '黒い傘')
  await turnOver(page, caption)
  await expect(button(page, '收藏并复习')).toBeVisible()
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
] as const) {
  test('沿途相册 · ' + width + 'px 实玩两站、回忆、复听、笔记与离线翻页', async ({ page, context }) => {
    test.setTimeout(60000)
    await page.setViewportSize({ width, height })
    await page.goto('/#journal')
    await expect(page.locator('.status-dot.ready')).toBeVisible()
    if (width === 320) {
      await tap(page, '旅途纪念')
      await page.getByRole('button', { name: /^沿途相册（0 张）$/ }).tap()
      await expect(page.locator('.photo-blank')).toContainText('每完成一站的委托')
      await expect(page.locator('.photo-stats')).toContainText('0/100 张')
      await expect(page.locator('.photo-print')).toHaveCount(0)
    }
    const recording = await sendTicket(page, width === 390)
    await front(page, 1, 1)
    await expect(button(page, '上一张照片')).toBeDisabled()
    await expect(button(page, '下一张照片')).toBeDisabled()
    await turnOver(page, first)
    expect(await replay(page)).toBeCloseTo(recording, 2)
    await tap(page, '收藏并复习')
    await expect(button(page, '已加入复习')).toBeVisible()
    const data = await saved(page)
    expect(Object.keys(data.items)).toEqual(['snapshot:1'])
    expect(Object.keys(data.cards)).toEqual(['snapshot:1'])
    expect(data.items['snapshot:1']).toMatchObject({
      day: 1,
      kind: '摘抄',
      front: first.jp,
      back: first.zh,
      audio: first.jp,
    })
    expect(data.cards['snapshot:1']).toMatchObject({
      day: 1,
      front: first.cue,
      back: first.jp + '\n' + first.zh,
      audio: first.jp,
      memory: { reps: 0 },
    })
    await tap(page, '已加入复习')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.collection-entry b')).toHaveText(first.jp)
    await tap(page, '关闭')
    expect((await saved(page)).cards).toEqual(data.cards)
    const note = '候车室里，先听完对方的姓。'
    await tap(page, '写一句话')
    await dialog.getByPlaceholder('写下例句、辨析或疑问…').fill(note)
    await tap(page, '保存笔记')
    await expect(dialog.locator('.prewrap')).toContainText(note)
    await tap(page, '关闭')
    await expect(page.locator('.photo-after blockquote')).toHaveText(note)
    await secondStop(page)
    await tap(page, '上一张照片')
    await front(page, 1, 2)
    await expect(page.locator('.photo-after blockquote')).toHaveText(note)
    await swipe(page, false)
    await front(page, 2, 2)
    await swipe(page, true)
    await front(page, 1, 2)
    await tap(page, '下一张照片')
    await front(page, 2, 2)
    await context.setOffline(true)
    try {
      await page.reload()
      await front(page, 2, 2)
      await tap(page, '上一张照片')
      await front(page, 1, 2)
      await expect(page.locator('.photo-after blockquote')).toHaveText(note)
      await turnOver(page, first)
      await expect(button(page, '收藏并复习')).toHaveCount(0)
      await expect(button(page, '已加入复习')).toBeVisible()
      expect(await replay(page)).toBeCloseTo(recording, 2)
      await tap(page, '复习')
      await expect(page).toHaveURL(/#today$/)
      await tap(page, '全部复习卡')
      await expect(page).toHaveURL(/#review$/)
      await tap(page, '开始复习（1 张）')
      const card = page.locator('.review-card')
      await expect(card).toContainText(first.cue)
      await expect(card).not.toContainText(first.jp)
      await expect(button(page, '听提示')).toHaveCount(0)
      await tap(page, '显示答案')
      await expect(card).toContainText(first.jp)
      await expect(card).toContainText(first.zh)
      expect(await replay(page, '听提示')).toBeCloseTo(recording, 2)
      await page.locator('.rating button').filter({ hasText: '记住' }).tap()
      await expect.poll(async () => (await saved(page)).cards['snapshot:1'].memory.reps).toBe(1)
      const end = await saved(page)
      expect(Object.keys(end.cards)).toEqual(['snapshot:1'])
      expect(
        Object.values(end.items)
          .map((i) => i.kind)
          .sort(),
      ).toEqual(['摘抄', '笔记'].sort())
    } finally {
      await context.setOffline(false)
    }
  })
}
