import { expect, test } from '../observe'
import { readSources } from '../../scripts/parse'
import { clueKey, readClue } from '../../src/lib/closeReading'
import type { Profile } from '../../src/lib/profile'
const { courses } = readSources()
test.use({ isMobile: true, hasTouch: true, screenshot: 'off' })
for (const [width, height, day] of [
  [320, 568, 1],
  [390, 844, 100],
]) {
  test(
    '原文夹句 · ' + width + 'px，第' + day + '课首错后重开，订正不泄漏小测',
    async ({ page, context }) => {
      const d = courses[day - 1],
        key = clueKey(day)
      const click = (label: string) => page.getByRole('button', { name: label, exact: true }).tap()
      const saved = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
      await page.setViewportSize({ width, height })
      await page.goto('/#lesson/' + day + '/3')
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await expect(page.locator('.clue-entry')).toContainText(d.clue.prompt)
      await expect(page.locator('.main-wrap')).not.toContainText(d.quiz[0].prompt)
      await click('夹一句原文')
      const fragments = page.locator('.clue-fragment')
      await expect(fragments).toHaveCount(4)
      await expect(fragments.locator('span:last-child')).toHaveText(d.clue.choices)
      await expect(page.getByRole('button', { name: '核对依据' })).toBeDisabled()
      const wrong = (d.clue.correct + 1) % 4
      await fragments.nth(wrong).tap()
      await page.reload()
      await expect(fragments.nth(wrong)).toHaveAttribute('aria-pressed', 'true')
      await click('核对依据')
      await expect(page.locator('.clue-report')).toContainText(d.clue.why)
      await expect.poll(async () => (await saved()).mistakes[key]?.solved).toBe(false)
      await context.setOffline(true)
      try {
        await page.reload()
        await click('再夹一次')
        await fragments.nth(d.clue.correct).tap()
        await click('核对依据')
        await expect(page.locator('.clue-report')).toContainText('这次夹对了')
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
        await click('进入写作')
        await expect(page.locator('.writing-tabs')).toBeVisible()
        await expect.poll(async () => (await saved()).mistakes[key]?.solved).toBe(true)
        const p = await saved()
        expect(p.steps[day]).toEqual(['精读'])
        expect(p.drafts['quiz:' + day + ':0']).toBeUndefined()
        expect(p.domains?.quiz?.[day + ':0']).toBeUndefined()
        expect(readClue(p, d).first).toBe(wrong)
        await page.goto('/#lesson/' + day + '/5')
        await expect(page.locator('.question-card')).toContainText(d.quiz[0].prompt)
        await expect(page.locator('.answer[aria-pressed=true]')).toHaveCount(0)
      } finally {
        await context.setOffline(false)
      }
    },
  )
}

test('日课语法 · 小屏首答错误后刷新再订正。知识点仍待复习，小测可以完成', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const d = courses[2]
  const state = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
  const answer = (text: string) =>
    page
      .locator('.question-card .answer')
      .filter({ has: page.getByText(text, { exact: true }) })
      .tap()
  const click = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await page.goto('/#lesson/3/5')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await answer(d.quiz[0].answers[0])
  await click('下一项')
  await answer(d.quiz[1].answers[1])
  await expect(page.locator('.feedback')).toContainText('再辨一遍')
  const id = '3:1'
  await expect.poll(async () => (await state()).domains?.quiz?.[id]?.first).toBe(1)
  const initial = (await state()).knowledge!.nodes
  const node = Object.values(initial).find((n) => n.type === 'grammar')
  expect(node).toMatchObject({ first: 'miss', weak: true, correct: 0, memory: { reps: 1 } })
  await context.setOffline(true)
  try {
    await click('再答一次')
    await page.reload()
    await expect(page.locator('.question-card')).toContainText(d.quiz[1].prompt)
    await expect(page.locator('.question-card .feedback')).toHaveCount(0)
    await expect(page.locator('.answer[aria-pressed=true]')).toHaveCount(0)
    await answer(d.quiz[1].answers[0])
    await expect(page.locator('.feedback.ok')).toContainText('已订正')
    await click('下一项')
    await answer(d.quiz[2].answers[0])
    await expect(page.locator('.lesson-finish')).toBeVisible()
    await page.reload()
    await expect(page.locator('.lesson-finish')).toBeVisible()
    const after = await state()
    expect(after.steps[3]).toContain('小测')
    expect(after.domains?.quiz?.[id]).toEqual({ first: 1, answer: 0 })
    expect(after.drafts['quiz:3:1']).toBeUndefined()
    expect(after.knowledge!.nodes).toEqual(initial)
    expect(after.mistakes['d3-1'].solved).toBe(true)
    expect(after.scores).toHaveLength(0)
  } finally {
    await context.setOffline(false)
  }
})

test('两个标签提交同一份日课的不同选择，只有第一次有效，另一页不能把订正算成首答', async ({
  page,
  context,
}) => {
  const d = courses[2]
  const other = await context.newPage()
  const choose = (tab: typeof page, n: number) =>
    tab
      .locator('.answer')
      .filter({ has: tab.getByText(d.quiz[1].answers[n], { exact: true }) })
      .tap()
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
  await page.goto('/#lesson/3/5')
  await page.locator('.segments button').filter({ hasText: '语法' }).tap()
  await expect.poll(async () => (await saved()).drafts?.['position:3:quiz']).toBe('1')
  await other.goto('/#lesson/3/5')
  await expect(other.locator('.question-card')).toContainText(d.quiz[1].prompt)
  await page.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request(
          'hiyori.v1',
          () =>
            new Promise<void>((release) => {
              Object.assign(window, { releaseQuiz: release })
              held()
            }),
        )
      }),
  )
  try {
    await choose(page, 1)
    await choose(other, 0)
  } finally {
    await page.evaluate(() =>
      (window as Window & typeof globalThis & { releaseQuiz: () => void }).releaseQuiz(),
    )
  }
  await expect(page.locator('.feedback')).toContainText('再辨一遍')
  await expect(other.locator('.feedback')).toContainText('再辨一遍')
  const record = await saved()
  expect(record.domains?.quiz?.['3:1']).toEqual({ first: 1, answer: 1 })
  expect(record.log.filter((e) => e.id === 'daily:d3-1')).toHaveLength(1)
  expect(record.awards['daily:d3-1']).toBeUndefined()
  expect(record.mistakes['d3-1'].solved).toBe(false)
  await other.close()
})
