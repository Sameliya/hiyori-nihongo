import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../observe'
import { chapters } from '../../src/story/chapters'
import { bundles } from '../../src/advanced/vocabulary'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => button(page, name).tap()

// Detached Audio elements do not bubble events to the document. Keep native playback
// and decoding, and count only real local audio clips that advanced to completion.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const nativePlay = HTMLMediaElement.prototype.play
    const clips: number[] = []
    Object.assign(window, { mementoClips: clips })
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 4
      this.addEventListener(
        'playing',
        () => {
          if (this.currentSrc.startsWith('blob:')) {
            const seconds = this.duration
            this.addEventListener('ended', () => clips.push(seconds), { once: true })
          }
        },
        { once: true },
      )
      return nativePlay.call(this)
    }
  })
})
async function listen(page: Page, name: string) {
  const clips = () => page.evaluate(() => (window as unknown as { mementoClips: number[] }).mementoClips)
  const count = (await clips()).length
  await tap(page, name)
  await expect
    .poll(async () => (await clips()).length, { timeout: 14000, message: '本地音频应实际播完 · ' + name })
    .toBe(count + 1)
  await expect(button(page, name)).toBeEnabled()
  const seconds = (await clips())[count]
  expect(seconds).toBeGreaterThan(0)
  expect(Number.isFinite(seconds)).toBe(true)
  return seconds
}

async function picture(image: Locator) {
  await expect(image).toBeVisible()
  await expect(image).toHaveAttribute('src', /^blob:/)
  return image.evaluate(async (el: HTMLImageElement) => {
    await el.decode()
    return [el.naturalWidth, el.naturalHeight]
  })
}

async function stamp(page: Page, animated: boolean) {
  const frame = page.locator('.post-gift .paw-stamp')
  const img = frame.locator('img')
  expect(await picture(img)).toEqual(animated ? [1600, 1280] : [320, 320])
  if (animated) {
    await expect(frame).toBeInViewport({ ratio: 0.95 })
    const result = await img.evaluate(async (el) => {
      const movie = el.getAnimations()[0]
      if (!movie) throw Error('小晴盖章图集已加载，但没有播放')
      const cells = (movie.effect as KeyframeEffect).getKeyframes().map((k) => k.transform)
      await movie.finished
      const aperture = el.parentElement!.getBoundingClientRect()
      const sheet = el.getBoundingClientRect()
      return {
        poses: new Set(cells).size,
        columns: sheet.width / aperture.width,
        rows: sheet.height / aperture.height,
        dx: sheet.right - aperture.right,
        dy: sheet.bottom - aperture.bottom,
      }
    })
    expect(result.poses).toBe(20)
    expect(result.columns).toBeCloseTo(5, 2)
    expect(result.rows).toBeCloseTo(4, 2)
    expect(Math.abs(result.dx)).toBeLessThan(1)
    expect(Math.abs(result.dy)).toBeLessThan(1)
  } else {
    expect(await img.evaluate((el) => el.getAnimations().length)).toBe(0)
    await expect(img).not.toHaveClass(/paw-film/)
  }
}

const first = chapters[0],
  next = chapters[1]
