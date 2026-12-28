import { test, expect, record } from '../../observe'
test('E 分片传输被截断时标明中断，保留问题并降级；空结果不冒充成功', async ({ page }) => {
  await page.route('https://incomplete.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: ' + JSON.stringify({ choices: [{ delta: { content: '断片のみ' } }] }) + '\n\n',
    }),
  )
  await page.goto('/#lesson/60/0')
  const b = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await b('设置').click()
  await page.getByLabel('Base URL').fill('https://incomplete.invalid/v1')
  await page.getByLabel('日常模型 Model').fill('partial')
  await b('保存设置').click()
  await page.getByText(/已保存到此浏览器/).waitFor()
  await b('关闭').click()
  await b('伴学讲解').click()
  await page.locator('dialog textarea').fill('请区分本课的近义表达。')
  await b('发送').click()
  await page.locator('dialog [role=status]').first().waitFor()
  const body = await page.locator('dialog').innerText()
  await record(page, 'E4-partial', { body })
  expect.soft(body).toMatch(/截断|中断|不完整/)
  expect.soft(body).toContain('本地')
  expect.soft(body).not.toContain('由 partial 生成')
  expect(body).toContain('请区分本课的近义表达')
})
