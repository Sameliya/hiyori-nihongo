import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../observe'
import { complete, mission, noOverflow, place, read, saved, send, tap } from '../regional-actions'
import { byDay } from '../../content/journey'
import { chapterFor, chapters } from '../../src/story/chapters'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})
const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
async function routes(page: Page) {
  const choices = page.locator('.season-fork .season-actions button')
  await expect(choices).toHaveCount(2)
  await expect(choices.last()).toHaveText('去东京编辑部')
  await noOverflow(page)
  const size = await choices.evaluateAll((items) =>
    items.every((item) => {
      const { height, left, right } = item.getBoundingClientRect()
      return height >= 44 && left >= 0 && right <= innerWidth && item.scrollWidth <= item.clientWidth + 1
    }),
  )
  expect(size).toBeTruthy()
  return choices.first()
}
async function post(page: Page, day: number) {
  const chapter = chapterFor(day)
  for (const slot of chapter.task.answer) {
    const piece = button(page.locator('.reply-choices'), chapter.task.choices[slot])
    await piece.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await piece.tap()
    await expect(piece).toHaveAttribute('aria-pressed', 'true')
  }
  await tap(page, '寄出回信')
  await expect(page.locator('.post-receipt')).toContainText(chapter.item)
}
async function visit(page: Page, day: number) {
  await page.goto('/#adventure/' + day)
  const trip = byDay.get(day)!
  for (const [step, b] of trip.scenes.entries()) {
    if (step === trip.fork.at) {
      await button(page.locator('.decisions'), trip.fork.paths[0]).tap()
      await tap(page, '继续')
    }
    if (b.audio) await tap(page, '看日文')
    if (b.mode === 'dial') {
      for (const [row, i] of b.answer.entries())
        await button(page.locator('.dial-row').nth(row), b.dials[row][i + 1]).tap()
    } else if (b.mode === 'pick' || b.mode === 'quote') {
      await button(page.locator('.decisions'), b.items[b.answer[0]]).tap()
    } else for (const i of b.answer) await button(page.locator('.piece-bank'), b.items[i]).tap()
    if (b.mode !== 'pick' && b.mode !== 'quote') await page.locator('.board-submit').tap()
    await tap(page, step === 2 ? '完成委托' : '继续')
  }
  await expect(page.getByRole('heading', { name: '委托完成' })).toBeVisible()
}
async function edition(page: Page) {
  await page.locator('.season-edition').tap()
  await expect(page).toHaveURL(/#edition$/)
  await expect(page.getByRole('heading', { name: '东京编辑部' })).toBeVisible()
  await noOverflow(page)
}
async function ledger(page: Page, day: number, count: number) {
  await page.goto('/#keepsakes/' + day)
  const area = page.locator('.handoff-records')
  await expect(area.locator('progress')).toHaveAttribute('value', String(count))
  await expect(area.locator('progress')).toHaveAttribute('max', '17')
  await area.locator('summary').tap()
  await expect(area.locator('.handoff-list button')).toHaveCount(chapters.length)
  await noOverflow(page)
  return area.locator('[data-end="' + day + '"]')
}
test('第60站先回信再办完各站，邮戳不吞掉交接单，重开后能续办和去横滨或东京', async ({ page }) => {
  test.setTimeout(90000)
  const film = mission('gokayama')
  await page.goto('/#letters/60')
  await post(page, 60)
  await expect(await routes(page)).toHaveText('下一章手帐')
  for (let n = 57; n <= 60; n++) await visit(page, n)
  await expect(await routes(page)).toContainText('下一站 补画路线')
  await edition(page)
  await page.goto('/#journal/60')
  await expect(page.locator('.journal-start')).toHaveText('回看')
  await expect(page.locator('.journal-handoff')).toHaveText(film.title)
  await expect(await routes(page)).toContainText('前往第 61 站')
  await page.locator('.journal-handoff').tap()
  await read(page, film.rounds[0])
  await place(page, film.rounds[0])
  await send(page, 0)
  // The tap on 办下一件 starts an asynchronous save. Check the actual
  // second assignment before navigating away, then check it again on resume.
  await expect(page.locator('.region-heading h1')).toHaveText(film.rounds[1].name)
  expect((await saved(page)).regional?.[60].current).toBeDefined()
  await page.goto('/#journal/57')
  await expect(page.locator('.journal-handoff')).toContainText('继续交接 1/3')
  await page.reload()
  await expect(page.locator('.journal-handoff')).toContainText('继续交接 1/3')
  await page.locator('.journal-handoff').tap()
  await expect(page.locator('.region-heading h1')).toHaveText(film.rounds[1].name)
  const unfinished = await ledger(page, 60, 0)
  await expect(page.locator('.album-spot.stamped')).toHaveCount(1)
  await expect(unfinished).toContainText('已办 1/3')
  await unfinished.tap()
  await complete(page, film, 0, 1)
  await expect(await routes(page)).toContainText('前往第 61 站')
  await tap(page, '翻开本章来信')
  await expect(await routes(page)).toContainText('下一章 横滨')
  await page.locator('.season-actions .post-primary').tap()
  await expect(page).toHaveURL(/#journal\/61$/)
  await expect(page.locator('.journal-action')).toContainText('补画路线')
  await expect(page.locator('.journal-start')).toHaveText('开始')
  await expect(page.locator('.journal-test')).toBeDisabled()
  await page.locator('.journal-action .edition-link').tap()
  await expect(page).toHaveURL(/#edition$/)
  const finished = await ledger(page, 60, 1)
  await expect(finished).toContainText('已办妥')
  await expect(page.locator('.album-spot.stamped')).toHaveCount(1)
  await finished.tap()
  await (await routes(page)).tap()
  await expect(page).toHaveURL(/#journal\/61$/)
  await page.goto('/#finale/60')
  await tap(page, '换张便签重玩')
  await expect(page.locator('.region-heading h1')).toHaveText(film.rounds[0].name)
  await expect(await ledger(page, 60, 1)).toContainText('重玩 0/3')
  expect((await saved(page)).scores).toEqual([])
})
test('第100站能进迎新、翻收藏或去东京，不把最后一张交接单当成全章已完成', async ({ page }) => {
  test.setTimeout(65000)
  await visit(page, 100)
  await expect(await routes(page)).toContainText('去教室门口迎新')
  await page.locator('.route-onward .region-link').tap()
  await complete(page, mission('tokyo'), 0)
  await expect(await routes(page)).toContainText('回看旅途纪念')
  await edition(page)
  await page.goto('/#finale/100')
  await tap(page, '去教室门口迎新')
  await tap(page, '帰りの、何でしょう？')
  await tap(page, '回去前，陪他找能给母亲打电话的地方')
  await post(page, 100)
  await expect(page.locator('.post-receipt .post-primary')).toHaveText('给林写一封信')
  await (await routes(page)).tap()
  await expect(page).toHaveURL(/#keepsakes\/100$/)
  await expect(page.locator('.last-leaf')).toHaveCount(0)
  await expect(page.locator('.album-spot.stamped')).toHaveCount(0)
  await expect(page.locator('.handoff-records progress')).toHaveAttribute('value', '1')
  await page.goto('/#adventure/100')
  await expect(await routes(page)).toContainText('翻看整本手帐')
  await edition(page)
})
test('前两章的旧式交接单仍能从手帐和收藏续办，未完成不计数', async ({ page }) => {
  for (const day of [7, 11]) {
    await page.goto('/#finale/' + day)
    await tap(page, '看日文')
    await expect(page.locator('.final-script')).toBeVisible()
    await page.goto('/#journal/' + chapterFor(day).start)
    await expect(page.locator('.journal-handoff')).toContainText('继续交接 0/3')
    await page.locator('.journal-handoff').tap()
    await expect(page).toHaveURL(new RegExp('#finale/' + day + '$'))
    const slot = await ledger(page, day, 0)
    await expect(slot).toContainText('已办 0/3')
    await slot.tap()
    await expect(page).toHaveURL(new RegExp('#finale/' + day + '$'))
  }
})
