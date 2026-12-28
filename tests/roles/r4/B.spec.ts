import { test, expect, record } from '../../observe'
test('B 高阶自测和AI讲解必须携带正在分析的长句原文、片段及其语法作用', async ({ page }) => {
  const requests: string[] = []
  await page.route('https://qa.invalid/**', (route) => {
    const params = route.request().postDataJSON()
    requests.push(JSON.stringify(params.messages))
    return route.fulfill({
      json: { choices: [{ message: { content: '今回の主節を確認しましょう。' } }] },
    })
  })
  const btn = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await page.goto('/#lesson/95/3')
  await btn('设置').click()
  await page.getByLabel('Base URL').fill('https://qa.invalid/v1')
  await page.getByLabel('日常模型 Model').fill('sample-judge')
  await btn('保存设置').click()
  await page.getByText(/已保存到此浏览器/).waitFor()
  await btn('关闭').click()
  const chunk = page.locator('.parsed button').nth(12)
  await chunk.click()
  const original = await chunk.innerText()
  const area = await page.locator('.breakdown').innerText()
  await record(page, 'B4-clause', { original, area })
  expect.soft(area).toContain('主干自测')
  if (area.includes('主干自测')) {
    await btn('主干自测').click()
    await page.locator('.parsed button').first().click()
    await expect(page.locator('.breakdown')).toContainText('再找')
    await chunk.click()
    await expect(page.locator('.breakdown')).toContainText('找到了')
    await record(page, 'B4-active-clause')
  }
  if (area.includes('讲解此段')) await btn('讲解此段').click()
  else await btn('伴学讲解').click()
  await page.locator('dialog textarea').fill('请解释为什么前面不是原因。')
  await btn('发送').click()
  await expect(page.locator('.reply').last()).toContainText('今回')
  expect.soft(requests[0]).toContain(original)
  expect.soft(requests[0]).toContain('主干')
  expect.soft(requests[0]).toContain('ないまでも')
  await record(page, 'B4-sent-context', {
    original,
    partPresent: requests[0].includes(original),
    rolePresent: requests[0].includes('主干'),
  })
})
