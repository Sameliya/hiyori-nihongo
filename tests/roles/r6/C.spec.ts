import { test, expect, record } from '../../observe'
test('C 生的せい与なま要有不同的提问语境，不能出现同面异答的汉字卡', async ({ page }) => {
  for (const n of [1, 41]) {
    await page.goto('/#lesson/' + n + '/0')
    await expect(page.getByLabel('跳转课程')).toHaveValue(String(n))
    await page.getByRole('button', { name: /学完新知/ }).click()
  }
  await page.getByRole('button', { name: '智能复习', exact: true }).first().click()
  await page.getByRole('button', { name: '汉字', exact: true }).click()
  const entries = await page.locator('.schedule b').allInnerTexts()
  await record(page, 'C6-kanji', { entries })
  expect(entries.length).toBe(2)
  expect.soft(new Set(entries).size).toBe(2)
  expect.soft(entries.join('')).toMatch(/生放送|なま|生野菜/)
})
