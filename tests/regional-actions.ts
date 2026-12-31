import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { puzzle, type Mission, type Round } from '../src/regional/types'
import type { Profile } from '../src/lib/profile'

export const mission = (id: string) =>
  JSON.parse(readFileSync('content/regional/' + id + '.json', 'utf8')) as Mission
export const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
export const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
export const noOverflow = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
export async function read(page: Page, q: Round) {
  await tap(page, '看日文')
  await expect(page.locator('.region-script p')).toHaveCount(q.clips.length)
  await tap(page, '查看便签')
  await expect(page.locator('.region-note')).toContainText(q.note)
  await expect(page.locator('.region-submit')).toBeDisabled()
  await noOverflow(page)
}
export async function place(page: Page, q: Round, target = q.answer) {
  if (q.kind === 'walk') {
    for (const i of target.slice(1)) await page.locator('.region-plot[data-place="' + i + '"]').tap()
  } else if (q.kind === 'trim') {
    const list = page.locator('.region-strip')
    await list.nth(target[0]).locator('button').first().tap()
    await list.nth(target[1]).locator('button').last().tap()
    await expect(page.locator('.region-strip.kept')).toHaveCount(target[1] - target[0] + 1)
  } else if (q.kind === 'frame') {
    await page.locator('.region-move[data-corner="' + target[0] + '"]').tap()
    await expect(page.locator('.region-pane.in')).toHaveCount(4)
  } else
    for (const [col, n] of target.entries()) {
      const wire = page.locator('.region-wire').nth(col)
      if (n === 0) await wire.locator('.region-zero').tap()
      if (n >= 5) await wire.locator('.region-bead.upper').tap()
      if (n % 5)
        await wire
          .locator('.region-bead')
          .nth(n % 5)
          .tap()
      await expect(wire.locator('output')).toHaveText(String(n))
    }
  await expect(page.locator('.region-submit')).toBeEnabled()
  await noOverflow(page)
}
export async function send(page: Page, index: number) {
  await page.locator('.region-submit').tap()
  await expect(page.locator('.region-stubs article')).toHaveCount(index + 1)
  await expect(page.locator('.region-audit')).toHaveCount(0)
  await noOverflow(page)
  if (index < 2) await tap(page, '办下一件')
}
export async function complete(page: Page, m: Mission, branch: 0 | 1, start = 0) {
  for (let i = start; i < 3; i++) {
    const q = puzzle(m, i, branch)
    await read(page, q)
    await place(page, q)
    await send(page, i)
  }
  await expect(page.locator('.region-result')).toContainText(m.finish)
}
