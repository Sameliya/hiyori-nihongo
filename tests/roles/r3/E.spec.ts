import { test, expect, record } from '../../observe'
test('E 复制无关日语不能通过高级作文和口语的全项检查', async ({ page }) => {
  const body =
    '公園の向こうに図書館があります。入口の赤いポストの前で、昨日の朝、友達に会いました。古い喫茶店でコーヒーを飲みながら、夏休みの計画について話しました。海に行くことにしましたが、帰りに駅前でお土産を買ってから祖父の家へ行くつもりです。弟は友達と山へ行き、夜は庭で一緒に花火をするそうです。早く夏休みになってほしいです。'
  for (const [day, step, name] of [
    [95, 4, '作文'],
    [61, 2, '复述'],
  ] as const) {
    await page.goto('/#lesson/' + day + '/' + step)
    if (step === 4) await page.getByRole('button', { name: '作文', exact: true }).click()
    await page.getByLabel('在这里写下你的' + name).fill(body)
    await page.getByRole('button', { name: '提交' + name }).click()
    const msg = await page.locator('.correction .feedback').innerText()
    await record(page, 'E3-irrelevant-' + day, { msg })
    expect.soft(msg).toMatch(/任务线索|信息点|任务要点/)
    expect.soft(msg).not.toContain('已完成形式检查')
  }
})
