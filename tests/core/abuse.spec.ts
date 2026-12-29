import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, expect, record } from '../observe'

// Only a newly created browser context and an ephemeral loopback provider are used.
test('E · 401 拒绝、禁用麦克风、特殊字符、超长草稿与损坏备份恢复', async ({ page, context, baseURL }) => {
  const app = new URL(baseURL!).origin
  const calls: { path: string; authorized: boolean; messages: number; stream: boolean }[] = []
  const mock = createServer(async (req, res) => {
    res.setHeader('access-control-allow-origin', app)
    res.setHeader('access-control-allow-headers', 'Authorization, Content-Type')
    res.setHeader('access-control-allow-methods', 'POST, OPTIONS')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    let body = ''
    for await (const chunk of req) body += chunk
    const data = JSON.parse(body)
    calls.push({
      path: req.url!,
      authorized: req.headers.authorization === 'Bearer fixture-rejected',
      messages: data.messages.length,
      stream: data.stream,
    })
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        error: { message: 'Denied fixture', type: 'invalid_request_error', code: 'invalid_api_key' },
      }),
    )
  })
  await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve))
  const server = 'http://127.0.0.1:' + (mock.address() as AddressInfo).port
  const dialog = page.getByRole('dialog')
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first()
  const blocked: string[] = []
  try {
    await context.grantPermissions([])
    await context.route('**/*', (route) => {
      const origin = new URL(route.request().url()).origin
      if (origin === app || origin === server) return route.continue()
      blocked.push(origin)
      return route.abort()
    })
    await page.goto('/#lesson/1/2')
    await button('开始录音').click()
    await expect(page.getByRole('main')).toContainText(/麦克风权限被拒绝|麦克风不可用/)
    if (process.env.HIYORI_MOBILE === '1') {
      await button('个人菜单').click()
      await button('设置与 AI').click()
    } else await button('设置').click()
    await button('连接自己的模型').click()
    await dialog.locator('input[type=url]').fill(server + '/v1')
    await dialog.locator('input[type=password]').fill('fixture-rejected')
    await dialog.getByLabel(/日常模型/).fill('local-error-case')
    await button('测试连接').click()
    await expect(dialog).toContainText(/密钥校验失败/)
    await button('保存设置').click()
    await expect(dialog).toContainText('已保存到此浏览器')
    await button('打开伴学').click()
    await dialog.locator('textarea').fill('请解释本课的助词。')
    await button('发送').click()
    await expect(dialog).toContainText('已切换到本地辅导')
    await expect(dialog).toContainText('本地练习')
    expect(calls).toHaveLength(2)
    expect(calls.every((c) => c.authorized && c.path === '/v1/chat/completions')).toBe(true)
    expect(calls[0].messages).toBe(1)
    expect(calls[1].messages).toBeGreaterThan(1)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('fixture-rejected')
    await record(page, 'abuse-401', { calls, blocked })
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.goto('/#lesson/95/4')
    await page.locator('.writing-tabs button').filter({ hasText: '作文' }).click()
    const editor = page.getByRole('main').locator('textarea').first()
    const raw = '符号 <note>「書き直し」 + & 🙂。\n' + 'もう一度読みました。'.repeat(850)
    await editor.fill(raw)
    const accepted = await editor.inputValue()
    expect(accepted).toBe(raw.slice(0, 5000))
    await button('提交作文').click()
    await expect(page.locator('.correction')).toContainText(/重复|分段|过长/)
    await page.reload()
    await expect(editor).toHaveValue(accepted)
    await button('备份与恢复').click()
    const profile = () => page.evaluate(() => localStorage.getItem('hiyori.v1'))
    const old = await profile()
    const corrupt = [
      '{"format":',
      '{"profile":8,"locked":true}',
      '{"format":"hiyori/1","locked":false,"checksum":"cXg=","profile":{"name":"bad"}}',
    ]
    for (const data of corrupt) {
      await dialog
        .locator('input[type=file]')
        .setInputFiles({ name: 'damaged.json', mimeType: 'application/json', buffer: Buffer.from(data) })
      await expect(dialog).toContainText(/损坏|校验不通过|版本不兼容/)
      await expect(button('确认恢复')).toHaveCount(0)
      expect(await profile()).toBe(old)
    }
    await record(page, 'abuse-damaged', {
      raw: raw.length,
      accepted: accepted.length,
      corruptFiles: corrupt.length,
      unchanged: (await profile()) === old,
    })
    await page.keyboard.press('Escape')
    await page.reload()
    await expect(editor).toHaveValue(accepted)
    expect(blocked).toEqual([])
  } finally {
    mock.closeAllConnections()
    await new Promise<void>((resolve) => mock.close(() => resolve()))
  }
})

test('E · 周测连点、加标记后刷新、末尾重复提交', async ({ page }) => {
  await page.goto('/#exam/boss7')
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await button('自由练习').click()
  const answer = page.locator('.answer-grid button').first()
  await answer.click({ clickCount: 12, delay: 3 })
  await expect(page.locator('.numbers .filled')).toHaveCount(1)
  await button('标记回看').click()
  await page.reload()
  await expect(page.locator('.numbers .flagged')).toHaveCount(1)
  await expect(answer).toHaveAttribute('aria-pressed', 'true')
  await button('交卷').click()
  await button('确认交卷').click({ clickCount: 8, delay: 5 })
  await expect(page.getByTestId('score')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button('试卷与历史成绩').click()
  await expect(page.locator('button.exam-block')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('button.exam-block')).toHaveCount(1)
  await record(page, 'abuse-burst', { answerClicks: 12, confirmClicks: 8, records: 1 })
})
