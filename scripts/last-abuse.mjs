import { quietMedia } from './quiet-media.mjs'
// Re-test two boundary cases against a running local build only.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { strict as assert } from 'node:assert'
import { setTimeout as wait } from 'node:timers/promises'

const app = new URL(process.argv[2] || process.env.HIYORI_URL || 'http://127.0.0.1:5326/')
assert.ok(app.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(app.hostname))
const fixture = 'fixture-local-only-invalid'
const old = 'この前の授業だけの質問です。'
const firstB = '新しい授業の質問です。'
const report = { calls: [], errors: [], http: [], pause: [] }
function provider(label) {
  const server = createServer(async (req, res) => {
    let text = ''
    for await (const c of req) text += c
    const body = JSON.parse(text)
    report.calls.push({
      label,
      model: body.model,
      count: body.messages.length,
      authorization: !!req.headers.authorization,
      fixtureInBody: text.includes(fixture),
      previousText: text.includes(old),
      priorB: text.includes(firstB),
    })
    if (label === 'A') {
      res.writeHead(401, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { type: 'invalid_request_error', code: 'invalid_api_key' } }))
    } else {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(
        'data: ' +
          JSON.stringify({ choices: [{ delta: { content: '接続確認 ' + report.calls.length } }] }) +
          '\n\ndata: [DONE]\n\n',
      )
    }
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}
const browser = await chromium.launch({ args: ['--mute-audio'] })
const upstream = []
try {
  const head = await fetch(app, { method: 'HEAD', redirect: 'error' })
  report.entry = head.headers.get('x-hiyori-entry')
  assert.equal(head.headers.get('x-hiyori-relay'), '1')
  upstream.push(await provider('A'))
  upstream.push(await provider('B'))
  const urls = upstream.map((s) => 'http://127.0.0.1:' + s.address().port + '/v1')
  const context = await browser.newContext()
  await quietMedia(context)
  const page = await context.newPage()
  page.setDefaultTimeout(4500)
  const pending = new Set()
  let delayed = 0
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (
      url.origin !== app.origin ||
      (url.pathname === '/__hiyori/chat' &&
        !urls.some((s) => s + '/chat/completions' === req.headers()['x-hiyori-endpoint']))
    ) {
      report.errors.push('unexpected request blocked')
      return route.abort()
    }
    if (/\/data\/region-[\w-]+\.json$/.test(url.pathname)) {
      pending.add(url.pathname)
      delayed++
      await wait(260)
      pending.delete(url.pathname)
    }
    await route.continue().catch(() => {})
  })
  page.on('pageerror', (e) => report.errors.push(e.message.slice(0, 100)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('401 (Unauthorized)'))
      report.errors.push(m.text().slice(0, 100))
  })
  page.on('response', (res) => {
    if (res.status() >= 400) report.http.push(res.status())
  })
  const click = (s) =>
    page
      .getByRole('button', { name: s, exact: typeof s === 'string' })
      .first()
      .click()
  const dialog = page.getByRole('dialog')
  const fill = (name, value) => dialog.getByLabel(name, { exact: true }).fill(value)
  async function configure(i) {
    await click('设置')
    await click('连接自己的模型')
    await dialog.getByText(/请求由本机转发/).waitFor()
    await fill('服务地址', urls[i])
    await fill('日常模型', i ? 'B-practice' : 'A-practice')
    if (!i) await fill('服务密钥', fixture)
    else await dialog.getByText(/不会发送原来的密钥/).waitFor()
    await click('测试连接')
    await dialog.getByText(i ? /连接成功/ : /密钥校验失败/).waitFor()
    await click('保存设置')
    await dialog.getByText(/已保存到此浏览器/).waitFor()
  }
  async function send(text, match) {
    await dialog.locator('textarea').fill(text)
    await click('发送')
    await dialog.getByText(match).first().waitFor()
  }
  await page.goto(app.href)
  await page.locator('.status-dot.ready').waitFor()
  await configure(0)
  await click('打开伴学')
  await send(old, /已切换到本地辅导/)
  await dialog.getByText(/本地练习/).waitFor()
  await page.reload()
  await configure(1)
  await page.reload()
  await click('设置')
  await click('打开伴学')
  await dialog.getByText(old, { exact: true }).waitFor()
  await dialog.getByText(/旧对话仅在本机显示/).waitFor()
  report.visibleNotice = true
  await send(firstB, /接続確認 4/)
  await dialog.getByText(/最近 2 条对话/).waitFor()
  await send('さらに説明してください。', /接続確認 5/)
  const [checkA, turnA, checkB, turnB, again] = report.calls
  assert.deepEqual([checkA.count, turnA.count, checkB.count, turnB.count, again.count], [1, 2, 1, 2, 4])
  assert.ok(turnA.previousText && turnA.authorization)
  assert.ok(
    [checkB, turnB, again].every(
      (c) => c.label === 'B' && !c.authorization && !c.fixtureInBody && !c.previousText,
    ),
  )
  assert.ok(again.priorB)
  await page.reload()
  await page.locator('.tool-nav').click()
  await dialog.getByRole('button', { name: /离线课件/ }).click()
  for (const zone of ['0', '2', '4']) {
    await dialog.getByLabel('下载范围').selectOption(zone)
    const action = dialog.locator('.download-line button')
    await action.click()
    await dialog.getByText('暂停下载', { exact: true }).waitFor()
    const before = delayed
    const unsettled = pending.size > 0
    await action.click()
    await dialog.getByText(/已暂停/).waitFor()
    await dialog.getByLabel('下载范围').waitFor()
    assert.ok(unsettled && before > 0, 'Test needs the manifest request held in flight')
    // Check the message again when the initial manifest finally returns.
    await wait(280)
    const status = await dialog.getByRole('status').first().innerText()
    assert.match(status, /已暂停/)
    assert.ok(await dialog.getByLabel('下载范围').isEnabled())
    report.pause.push({ zone, beforeManifest: unsettled, status, button: await action.innerText() })
  }
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.http, [401, 401])
} finally {
  for (const srv of upstream) {
    srv.closeAllConnections()
    srv.close()
  }
  await browser.close()
  console.log(JSON.stringify(report, null, 2))
}
