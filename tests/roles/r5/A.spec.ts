import { test, expect, record } from '../../observe'
test('A 初次点亮假名时手机上能看到奖励，重复同一题不刷经验', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#kana')
  const b = (s: string) => page.getByRole('button', { name: s, exact: true }).first()
  await b('测测记忆').click()
  await page.locator('.kana-choices').getByText('あ', { exact: true }).click()
  const userView = await page
    .locator('.notice:visible,.reward:visible,.earned:visible,.kana-quiz .feedback')
    .allInnerTexts()
  await record(page, 'A5-start', { userView })
  expect.soft(userView.join('')).toMatch(/5\s*XP|经验.*5/)
  await page.reload()
  await b('测测记忆').click()
  await page.locator('.kana-choices').getByText('あ', { exact: true }).click()
  await b('个人菜单').click()
  await page
    .locator('.profile-pop')
    .getByText(/成长报告/)
    .click()
  await expect(page.locator('dialog')).toContainText('5 XP')
})
