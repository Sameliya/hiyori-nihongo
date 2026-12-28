import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import { relay, resolveTarget, isPublic, chatBody } from '../scripts/relay.mjs'
// Fixtures always use isolated ephemeral loopback ports. External names are
// resolved by the injected, deterministic selector, never by the live network.
test('转发目标只接受公开 HTTPS 地址和明确指定的本机模型', async () => {
  const dns = async () => [{ address: '93.184.216.34', family: 4 }]
  for (const url of [
    'https://api.openai.com/v1',
    'https://api.deepseek.com',
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'https://openrouter.ai/api/v1',
    'https://api.anthropic.com/v1',
  ]) {
    const target = await resolveTarget(url + '/chat/completions', 5198, dns)
    assert.equal(target.address, '93.184.216.34')
    assert.equal(target.url.origin, new URL(url).origin)
  }
  const local = await resolveTarget('http://localhost:11434/v1/chat/completions', 5198)
  assert.equal(local.address, '127.0.0.1')
  assert.equal(isPublic('::1'), false)
  assert.equal(isPublic('::ffff:127.0.0.1'), false)
  for (const raw of [
    'http://example.test/v1/chat/completions',
    'https://user@address.test/v1/chat/completions',
    'http://127.0.0.1:5198/v1/chat/completions',
    'https://192.168.1.12/v1/chat/completions',
    'https://example.test/v1/chat/completions?secret=x',
    'https://example.test/v1/models',
  ])
    await assert.rejects(resolveTarget(raw, 5198, dns))
  await assert.rejects(
    resolveTarget('https://example.test/v1/chat/completions', 5198, async () => [
      { family: 4, address: '10.1.2.3' },
    ]),
  )
  assert.throws(() => chatBody({ messages: [{}] }))
})
test('转发不会跟随跳转、泄露上游密钥或把它写进错误信息', async () => {
  let count = 0
  const provider = createServer(async (req, res) => {
    count++
    for await (const _ of req) void _
    res.writeHead(count === 1 ? 307 : 401, {
      Location: '/other',
      'Content-Type': 'application/json',
      'Set-Cookie': 'never=share',
    })
    res.end(JSON.stringify({ error: req.headers.authorization }))
  })
  const app = createServer((req, res) => void relay(req, res, app.address().port))
  for (const server of [provider, app]) {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
  }
  const origin = 'http://127.0.0.1:' + app.address().port
  const endpoint = 'http://127.0.0.1:' + provider.address().port + '/v1/chat/completions'
  const post = (headers = {}) =>
    fetch(origin + '/__hiyori/chat', {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/json',
        'X-Hiyori-Relay': '1',
        'X-Hiyori-Endpoint': endpoint,
        Authorization: 'Bearer relay-fixture',
        ...headers,
      },
      body: JSON.stringify({
        model: 'verify',
        stream: false,
        messages: [{ role: 'user', content: 'OK' }],
      }),
    })
  try {
    assert.equal((await post({ origin: 'https://unrelated.test' })).status, 403)
    assert.equal((await post({ 'X-Hiyori-Relay': '0' })).status, 403)
    assert.equal(count, 0)
    for (const status of [502, 401]) {
      const response = await post()
      assert.equal(response.status, status)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(response.headers.get('set-cookie'), null)
      assert(!(await response.text()).includes('relay-fixture'))
    }
    assert.equal(count, 2)
  } finally {
    provider.close()
    app.close()
    app.closeAllConnections()
    provider.closeAllConnections()
  }
})
