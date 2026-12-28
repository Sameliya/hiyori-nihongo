import { test, expect, artifact, record } from '../observe'
import { writeFileSync } from 'node:fs'
import { useLibrary, questionPool, bossDays, routes } from '../../src/lib/course'
import { grade } from '../../src/lib/exam'
import { readSources } from '../../scripts/parse'
import type { Profile } from '../../src/lib/profile'
useLibrary(readSources())

for (const id of [...routes.map((r) => r.level), ...bossDays.map((d) => 'boss' + d)]) {
  test(id + ' 逐题浏览、选择、交卷与分项解析', async ({ page }) => {
    const qs = questionPool(id)
    await page.goto('/#exam/' + id)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
    await click('自由练习')
    const evidence: string[] = []
    const selected: number[] = []
    let changed = false
    for (let i = 0; i < qs.length; i++) {
      const card = page.locator('.question-card')
      const choice = card.locator('.answer')
      const key = await card.locator('h3').innerText()
      const labels = await choice.locator('span').allTextContents()
      expect(labels.length).toBe(qs[i].answers.length)
      const match = labels.findIndex((t) => t === qs[i].answers[0])
      const position = match < 0 ? i % labels.length : i % 6 === 4 ? (match + 1) % labels.length : match
      await choice.nth(position).click()
      await expect(choice.nth(position)).toHaveAttribute('aria-pressed', 'true')
      selected.push(position)
      evidence.push(i + 1 + ' ' + key.slice(0, 38) + ' → ' + (position + 1) + ' ' + labels[position])
      if (!changed && qs[i].bank === '听力') {
        changed = true
        await click('播放听力')
        await expect(card.locator('button.sound')).toContainText('停止')
        await expect
          .poll(async () =>
            page.evaluate(
              () =>
                performance.getEntriesByType('resource').filter((r) => r.name.includes('/voice/')).length,
            ),
          )
          .toBeGreaterThan(0)
      }
      if (i === 2 && id === 'N1') {
        await click('标记回看')
        await page.reload()
        await expect(page.locator('.numbers .flagged')).toHaveCount(1)
        await expect(choice.nth(position)).toHaveAttribute('aria-pressed', 'true')
        expect(await choice.locator('span').allTextContents()).toEqual(labels)
      }
      await click(i === qs.length - 1 ? '检查并提交' : '下一题')
    }
    await expect(page.locator('dialog')).toContainText('0 题未作答')
    await click('确认交卷')
    await expect(page.getByTestId('score')).toBeVisible()
    const data: Profile = await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
    const score = data.scores[0]
    expect(score.sitting.answers.length).toBe(qs.length)
    expect(score.sitting.answers).not.toContain(-1)
    const g = grade(id, qs, score.sitting.answers)
    const answers = score.sitting.answers
    for (let i = 0; i < answers.length; i++)
      if (!evidence[i].includes('按播放顺序选择'))
        expect(evidence[i].endsWith(qs[i].answers[answers[i]])).toBe(true)
    expect(g.right + Object.keys(data.mistakes).length).toBe(qs.length)
    expect(g.score).toBe(score.score)
    expect(g.right).toBeGreaterThan(0)
    await expect(page.getByTestId('score')).toHaveText(g.score + ' / ' + g.perfect)
    await expect(page.locator('.feedback[role=status]')).toContainText(qs[0].why)
    const results = {
      id,
      submitted: answers.length,
      correct: g.right,
      points: g.score,
      parts: g.parts,
      missed: Object.keys(data.mistakes).length,
      positions: selected,
      evidence,
    }
    writeFileSync(artifact('exam-' + id + '.json'), JSON.stringify(results, null, 2))
    if (id === 'N1') await record(page, 'core-N1-results', results)
  })
}
test('N1 限时分场、刷新与倒计时到期', async ({ page }) => {
  await page.clock.install()
  await page.goto('/#exam/N1')
  await page.getByRole('button', { name: '开始限时考试' }).click()
  await page.locator('.answer').first().click()
  await expect(page.locator('.clock')).toContainText(/1(09|10):/)
  await page.clock.fastForward(111 * 60 * 1000)
  await expect(page.getByText('上一场已交卷，休息一下')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '开始听解' }).click()
  await expect(page.locator('.numbers button')).toHaveCount(30)
  await expect(page.locator('.clock')).toContainText(/5(4|5):/)
  await page.clock.fastForward(56 * 60 * 1000)
  await expect(page.getByTestId('score')).toBeVisible()
  await expect(page.locator('.feedback').first()).toContainText('优先补强')
})
