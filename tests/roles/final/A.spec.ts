import { test, expect, record } from '../../observe'
test('A 零基础不用日语输入法，罗马音转写和半角片假名均能过听写', async ({ page }) => {
  await page.goto('/#lesson/1/1')
  const entry = page.locator('.jp-input textarea')
  await entry.fill('watashiharindesu')
  await page.locator('.jp-input').getByText('平假名', { exact: true }).click()
  await expect(entry).toHaveValue('わたしはりんです')
  await page.getByRole('button', { name: '提交听写', exact: true }).click()
  await expect(page.locator('.unit .feedback.ok')).toContainText('拼写正确')
  await entry.fill('ﾜﾀｼﾊﾘﾝﾃﾞｽ｡')
  await page.getByRole('button', { name: '提交听写', exact: true }).click()
  await expect(page.locator('.unit .feedback.ok')).toContainText('拼写正确')
  await record(page, 'A8-kana-input', { converted: await entry.inputValue() })
  await page.getByRole('button', { name: '查词', exact: true }).click()
  for (const lookup of ['会社員', 'かいしゃいん', 'kaishain', '公司职员']) {
    await page.getByLabel('查词内容').fill(lookup)
    await expect(page.locator('.word-card strong').first()).toHaveText('会社員')
  }
})
