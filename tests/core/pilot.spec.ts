import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { expect, test } from '../observe'
import { reportSchema, type Pilot } from '../../src/pilot/metrics'
import type { Profile } from '../../src/lib/profile'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 }, screenshot: 'off' })
const stored = (page: Page): Promise<Pilot | null> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori-pilot:v1:/') ?? 'null'))
const progress = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
async function tap(page: Page, ...names: string[]) {
  for (const name of names) await page.getByRole('button', { name, exact: true }).tap()
}
async function settings(page: Page) {
  await tap(page, '个人菜单', '设置与 AI')
  const box = page.locator('.pilot-settings')
  await box.locator('summary').tap()
  await expect(box.locator('.pilot-copy')).toBeVisible()
  return box
}
test('未同意不记内测，完成首站后满七天才有新题，导出不传姓名，退出保留进度', async ({
  page,
  context,
}) => {
  const start = Date.parse('2027-02-02T09:12:00+08:00')
  await context.clock.install({ time: start })
  const at = async (hours: number) => context.clock.setFixedTime(start + hours * 3600000)
  await at(0)
  const outside: string[] = [],
    posts: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') outside.push(url.hostname)
    if (!['GET', 'HEAD'].includes(r.method())) posts.push(url.pathname)
  })
  await page.goto('/')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  const initial = await settings(page)
  await expect(initial).toContainText('未加入')
  expect(await stored(page)).toBeNull()
  await initial.getByRole('combobox').selectOption('beginner')
  await tap(page, '同意并开始本机记录')
  await expect.poll(async () => (await stored(page))?.group).toBe('beginner')
  await page.reload()
  await tap(page, '送出车票', '看日文')
  const windowSeat = (await page.locator('.scene-script p').first().innerText()).includes('リンさん')
  const teacher = (await page.locator('.scene-step h2').innerText()).includes('田中')
  await tap(
    page,
    windowSeat === teacher ? '交给靠窗的旅客' : '交给靠走道的旅客',
    '继续',
    '听田中的留言',
    '继续',
    '看日文',
    '日语老师',
    '继续',
    '私は',
    '留学生',
    'です。',
    '替林报身份',
    '完成委托',
  )
  await expect(page.getByRole('heading', { name: '委托完成' })).toBeVisible()
  await expect.poll(async () => (await stored(page))?.first.finished).toBe(true)
  const first = await stored(page)
  expect(first?.first).toMatchObject({ fresh: true, finished: true, independent: false })
  const before = (await progress(page)).drafts['adventure:v1:1']
  await at(24)
  await page.goto('/#today')
  await expect(page.locator('.today-paper')).toBeVisible()
  await expect.poll(async () => (await stored(page))?.days.find((d) => d.day === 1)?.active).toBe(false)
  await at(167)
  await page.reload()
  await expect(page.locator('.today-paper')).toBeVisible()
  await expect(page.locator('.today-paper .slip-link')).toHaveCount(0)
  await at(168)
  await page.reload()
  await page.locator('.today-paper .slip-link').tap()
  await tap(page, '打开纸条')
  await page.locator('.slip-picks').getByText('森是老师，山口是学生', { exact: true }).tap()
  await tap(page, '确认答复')
  await expect
    .poll(async () => (await stored(page))?.responses?.['1'])
    .toEqual({ correct: true, assisted: false })
  await expect(page.locator('.slip-again')).not.toContainText('私は留学生です。')
  expect((await progress(page)).cards['snapshot:reply:1']).toBeUndefined()
  await tap(page, '把这句加入复习')
  await expect(page.getByRole('button', { name: '这句已加入复习' })).toBeDisabled()
  const cue = (await progress(page)).cards['snapshot:reply:1']
  expect(cue.audio).toEqual('私は留学生です。')
  expect(cue.memory.reps).toBe(0)
  await page.goto('/#photos/1')
  await expect(page.locator('.photo-return .photo-ink')).toContainText('借助原文或提示')
  await page.locator('.photo-return button').filter({ hasText: '独立答对' }).tap()
  await expect(page).toHaveURL(/#transfer\/1$/)
  await expect(page.getByRole('button', { name: '这句已加入复习' })).toBeDisabled()
  await page.locator('.slip-result').getByRole('button', { name: '回到今天', exact: true }).tap()
  await at(336)
  await page.goto('/#journal')
  await expect(page.locator('.journal-start')).toBeVisible()
  const final = await settings(page)
  await expect(final).toContainText('今天是第 14 天')
  const getting = page.waitForEvent('download')
  await tap(page, '导出内测记录')
  const file = await getting
  const raw = await readFile(await file.path(), 'utf8')
  const result = reportSchema.parse(JSON.parse(raw))
  expect(result.sample).toEqual(first?.sample)
  expect(result.available).toEqual([1])
  expect(result.closedDays).toBe(14)
  expect(result.days.find((d) => d.day === 7)?.active).toBe(true)
  expect(result.responses['1']).toEqual({ correct: true, assisted: false })
  expect(raw).not.toMatch(
    /山口|留学生|2027-|timezone|joined|Asia\/|hiyori\.v1|nickname|recording|answers/u,
  )
  await tap(page, '退出并清除记录', '确认退出并清除')
  await expect.poll(() => stored(page)).toBeNull()
  await page.reload()
  await expect(page.locator('.journal-start')).toBeVisible()
  const after = await progress(page)
  expect(after.cards['snapshot:reply:1']).toEqual(cue)
  expect(after.drafts['adventure:v1:1']).toEqual(before)
  expect(after.transfer?.['1'].first?.pick).toBe(1)
  expect(await stored(page)).toBeNull()
  expect(posts).toEqual([])
  expect(outside).toEqual([])
})
