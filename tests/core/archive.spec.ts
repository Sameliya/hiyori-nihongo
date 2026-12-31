import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../observe'
import { readSources } from '../../scripts/parse'
import { enqueue, fresh, wordCue, type Profile } from '../../src/lib/profile'
import { setPlacement } from '../../src/station/progress'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})

const button = (root: Locator | Page, name: string) => root.getByRole('button', { name, exact: true })
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })
const nav = (page: Page) => page.getByRole('navigation', { name: '学习分区' })
async function install(page: Page, p: Profile, path: string) {
  await page.addInitScript((saved: Profile) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(saved))
  }, p)
  await page.goto('/#' + path)
  await expect(page.locator('.status-dot')).toHaveClass(/ready/)
  expect(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia'))).toBe('simulated')
}
async function narrow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(
    await page.evaluate(() => {
      const all = [
        document.documentElement,
        ...document.querySelectorAll('dialog[open] .modal-body,.main-nav,.topbar'),
      ]
      return all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)
    }),
  ).toEqual([])
}
async function active(page: Page, name: string) {
  const bar = nav(page)
  await expect(bar.getByRole('button')).toHaveCount(4)
  await expect(bar.locator('[aria-current=page]')).toHaveCount(1)
  await expect(button(bar, name)).toHaveAttribute('aria-current', 'page')
}

test('更多 · 手机从旧名称找回功能，两个档案入口互不串页，子弹窗关闭时保留搜索', async ({ page }) => {
  const p = fresh()
  p.onboarding = 'skipped'
  await install(page, p, 'journal/1')
  await active(page, '手帐')
  await button(nav(page), '更多').tap()
  const menu = dialog(page, '更多')
  const query = menu.getByLabel('搜索工具')
  await expect(menu.locator('.tool-tab')).toHaveCount(3)
  for (const name of [
    '学习记录',
    '旅途纪念',
    '测一下当前水平',
    '专项练习',
    '备份与恢复',
    '离线课件',
    '设置与 AI',
  ])
    await expect(button(menu, name)).toBeVisible()
  await narrow(page)
  for (const [old, next] of [
    ['今日回想', '今日复习'],
    ['复习卡片', '全部复习卡'],
    ['汉字音读', '汉字音读'],
    ['汉字音读推演工坊', '汉字音读'],
    ['日中同形异义防坑表', '中日同形词'],
    ['五十音道场', '五十音'],
    ['专项训练馆', '专项练习'],
    ['训练道场', '听说读写'],
    ['写作工坊', '听说读写'],
    ['脱稿复述', '听说读写'],
    ['阶段模拟考', '模拟考'],
    ['优先补强', '模拟考'],
    ['能力档案', '学习记录'],
    ['词袋', '车站小邮局'],
    ['旅途收藏', '旅途纪念'],
    ['成长报告', '学习记录'],
  ]) {
    await query.fill(old)
    await expect(menu.getByText(next, { exact: true })).toBeVisible()
    if (old !== next) await expect(menu.getByRole('button', { name: new RegExp(old) })).toHaveCount(0)
  }
  await menu.getByRole('button', { name: /学习记录/ }).tap()
  const file = dialog(page, '学习记录')
  await expect(file.locator('.station-totals')).toContainText('已通关 0/100 站')
  await expect(file.locator('.knowledge-summary')).toContainText('掌握较稳的有 0 个词、0 项语法')
  await expect(button(file, 'N1 备考记录')).toBeVisible()
  await narrow(page)
  await button(file, '关闭').tap()
  await expect(query).toHaveValue('成长报告')
  await expect(menu.getByRole('button', { name: /学习记录/ })).toBeFocused()
  await button(menu, '清空工具搜索').tap()
  await button(menu, '旅途纪念').tap()
  await expect(page.getByRole('heading', { name: '旅途纪念', exact: true })).toBeVisible()
  await expect(page.locator('.album-cover')).toContainText('已收下 0/17 件')
  await button(page.locator('.keepsake-shelves'), '加练御朱印').tap()
  const stamps = dialog(page, '御朱印与成就')
  await expect(stamps).toContainText('加练纪念 0/100')
  await expect(stamps.locator('.stamps .won')).toHaveCount(0)
  await narrow(page)
  await button(stamps, '关闭').tap()
  await button(nav(page), '更多').tap()
  await button(menu, '专项练习').tap()
  await expect(page).toHaveURL(/#today\/training$/)
  await expect(page.locator('.today-library')).toHaveAttribute('open', '')
  await expect(page.locator('.today-library').getByText('车站小邮局', { exact: true })).toBeVisible()
})

test('能力档案 · 定级跳过的 60 站不授印，手帐、路线及复习页共用一个待办数', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const p = fresh()
  expect(setPlacement(p, 61)).toBe(true)
  const w = readSources().courses[60].words[0]
  enqueue(p, wordCue(w, 61), Date.now() - 1000)
  await install(page, p, 'journal')
  await expect(page.locator('.starter-strip')).toHaveCount(0)
  await expect(page.locator('.today-total')).toHaveText('待办 1')
  await expect(nav(page).locator('.review-count')).toHaveCount(0)
  await button(nav(page), '路线').tap()
  await expect(page).toHaveURL(/#postmap\/61$/)
  await active(page, '路线')
  await expect(nav(page).locator('.review-count')).toHaveText('1')
  await button(page, '个人菜单').tap()
  await button(page.locator('.profile-pop'), '学习记录').tap()
  const file = dialog(page, '学习记录')
  await expect(file.locator('.station-totals')).toContainText('掌握印 0 枚')
  const rows = file.locator('tbody tr')
  await expect(rows).toHaveCount(5)
  const expected = [15, 20, 25, 25, 15]
  for (const [index, total] of expected.entries()) {
    await expect(rows.nth(index).locator('th,td')).toHaveText([
      'N' + (5 - index),
      '0/' + total,
      '0',
      String(index < 3 ? total : 0),
    ])
  }
  await expect(file.locator('.ability-exams')).toContainText('完整限时首卷 0/3')
  await narrow(page)
  await file.getByRole('button', { name: /跳过的 60 站/ }).tap()
  await expect(page).toHaveURL(/#postmap\/1$/)
  await expect(page.locator('.map-bookmark')).toContainText('第 61 站')
  await expect(page.locator('.postal-here')).toHaveAttribute('data-day', '1')
  await button(nav(page), '复习').tap()
  await active(page, '复习')
  await expect(page.locator('.today-count')).toHaveText('待办 1')
  await expect(nav(page).locator('.review-count')).toHaveCount(0)
  await button(page, '全部复习卡').tap()
  await expect(page).toHaveURL(/#review$/)
  await active(page, '复习')
  await expect(nav(page).locator('.review-count')).toHaveText('1')
  await page.reload()
  await active(page, '复习')
  await expect(nav(page).locator('.review-count')).toHaveText('1')
  await narrow(page)
})
