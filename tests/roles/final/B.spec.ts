import { test, expect, record } from '../../observe'
import plan from '../../../src/data/n1-timeline.json' with { type: 'json' }
test('B 用浏览器时钟遍历听解 30 个实际报题区间，确认界面自动跟随、选项与评分相符', async ({ page }) => {
  await page.clock.install()
  await page.goto('/#exam/N1')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  await click('开始限时考试')
  await click('提交本场')
  await click('确认交卷')
  await click('开始听解')
  await page.locator('.exam-page audio').waitFor({ state: 'attached' })
  const start = await page.evaluate(
    () => JSON.parse(localStorage['hiyori.v1']).attempts.N1.deadline - 3300000,
  )
  const seen = []
  for (const slot of plan.items) {
    const offset = (await page.evaluate(() => Date.now())) - start
    const jump = Math.floor(slot.answer * 1000 + 1500 - offset)
    if (jump > 0) await page.clock.fastForward(jump)
    await expect(page.locator('.numbers .current')).toHaveText(String(slot.index + 1))
    await page.locator('.answer-grid button').nth(slot.order.indexOf(0)).click()
    await expect(page.locator('.numbers .current')).toHaveClass(/filled/)
    seen.push(await page.locator('.numbers .current').innerText())
  }
  const msLeft = start + 3300000 - (await page.evaluate(() => Date.now()))
  await page.clock.fastForward(msLeft - 5000)
  await expect(page.getByTestId('score')).toHaveCount(0)
  await expect(page.locator('.track')).toContainText('检查答案')
  await expect(page.locator('.numbers .filled')).toHaveCount(30)
  await page.clock.fastForward(6000)
  await expect(page.getByTestId('score')).toHaveText('60 / 180')
  await expect(page.locator('.exam-block').filter({ hasText: '听解' })).toContainText('60 / 60')
  await record(page, 'B8-audio-stages', {
    mode: 'accelerated browser clock, other sections left unanswered',
    seen,
  })
})
