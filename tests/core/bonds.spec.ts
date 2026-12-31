import { readRecord } from '../../src/lib/domains'
import type { Page, Locator } from '@playwright/test'
import { test, expect } from '../observe'
import { byDay } from '../../content/journey'
import type { Beat } from '../../content/journey/types'
import { errands, type Side } from '../../src/bonds/schema'
import { seals } from '../../src/bonds/engine'
import { stories, lineFor, finalNotes } from '../../src/bonds/stories'
import type { Profile } from '../../src/lib/profile'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  screenshot: 'off',
  reducedMotion: 'reduce',
})
const named = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const snapshot = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
const narrow = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  expect(
    await page
      .locator('dialog[open]')
      .evaluateAll((ds) => ds.every((d) => d.scrollWidth <= d.clientWidth)),
  ).toBe(true)
}
async function answer(page: Page, b: Beat) {
  if (b.audio) await named(page, '看日文').tap()
  if (b.mode === 'dial') {
    for (const [row, n] of b.answer.entries())
      await named(page.locator('.dial-row').nth(row), b.dials[row][n + 1]).tap()
  } else if (b.mode === 'pick' || b.mode === 'quote') {
    await named(page.locator('.decisions'), b.items[b.answer[0]]).tap()
    return
  } else for (const index of b.answer) await named(page.locator('.piece-bank'), b.items[index]).tap()
  await page.locator('.board-submit').tap()
}
async function visit(page: Page, day: number, side: Side) {
  const t = byDay.get(day)!
  await page.goto('/#adventure/' + day)
  for (const [step, b] of t.scenes.entries()) {
    if (step === t.fork.at) {
      await named(page.locator('.decisions'), t.fork.paths[side]).tap()
      await named(page, '继续').tap()
    }
    await answer(page, side === 1 && step === t.fork.at ? t.fork.other : b)
    await named(page, step === 2 ? '完成委托' : '继续').tap()
  }
  await expect(page.getByRole('heading', { name: '委托完成' })).toBeVisible()
}
for (const [actor, name, side, later] of [
  ['rin', '林', 0, 18],
  ['haru', '小晴', 1, 28],
  ['tanaka', '田中老师', 0, 35],
  ['chiyo', '千代', 1, 39],
] as const) {
  test(name + '会记住共同经历，回礼的选择在后续章节和收藏里都能找回', async ({ page }) => {
    if (side) await page.setViewportSize({ width: 390, height: 844 })
    const [a, b] = errands[actor]
    await visit(page, a, side)
    await expect(page.locator('.bond-invitation')).toHaveCount(0)
    expect((await snapshot(page)).bonds?.[actor]?.memories).toMatchObject([{ day: a, side }])
    await visit(page, b, side)
    await named(page, '打开' + name + '的回礼').tap()
    const dialog = page.getByRole('dialog')
    await narrow(page)
    await expect(named(dialog, '重听对话')).toBeEnabled()
    await dialog.getByText('查看对话原文', { exact: true }).tap()
    await expect(dialog.locator('.bond-tape p')).toHaveCount(stories[actor].lines.length)
    await narrow(page)
    const before = await snapshot(page)
    const [first, second] = seals[actor]
    const hit = (s: string) => named(dialog, s).tap()
    await hit(first)
    await hit(stories[actor].extra)
    await hit('拆开回礼')
    await expect(dialog.locator('.warning')).toContainText(stories[actor].hint)
    await expect(dialog.locator('.bond-unwrapped')).toHaveCount(0)
    await hit('取回' + stories[actor].extra)
    await hit(second)
    await hit('拆开回礼')
    await expect(dialog.locator('.bond-unwrapped')).toContainText(stories[actor].gifts[side].name)
    await hit(stories[actor].actions[side])
    await expect(dialog.locator('.bond-outcome')).toContainText(stories[actor].outcomes[side])
    const after = await snapshot(page)
    expect(after.bonds?.[actor]?.gift?.reply).toBe(side)
    for (const key of ['cards', 'steps', 'log', 'scores', 'awards', 'mistakes'] as const)
      expect(after[key]).toEqual(before[key])
    for (const d of [a, b])
      expect(readRecord(after, 'adventure:v1:' + d)).toBe(readRecord(before, 'adventure:v1:' + d))
    await hit('关闭')
    await page.goto('/#adventure/' + later)
    const expected = lineFor(after.bonds, later)!
    await expect(page.locator('.bond-line')).toContainText(String(expected.text))
    // Wait for this station before reloading it. A hash navigation can resolve
    // while WebKit is still fetching the previous station's replacement.
    await page.locator('.trip-intro img[src]').evaluate((el) => (el as HTMLImageElement).decode())
    await page.reload()
    await expect(page.locator('.bond-line')).toContainText(String(expected.text))
    await narrow(page)
    await page.goto('/#keepsakes/' + b)
    await named(page, name + '，已收下，查看旅伴手记').tap()
    await expect(dialog.locator('.bond-outcome')).toContainText(stories[actor].outcomes[side])
    await expect(dialog.locator('.bond-pages li')).toHaveCount(2)
    await expect(dialog.locator('.bond-pages li').first()).toContainText(byDay.get(a)!.fork.paths[side])
    await narrow(page)
    if (actor === 'haru') {
      await hit('关闭')
      await visit(page, 100, side)
      const end = page.locator('.bond-farewell')
      await end.locator('summary').tap()
      await expect(end.locator('.bond-line')).toHaveCount(1)
      const notes = finalNotes((await snapshot(page)).bonds)
      expect(notes[0].actor).toBe(actor)
      await expect(end).toContainText(notes[0].text)
      await narrow(page)
    }
  })
}
