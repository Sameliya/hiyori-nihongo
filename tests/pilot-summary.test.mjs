import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { summarize } from '../scripts/pilot-summary.mjs'

const visit = (day, active = true) => ({ day, active, last: 'office', areas: ['office', 'journal'] })
function sample(n) {
  const fresh = n % 3 !== 2
  const step = !fresh ? 0 : n % 5
  const finished = step === 4
  const closedDays = n % 16
  return {
    format: 'hiyori.pilot.1',
    sample: randomUUID(),
    version: 3,
    group: n % 2 ? 'beginner' : 'advanced',
    closedDays,
    first: { fresh, step, heard: finished, finished, independent: finished && n % 2 === 1 },
    days: [visit(0), ...[1, 7, 14].filter((v) => closedDays >= v).map((v) => visit(v, n % 2 === 0))],
    available: [],
    responses: {},
  }
}
test('四十份离线回收表，D1、D7、D14 逐人按观察期去重，不以全样本误作分母', () => {
  const rows = Array.from({ length: 40 }, (_, n) => sample(n))
  const raw = [...rows, ...rows.slice(0, 10), ...rows.slice(10, 20).map((s) => ({ ...s, version: 2 }))]
  const summary = summarize(raw)
  assert.equal(summary.all.participants, 40)
  assert.equal(summary.duplicateExports, 20)
  assert.equal(summary.cohorts.beginner.participants, 20)
  assert.equal(summary.cohorts.advanced.participants, 20)
  assert.deepEqual(summary.all.retention.D1, { hits: 17, eligible: 34, percent: 50 })
  assert.deepEqual(summary.all.retention.D7, { hits: 8, eligible: 16, percent: 50 })
  assert.deepEqual(summary.all.retention.D14, { hits: 0, eligible: 2, percent: 0 })
  assert.equal(summary.cohorts.advanced.retention.D14.percent, null)
  assert.equal(summary.cohorts.other.firstDay.completed.percent, null)
  const fresh = rows.filter((s) => s.first.fresh && s.closedDays)
  assert.equal(summary.all.firstDay.completed.eligible, fresh.length)
  assert.equal(summary.all.firstDay.heardBothParts.hits, fresh.filter((s) => s.first.finished).length)
  assert.equal(
    Object.values(summary.all.firstDay.incompleteAt).reduce((n, c) => n + c, 0),
    fresh.filter((s) => !s.first.finished).length,
  )
  assert.equal(summary.all.firstDay.lastScreen.office, 37)
  assert.equal(summary.all.screensReached.office, 40)
  assert.equal(summary.all.screensReached.press, 0)
  assert.equal(summary.all.transfer.answered.percent, null)
  for (const r of rows) assert(!JSON.stringify(summary).includes(r.sample))
})
test('无提示首答分母剔除提示和未答，按试次统计答题、按人统计参与', () => {
  const a = {
    ...sample(9),
    available: [1, 3, 5],
    responses: { 1: { correct: true, assisted: false }, 3: { correct: true, assisted: true } },
  }
  const b = { ...sample(9), available: [1, 4], responses: { 4: { correct: false, assisted: false } } }
  const c = { ...sample(10), available: [2] }
  const d = sample(3)
  const summary = summarize([a, b, c, d])
  assert.deepEqual(summary.stations[0].answered, { hits: 1, eligible: 2, percent: 50 })
  assert.deepEqual(summary.stations[2].independentFirstCorrect, { hits: 0, eligible: 0, percent: null })
  assert.deepEqual(summary.stations[3].independentFirstCorrect, { hits: 0, eligible: 1, percent: 0 })
  assert.deepEqual(summary.all.transfer, {
    participants: { hits: 2, eligible: 3, percent: 66.7 },
    answered: { hits: 3, eligible: 6, percent: 50 },
    assisted: 1,
    independentFirstCorrect: { hits: 1, eligible: 2, percent: 50 },
  })
  assert.equal(summarize([a, { ...a, available: [1, 3, 4, 5] }]).all.transfer.answered.eligible, 4)
  assert.equal(summarize([{ ...a, available: [1, 3, 4, 5] }, a]).all.transfer.answered.eligible, 4)
  assert.throws(() => summarize([a, { ...a, responses: { 1: { correct: false, assisted: false } } }]))
  assert.throws(() => summarize([{ ...a, available: [1] }]))
  assert.throws(() => summarize([{ ...a, days: [visit(0), visit(0)] }]))
})
test('命令可处理单份与合并清单，输出不带来源文件名和个人编号，误传完整存档时拒绝', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hiyori-pilot-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const p = join(dir, 'secret-player.json'),
    q = join(dir, 'returns.json'),
    s = sample(15)
  writeFileSync(p, JSON.stringify(s))
  writeFileSync(q, JSON.stringify([s, sample(12)]))
  const command = (...names) =>
    spawnSync(process.execPath, ['scripts/pilot-summary.mjs', ...names], { encoding: 'utf8' })
  const ok = command(p, q)
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(JSON.parse(ok.stdout).all.participants, 2)
  assert(!ok.stdout.includes('secret-player'))
  assert(!ok.stdout.includes(s.sample))
  writeFileSync(p, JSON.stringify({ name: 'secret-player', content: 'user data' }))
  const bad = command(q, p)
  assert.equal(bad.status, 1)
  assert.equal(bad.stdout, '')
  assert(!bad.stderr.includes('secret-player') && !bad.stderr.includes('user data'))
})
