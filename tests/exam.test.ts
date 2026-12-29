import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSources } from '../scripts/parse'
import { useLibrary, bossDays, questionPool, routes } from '../src/lib/course'
import { grade, stages, shuffle } from '../src/lib/exam'
import { newSitting, stageIndices, updateExam } from '../src/lib/seats'
import { fresh, profileSchema } from '../src/lib/profile'
const lib = readSources()
useLibrary(lib)
for (const id of [
  ...Object.keys(lib.papers),
  ...bossDays.filter((n) => n <= lib.courses.length).map((n) => 'boss' + n),
]) {
  test(id + ' · 满分、零分、各场互斥、答题续存与重复提交', () => {
    const qs = questionPool(id)
    assert.ok(qs.length)
    const boss = id.startsWith('boss')
    const a = newSitting(id, true)
    const indices = stages(id).flatMap((_, i) => stageIndices({ ...a, stage: i }, qs))
    assert.deepEqual(
      indices,
      qs.map((_, i) => i),
    )
    const s = fresh()
    s.attempts[id] = a
    a.answers.fill(0)
    for (let i = 0; i < stages(id).length; i++) {
      assert.equal(a.stage, i)
      a.break = false
      for (const index of stageIndices(a, qs)) if (qs[index].bank === '听力') a.played.push(index)
      updateExam(s, id)
    }
    assert.equal(s.scores[0].score, boss ? 100 : 180)
    assert.equal(s.scores[0].passed, true)
    const xp = { ...s.awards }
    updateExam(s, id)
    assert.deepEqual(s.awards, xp)
    const attempt = newSitting(id, false)
    s.attempts[id] = attempt
    attempt.answers.fill(1)
    updateExam(s, id)
    assert.equal(s.scores[0].score, 0)
    assert.equal(s.scores[0].passed, false)
    assert.equal(Object.keys(s.mistakes).length, qs.length)
    assert.equal(Object.keys(s.cards).length, qs.length)
    assert.doesNotThrow(() => profileSchema.parse(JSON.parse(JSON.stringify(s))))
    assert.equal(
      grade(
        id,
        qs,
        qs.map(() => -1),
      ).score,
      0,
    )
    if (!boss) {
      const fail = grade(
        id,
        qs,
        qs.map((q) => (q.bank === '听力' ? 1 : 0)),
      )
      assert.ok(fail.score >= routes.find((r) => r.level === id)!.pass)
      assert.equal(fail.passed, false)
    }
    assert.ok(new Set(qs.map((q, i) => shuffle(q.answers.length, a.seed + i).indexOf(0))).size > 1)
  })
}
test('N1 题型与时限', () => {
  const qs = lib.papers.N1
  assert.deepEqual(
    stages('N1').map((s) => s.minutes),
    [110, 55],
  )
  assert.deepEqual(
    ['词汇', '语法', '阅读', '听力'].map((bank) => qs.filter((q) => q.bank === bank).length),
    [25, 20, 26, 30],
  )
  assert.ok(qs.filter((q) => q.type === '即时应答').every((q) => q.answers.length === 3))
})
test('N1 连播轨道 55 分钟；30 次报题和音频选项的顺序匹配', async () => {
  const { default: plan } = await import('../src/data/n1-timeline.json', { with: { type: 'json' } })
  assert.equal(plan.total, 55 * 60)
  assert.equal(plan.items.length, 30)
  assert.ok(plan.spoken >= 1800)
  let end = 0
  for (const [index, item] of plan.items.entries()) {
    assert.equal(item.index, index + 71)
    assert.equal(item.begin, end)
    assert.ok(item.begin < item.answer && item.answer < item.end)
    if (item.preview !== undefined) assert.ok(item.preview < item.resume! && item.resume! < item.answer)
    const q = lib.papers.N1[item.index]
    assert.deepEqual(item.order, shuffle(q.answers.length, plan.orderSeed + item.index))
    end = item.end
  }
  assert.equal(end, plan.review)
  assert.ok(end < plan.total)
  assert.equal(lib.papers.N1[99].material, lib.papers.N1[100].material)
})
