import { createServer } from 'node:http'
import { type AddressInfo } from 'node:net'
import { setTimeout as pause } from 'node:timers/promises'
import { writeFileSync } from 'node:fs'
import { test, expect, record, artifact } from '../observe'

test('回环协议替身 · SSE 分片、真实请求上下文、精批模型、NPC、普通 JSON 与终止', async ({ page }) => {
  let emitTail!: () => void
  const firstRendered = new Promise<void>((resolve) => {
    emitTail = resolve
  })
  const traffic: {
    model: string
    context: string
    stream: boolean
    authorized: boolean
    temp: number
    last: string
  }[] = []
  const server = createServer(async (req, res) => {
    // The upstream has no browser access headers. Only the same-origin relay can reach it.
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    if (req.url != '/v1/chat/completions') {
      res.writeHead(400)
      res.end()
      return
    }
    let body = ''
    for await (const chunk of req) body += chunk
    const msg = JSON.parse(body)
    traffic.push({
      model: msg.model,
      context: msg.messages[0].content,
      stream: msg.stream,
      authorized: req.headers.authorization === 'Bearer fixture-only',
      temp: msg.temperature,
      last: msg.messages.at(-1).content,
    })
    if (!msg.stream) {
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: '通常応答を受信しました。' } }],
        }),
      )
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
    })
    const send = (content: string) =>
      Buffer.from('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content } }] }) + '\r\n\r\n')
    const first = send('受信しました。')
    const pos = first.indexOf('受')
    res.write(': handshake\r\n\r\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\n')
    res.write(first.subarray(0, pos + 1))
    await pause(15)
    res.write(first.subarray(pos + 1))
    if (traffic.length === 2) await firstRendered
    await pause(450)
    res.write(send('分片已完整拼接。'))
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1'
  try {
    const click = (s: string) => page.getByRole('button', { name: s, exact: true }).first().click()
    const mobile = process.env.HIYORI_MOBILE === '1'
    const openSettings = async () => {
      if (mobile) {
        await click('个人菜单')
        await click('设置与 AI')
      } else await click('设置')
      await click('连接自己的模型')
    }
    const openTutor = async () => {
      if (mobile) {
        await click('工具')
        await page.locator('[aria-controls="tools-study"]').click()
        await page.getByRole('button', { name: /小晴伴学/ }).click()
      } else await click('伴学讲解')
    }
    await page.goto('/#lesson/95/1')
    await expect(page.getByText(/已浏览的课件保存在本机/)).toBeVisible({ timeout: 30000 })
    await page.locator('.jp-input textarea').fill('どこかで間違えました。')
    await click('提交听写')
    await expect(page.locator('.unit')).toContainText('匹配度')
    await openSettings()
    await expect(page.getByRole('group', { name: '本地转发预设' })).toBeVisible()
    await page.getByLabel('服务地址').fill(url)
    await page.getByLabel('服务密钥').fill('fixture-only')
    await page.getByLabel('日常模型').fill('daily-qa')
    await page.getByLabel('深度批改模型').fill('editor-qa')
    await click('测试连接')
    await expect(page.getByText(/连接成功/)).toBeVisible()
    expect(traffic).toHaveLength(1)
    expect(traffic[0].context).toBe('Reply OK.')
    await click('保存设置')
    await expect(page.getByText(/已保存到此浏览器/)).toBeVisible()
    await click('关闭')
    await page.reload()
    await openTutor()
    await page.locator('dialog textarea').fill('请分析这次听写。')
    await click('发送')
    await expect(page.locator('.reply').last()).toHaveText('受信しました。')
    emitTail()
    await expect(page.locator('.reply').last()).toHaveText('受信しました。分片已完整拼接。')
    await record(page, 'core-api-sse', { request: traffic[1].model, hasAuth: traffic[1].authorized })
    expect(traffic[1].context).toContain('被删掉的十一秒')
    expect(traffic[1].context).toContain('どこかで間違えました')
    expect(traffic[1].context).toContain('ないまでも')
    expect(traffic[1].context).not.toContain('fixture-only')
    expect(traffic[1].temp).toBe(0.4)
    expect(traffic[1].authorized).toBe(true)
    await click('精批')
    await page.locator('dialog textarea').fill('完全には無理だとしても、計画を立ててみたいです。')
    await click('发送')
    await expect(page.locator('.reply').last()).toContainText('分片已完整拼接')
    expect(traffic.at(-1)?.model).toBe('editor-qa')
    expect(traffic.at(-1)?.context).toContain('最小修正')
    await click('对话')
    await page.getByLabel('对话角色').selectOption('2')
    await page.locator('dialog textarea').fill('明日までに提出いたします。')
    await click('发送')
    await expect(page.locator('.reply').last()).toContainText('分片已完整拼接')
    expect(traffic.at(-1)?.context).toContain('东京项目经理')
    await click('结束并复盘')
    await expect.poll(() => traffic.at(-1)?.last).toContain('结束对话')
    await expect(page.getByRole('button', { name: '停止生成' })).toBeVisible()
    await click('停止生成')
    await expect(page.getByText(/已停止，保留/)).toBeVisible()
    await click('关闭')
    if (mobile) await click('关闭')
    await openSettings()
    await page.getByLabel('边生成边显示').uncheck()
    await click('保存设置')
    await expect(page.getByText(/已保存到此浏览器/)).toBeVisible()
    await click('关闭')
    await openTutor()
    await page.locator('dialog textarea').fill('改为普通返回')
    await click('发送')
    await expect(page.locator('.reply').last()).toHaveText('通常応答を受信しました。')
    expect(traffic.at(-1)?.stream).toBe(false)
    writeFileSync(
      artifact('core-api-contract.json'),
      JSON.stringify(
        traffic.map((t) => ({
          model: t.model,
          authorized: t.authorized,
          stream: t.stream,
          temperature: t.temp,
          lesson: t.context.includes('第 95 课'),
          mistake: t.context.includes('どこかで間違えました'),
          contextLength: t.context.length,
        })),
        null,
        2,
      ),
    )
  } finally {
    emitTail()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
