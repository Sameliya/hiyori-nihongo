import { test, expect, record } from '../../observe'
import { readSources } from '../../../scripts/parse'
test('B 长文遗漏限定表达、未回应旁注，书面表达要给可定位的反馈', async ({ page }) => {
  const day = readSources().courses[94]
  await page.goto('/#lesson/95/4')
  await page.getByRole('button', { name: '作文', exact: true }).click()
  const entry = page.getByLabel('在这里写下你的作文')
  const revision = day.essay[2].replace('しないまでも', 'する必要はないが')
  await entry.fill(revision)
  await page.getByRole('button', { name: '提交作文' }).click()
  const feedback = await page.locator('.correction .feedback').innerText()
  await record(page, 'B3-D95-feedback', { feedback, task: day.essay[1] })
  expect.soft(feedback).toContain('ないまでも')
  expect.soft(feedback).toMatch(/旁注|注记|注释|注解/)
  await entry.fill(day.essay[2])
  await page.getByRole('button', { name: '提交作文' }).click()
  await expect(page.locator('.correction .feedback')).toContainText('已完成形式检查')
})
