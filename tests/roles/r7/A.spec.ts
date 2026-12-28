import { test, expect, record } from '../../observe'
test('A 在启用限时听力前可试听日语并检查音量', async ({ page }) => {
  await page.goto('/#exam/N1')
  await page.getByRole('button', { name: '开始限时考试' }).waitFor()
  const testAudio = page.getByRole('button', { name: '考前试音' })
  await record(page, 'A7-audio-check')
  expect.soft(await testAudio.count()).toBe(1)
  if (await testAudio.count()) {
    await testAudio.click()
    await expect(page.locator('.sound.active')).toHaveCount(1)
    await page.getByRole('button', { name: '停止播放' }).click()
  }
})
