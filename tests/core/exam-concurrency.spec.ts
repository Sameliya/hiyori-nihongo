import type { Page } from '@playwright/test'
import { expect, test } from '../observe'
import type { Profile } from '../../src/lib/profile'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 }, screenshot: 'off' })

const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const waiting = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('hiyori.v1.pending.')))
type WithLock = Window & { releaseStore?: () => void }
async function occupy(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((ready) => {
        void navigator.locks.request(
          'hiyori.v1',
          () =>
            new Promise<void>((release) => {
              ;(window as WithLock).releaseStore = release
              ready()
            }),
        )
      }),
  )
}
const release = (page: Page) => page.evaluate(() => (window as WithLock).releaseStore?.())

test('两个手机标签交错交卷和点选，成绩仅保存一次，旧待写答案不锁住存档', async ({ page, context }) => {
  await page.goto('/#exam/N1B')
  await tap(page, '自由练习')
  await page.locator('.answer').first().tap()
  await expect.poll(async () => (await read(page)).attempts?.N1B?.answers[0]).toBeGreaterThanOrEqual(0)
  const answer = (await read(page)).attempts.N1B.answers[0]
  const other = await context.newPage()
  await other.goto('/#exam/N1B')
  await tap(other, '下一题')
  await expect(page.locator('.exam-layout')).toContainText('第 2/101 题')
  await tap(page, '交卷')
  await occupy(page)
  try {
    await tap(page, '确认交卷')
    await other.locator('.answer').first().tap()
    await expect(other.locator('.answer').first()).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => waiting(other)).not.toEqual([])
  } finally {
    await release(page)
  }
  await expect(page).toHaveURL(/#result\/N1B\//)
  await expect.poll(() => waiting(page)).toEqual([])
  await expect(other.getByRole('button', { name: '自由练习', exact: true })).toBeVisible()
  await expect(other.locator('button.exam-block')).toContainText(
    /\d{4}年\d{1,2}月\d{1,2}日.+（自由练习）/,
  )
  await other.close()
  const initial = await read(page)
  expect(initial.scores).toHaveLength(1)
  expect(initial.attempts.N1B).toBeUndefined()
  expect(initial.scores[0].sitting.answers[0]).toBe(answer)
  // Simulate upgrading a profile with the late write-ahead record of a
  // pre-guard release and a separate, valid pending edit of the same profile.
  await page.evaluate((created) => {
    const op = (path: (string | number)[], value: string | number) =>
      JSON.stringify({
        created,
        patches: [{ op: 'replace', path, value }],
      })
    localStorage.setItem('hiyori.v1.pending.001', op(['attempts', 'N1B', 'answers', 0], 3))
    localStorage.setItem('hiyori.v1.pending.002', op(['name'], '夏目'))
  }, initial.created)
  await page.reload()
  await expect(page.getByRole('heading', { name: /成绩单/ })).toBeVisible()
  await expect.poll(() => waiting(page)).toEqual([])
  const latest = await read(page)
  expect(latest.name).toBe('夏目')
  expect(latest.scores).toEqual(initial.scores)
  await expect(page.getByText(/当前暂停写入/)).toHaveCount(0)
  await page.goto('/#exam/N1B')
  await tap(page, '自由练习')
  await expect(page.locator('.answer[aria-pressed="true"]')).toHaveCount(0)
  await page.locator('.answer').nth(1).tap()
  await expect.poll(async () => (await read(page)).attempts.N1B.answers[0]).toBeGreaterThanOrEqual(0)
  expect((await read(page)).scores).toHaveLength(1)
})

test('两页同时结束笔试与开始听解，不能跳过下一场或覆盖首个计时点', async ({ page, context }) => {
  await page.goto('/#exam/N1C')
  await tap(page, '开始限时作答')
  await expect(page.locator('.clock')).toBeVisible()
  const second = await context.newPage()
  await second.goto('/#exam/N1C')
  for (const tab of [page, second]) await tap(tab, '提交本场')
  await occupy(page)
  try {
    for (const tab of [page, second]) await tap(tab, '确认交卷')
  } finally {
    await release(page)
  }
  for (const tab of [page, second]) await expect(tab.getByText('场间休息')).toBeVisible()
  await occupy(page)
  try {
    for (const tab of [page, second]) await tap(tab, '开始听解')
  } finally {
    await release(page)
  }
  for (const tab of [page, second]) await expect(tab.locator('.track')).toBeVisible()
  await expect.poll(() => waiting(page)).toEqual([])
  const saved = await read(page)
  expect(saved.scores).toHaveLength(0)
  expect(saved.attempts.N1C).toMatchObject({ stage: 1, break: false, index: 71 })
  expect(saved.attempts.N1C.deadline).toBe((await read(second)).attempts.N1C.deadline)
})

