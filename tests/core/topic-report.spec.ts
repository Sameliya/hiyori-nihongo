import { test, expect } from '../observe'
import { coaching } from '../../content/repair'
import { readSources } from '../../scripts/parse'
import { reservePaper } from '../../scripts/reserve'
import { fresh } from '../../src/lib/profile'
import { putPaper, useLibrary } from '../../src/lib/course'
import { newSitting, updateExam } from '../../src/lib/seats'

// Isolated test fixture. Create two properly submitted papers via the same
// state transitions as the UI, separated by more than one full day.
function history() {
  useLibrary(readSources())
  putPaper('N1B', reservePaper('N1B'))
  putPaper('N1C', reservePaper('N1C'))
  const p = fresh()
  const start = Date.UTC(2026, 2, 3)
  for (const [id, at, wrong] of [
    ['N1B', start, [1, 2, 4, 71]],
    ['N1C', start + 172800000, [5, 6, 90]],
  ] as const) {
    const a = newSitting(id, true, at)
    p.attempts[id] = a
    a.answers.fill(0)
    for (const n of wrong) a.answers[n - 1] = 1
    updateExam(p, id, at + 110 * 60000)
    a.played = Array.from({ length: 30 }, (_, i) => 71 + i)
    a.break = false
    a.deadline = at + 165 * 60000
    updateExam(p, id, a.deadline)
  }
  return p
}

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, screenshot: 'off' })
test('两次首卷按实际题型对照，三题一组交错订正，重看不漂移', async ({ page, baseURL }) => {
  const seed = history()
  await page.addInitScript(
    ({ base, raw }) => {
      if (location.origin === new URL(base).origin && !localStorage.getItem('hiyori.v1'))
        localStorage.setItem('hiyori.v1', raw)
    },
    { base: baseURL!, raw: JSON.stringify(seed) },
  )
  await page.goto('/#readiness')
  const report = page.locator('.score-diary')
  await expect(report.locator('table tbody tr')).toHaveCount(4)
  await expect(report.locator('table thead th')).toHaveText(['分项', 'N1 B 卷', 'N1 C 卷', '变化'])
  await expect(report.locator('table tbody tr').first().locator('td')).toHaveText([
    '22/25',
    '23/25',
    '+1',
  ])
  await expect(report.locator('.focus-drill').first()).toContainText('共 12 题，错 5 题')
  await report.locator('summary').tap()
  await expect(report.locator('details > div')).toHaveCount(18)
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  await page.locator('.next-practice .btn').tap()
  for (const [id, n, step] of [
    ['N1B', 1, 1],
    ['N1C', 5, 2],
    ['N1B', 2, 3],
  ] as const) {
    await expect(page).toHaveURL('/#revisit/' + id + '/' + n + '/set-' + step)
    await expect(page.locator('.study-log header')).toContainText('本组第 ' + step + ' 题')
    const q = coaching[id][n - 1]
    if (!('choices' in q)) throw new Error('Unexpected comprehension item')
    await page.locator('.trial-options button').filter({ hasText: q.choices[q.correct] }).tap()
    const next = page.getByRole('button', {
      name: ['下一题（N1 C 卷 第 5 题）', '下一题（N1 B 卷 第 2 题）', '返回备考记录'][step - 1],
      exact: true,
    })
    await expect(next).toBeVisible()
    if (step === 2) await page.reload()
    await next.tap()
  }
  await expect(page).toHaveURL('/#readiness')
  const first = report.locator('.focus-drill').first()
  await expect(first).toContainText('共 12 题，错 5 题')
  await expect(first.getByRole('button')).toContainText('练 2 道汉字读音')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!).scores)).toEqual(
    seed.scores,
  )
})
