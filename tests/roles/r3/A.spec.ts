import { test, expect, record } from '../../observe'
test('A 不能混淆指示词里面的の和名词间的の，存在句不能由进行时顶替', async ({ page }) => {
  for (const [day, bad, good] of [
    [3, 'このホテルは古いです。', 'これは母のかばんです。'],
    [4, '学校に行っています。', '学校の前に図書館があります。'],
    [1, '私は学生をです。', '私は学生です。'],
  ] as const) {
    await page.goto('/#lesson/' + day + '/4')
    await page.getByLabel('跳转课程').waitFor()
    await page.getByRole('button', { name: '造句', exact: true }).click()
    const input = page.getByLabel('在这里写下你的造句')
    for (const value of [bad, good]) {
      await input.fill(value)
      await page.getByRole('button', { name: '提交造句' }).click()
      const msg = await page.locator('.correction .feedback').innerText()
      await record(page, 'A3-day' + day + '-' + (value === bad ? 'reject' : 'accept'), { value, msg })
      expect.soft(msg).toContain(value === bad ? '建议修改' : '已完成形式检查')
    }
  }
})
