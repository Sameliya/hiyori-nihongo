import { expect, test } from '../observe'
import type { Page } from '@playwright/test'
import { planFor } from '../../content/station'
import { start } from '../../src/adventure/session'
import {
  changeCheckpoint,
  checkpointStatus,
  questionOrder,
  type CheckAction,
} from '../../src/checkpoint/engine'
import { interval } from '../../src/checkpoint/schema'
import { writeRecord } from '../../src/lib/domains'
import { fresh, enqueue, type Profile } from '../../src/lib/profile'
import { beginToday } from '../../src/today/plan'
import { grammarCue } from '../../src/lib/profile'
import { readSources } from '../../scripts/parse'
import { lessonTopic, topicKey } from '../../src/knowledge/schedule'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 }, screenshot: 'off' })
const day = 3
const station = planFor(day)
const at = Date.UTC(2028, 3, 5, 4)
const due = at + interval
function graded() {
  const p = fresh()
  p.onboarding = 'skipped'
  p.created = at - 100
  p.steps[day] = ['新知']
  const s = start(71)
  s.history = Array.from({ length: 4 }, () => ({ ...s.current, solved: true, last: '完成' }))
  s.firstRun = s.history.slice()
  s.firstAt = s.updated = at
  s.cleared = 1
  writeRecord(p, 'adventure:v1:' + day, s)
  const act = (a: CheckAction) =>
    expect(changeCheckpoint(p, station, checkpointStatus(p, day, at).revision, a, at)).toBe(true)
  for (const index of questionOrder(p.created, day, 1)) {
    if (index === 2) act({ type: 'show' })
    act({ type: 'pick', index, value: station.check[index].key })
    act({ type: 'next', index })
  }
  return p
}
async function open(page: Page, p: Profile, path: string, time = due) {
  await page.context().clock.setFixedTime(time)
  await page.addInitScript((initial: Profile) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(initial))
  }, p)
  await page.goto('/#' + path)
  await expect(page.locator('.status-dot.ready')).toBeAttached()
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
const fit = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)

