import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServices, apiHandler, openServiceFile } from '../server/services.mjs'
const proof = () => randomBytes(32).toString('base64url')
const now = Date.UTC(2026, 9, 13)
function setup(t, options = {}) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const service = createServices(db, { env: {}, ...options })
  const request = (path, body, auth, method = 'POST', at = now) =>
    service.handle({ path, body, method, authorization: auth, now: at })
  const account = async (id = proof()) => {
    const result = await request('account/new', { proof: id })
    assert.equal(result.status, 200)
    return {
      id,
      token: result.body.token,
      auth: 'Bearer ' + result.body.token,
      account: result.body.account,
    }
  }
  return { db, service, request, account }
}
const part = (slot = 0) => ({ slot, cipher: randomBytes(48).toString('base64') })
const change = (version = 0, slot = 0) => ({ version, change: randomUUID(), parts: [part(slot)] })
test('设备恢复码只留摘要，短期会话单独吊销，同一账号不影响其他设备', async (t) => {
  const { db, request, account } = setup(t)
  assert.equal((await request('account/new', { proof: 'not a key' })).status, 400)
  const user = await account()
  assert.equal((await request('account/new', { proof: user.id })).status, 409)
  assert.equal((await request('account/login', { proof: proof() })).status, 401)
  const next = await request('account/login', { proof: user.id })
  assert.equal(next.body.account, user.account)
  assert.notEqual(next.body.token, user.token)
  const raw = JSON.stringify([
    db.prepare('SELECT * FROM accounts').all(),
    db.prepare('SELECT * FROM sessions').all(),
  ])
  assert.ok(!raw.includes(user.id) && !raw.includes(user.token) && !raw.includes(next.body.token))
  assert.equal((await request('account/logout', undefined, user.auth, 'DELETE')).status, 200)
  assert.equal((await request('save', undefined, user.auth, 'GET')).status, 401)
  const auth = 'Bearer ' + next.body.token
  assert.equal((await request('save', undefined, auth, 'GET')).status, 200)
  assert.equal((await request('save', undefined, auth, 'GET', next.body.expires)).status, 401)
})
test('版本检查与分块增量写入是同一事务，重复请求幂等、同版本竞争不覆盖、不同账号隔离', async (t) => {
  const { request, account } = setup(t)
  const user = await account(),
    other = await account()
  const first = change()
  const update = (data) => request('save', data, user.auth, 'PUT')
  assert.equal((await update(first)).body.version, 1)
  assert.equal((await update(first)).body.version, 1)
  assert.equal((await update({ ...first, parts: [part()] })).status, 409)
  assert.equal((await update(change())).status, 409)
  const next = change(1, 2)
  assert.equal((await update(next)).body.version, 2)
  assert.deepEqual((await request('save/read', { since: 1 }, user.auth)).body.parts, next.parts)
  assert.deepEqual((await request('save/read', { since: 2 }, user.auth)).body.parts, [])
  assert.deepEqual((await request('save', undefined, user.auth, 'GET')).body.parts, [
    ...first.parts,
    ...next.parts,
  ])
  assert.deepEqual((await request('save', undefined, other.auth, 'GET')).body.parts, [])
  assert.equal((await update({ ...change(2), parts: [part(3), part(3)] })).status, 400)
  assert.equal((await update({ ...change(2), drafts: {} })).status, 400)
  assert.equal((await request('account/delete', { proof: other.id }, user.auth, 'DELETE')).status, 403)
  assert.equal((await request('account/delete', { proof: user.id }, user.auth, 'DELETE')).status, 200)
  assert.equal((await request('save', undefined, user.auth, 'GET')).status, 401)
  assert.equal((await request('account/login', { proof: user.id })).status, 401)
  assert.equal((await request('save', undefined, other.auth, 'GET')).status, 200)
})
test('云端总容量按替换后的实存量检查，超限不产生部分写入', async (t) => {
  const { request, account } = setup(t)
  const { auth } = await account()
  const meg = 'Z'.repeat(1024 * 1024)
  const data = { ...change(), parts: [{ slot: 1, cipher: meg.repeat(9) }] }
  assert.equal((await request('save', data, auth, 'PUT')).status, 200)
  assert.equal(
    (await request('save', { ...change(1), parts: [{ slot: 2, cipher: meg.repeat(2) }] }, auth, 'PUT'))
      .status,
    413,
  )
  assert.deepEqual((await request('save/read', { since: 1 }, auth)).body.parts, [])
  assert.equal(
    (await request('save', { ...change(1), parts: [{ slot: 1, cipher: meg.repeat(2) }] }, auth, 'PUT'))
      .status,
    200,
  )
})
test('账号推送可撤销、重新绑定不重复，用户退出、会话过期和删号都删除对应令牌', async (t) => {
  const { request, account, db, service } = setup(t, { env: { HIYORI_PUSH: '1' } })
  const u = await account(),
    v = await account()
  const count = () => Number(db.prepare('SELECT count(*) n FROM devices').get().n)
  const device = { platform: 'ios', token: randomBytes(36).toString('hex'), installation: randomUUID() }
  assert.equal((await request('push/device', device, undefined, 'PUT')).status, 401)
  assert.equal((await request('push/device', device, u.auth, 'PUT')).status, 200)
  const other = { ...device, token: randomBytes(32).toString('hex') }
  assert.equal((await request('push/device', other, u.auth, 'PUT')).status, 200)
  assert.equal(count(), 1)
  await request('push/device', { installation: device.installation }, v.auth, 'DELETE')
  assert.equal(count(), 1)
  await request('push/device', { installation: device.installation }, u.auth, 'DELETE')
  assert.equal(count(), 0)
  await request('push/device', device, u.auth, 'PUT')
  await request('account/logout', undefined, u.auth, 'DELETE')
  assert.equal(count(), 0)
  await request(
    'push/device',
    { ...other, platform: 'android', token: proof() + ':' + proof() },
    v.auth,
    'PUT',
  )
  assert.equal(count(), 1)
  const x = await account()
  await request('push/device', { ...device, installation: randomUUID() }, x.auth, 'PUT')
  assert.equal(count(), 2)
  await request('account/delete', { proof: x.id }, x.auth, 'DELETE')
  assert.equal(count(), 1)
  service.purge(now + 31 * 86_400_000)
  assert.equal(count(), 0)
})
test('内测与账号服务可分别停用，匿名内测凭据不可用于读取或启用云存档', async (t) => {
  const { service, request, account } = setup(t)
  assert.equal(service.capabilities, 'pilot,cloud')
  const user = await account()
  assert.equal((await request('pilot/record', {}, user.auth)).status, 401)
  assert.equal(
    (await request('save', undefined, 'Bearer ' + randomBytes(32).toString('hex'), 'GET')).status,
    401,
  )
  for (const path of ['coach/writing', 'push/device', 'pronunciation/assess'])
    assert.equal((await request(path, {}, user.auth)).status, 503)
  const only = setup(t, { env: { HIYORI_CLOUD: '0', HIYORI_PUSH: '1' } })
  assert.equal(only.service.capabilities, 'pilot')
  assert.equal((await only.request('account/new', { proof: proof() })).status, 503)
})
test('托管请求先鉴权，适配器没有用户令牌，每账号和服务端总额度同时生效', async (t) => {
  const received = []
  const mock = {
    enabled: true,
    handle: async (req) => {
      received.push(Object.keys(req))
      return { status: 200, body: { ok: true } }
    },
  }
  const { request, account } = setup(t, {
    env: { HIYORI_CALLS_PER_USER: '1', HIYORI_CALLS_PER_DAY: '2' },
    coach: mock,
    pronunciation: mock,
  })
  const [a, b, c] = await Promise.all([account(), account(), account()])
  assert.equal((await request('coach/writing', {})).status, 401)
  assert.equal(received.length, 0)
  for (const path of ['coach/writing', 'pronunciation/assess']) {
    for (const [user, status] of [
      [a, 200],
      [a, 429],
      [b, 200],
      [c, 429],
    ])
      assert.equal((await request(path, { consent: true }, user.auth)).status, status)
  }
  assert.equal(received.length, 4)
  assert.ok(received.every((keys) => keys.sort().join(',') === 'body,method,path'))
  assert.equal((await request('coach/writing', {}, a.auth, 'POST', now + 86_400_000)).status, 200)
})
test('HTTP 仅放行明确来源和已知路径，拒绝明文表单、错误 JSON、超限体及匿名访问', async (t) => {
  const { service } = setup(t)
  const origin = 'https://example.invalid'
  const server = createServer(apiHandler(service, { origin, native: true }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const root = 'http://127.0.0.1:' + server.address().port + '/api/'
  const submit = (path, body, from = origin, type = 'application/json') =>
    fetch(root + path, { method: 'POST', headers: { origin: from, 'content-type': type }, body })
  for (const target of ['summary', 'pilot/report', 'save?account=hidden', 'admin', '__proto__'])
    assert.equal((await submit(target, '{}')).status, 404)
  assert.equal((await submit('account/login', '{}', 'https://elsewhere.invalid')).status, 403)
  assert.equal((await submit('pilot/record', 'x'.repeat(32769))).status, 413)
  assert.equal((await submit('pronunciation/assess', 'x'.repeat(2 * 1024 * 1024 + 1))).status, 413)
  assert.equal((await submit('account/new', '{')).status, 400)
  assert.equal((await submit('account/new', '{}', origin, 'text/plain')).status, 415)
  const res = await submit('account/new', JSON.stringify({ proof: proof() }), 'capacitor://localhost')
  assert.equal(res.headers.get('access-control-allow-origin'), 'capacitor://localhost')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.status, 200)
  assert.equal((await fetch(root + 'save')).status, 401)
  assert.throws(() => openServiceFile('dist/database-forbidden.sqlite'), /数据库/)
})

test('仅向指定账号的有效订阅发送固定内容，预览和退出不会投递，失效令牌清理，重复触发限频', async (t) => {
  const { remind, providerRequest } = await import('../server/push.mjs')
  const env = {
    HIYORI_PUSH: '1',
    HIYORI_APP_ID: 'org.example.hiyori',
    HIYORI_APNS_ENV: 'sandbox',
    HIYORI_APNS_TOKEN: proof(),
    HIYORI_FCM_PROJECT: 'example-fcm',
    HIYORI_FCM_ACCESS_TOKEN: proof(),
  }
  const { db, account, request } = setup(t, { env })
  const user = await account()
  const other = await account()
  const second = (await request('account/login', { proof: user.id })).body
  const ios = { installation: randomUUID(), token: randomBytes(32).toString('hex'), platform: 'ios' }
  const android = { installation: randomUUID(), token: proof() + ':' + proof(), platform: 'android' }
  await request('push/device', ios, user.auth, 'PUT')
  await request('push/device', android, 'Bearer ' + second.token, 'PUT')
  await request(
    'push/device',
    { ...android, token: proof(), installation: randomUUID() },
    other.auth,
    'PUT',
  )
  assert.equal(providerRequest('ios', ios.token, {}), undefined)
  const calls = []
  const dispatch = async (req) => {
    calls.push(req)
    return req.platform === 'ios' ? 'sent' : 'retired'
  }
  const config = { account: user.account, env, now, dispatch }
  const dry = await remind(db, config)
  assert.equal(dry.configured, 2)
  assert.equal(calls.length, 0)
  const actual = await remind(db, { ...config, send: true })
  assert.equal(actual.sent, 1)
  assert.equal(actual.retired, 1)
  assert.equal(calls.length, 2)
  const apple = calls.find((x) => x.platform === 'ios')
  assert.equal(apple.body.route, 'today')
  assert.equal(apple.origin, 'https://api.sandbox.push.apple.com')
  assert.equal(apple.headers['apns-topic'], env.HIYORI_APP_ID)
  assert.equal(apple.body.aps.sound, undefined)
  const google = calls.find((x) => x.platform === 'android')
  assert.equal(google.body.message.data.route, 'today')
  assert.equal(google.origin, 'https://fcm.googleapis.com')
  assert.equal(google.path, '/v1/projects/example-fcm/messages:send')
  assert.equal(google.body.message.token, android.token)
  await request('push/device', ios, user.auth, 'PUT')
  assert.equal((await remind(db, { ...config, send: true })).skipped, 1)
  await request('account/logout', undefined, user.auth, 'DELETE')
  assert.equal((await remind(db, { ...config, send: true })).eligible, 0)
  assert.equal(calls.length, 2)
  assert.equal((await remind(db, { ...config, account: other.account })).eligible, 1)
})

test('离线注销回执不可用于登录或读取，同一回执可重复注销原会话而不影响后来登录', async (t) => {
  const { db, request, account } = setup(t)
  const u = await account()
  const { token, revoke } = (await request('account/login', { proof: u.id })).body
  assert.notEqual(token, revoke)
  assert.equal((await request('save', undefined, 'Bearer ' + revoke, 'GET')).status, 401)
  assert.equal((await request('account/login', { proof: revoke })).status, 401)
  for (let i = 0; i < 2; i++)
    assert.equal((await request('account/revoke', { receipt: revoke }, undefined, 'DELETE')).status, 200)
  assert.equal((await request('save', undefined, 'Bearer ' + token, 'GET')).status, 401)
  assert.equal((await request('save', undefined, u.auth, 'GET')).status, 200)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM revocations').get().n, 1)
})
