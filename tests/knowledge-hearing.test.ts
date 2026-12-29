import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { changeDuty, dutyKey, type Assignment, type DutyAction, type DutyIndex } from '../src/duty/record'
import { readRecord } from '../src/lib/domains'
import { fresh } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { reconcileKnowledge, reviewKnowledge } from '../src/knowledge/engine'
import { hearingCredit, recordHearing } from '../src/knowledge/hearing'
import { knowledgeKey, nodeDue } from '../src/knowledge/schedule'
import { knowledgeSchema } from '../src/knowledge/schema'
import { beginToday, todayPlan } from '../src/today/plan'

const now = Date.UTC(2028, 0, 15, 5)
const day = 86_400_000
const q = JSON.parse(readFileSync('content/duty/hakata.json', 'utf8')) as Assignment
const id = knowledgeKey('listening', 'duty:' + q.id)
const key = dutyKey(q.id)

// Feed state-machine events only. No media objects or playback are involved.
function archived() {
  const p = fresh()
  const previous = structuredClone(p)
  const act = (i: DutyIndex, ...moves: DutyAction[]) => {
    for (const move of moves)
      assert.ok(changeDuty(p, q, i, readRecord(p, key), move, now + (i === 2 ? day : 0)))
  }
  act(
    0,
    { kind: 'begin', seed: 91 },
    { kind: 'transcript' },
    { kind: 'choose', index: q.call.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  act(
    1,
    ...q.desk.proof.map((index) => ({ kind: 'clip', index }) as const),
    { kind: 'choose', index: q.desk.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  act(2, { kind: 'transcript' }, { kind: 'submit', text: q.later.accept[0] }, { kind: 'close' })
  reconcileKnowledge(previous, p, now + day)
  const node = p.knowledge!.nodes[id]
  const at = nodeDue(node)
  const ref = { id, reps: node.memory.reps, due: node.memory.due }
  assert.equal(ref.reps, 2)
  assert.equal(node.assisted, 2)
  assert.equal(node.correct, 0)
  assert.equal(beginToday(p, at), true)
  assert.equal(todayPlan(p, at).next?.item?.id, id)
  return { p, at, ref }
}

test('值班补测要求完整的一次听辨，待播、听了一半、过期令牌都不能记答对', () => {
  const { p, at, ref } = archived()
  const before = structuredClone(p)
  assert.equal(hearingCredit(p.knowledge!.nodes[id]), 'waiting')
  assert.equal(reviewKnowledge(p, ref, 3, at, true), false)
  assert.equal(reviewKnowledge(p, ref, 3, at), false)
  assert.equal(reviewKnowledge(p, ref, 1, at, true), false)
  assert.equal(recordHearing(p, ref, { kind: 'start', token: 'one' }, at - 1), false)
  assert.equal(recordHearing(p, ref, { kind: 'end', token: 'one' }, at), false)
  assert.equal(recordHearing(p, ref, { kind: 'start', token: 'one' }, at), true)
  assert.equal(recordHearing(p, ref, { kind: 'start', token: 'one' }, at), false)
  assert.equal(hearingCredit(p.knowledge!.nodes[id]), 'waiting')
  assert.equal(recordHearing(p, ref, { kind: 'end', token: 'stale' }, at), false)
  assert.equal(reviewKnowledge(p, ref, 3, at, true), false)
  assert.equal(recordHearing(p, ref, { kind: 'end', token: 'one' }, at), true)
  assert.equal(recordHearing(p, ref, { kind: 'end', token: 'one' }, at), false)
  assert.equal(hearingCredit(p.knowledge!.nodes[id]), 'independent')
  assert.equal(reviewKnowledge(p, ref, 3, at, true), true)
  assert.equal(recordHearing(p, ref, { kind: 'transcript' }, at), false)
  const node = p.knowledge!.nodes[id]
  assert.equal(node.first, 'assisted')
  assert.equal(node.last, 'correct')
  assert.equal(node.correct, 1)
  assert.equal(node.assisted, 2)
  assert.equal(node.weak, false)
  assert.equal(node.hearing, undefined)
  assert.equal(node.memory.reps, 3)
  assert.ok(knowledgeSchema.safeParse(p.knowledge).success)
  assert.deepEqual(p.log, before.log)
  assert.equal(readRecord(p, key), readRecord(before, key))
  assert.equal(todayPlan(p, at).complete, true)
})

test('看稿标记与重听次数经备份或换页仍有效，回答正确也不冒充独立听辨', async () => {
  for (const mode of ['transcript', 'replay']) {
    const { p, at, ref } = archived()
    if (mode === 'transcript') {
      assert.ok(recordHearing(p, ref, { kind: 'transcript' }, at))
    } else {
      assert.ok(recordHearing(p, ref, { kind: 'start', token: 'a' }, at))
      assert.ok(recordHearing(p, ref, { kind: 'start', token: 'b' }, at))
      assert.equal(recordHearing(p, ref, { kind: 'end', token: 'a' }, at), false)
      assert.ok(recordHearing(p, ref, { kind: 'end', token: 'b' }, at))
    }
    const copy = await restore(await backup(p, ''), '')
    assert.equal(hearingCredit(copy.knowledge!.nodes[id]), 'assisted')
    assert.ok(reviewKnowledge(copy, ref, 3, at, true))
    const node = copy.knowledge!.nodes[id]
    assert.equal(node.assisted, 3)
    assert.equal(node.correct, 0)
    assert.equal(node.weak, true)
    assert.equal(node.lastRating, 2)
    assert.equal(node.hearing, undefined)
    assert.equal(node.streak, 0)
    assert.equal(node.memory.reps, 3)
    assert.equal(reviewKnowledge(copy, ref, 3, at, true), false)
  }
})
