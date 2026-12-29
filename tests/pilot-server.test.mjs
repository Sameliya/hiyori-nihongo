import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { tsImport } from 'tsx/esm/api'
import { createPilotService } from '../server/pilot.mjs'
import { areas } from '../server/pilot-fields.mjs'
const { rooms, observe, enroll, optIn, wireReport, markTransfer, exportReport } = await tsImport(
  '../src/pilot/metrics.ts',
  import.meta.url,
)
const { issue } = await tsImport('../src/pilot/records.ts', import.meta.url)
const hour = 3600000,
  day = 24 * hour
const start = Date.UTC(2027, 0, 1, 12)
const learner = () => ({ drafts: {} })
const register = async (origin = start, zone = 'UTC', group = 'beginner') => {
  const p = enroll(learner(), group, origin, zone, crypto.randomUUID())
  optIn(p, await issue())
  p.version++
  return p
}
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const service = createPilotService(db)
  return {
    db,
    ...service,
    post: (p, now = start, body = wireReport(p, now), token = p.upload.write) =>
      service.handle({
        method: 'POST',
        path: 'pilot/record',
        authorization: 'Bearer ' + token,
        body,
        now,
      }),
    del: (p, now = start, token = p.upload.erase) =>
      service.handle({
        method: 'DELETE',
        path: 'pilot/record',
        authorization: 'Bearer ' + token,
        now,
      }),
  }
}
function lesson(at) {
  const data = learner()
  const solved = {
    solved: true,
    hint: false,
    transcript: false,
    first: '私の名前',
    last: '冗長な個人データ',
    misses: 0,
    plays: 0,
  }
  const history = [
    { ...solved, plays: 1, voices: [2, 1] },
    { ...solved, last: '听林的留言' },
    { ...solved, plays: 2 },
    { ...solved },
  ]
  data.drafts['adventure:v1:1'] = JSON.stringify({
    seed: 42,
    history,
    firstRun: history,
    current: solved,
    firstAt: at,
    updated: at,
  })
  data.drafts['note:1'] = 'private-text@example.invalid'
  return data
}

