import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { fresh } from '../src/lib/profile'
import { join, leave, retry, syncOnce, currentReport, cleanExpired } from '../src/pilot/journal'
import { expiresAt, observe, rooms, wireReport, type Pilot, type WireReport } from '../src/pilot/metrics'
import { resendLimit } from '../src/pilot/records'

const active = 'hiyori-pilot:v1:/demo/',
  pending = 'hiyori-forget:v1:/demo/'
function local(t: TestContext) {
  const data = new Map<string, string>()
  const nav = {
    onLine: true,
    locks: { request: (_key: string, f: () => unknown) => Promise.resolve().then(f) },
  }
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  }
  for (const [key, value] of Object.entries({
    navigator: nav,
    document: { baseURI: 'https://example.invalid/demo/#today' },
    localStorage: storage,
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev)
      else Reflect.deleteProperty(globalThis, key)
    })
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  const current = () => JSON.parse(data.get(active)!) as Pilot
  type Options = Parameters<Parameters<typeof syncOnce>[0]>[1]
  const messages: Options[] = []
  async function send(path: string, options: Options) {
    assert.equal(path, 'pilot/record')
    messages.push(options)
    if (options.method === 'DELETE') return { ok: true, deleted: true }
    return { ok: true, revision: (options.body as WireReport).revision }
  }
  return { data, nav, current, send, messages }
}
test('只有另行选择自动回传才会产生请求，未加入和只留本机均无法升级或回传', async (t) => {
  const { data, send, current, messages } = local(t)
  await syncOnce(send)
  assert.equal(data.size, 0)
  const p = fresh()
  p.name = 'never-include-me'
  p.drafts['note:1'] = 'secret-text'
  assert(await join(p, 'other'))
  assert(!(await join(p, 'other', true)))
  assert.equal(current().upload, undefined)
  await syncOnce(send)
  assert.equal(messages.length, 0)
  assert(await leave(current().sample))
  assert(await join(p, 'advanced', true))
  const opt = current()
  assert(opt.upload)
  await syncOnce(send)
  assert.equal(messages.length, 1)
  assert.equal(messages[0].method, 'POST')
  assert.equal(messages[0].token, opt.upload.write)
  const raw = JSON.stringify(messages[0].body)
  for (const v of [
    'never-include-me',
    'secret-text',
    'example.invalid',
    opt.sample,
    opt.upload.erase,
    opt.upload.write,
    'zone',
    'joined',
  ])
    assert(!raw.includes(v))
  const exported = JSON.stringify(currentReport())
  for (const v of [opt.upload.write, opt.upload.erase, opt.upload.id, 'upload', 'steps', 'clock'])
    assert(!exported.includes(v))
  await syncOnce(send)
  assert.equal(messages.length, 1)
  assert.equal(current().upload?.ack, opt.version)
})
test('断网合并成最后一份，重试有界，不存失败原因，明确重试后仅发当前版', async (t) => {
  const { current, nav, send, messages, data } = local(t)
  const p = fresh()
  assert(await join(p, 'beginner', true))
  const start = current().joined
  nav.onLine = false
  const state = current()
  for (let n = 0; n < 80; n++) {
    observe(state, p, 'adventure/1', true, start + 1000 * n)
    state.version++
    data.set(active, JSON.stringify(state))
    await syncOnce(send, start + 1000 * n)
  }
  assert.equal(messages.length, 0)
  assert.equal(data.size, 1)
  assert.equal(state.upload?.steps.length, 1)
  assert.equal(state.upload?.steps[0].elapsed, 79000)
  nav.onLine = true
  let count = 0
  const fail = async () => {
    count++
    throw Error('https://example.invalid/secret')
  }
  for (let i = 0; i < resendLimit; i++) {
    const now = start + 100000 + i * 3600000
    await syncOnce(fail, now)
    await syncOnce(fail, now)
    assert.equal(count, i + 1)
    assert(!data.get(active)!.includes('secret'))
  }
  await syncOnce(send, start + 86400000)
  assert.equal(messages.length, 0)
  assert(await retry())
  await syncOnce(send, start + 86400000)
  assert.equal(messages.length, 1)
  assert.equal((messages[0].body as WireReport).steps[0].seconds, 79)
  assert.equal(current().upload?.failures, 0)
})
test('发送中有新修改时只确认已发送版本，退出断网后仅保留删除凭据', async (t) => {
  const { current, nav, send, messages, data } = local(t)
  const p = fresh()
  assert(await join(p, 'other', true))
  const first = current()
  const start = first.joined
  await syncOnce(async (path, options) => {
    const later = current()
    observe(later, p, 'today', true, start + 200)
    later.version++
    data.set(active, JSON.stringify(later))
    return send(path, options)
  }, start)
  assert.equal(current().upload!.ack, first.version)
  assert.equal(current().version, first.version + 1)
  await syncOnce(send, start + 250)
  assert.equal(messages.length, 2)
  assert.equal((messages[1].body as WireReport).days[0].last, 'today')
  nav.onLine = false
  assert(await leave(first.sample))
  assert.equal(data.has(active), false)
  assert(data.has(pending))
  assert.deepEqual(Object.keys(JSON.parse(data.get(pending)!)).sort(), [
    'erase',
    'expires',
    'failures',
    'retryAt',
  ])
  assert(!JSON.stringify([...data]).includes(first.upload!.write))
  assert(!(await join(p, 'advanced', true)))
  assert(await join(p, 'other'))
  await syncOnce(send, start + 300)
  assert.equal(messages.length, 2)
  nav.onLine = true
  await syncOnce(send, start + 500)
  assert.equal(messages.length, 3)
  assert.equal(messages.at(-1)?.method, 'DELETE')
  assert.equal(messages.at(-1)?.body, undefined)
  assert.equal(messages.at(-1)?.token, first.upload!.erase)
  assert(!data.has(pending))
  assert.equal(current().upload, undefined)
  await syncOnce(send, start + 600)
  assert.equal(messages.length, 3)
})
test('退出时中止在途回传，旧响应不会恢复内测，删除失败后可补发', async (t) => {
  const { current, send, messages, data } = local(t)
  assert(await join(fresh(), 'beginner', true))
  const state = current()
  await syncOnce(async (path, options) => {
    await leave(state.sample)
    assert.equal(options.signal.aborted, true)
    return send(path, options)
  })
  assert(!data.has(active))
  assert(data.has(pending))
  await syncOnce(async () => ({ ok: false }))
  assert(data.has(pending))
  assert.equal(currentReport(), null)
  await retry()
  await syncOnce(send)
  assert(!data.size)
  assert.equal(messages.at(-1)?.method, 'DELETE')
})
test('30 天后不再采集，过补传期停止联网，到期清除凭据与自动样本', async (t) => {
  const { current, send, messages, data } = local(t)
  const p = fresh()
  assert(await join(p, 'advanced', true))
  const state = current()
  observe(state, p, 'today', true, expiresAt(state, 0) + 3600000)
  assert.equal(state.days.length, 0)
  assert.equal(wireReport(state, expiresAt(state, 7)), undefined)
  await syncOnce(send, expiresAt(state, 7))
  assert.equal(messages.length, 0)
  await cleanExpired(expiresAt(state, 15))
  assert.equal(data.size, 0)
  assert(await join(p, 'other', true))
  const second = current()
  await leave(second.sample)
  assert(data.has(pending))
  await cleanExpired(expiresAt(second, 15))
  assert.equal(data.size, 0)
})
test('一份满载记录也小于 32 KiB，不导出原文、原始路由、时区和事件流水', async (t) => {
  const { current } = local(t)
  assert(await join(fresh(), 'beginner', true))
  const p = current()
  for (let d = 0; d < 30; d++)
    for (const room of rooms)
      observe(p, { drafts: {} }, room + '/sensitive', true, p.joined + d * 86400000)
  p.upload!.steps = Array.from({ length: 44 }, (_, i) => ({
    station: 1 + Math.floor(i / 4),
    step: 1 + (i % 4),
    elapsed: 1800000,
    played: true,
    done: true,
    replays: 99,
    hint: true,
    transcript: true,
    misses: 99,
  }))
  for (let i = 1; i < 12; i++) {
    p.learnt[i] = p.joined
    p.responses[i] = { correct: false, assisted: true }
  }
  const raw = JSON.stringify(wireReport(p, p.joined + 30 * 86400000))
  assert(Buffer.byteLength(raw) < 32000)
  for (const key of ['sensitive', 'joined', 'zone', 'sample', 'clock', 'http://', 'https://'])
    assert(!raw.includes(key))
})