test('手帐、导航和复习入口共用一个数字，满 24 小时和 7 天后才显示同站迁移，断网重开可继续', async ({
  page,
  context,
}) => {
  const p = graded()
  await open(page, p, 'journal/3', due - 1)
  await expect(page.locator('.today-link')).toContainText('今日复习')
  await expect(page.locator('.today-total')).toHaveCount(0)
  await context.clock.setFixedTime(due)
  await page.reload()
  await expect(page.locator('.today-total')).toHaveText('待办 1')
  await page.locator('.today-link').tap()
  await expect(page.locator('.today-count')).toContainText('待办 1')
  await expect(page.locator('.today-list li')).toHaveCount(1)
  await expect(page.locator('.today-list [data-task=checkpoint]')).toContainText('第 03 站（隔日测）')
  await button(page, '全部复习卡').tap()
  await expect(page).toHaveURL(/#review$/)
  await expect(page.locator('.review-count')).toHaveText('1')
  await button(page, '复习').tap()
  await expect(page).toHaveURL(/#today$/)
  await fit(page)
  await context.setOffline(true)
  try {
    await page.reload()
    await button(page, '开始隔日测').tap()
    await expect(page).toHaveURL(/#check\/3\/tomorrow$/)
    const q = station.tomorrow
    const choice = page
      .locator('.cp-options button')
      .filter({ has: page.getByText(q.options[q.key], { exact: true }) })
    await choice.tap()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await button(page, '提交答案').tap()
    await expect(page.locator('.cp-review')).toContainText('独立答对')
    await button(page, '回到今日复习').tap()
    await expect(page.locator('.today-list [data-task=checkpoint]')).toHaveCount(0)
    await context.clock.setFixedTime(at + 7 * interval - 1)
    await page.reload()
    await expect(page.locator('.today-paper')).toBeVisible()
    await expect(button(page, '开始七日测')).toHaveCount(0)
    await context.clock.setFixedTime(at + 7 * interval)
    await page.reload()
    await expect(page.locator('.today-list [data-task=checkpoint]')).toContainText('七日测')
    await expect(page.locator('.slip-link')).toHaveCount(0)
    await button(page, '开始七日测').tap()
    await expect(page).toHaveURL(/#check\/3\/week$/)
    await page
      .locator('.cp-options button')
      .filter({ has: page.getByText(station.week.options[station.week.key], { exact: true }) })
      .tap()
    await button(page, '提交答案').tap()
    await expect(page.locator('.cp-review')).toContainText('独立答对')
    await button(page, '回到今日复习').tap()
    await expect(page.locator('.today-paper h1')).toHaveText('今日复习已完成')
    const state = await read(page)
    expect(checkpointStatus(state, day, at + 7 * interval).mastered).toBe(true)
    expect(state.knowledge!.nodes[topicKey(lessonTopic(day)!)].memory.reps).toBe(3)
    expect(state.transfer).toBeUndefined()
    expect(state.scores).toEqual([])
  } finally {
    await context.setOffline(false)
  }
})

test('恢复已开始的卡片时出现隔日测，没下载的站点留在待办里，当前卡可以先答', async ({
  page,
  context,
}) => {
  const p = graded()
  enqueue(
    p,
    { id: 'custom:bag', day: 1, kind: '单词', front: '音', back: 'おと', audio: '', skill: '词汇' },
    due - 1000,
  )
  expect(beginToday(p, due - 500)).toBe(true)
  await open(page, p, 'today', due - 100)
  await expect(page.locator('.today-flash h2')).toHaveText('音')
  await context.setOffline(true)
  try {
    await context.clock.setFixedTime(due)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.locator('.today-flash h2')).toHaveText('音')
    await expect(page.locator('.today-ribbon')).toContainText('待办 2')
    await button(page, '显示答案').tap()
    await page.locator('.today-grade button').filter({ hasText: '记住' }).tap()
    await expect(page.locator('.today-offline')).toBeVisible()
    await expect(page.locator('[data-task=checkpoint]')).toContainText('待联网')
    await expect(page.locator('.today-count')).toContainText('待办 1')
    expect((await read(page)).checkpoints?.[3].tomorrow).toBeUndefined()
  } finally {
    await context.setOffline(false)
  }
  await expect(button(page, '开始隔日测')).toBeEnabled()
  await fit(page)
})

test('从更多直达专项训练馆，卡片、错题和各专项入口保持可用', async ({ page }) => {
  const p = fresh()
  p.onboarding = 'skipped'
  await open(page, p, 'today/training')
  const drawer = page.locator('.today-library')
  await expect(drawer).toHaveJSProperty('open', true)
  await expect(drawer.locator('summary')).toHaveText('专项练习')
  await expect(drawer.getByRole('button')).toHaveCount(8)
  for (const name of [
    '听说读写',
    '旅途回访',
    '车站小邮局',
    '活字房',
    '沿途小报',
    '替林值班',
    'N1 词汇加练',
    '七天后的小纸条',
  ]) {
    await expect(drawer.getByRole('button', { name: new RegExp(name) })).toBeVisible()
  }
  await fit(page)
  await drawer.locator('summary').tap()
  await expect(drawer).toHaveJSProperty('open', false)
  await button(page, '错题本').tap()
  await expect(page.getByRole('dialog')).toBeVisible()
  await button(page, '关闭').tap()
  await button(page, '全部复习卡').tap()
  await expect(page.locator('.review .page-title h1')).toHaveText('全部复习卡')
  await button(page, '回到今日复习').tap()
  await expect(page).toHaveURL(/#today$/)
  await expect(page.locator('.today-library')).toHaveJSProperty('open', false)
  await fit(page)
})

test('手动提前翻卡遇到隔日测，先独立作答再恢复卡片，未翻牌不评分', async ({ page, context }) => {
  const p = graded()
  const q = grammarCue(readSources().courses[day - 1])
  enqueue(p, q, at)
  const initial = structuredClone(p.cards[q.id])
  await open(page, p, 'review', due - 1000)
  await button(page, '提前加练（不改复习时间）').tap()
  await expect(button(page, '显示答案')).toBeVisible()
  await context.clock.setFixedTime(due)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(button(page, '先做隔日测')).toBeVisible()
  await expect(button(page, '显示答案')).toHaveCount(0)
  await expect(page.locator('.review-card')).toHaveCount(0)
  await page.reload()
  await expect(button(page, '先做隔日测')).toBeVisible()
  await expect(button(page, '提前加练（不改复习时间）')).toHaveCount(0)
  expect((await read(page)).cards[q.id]).toEqual(initial)
  await fit(page)
  await button(page, '先做隔日测').tap()
  await expect(page).toHaveURL(/#check\/3\/tomorrow$/)
  await page
    .locator('.cp-options button')
    .filter({ has: page.getByText(station.tomorrow.options[station.tomorrow.key], { exact: true }) })
    .tap()
  await button(page, '提交答案').tap()
  await expect(page.locator('.cp-review')).toContainText('独立答对')
  await button(page, '回到今日复习').tap()
  await button(page, '全部复习卡').tap()
  await expect(button(page, '先做隔日测')).toHaveCount(0)
  await button(page, '提前加练（不改复习时间）').tap()
  await button(page, '显示答案').tap()
  await expect(page.locator('.review-card .soft')).toContainText(q.back.slice(0, 5))
  await page.locator('.rating button').nth(2).tap()
  await expect(page.locator('.review')).toContainText('加练不影响复习时间')
  expect((await read(page)).cards[q.id]).toEqual(initial)
  await fit(page)
})