test('按完整注册分母统计回访，同意后再未启动和只打开页面都计入已满观察日的分母', async (t) => {
  const { post, summary, db } = fixture(t)
  assert.deepEqual(areas, [...rooms])
  assert.equal(summary(start).all.registrations, 0)
  assert.equal(summary(start).all.retention.D1.percent, null)
  const people = await Promise.all(
    Array.from({ length: 40 }, (_, i) => register(start, 'UTC', i % 2 ? 'advanced' : 'beginner')),
  )
  for (const p of people) {
    assert.equal(post(p).status, 200)
    assert.equal(post(p).status, 200)
  }
  assert.equal(summary(start).all.registrations, 40)
  assert.equal(summary(start + 12 * hour - 1).all.firstDay.completed.percent, null)
  assert.deepEqual(summary(start + 12 * hour).all.firstDay.completed, {
    hits: 0,
    eligible: 40,
    percent: 0,
  })
  assert.deepEqual(summary(start + 12 * hour).all.firstDay.incompleteAt, {
    unopened: 40,
    step1: 0,
    step2: 0,
    step3: 0,
    step4: 0,
  })
  for (const [i, p] of people.slice(0, 20).entries()) {
    observe(p, learner(), 'today', i < 10, start + day)
    observe(p, learner(), 'today', false, start + day)
    p.version++
    assert.equal(post(p, start + day).status, 200)
  }
  assert.equal(summary(start + 36 * hour - 1).all.retention.D1.percent, null)
  assert.deepEqual(summary(start + 36 * hour).all.retention.D1, { hits: 10, eligible: 40, percent: 25 })
  const late = await register(start + 14 * day)
  assert.equal(post(late, start + 14 * day).status, 200)
  assert.deepEqual(summary(start + 14 * day).all.retention.D7, { hits: 0, eligible: 40, percent: 0 })
  assert.equal(summary(start + 14 * day).all.retention.D14.percent, null)
  assert.deepEqual(summary(start + 14.5 * day).all.retention.D14, { hits: 0, eligible: 40, percent: 0 })
  db.exec('PRAGMA query_only=ON')
  const result = summary(start + 15 * day)
  assert.equal(result.all.registrations, 41)
  assert.equal(result.cohorts.advanced.registrations, 20)
  assert.equal(result.all.screensReached.today, 20)
  assert.equal(result.all.screensReached.press, 0)
  for (const p of people) {
    for (const secret of [p.sample, p.upload.id, p.upload.write, p.upload.erase])
      assert(!JSON.stringify(result).includes(secret))
  }
})
test('自动回传按白名单拒绝原文、原始路径、非法步骤和伪造答题，不能公开读取摘要', async (t) => {
  const { post, handle, summary } = fixture(t)
  const p = await register()
  const raw = wireReport(p, start)
  for (const invalid of [
    { ...raw, name: '人名' },
    { ...raw, audio: 'base64' },
    { ...raw, zone: 'UTC' },
    { ...raw, trace: [0] },
    { ...raw, first: { ...raw.first, text: '私' } },
    { ...raw, first: { ...raw.first, finished: true } },
    { ...raw, days: [{ day: 18, active: true, last: 'map', areas: ['map'] }] },
    { ...raw, days: [{ day: 0, active: true, last: 'map', areas: ['map', '/path?text=unwanted'] }] },
    {
      ...raw,
      steps: [
        {
          station: 12,
          step: 1,
          seconds: 0,
          replays: 0,
          misses: 0,
          transcript: false,
          hint: false,
          played: false,
          done: false,
        },
      ],
    },
    { ...raw, cutoffs: [1, 2, 3, 4, 5] },
    { ...raw, cutoffs: [1] },
    { ...raw, elapsed: -1 },
    { ...raw, due: { 1: 10080 } },
    { ...raw, responses: { 1: { correct: true, assisted: false } } },
    { ...raw, revision: 0 },
    { ...raw, id: p.sample },
    { ...raw, format: 'manual' },
    JSON.parse(JSON.stringify(raw).replace('{"format"', '{"__proto__":{"name":"secret"},"format"')),
    exportReport(p, start),
  ]) {
    const result = post(p, start, invalid)
    assert.equal(result.status, 400, JSON.stringify(Object.keys(invalid)))
    assert.deepEqual(result.body, { error: 'record' })
  }
  assert.equal(post(p, start, raw, 'invalid').status, 401)
  assert.equal(post(p, start, raw, p.upload.erase).status, 403)
  assert.equal(handle({ method: 'GET', path: 'pilot/record', now: start }).status, 405)
  assert.equal(handle({ method: 'GET', path: 'pilot/summary', now: start }).status, 404)
  assert.equal(summary(start).all.registrations, 0)
})
test('镜像有上限，首次重播、看稿与停留秒数按步骤计入，回看旧站不会改首答', async (t) => {
  const { post, summary, db } = fixture(t)
  const p = await register()
  const incoming = learner()
  observe(p, incoming, 'adventure/1', false, start)
  const before = wireReport(p, start)
  assert.equal(post(p).status, 200)
  observe(p, incoming, 'adventure/1', true, start + 8200)
  observe(p, incoming, 'adventure/1', false, start + hour)
  const seen = lesson(start + hour + 3500)
  const trip = JSON.parse(seen.drafts['adventure:v1:1'])
  trip.firstRun[2].transcript = true
  trip.firstRun[3].misses = 1
  seen.drafts['adventure:v1:1'] = JSON.stringify(trip)
  observe(p, seen, 'adventure/1', true, start + hour + 3500)
  p.version++
  const raw = wireReport(p, start + hour + 3500)
  assert.equal(raw.steps[0].seconds, 12)
  assert.equal(raw.steps[0].replays, 1)
  assert.equal(raw.steps[2].transcript, true)
  assert.equal(raw.steps[3].misses, 1)
  assert.equal(post(p, start + hour + 3500, raw).status, 200)
  assert.equal(post(p, start + hour + 3501, before).body.revision, p.version)
  assert.equal(post(p, start + hour + 3502, raw).body.revision, p.version)
  assert.equal(post(p, start + hour + 3502, { ...raw, group: 'other' }).status, 409)
  assert.equal(
    post(p, start + hour + 3502, { ...raw, revision: p.version + 1, steps: before.steps }).status,
    400,
  )
  assert.equal(
    post(p, start + hour + 3502, {
      ...raw,
      revision: p.version + 1,
      steps: raw.steps.map((s) => ({ ...s, seconds: 2 })),
    }).status,
    409,
  )
  assert.equal(post(p, start + hour + 3502, raw, 'e'.repeat(64)).status, 403)
  const row = JSON.stringify(db.prepare('SELECT * FROM pilot_records').get())
  for (const secret of [
    '冗長',
    '私の名前',
    'private-text',
    '@example.invalid',
    p.sample,
    p.upload.write,
    p.upload.erase,
    'UTC',
  ])
    assert(!row.includes(secret))
  const s = summary(start + 2 * day)
  assert.equal(s.all.firstDay.completed.hits, 1)
  assert.equal(s.all.firstDay.independent.hits, 0)
  assert.equal(s.all.firstDay.heardBothParts.hits, 1)
  assert.equal(s.stages.length, 4)
  assert.equal(s.stages[0].medianVisibleSeconds, 12)
  assert.equal(s.stages[2].readTranscript, 1)
  assert.equal(s.stages[3].missed, 1)
})
test('七日新题能反映失访，未答只算可答，提示剔除，首次作答不可更改', async (t) => {
  const { post, summary } = fixture(t)
  const people = await Promise.all([register(), register(), register(), register()])
  for (const p of people) {
    observe(p, lesson(start), 'adventure/1', true, start)
    assert.equal(post(p).status, 200)
  }
  const time = start + 7 * day
  assert.equal(summary(time - 1).all.transfer.answered.eligible, 0)
  for (const [i, p] of people.slice(0, 3).entries()) {
    assert(markTransfer(p, '1', i !== 1, i === 2, time))
    p.version++
    assert.equal(post(p, time).status, 200)
  }
  assert.equal(summary(time).all.transfer.answered.eligible, 4)
  const result = summary(time + 60000)
  assert.deepEqual(result.all.transfer.answered, { hits: 3, eligible: 4, percent: 75 })
  assert.deepEqual(result.all.transfer.independentFirstCorrect, { hits: 1, eligible: 2, percent: 50 })
  assert.equal(result.all.transfer.assisted, 1)
  const raw = wireReport(people[0], time)
  raw.responses['1'].correct = false
  raw.revision++
  assert.equal(post(people[0], time, raw).status, 409)
})
test('删除凭据不能写入，退出与在途登记交错时也不会复活，到期清空', async (t) => {
  const { post, del, summary, purge, db } = fixture(t)
  const p = await register()
  assert.equal(post(p).status, 200)
  assert.equal(del(p, start, p.upload.write).status, 200)
  assert.equal(summary(start).all.registrations, 1)
  assert.deepEqual(del(p).body, { ok: true, deleted: true })
  assert.equal(del(p).status, 200)
  assert.equal(summary(start).all.registrations, 0)
  assert.equal(post(p).status, 410)
  const delayed = await register()
  assert.equal(del(delayed).status, 200)
  assert.equal(post(delayed).status, 410)
  assert.equal(summary(start).all.registrations, 0)
  const last = await register()
  assert.equal(post(last).status, 200)
  assert.equal(summary(start + 44 * day).all.registrations, 1)
  assert.equal(summary(start + 45 * day).all.registrations, 0)
  purge(start + 46 * day)
  for (const table of ['pilot_records', 'pilot_erased']) {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0)
  }
})
test('同一个 UTC 时刻加入，保留夏令时地区各自的完整观察窗', async (t) => {
  const { post, summary } = fixture(t)
  const origin = Date.parse('2027-03-14T00:00:00-08:00')
  const p = await register(origin, 'America/Los_Angeles')
  assert.equal(p.upload.cutoffs[0], 23 * 60)
  assert.equal(post(p, origin).status, 200)
  assert.equal(summary(origin + 47 * hour - 1).all.retention.D1.eligible, 0)
  assert.equal(summary(origin + 47 * hour).all.retention.D1.eligible, 1)
})
test('独立的客户端与内存服务完成整次登记、断网补回、七日答复及撤回', async (t) => {
  const { handle, summary } = fixture(t)
  const client = await tsImport('../src/pilot/journal.ts', import.meta.url)
  const nav = { onLine: true }
  const data = new Map()
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  }
  let now = start
  t.mock.method(Date, 'now', () => now)
  for (const [key, value] of Object.entries({
    navigator: nav,
    document: { baseURI: 'https://example.invalid/study/' },
    localStorage: storage,
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev)
      else Reflect.deleteProperty(globalThis, key)
    })
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  const verbs = []
  const send = async (path, request) => {
    verbs.push(request.method)
    const response = handle({
      method: request.method,
      path,
      body: request.body,
      authorization: 'Bearer ' + request.token,
      now,
    })
    assert.equal(response.status, 200)
    return response.body
  }
  await client.syncOnce(send)
  assert.deepEqual(verbs, [])
  assert(await client.join(learner(), 'beginner', true))
  await client.syncOnce(send)
  assert.equal(summary(now).all.registrations, 1)
  const key = 'hiyori-pilot:v1:/study/'
  const local = () => JSON.parse(data.get(key))
  function record(learner, route, active) {
    const row = local()
    observe(row, learner, route, active, now)
    row.version++
    data.set(key, JSON.stringify(row))
  }
  nav.onLine = false
  now = start + 5000
  record(learner(), 'adventure/1', true)
  now = start + 19000
  record(lesson(now), 'adventure/1', true)
  const completed = now
  await client.syncOnce(send)
  now = start + day
  record(learner(), 'today', true)
  assert.deepEqual(verbs, ['POST'])
  assert.equal(summary(start + 2 * day).all.retention.D1.hits, 0)
  now = start + 2 * day
  nav.onLine = true
  await client.syncOnce(send)
  assert.equal(local().upload.ack, local().version)
  const first = summary(now)
  assert.equal(first.all.retention.D1.hits, 1)
  assert.equal(first.all.firstDay.independent.hits, 1)
  assert.equal(first.stages[0].medianVisibleSeconds, 14)
  now = completed + 7 * day
  client.recordPilotTransfer('1', true, false, now)
  await client.syncOnce(send)
  assert.equal(local().upload.ack, local().version)
  assert.deepEqual(summary(now + 60000).all.transfer.independentFirstCorrect, {
    hits: 1,
    eligible: 1,
    percent: 100,
  })
  nav.onLine = false
  assert(await client.leave(local().sample))
  await client.syncOnce(send)
  assert.equal(summary(now).all.registrations, 1)
  assert.equal(data.has(key), false)
  nav.onLine = true
  await client.syncOnce(send)
  assert.equal(summary(now).all.registrations, 0)
  assert.deepEqual(verbs, ['POST', 'POST', 'POST', 'DELETE'])
  assert.equal(data.size, 0)
})
