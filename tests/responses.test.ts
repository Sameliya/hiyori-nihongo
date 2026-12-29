import assert from 'node:assert/strict'
import test from 'node:test'
import { produce } from 'immer'
import { fresh, logEvent, diagnostics, type Profile } from '../src/lib/profile'
import { verify, backup, restore } from '../src/lib/storage'
import { migrateRecords } from '../src/lib/domains'
import { journalChange, changedRecords, replayRecords } from '../src/lib/operations'
import {
  quizItem,
  quizRow,
  repairAnswer,
  retryAnswer,
  selectAnswer,
  selection,
} from '../src/records/answers'
import { progress, problem, readings, record } from '../src/advanced/practice'
import { reconcileKnowledge, migrateKnowledge } from '../src/knowledge/engine'
import { lessonTopic, topicKey } from '../src/knowledge/schedule'
import { share, sections, reunite, combine } from '../src/services/replica'

const id = quizItem(3, 1)
const topic = topicKey(lessonTopic(3)!)
const at = Date.UTC(2026, 11, 28)
function change(p: Profile, t: number, f: (state: Profile) => void) {
  const older = structuredClone(p)
  f(p)
  reconcileKnowledge(older, p, t)
}
function submit(p: Profile, value: number, t: number) {
  change(p, t, (d) => {
    const attempt = selectAnswer(d, id, value)
    assert.ok(attempt)
    logEvent(d, 'daily:d3-1', '语法', value === 0, 8, 3, '练习', 0, t, attempt)
  })
}

test('看完解析，重试两次再订正。重开与旧档重建都只认首答一次', async () => {
  const p = fresh()
  submit(p, 1, at)
  const original = structuredClone(p.knowledge!.nodes[topic])
  assert.equal(original.first, 'miss')
  assert(!selectAnswer(p, id, 2))
  assert(retryAnswer(p, id))
  assert.equal(selection(p, id), -1)
  const restored = await restore(await backup(p, ''), '')
  assert.deepEqual(quizRow(restored, id), { first: 1, answer: 1, retrying: true })
  submit(restored, 3, at + 1000)
  assert(retryAnswer(restored, id))
  submit(restored, 0, at + 2000)
  assert.deepEqual(quizRow(restored, id), { first: 1, answer: 0 })
  assert.equal(retryAnswer(restored, id), false)
  assert.deepEqual(restored.knowledge!.nodes[topic], original)
  assert.equal(restored.knowledge!.nodes[topic].correct, 0)
  assert.equal(restored.knowledge!.nodes[topic].weak, true)
  assert.equal(restored.knowledge!.nodes[topic].memory.reps, 1)
  delete restored.knowledge
  migrateKnowledge(restored)
  assert.deepEqual(restored.knowledge, p.knowledge)
})

test('旧版正处于再答时，已删除的选择不能让下一次正确重记为首答', () => {
  const p = fresh()
  change(p, at, (d) => {
    d.drafts['quiz:3:1'] = '1'
    logEvent(d, 'daily:d3-1', '语法', false, 8, 3, '练习', 0, at)
  })
  delete p.drafts['quiz:3:1']
  const original = structuredClone(p.knowledge)
  submit(p, 0, at + 1000)
  assert.equal(quizRow(p, id)?.first, null)
  assert.deepEqual(p.knowledge, original)
})

test('旧数值和日文答案分开迁移，修正先于原答也可恢复。游标和坏记录原样保留', async () => {
  const old = fresh()
  Object.assign(old.drafts, {
    'quiz:99:2': '3',
    'side:0': '1',
    'advanced:v1:context:障壁:fixed': '障壁',
    'advanced:v1:context:障壁': '境界',
    'advanced:v1:sound:障壁': 'しょうへき',
    'advanced:v1:cursor': '3/0',
    'quiz:101:1': '0',
    'quiz:1:0': '-1',
    'side:4': '3',
    'note:3': '我自己的笔记',
  })
  const next = verify(old)
  assert.deepEqual(next.domains?.quiz, {
    '99:2': { first: null, answer: 3 },
    'side:0': { first: null, answer: 1 },
  })
  assert.deepEqual(next.domains?.supplement, {
    'context:障壁': { first: '境界', fixed: '障壁' },
    'sound:障壁': { first: 'しょうへき' },
  })
  assert.deepEqual(next.drafts, {
    'advanced:v1:cursor': '3/0',
    'quiz:101:1': '0',
    'quiz:1:0': '-1',
    'side:4': '3',
    'note:3': '我自己的笔记',
  })
  assert.deepEqual(await restore(await backup(old, ''), ''), next)
  assert(!next.knowledge)
  const again = structuredClone(next)
  migrateRecords(again)
  assert.deepEqual(again, next)
  again.drafts['quiz:99:2'] = '2'
  assert.throws(() => verify(again), /不一致/)
  delete again.drafts['quiz:99:2']
  again.drafts['advanced:v1:context:障壁'] = '障壁'
  assert.throws(() => verify(again), /不一致/)
})

