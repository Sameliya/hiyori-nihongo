import { test, expect, record } from '../../observe'
test('D 语法手册返回训练后保留筛选，能先辨析再造句', async ({ page }) => {
  await page.goto('/#lesson/22/0')
  const before = await page.locator('.grammar-block').innerText()
  await record(page, 'D3-grammar', { before })
  expect.soft(before).toContain('辨析挑战')
  if (before.includes('辨析挑战')) {
    await page.getByRole('button', { name: '辨析挑战', exact: true }).click()
    await page.locator('.contrast-options button').first().click()
    await expect(page.locator('.contrast-feedback')).toBeVisible()
    await record(page, 'D3-contrast-detail')
  }
  await page.getByRole('button', { name: '工具箱', exact: true }).first().click()
  await page.getByRole('button', { name: /语法手册/ }).click()
  await page.getByLabel('语法级别').selectOption('N4')
  await page.getByLabel('检索语法').fill('授受')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /语法手册/ }).click()
  await record(page, 'D3-return')
  expect.soft(await page.getByLabel('语法级别').inputValue()).toBe('N4')
  expect.soft(await page.getByLabel('检索语法').inputValue()).toBe('授受')
})
