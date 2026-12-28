import { test, expect, record } from '../../observe'
test('B 车票、日课、原文和写作保留同一道口述史问题', async ({ page }) => {
  await page.goto('/#map/95')
  await expect(page.locator('.ticket-goal')).toContainText('十一秒')
  await expect(page.locator('.ticket-goal')).toContainText('旁注')
  await page.getByRole('button', { name: '开始学习' }).click()
  await expect(page.locator('.lesson-heading')).toContainText('十一秒')
  await page.locator('.lesson-path').getByText('分级精读').click()
  await expect(
    page
      .locator('.reading rt')
      .filter({ hasText: /^じゅういち$/ })
      .first(),
  ).toBeVisible()
  await expect(
    page
      .locator('.reading rt')
      .filter({ hasText: /^びょう$/ })
      .first(),
  ).toBeVisible()
  await page.getByRole('button', { name: '注音开', exact: true }).click()
  await expect(page.locator('.reading rt')).toHaveCount(0)
  await expect(page.locator('.reading')).toContainText('十一秒')
  await page.getByRole('button', { name: '点亮全句' }).click()
  await expect(page.locator('.parsed .lit')).toHaveCount(13)
  await page.locator('.lesson-path').getByText('主动写作').click()
  await page.locator('.writing-tabs').getByText('作文', { exact: true }).click()
  await expect(page.locator('.unit')).toContainText('旁注')
  await record(page, 'B11-context')
})