// Put a third lock request between the submission and the optimistic tap.
// The submitter consumes the tap while the editing tab cannot run its own
// queued flush. Seeing the published score must not require the latter lock.
test('交卷已合并另一页的点选，等待写锁的旧页也要直接显示交卷结果', async ({ page, context }) => {
  await page.goto('/#exam/N1B')
  await tap(page, '自由练习')
  await page.locator('.answer').first().waitFor()
  const other = await context.newPage()
  await other.goto('/#exam/N1B')
  await other.locator('.answer').first().waitFor()
  await occupy(page)
  let waitingForGate: Promise<void> | undefined
  try {
    await tap(page, '交卷')
    await tap(page, '确认交卷')
    waitingForGate = occupy(other)
    await other.locator('.answer').first().tap()
    await expect.poll(() => waiting(other)).not.toEqual([])
    const selected = (await other.locator('.answer span').first().innerText()).trim()
    await release(page)
    await waitingForGate
    await expect(page).toHaveURL(/#result\/N1B\//)
    await expect.poll(() => waiting(other)).toEqual([])
    await expect.poll(async () => (await read(other)).scores?.length).toBe(1)
    const saved = await read(page)
    expect(saved.scores[0].sitting.answers[0]).toBeGreaterThanOrEqual(0)
    expect(saved.attempts.N1B).toBeUndefined()
    expect((await read(other)).scores).toEqual(saved.scores)
    await expect(other.getByRole('button', { name: '自由练习', exact: true })).toBeVisible()
    const fresh = await context.newPage()
    await fresh.goto(page.url())
    await expect(fresh.getByTestId('score')).toBeVisible()
    await expect(fresh.locator('.question-card .answer[aria-pressed=true]')).toContainText(selected)
    expect((await read(fresh)).scores).toEqual(saved.scores)
  } finally {
    await release(page)
    await release(other)
  }
})

test('重新打开先等点选再续听，旧音轨不拼接新证据，答题与计时保留', async ({ page }) => {
  await page.goto('/#exam/N1B')
  await tap(page, '开始限时作答')
  await tap(page, '提交本场')
  await tap(page, '确认交卷')
  await tap(page, '开始听解')
  await expect(page.locator('.track')).toBeVisible()
  // In WebKit the loading line can disappear between touchstart and touchend.
  // Tap only once the track has settled, and verify the actual option changed.
  await expect(page.locator('.track')).not.toContainText('正在加载录音')
  const started = (await read(page)).attempts.N1B
  expect(started.track).toMatch(/^voice\/n1b-listening-[a-f0-9]+\.mp3$/)
  const firstOption = page.locator('.answer').first()
  await firstOption.evaluate(async (element) => {
    await document.fonts.ready
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  await expect(firstOption).toBeInViewport({ ratio: 0.95 })
  await firstOption.tap()
  await expect(firstOption).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await read(page)).attempts.N1B.answers[71]).toBeGreaterThanOrEqual(0)
  const answer = (await read(page)).attempts.N1B.answers[71]
  await page.reload()
  const resume = page.getByRole('button', { name: '继续收听' })
  await expect(resume).toBeVisible()
  await expect(page.locator('.track audio')).toHaveJSProperty('paused', true)
  await expect(page.getByText('听解录音已更新。', { exact: false })).toHaveCount(0)
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('hiyori.v1')!)
    delete p.attempts.N1B.track
    p.attempts.N1B.played = [71]
    localStorage.setItem('hiyori.v1', JSON.stringify(p))
  })
  await page.reload()
  await expect(resume).toBeVisible()
  await expect(page.getByText('听解录音已更新。', { exact: false })).toBeVisible()
  await expect(page.locator('.track audio')).toHaveJSProperty('paused', true)
  const saved = (await read(page)).attempts.N1B
  expect(saved.answers[71]).toEqual(answer)
  expect(saved.deadline).toEqual(started.deadline)
  await tap(page, '交卷')
  await tap(page, '确认交卷')
  await expect(page.getByText('作答期间听解录音有更新', { exact: false })).toBeVisible()
  const result = (await read(page)).scores[0]
  expect(result.sitting.trackChanged).toEqual(true)
  expect(result.sitting.played).toEqual([71])
  expect(result.sitting.answers[71]).toEqual(answer)
  expect(result.passed).toBe(false)
})
