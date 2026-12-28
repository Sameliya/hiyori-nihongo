import { test, expect, record } from '../../observe'
test('C 同音异调，从听觉识别而非提前读到汉字；核对录音自查项目', async ({ page }) => {
  await page.goto('/#lesson/61/2')
  const b = (name: string) => page.getByRole('button', { name, exact: true }).first()
  const speaking = await page.locator('.unit').innerText()
  await record(page, 'C4-shadow', { speaking })
  expect.soft(speaking).toContain('自查清单')
  await b('工具箱').click()
  await page.getByRole('button', { name: /发音与跟读/ }).click()
  const body = await page.getByRole('dialog').innerText()
  await record(page, 'C4-mora', { body })
  expect.soft(body).toContain('听辨调型')
  if (body.includes('听辨调型')) {
    await b('听辨调型').click()
    await b('播放挑战').click()
    await page.locator('.tone-options button').first().click()
    await expect(page.locator('dialog .tone-result')).toContainText('拍')
    await record(page, 'C4-tone')
  }
})
