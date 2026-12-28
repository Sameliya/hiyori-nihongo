import { test, expect, record } from '../../observe'
test('B 复习 N1 读解错题时不泄露答案，且不必另开页面翻原材料', async ({ page }) => {
  await page.goto('/#lesson/95/5')
  const a = page.locator('.answer').filter({ hasNotText: /同じ間にも複数/ })
  await a.first().click()
  await expect(page.locator('.question-card .feedback')).toContainText('再辨一遍')
  await page.getByRole('button', { name: '智能复习', exact: true }).first().click()
  await page.getByRole('button', { name: /开始复习/ }).click()
  const card = page.locator('.review-card')
  await expect(card).toBeVisible()
  const text = await card.innerText()
  await record(page, 'B6-card', { text })
  expect.soft(text).toMatch(/原文|材料|十一秒/)
  expect.soft(text).not.toContain('同じ間にも複数')
  if (text.includes('查看材料')) {
    await card.getByText('查看材料', { exact: true }).click()
    await expect(card).toContainText('十一秒')
  }
  await page.getByRole('button', { name: '显示答案' }).click()
  await expect(card).toContainText('同じ間にも複数')
})