test('支线重试、错题本修正不改首次选择，不允许伪造选项和未答的订正', () => {
  const p = fresh(),
    side = 'side:2'
  assert(!repairAnswer(p, side))
  for (const key of ['side:5', '0:1', '100:3', '03:2', '4:02']) assert(!selectAnswer(p, key, 0))
  assert(!selectAnswer(p, side, 3))
  assert(selectAnswer(p, side, 2))
  assert(retryAnswer(p, side))
  assert(!retryAnswer(p, side))
  assert(repairAnswer(p, side))
  assert.deepEqual(quizRow(p, side), { first: 2, answer: 0 })
  assert.equal(selection(p, side), 0)
  assert(!retryAnswer(p, side))
  const invalid = (entry: unknown) => ({ ...p, domains: { version: 1, quiz: { 'side:1': entry } } })
  for (const row of [
    { first: 0, answer: 2 },
    { first: 3, answer: 0 },
    { first: 2, answer: 0, retrying: true },
    { first: 1, answer: -1 },
  ])
    assert.throws(() => verify(invalid(row)))
})

test('活跃分块位置兼容旧版。不同小题可合并，同题分歧与加练订正不会覆盖', () => {
  const base = fresh()
  const q = problem(readings[0], false)
  const left = produce(base, (d) => {
    selectAnswer(d, id, 2)
    record(d, q, readings[0].alternatives[0])
  })
  const right = produce(base, (d) => {
    selectAnswer(d, quizItem(3, 2), 0)
  })
  const other = produce(base, (d) => {
    selectAnswer(d, id, 0)
  })
  const all = produce(left, (d) => replayRecords(d, changedRecords(base, right)))
  const synced = combine(share(base), share(left), share(right))
  assert.deepEqual(synced.merged, share(all))
  assert.deepEqual(combine(share(base), share(left), share(other)).conflicts, ['quiz'])
  assert.equal(sections(share(all)).length, 37)
  assert.deepEqual(reunite(sections(share(all))), share(all))
  const legacy = sections(share(base))
  legacy[2] = JSON.stringify({ drafts: { 'quiz:3:2': '0' } })
  assert.deepEqual(reunite(legacy).domains?.quiz?.['3:2'], { first: null, answer: 0 })
  const oldIndex = sections(share(base)),
    now = sections(share(all))
  assert.deepEqual(
    now.flatMap((s, i) => (s === oldIndex[i] ? [] : [i])),
    [19],
  )
  const repaired = produce(all, (d) => record(d, q, q.answer))
  assert(progress(repaired, q).repaired)
  const events = journalChange(base, repaired, at).changes!
  assert.deepEqual(events[0].changes, ['quiz', 'supplement'])
  assert(!JSON.stringify(events).includes(q.answer))
})

test('只有旧选项而没有日志，导出后重新推算时订正仍不计独立首答，也不扣通关奖励', async () => {
  const old = fresh()
  old.drafts['quiz:3:1'] = '1'
  const p = verify(old)
  assert(retryAnswer(p, id))
  submit(p, 0, at)
  const copy = await restore(await backup(p, ''), '')
  migrateKnowledge(copy)
  assert.equal(copy.knowledge, undefined)
  assert.equal(copy.log[0].correction, true)
  assert.equal(copy.awards['daily:d3-1'], 8)
  const skill = diagnostics(copy).find((d) => d.skill === '语法')!
  assert.equal(skill.repeated, 1)
  assert.equal(skill.total, 0)
})
