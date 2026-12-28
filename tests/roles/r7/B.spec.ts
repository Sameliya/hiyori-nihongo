import { test, expect, record } from '../../observe'
test('B N1 读解各题型篇幅、对读与检索的有效信息密度', async ({ page }) => {
  await page.goto('/#exam/N1')
  await page.getByRole('button', { name: '自由练习' }).click()
  const stats = []
  for (const [number, target] of [
    [46, 200],
    [47, 200],
    [48, 200],
    [49, 200],
    [50, 500],
    [53, 500],
    [56, 500],
    [59, 1000],
    [63, 600],
    [66, 1000],
    [70, 700],
  ]) {
    await page.getByLabel('跳至第 ' + number + ' 题', { exact: true }).click()
    const passage = await page.locator('.passage').innerText()
    const size = passage.replace(/\s/g, '').length
    stats.push({ number, target, size })
    if ([59, 63, 70].includes(number)) await record(page, 'B7-article-' + number, { stats })
    expect.soft(size, number + ' 实际长度 ' + size).toBeGreaterThanOrEqual(target * 0.9)
    if (number === 70) expect.soft(passage.split('■').length).toBeGreaterThanOrEqual(6)
  }
})