for (const [width, height, motion] of [
  [390, 844, 'no-preference'],
  [320, 568, 'reduce'],
  [320, 568, 'no-preference'],
  [390, 844, 'reduce'],
] as const)
  test(
    '旅途收藏 · ' +
      width +
      'px 读信、' +
      (motion === 'reduce' ? '静态爪印' : '二十帧盖章') +
      '、跨章重读与离线收藏',
    async ({ page, context }) => {
      test.setTimeout(50000)
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ reducedMotion: motion })
      await page.goto('/#letters')
      await tap(page, '拆下一封信')
      await expect(page.locator('main h1')).toHaveText(first.title)
      const ruby = page.locator('.post-original rt')
      await expect(ruby.first()).toBeVisible()
      await tap(page, '注音开')
      await expect(ruby).toHaveCount(0)
      await expect(page.locator('.post-original')).toHaveText(first.letter)
      await tap(page, '注音关')
      await expect(ruby.first()).toBeVisible()
      await tap(page, '查看译文')
      await expect(page.getByText(first.translation)).toBeVisible()
      await tap(page, '遮住原文')
      await expect(page.locator('.post-original')).toHaveCount(0)
      await expect(page.getByText(first.translation)).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^注音/ })).toHaveCount(0)
      await expect
        .soft(page.locator('.letter-paper button').filter({ hasText: /^查看译文$/ }))
        .toBeHidden({ timeout: 1000 })
      const duration = await listen(page, '听原信')
      expect(duration).toBeGreaterThan(5)
      await tap(page, '看原文')
      await expect(ruby.first()).toBeVisible()
      for (const i of first.task.answer) await tap(page, first.task.choices[i])
      await tap(page, '寄出回信')
      const receipt = page.locator('.post-receipt')
      await expect(receipt).toContainText(first.reply)
      await stamp(page, motion === 'no-preference')
      expect(await picture(receipt.locator('.post-gift button img'))).toEqual([384, 384])
      const message = '先上拉面，餃子は七時に。'
      const editor = page.getByLabel('留给下一位旅人的话')
      await editor.fill(message)
      await editor.blur()
      await receipt.locator('.post-gift button').tap()
      await expect(page).toHaveURL(/#keepsakes\/1$/)
      const slot = page.locator('.album-spot').first()
      await expect(page.locator('.album-cover')).toContainText('收下 1 / 17 件 · 走过 0 站')
      await expect(slot).toContainText(first.item)
      await expect(slot.locator('.arrival')).toHaveCount(0)
      await expect(page.locator('.album-spot .empty-object')).toHaveCount(chapters.length - 1)
      const card = page.locator('.object-card')
      await slot.tap()
      await expect(card.locator('blockquote')).toContainText(message)
      await expect(card.locator('h2')).toHaveText(first.item)
      await tap(page, '重读来信')
      await expect(editor).toHaveValue(message)
      await stamp(page, false)
      await receipt.locator('.post-primary').tap()
      await expect(page.locator('main h1')).toHaveText(next.title)
      const callback = page.locator('details.callback')
      await callback.locator('summary').tap()
      await expect(callback).toContainText(first.item)
      await expect(callback).toContainText(message)
      await tap(page, '重读这封信')
      await expect(page).toHaveURL(new RegExp('#letters/' + next.callback + '$'))
      await expect(editor).toHaveValue(message)
      await tap(page, '全部来信')
      await tap(page, '已回信 1 / 17')
      await expect(page).toHaveURL(/#keepsakes$/)
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await context.setOffline(true)
      try {
        await page.reload()
        expect(await picture(slot.locator('img'))).toEqual([384, 384])
        expect(await picture(page.locator('.album-cover img'))).toEqual([320, 320])
        await slot.tap()
        expect(await picture(card.locator('img'))).toEqual([384, 384])
        await expect(card).toContainText(message)
        await tap(page, '重读来信')
        await stamp(page, false)
        await picture(page.locator('.letter-art'))
        await expect(editor).toHaveValue(message)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        expect(await listen(page, '听原信')).toBeCloseTo(duration, 2)
      } finally {
        await context.setOffline(false)
      }
    },
  )

for (const [group, bundle] of bundles.entries()) {
  test('N1 加练 · ' + bundle.title + ' · 词音和例句播完后离线重开', async ({ page, context }) => {
    test.setTimeout(75000)
    await page.goto('/#letters')
    await tap(page, 'N1 词汇练习')
    await page.getByLabel('选择加练主题').selectOption(String(group))
    const observed = []
    for (const [i, w] of bundle.terms.entries()) {
      if (i) await tap(page, '第 ' + (i + 1) + ' 题，未答')
      await tap(page, w.term)
      await expect(page.locator('.practice-example')).toContainText(w.phrase)
      const word = await listen(page, '听' + w.term)
      const line = await listen(page, '听例句')
      expect(line).toBeGreaterThan(word)
      observed.push([word, line])
    }
    await expect(page.locator('.status-dot.ready')).toBeVisible()
    await context.setOffline(true)
    try {
      await page.reload()
      for (const [i, w] of bundle.terms.entries()) {
        await tap(page, '第 ' + (i + 1) + ' 题，首答正确')
        expect(await listen(page, '听' + w.term)).toBeCloseTo(observed[i][0], 2)
        expect(await listen(page, '听例句')).toBeCloseTo(observed[i][1], 2)
      }
    } finally {
      await context.setOffline(false)
    }
  })
}
