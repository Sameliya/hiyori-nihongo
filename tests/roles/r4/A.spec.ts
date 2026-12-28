import { test, expect, record } from '../../observe'
test('A 初次听写有按拍和单空支架，能从填一处过渡到完整句', async ({ page }) => {
  await page.goto('/#lesson/1/1')
  const main = page.locator('.unit')
  const available = await main.innerText()
  await record(page, 'A4-listening', { available })
  expect.soft(available).toContain('听写填空')
  if (available.includes('听写填空')) {
    await page.getByRole('button', { name: '听写填空', exact: true }).click()
    const gap = page.locator('.gap-sentence')
    const text = await gap.innerText()
    expect(text).toContain('＿')
    await main.locator('textarea').fill('ちがいます')
    await page.getByRole('button', { name: '检查填空' }).click()
    const reference = await main.locator('[data-gap-answer]').getAttribute('data-gap-answer')
    expect(reference).toBeTruthy()
    await main.locator('textarea').fill(reference!)
    await page.getByRole('button', { name: '检查填空' }).click()
    await expect(main).toContainText('拼写正确')
    await record(page, 'A4-filled', { reference })
    await page.getByRole('button', { name: '整句听写', exact: true }).click()
    await expect(main.locator('textarea')).toHaveValue('')
  }
})
