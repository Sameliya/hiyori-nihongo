import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, leave, currentReport, recordPilotTransfer } from '../src/pilot/journal'
import { fresh } from '../src/lib/profile'
import { week } from '../src/pilot/transfer'

test('内测默认关闭，显式加入后按站点隔离，退出会清除，其他标签的旧事件不能复活记录', async (t) => {
  const data = new Map<string, string>()
  const doc = { baseURI: 'https://example.invalid/jp/#journal' }
  let queue = Promise.resolve<unknown>(null)
  let denied = false
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (denied) throw new Error('full')
      data.set(k, v)
    },
    removeItem: (k: string) => data.delete(k),
  }
  const nav = {
    locks: {
      request: (_key: string, run: () => unknown) => {
        queue = queue.then(run, run)
        return queue
      },
    },
  }
  for (const [key, value] of Object.entries({ document: doc, localStorage: storage, navigator: nav })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev)
      else Reflect.deleteProperty(globalThis, key)
    })
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  const p = fresh()
  const original = structuredClone(p)
  recordPilotTransfer('1', true)
  assert.equal(currentReport(), null)
  assert.equal(data.size, 0)
  denied = true
  assert.equal(await join(p, 'advanced'), false)
  assert.equal(currentReport(), null)
  denied = false
  assert(await join(p, 'beginner'))
  assert.equal(await join(p, 'advanced'), false)
  assert.equal(currentReport()?.group, 'beginner')
  const [key] = data.keys(),
    run = JSON.parse(data.get(key)!)
  assert.equal(key, 'hiyori-pilot:v1:/jp/')
  assert.notEqual(key, 'hiyori.v1')
  assert.deepEqual(p, original)
  assert.equal(data.size, 1)
  doc.baseURI = 'https://example.invalid/other/'
  assert.equal(currentReport(), null)
  doc.baseURI = 'https://example.invalid/jp/'
  run.joined -= week + 100000
  run.learnt['1'] = run.joined + 5000
  run.learnt['2'] = run.joined + 7000
  data.set(key, JSON.stringify(run))
  recordPilotTransfer('1', false)
  recordPilotTransfer('1', true)
  await queue
  const report = currentReport()
  assert(report)
  assert.deepEqual(report.responses, { 1: { correct: false, assisted: false } })
  assert(!JSON.stringify(report).includes(run.joined.toString()))
  assert(!Object.hasOwn(report, 'zone'))
  assert(!Object.hasOwn(report, 'learnt'))
  const stop = leave(run.sample)
  recordPilotTransfer('2', true)
  assert(await stop)
  await queue
  assert.equal(data.size, 0)
  assert.equal(currentReport(), null)
  assert.deepEqual(p, original)
  assert(await join(p, 'other'))
  assert.notEqual(currentReport()?.sample, run.sample)
  assert.equal(await leave(run.sample), false)
  assert.deepEqual(currentReport()?.responses, {})
  data.set(key, 'broken')
  assert.equal(currentReport(), null)
  assert(!(await join(p, 'beginner')))
  assert(await leave())
  assert.equal(data.size, 0)
})
