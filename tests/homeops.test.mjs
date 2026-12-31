import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { createPostgres } from '../server/homeops.mjs'
import { queryPlan } from '../server/sql.mjs'
import { createServices, apiHandler } from '../server/services.mjs'
import { createSpeechService } from '../server/speech.mjs'

const id = 'a'.repeat(64)
const example = { id, voice: 'nise', text: '林です。', spoken: 'リンです。' }
const model = { engine: 'test', version: '1', style: 0 }
const wave = () => {
  const b = Buffer.alloc(48)
  b.write('RIFF')
  b.write('WAVE', 8)
  return b
}
const make = (render, extra = {}) =>
  createSpeechService({
    library: new Map([[id, example]]),
    discover: async () => ({ nise: model, mao: model, kohaku: model }),
    synthesize: render,
    ...extra,
  })
const post = (service, body = { id }, more = {}) => service.handle({ method: 'POST', body, ...more })
test('范读只允许课件编号、三种指定音色和两档语速，拒绝任意文字和带凭据的请求', async () => {
  let calls = 0
  const service = make(async () => {
    calls++
    return { body: wave() }
  })
  for (const body of [
    {},
    { id, text: 'user' },
    { id, speed: 0.75 },
    { id, voice: 'other' },
    { id, model: 'other' },
    { id, speed: '0.8' },
    { id: id.toUpperCase() },
  ])
    assert.equal((await post(service, body)).status, 400)
  assert.equal((await post(service, { id: 'b'.repeat(64) })).status, 404)
  assert.equal((await post(service, { id }, { authorization: 'unneeded' })).status, 400)
  assert.equal((await post(service, { id }, { method: 'GET' })).status, 405)
  assert.equal(calls, 0)
})
test('同句同声只排一次，语速和音色各自缓存，合成串行且失败后能重试', async () => {
  const calls = []
  let live = 0,
    peak = 0
  const service = make(async (input) => {
    peak = Math.max(peak, ++live)
    calls.push(input)
    await new Promise((r) => setImmediate(r))
    live--
    return { body: wave(), cached: true }
  })
  const results = await Promise.all([
    post(service),
    post(service, { id, speed: 1, voice: 'nise' }),
    post(service, { id, voice: 'mao' }),
    post(service, { id, speed: 0.8 }),
  ])
  assert(results.every((r) => r.status === 200 && r.cached))
  assert.equal(peak, 1)
  assert.equal(calls.length, 3)
  assert.deepEqual(
    calls.map((v) => [v.voice, v.speed]),
    [
      ['nise', 1],
      ['mao', 1],
      ['nise', 0.8],
    ],
  )
  assert(calls.every((v) => v.spoken === example.spoken && v.text === example.text && v.model === model))
  let n = 0
  const recover = make(async () => {
    n++
    if (n === 1) throw Error('private')
    return { body: n === 2 ? Buffer.alloc(200) : wave() }
  })
  for (const status of [503, 503, 200]) {
    const r = await post(recover)
    assert.equal(r.status, status)
    if (status === 503) assert.deepEqual(r.body, { error: 'speech' })
  }
})
test('语音模型离线时仅查已有录音，后台排队数量有上限', async () => {
  const library = new Map(
    Array.from({ length: 7 }, (_, i) => {
      const key = String(i).repeat(64)
      return [key, { ...example, id: key }]
    }),
  )
  const s = make(
    async (request) => {
      if (request.model !== null) throw Error()
      return { body: wave(), cached: true }
    },
    {
      library,
      discover: async () => {
        throw Error()
      },
    },
  )
  const results = await Promise.all([...library.keys()].map((id) => post(s, { id })))
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200, 200, 200, 200, 200, 429],
  )
  assert.equal((await post(s, { id: '6'.repeat(64) })).status, 200)
})
test('语音响应只返回 WAV，保留来源限制、体积限制和原有账号接口', async (t) => {
  const db = new DatabaseSync(':memory:')
  const speech = make(async () => ({ body: wave(), cached: true }))
  const services = createServices(db, { env: {}, speech })
  let handle
  const server = createServer((req, res) => void handle(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    db.close()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  handle = apiHandler(services, { origin })
  const request = (body, source = origin) =>
    fetch(origin + '/api/speech/clip', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { Origin: source, 'Content-Type': 'application/json' },
    })
  assert.equal(services.capabilities, 'pilot,cloud,speech')
  assert.equal((await request({ id }, 'null')).status, 403)
  assert.equal((await request({ id }, 'https://example.invalid')).status, 403)
  assert.equal((await request({ id, surplus: 'x'.repeat(600) })).status, 413)
  const response = await request({ id })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'audio/wav')
  assert.equal(response.headers.get('x-hiyori-speech-cache'), 'hit')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), wave())
  assert.equal((await services.handle({ path: 'save', method: 'GET' })).status, 401)
})
test('关系数据库按请求提交或回滚，等待中的事务不会读到前一笔的临时结果', async (t) => {
  const sent = []
  const db = createPostgres({
    open: () => ({
      async send(q) {
        sent.push(q.op)
        if (q.op === 'get') return { n: q.params[0] }
        if (q.op === 'run') throw Error('synthetic abort')
      },
      close() {},
    }),
  })
  t.after(() => db.close())
  const stmt = db.prepare('SELECT ? AS n')
  const aborted = queryPlan(db, function* () {
    yield stmt.run(1)
  })
  const read = queryPlan(
    db,
    function* () {
      return yield stmt.get(2)
    },
    { readOnly: true },
  )
  await assert.rejects(aborted, /synthetic abort/)
  assert.deepEqual(await read, { n: 2 })
  assert.deepEqual(sent, ['begin', 'run', 'rollback', 'begin', 'get', 'commit'])
})
