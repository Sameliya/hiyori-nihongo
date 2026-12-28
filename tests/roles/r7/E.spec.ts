import { test, expect, record } from '../../observe'
test('E 限时听解遇刷新，只能续听，不能从头反复听同一题', async ({ page }) => {
  const b = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await page.goto('/#exam/N1')
  await b('开始限时考试').click()
  await b('提交本场').click()
  await b('确认交卷').click()
  await b('开始听解').click()
  const player = page.locator('.exam-page audio')
  await page.getByLabel('跳至第 72 题').waitFor()
  if (await player.count()) {
    await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.4)
  } else {
    await b('播放听力').click()
    await expect(page.locator('.sound')).toContainText('播放中')
  }
  await page.reload()
  await page.getByLabel('跳至第 72 题').waitFor()
  const after = await page.locator('.exam-page').innerText()
  await record(page, 'E7-resume', { after })
  expect.soft(await b('播放听力').count()).toBe(0)
  if (await player.count()) {
    if (await b('继续收听').isVisible()) await b('继续收听').click()
    await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.4)
    const t = await player.evaluate((a: HTMLAudioElement) => a.currentTime)
    await b('跳至第 85 题').click()
    expect(await player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThanOrEqual(t - 0.02)
    await record(page, 'E7-clock-lock', { t })
  }
})
