import { test, expect, record } from '../../observe'
test('B N1 同名读解和听解「综合理解」弱项须分开，错题回看不能混组', async ({ page }) => {
  await page.goto('/#exam/N1')
  const b = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await b('自由练习').click()
  for (const i of [63, 64, 65, 99, 100, 101]) {
    await b('跳至第 ' + i + ' 题').click()
    await expect(page.locator('.question-card .badge')).toHaveText('综合理解')
    await page.locator('.answer').first().click()
  }
  await b('交卷').click()
  await b('确认交卷').click()
  const select = page.getByLabel('解析筛选')
  await select.waitFor()
  const groups = (await select.locator('option').allTextContents()).filter((t) => t.includes('综合理解'))
  await record(page, 'B2-groups', { groups })
  expect.soft(groups.length).toBe(2)
  for (const g of groups) {
    await select.selectOption({ label: g })
    expect.soft(await page.locator('.numbers button').count()).toBe(3)
  }
})
