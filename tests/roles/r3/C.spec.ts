import { test, expect, record } from '../../observe'
test('C 措辞相似的接续不应放行，条件と、次第和日语程度构式', async ({ page }) => {
  const pairs = [
    [26, '仕事をするときに使います。', 'このボタンを押すと、切符が出ます。'],
    [63, '来月の旅行の行き先は天候次第だ。', '書類が届き次第、担当者がご連絡します。'],
    [58, '「多ければ多いほど」は今日の文法です。', '字が大きければ大きいほど読みやすい。'],
    [
      95,
      'ないまでも、お茶を飲みたいと思います。',
      '全員は参加できないまでも、各部署から一人は参加してほしい。',
    ],
  ] as const
  for (const [n, bad, good] of pairs) {
    await page.goto('/#lesson/' + n + '/4')
    await page.getByRole('button', { name: '造句', exact: true }).click()
    for (const s of [bad, good]) {
      await page.getByLabel('在这里写下你的造句').fill(s)
      await page.getByRole('button', { name: '提交造句' }).click()
      const msg = await page.locator('.correction .feedback').innerText()
      if (s === bad) await record(page, 'C3-lesson-' + n, { s, msg })
      expect.soft(msg, s).toContain(s === bad ? '建议修改' : '已完成形式检查')
    }
  }
})
