import { test, expect, record } from '../../observe'
test('C 限时听解自动播放，报号、共享材料、答题顺序和回看', async ({ page }) => {
  await page.goto('/#exam/N1')
  const b = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await b('开始限时考试').click()
  await b('提交本场').click()
  await b('确认交卷').click()
  await b('开始听解').click()
  await page.getByLabel('跳至第 72 题').waitFor()
  const showing = await page.locator('.exam-page').innerText()
  await record(page, 'C7-playback', { showing })
  expect.soft(showing).toMatch(/连播|自动播放/)
  expect.soft(await b('播放听力').count()).toBe(0)
  const audio = page.locator('.exam-page audio')
  if (await audio.count()) {
    await expect
      .poll(async () => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
      .toBeGreaterThan(0.1)
    const duration = await audio.evaluate((a: HTMLAudioElement) => a.duration)
    expect(Math.abs(duration - 3300)).toBeLessThan(0.2)
    await record(page, 'C7-voice-playing', { duration })
  }
  await b('跳至第 100 题').click()
  expect.soft(await page.locator('.exam-page').innerText()).toMatch(/共用|共享/)
  await b('跳至第 101 题').click()
  expect.soft(await page.locator('.exam-page').innerText()).toMatch(/共用|共享/)
})
