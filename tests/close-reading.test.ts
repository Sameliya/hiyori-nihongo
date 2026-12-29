import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readSources } from '../scripts/parse'
import { clueKey, clueText, clip, repairedClue, readClue, submitted } from '../src/lib/closeReading'
import { bossDays, bossPaper } from '../src/lib/course'
import { fresh, profileSchema, reconcileQuestion, diagnostics, logEvent } from '../src/lib/profile'

const { courses } = readSources()

test('百篇夹句原文逐字符无损，四处选段完整，每题独立判读', () => {
  assert.equal(courses.length, 100)
  const prompts = new Set<string>()
  for (const d of courses) {
    const rows = clueText(d)
    const { correct, prompt, choices } = d.clue
    assert.equal(rows.map((v) => v.phrase).join(''), d.japanese)
    assert.deepEqual(
      rows.filter((v) => v.pick != null).map((v) => v.phrase),
      choices,
    )
    assert.notEqual(prompt, d.quiz[0].prompt)
    prompts.add(prompt)
    for (const n of [0, 1, 2, 3]) {
      const k = clueKey(d.day)
      const p = fresh()
      assert.equal(clip(p, d, undefined, { type: 'grade' }), false)
      assert(clip(p, d, undefined, { type: 'select', n }))
      assert.equal(clip(p, d, undefined, { type: 'grade' }), false)
      assert(clip(p, d, readRecord(p, k), { type: 'grade' }))
      assert.equal(clip(p, d, readRecord(p, k), { type: 'grade' }), false)
      assert.equal(submitted(p, d), correct === n)
      assert.equal(p.awards[k] ?? 0, correct === n ? 10 : 0)
      if (n !== correct) {
        assert.equal(p.mistakes[k].given, choices[n])
        assert.equal(p.mistakes[k].answer, choices[correct])
        assert(clip(p, d, readRecord(p, k), { type: 'retry' }))
        assert(clip(p, d, readRecord(p, k), { type: 'select', n: correct }))
        assert(clip(p, d, readRecord(p, k), { type: 'grade' }))
        assert.equal(p.mistakes[k].solved, true)
        assert(p.cards['err:' + k])
      }
      const restored = profileSchema.parse(JSON.parse(JSON.stringify(p)))
      assert.equal(readClue(restored, d).first, n)
      assert.deepEqual(restored.steps[d.day], ['精读'])
      assert.equal(restored.drafts['quiz:' + d.day + ':0'], undefined)
    }
  }
  assert.equal(prompts.size, 100)
})

test('修正精读不替玩家填小测，修正小测不替玩家夹句，老课印与旧答卷仍保留', () => {
  const d = courses[91],
    p = fresh(),
    k = clueKey(d.day)
  const quiz = 'quiz:' + d.day + ':0'
  p.drafts['read:' + d.day] = '1'
  p.drafts[quiz] = '1'
  const miss = (d.clue.correct + 1) % 4
  clip(p, d, undefined, { type: 'select', n: miss })
  clip(p, d, readRecord(p, k), { type: 'grade' })
  reconcileQuestion(p, d, 0, true)
  assert.equal(p.domains?.quiz?.[d.day + ':0'].answer, 0)
  assert.equal(p.drafts[quiz], undefined)
  assert.equal(p.steps[d.day], undefined)
  assert.equal(submitted(p, d), false)
  const prior = structuredClone(p.domains?.quiz)
  repairedClue(p, d, k)
  assert.deepEqual(p.domains?.quiz, prior)
  assert.equal(readClue(p, d).first, miss)
  assert.equal(submitted(p, d), true)
  assert.deepEqual(p.steps[d.day], ['精读'])
  assert.equal(p.drafts['read:' + d.day], '1')
  logEvent(p, 'daily:' + d.quiz[0].id, '阅读', true)
  const score = diagnostics(p).find((t) => t.skill === '阅读')
  assert.equal(score?.total, 2)
  assert.equal(score?.right, 1)
  p.drafts[k] = '{"selected":-2,"marked":true}'
  assert.equal(readClue(p, d).selected, undefined)
  assert.equal(clip(p, d, readRecord(p, k), { type: 'select', n: 4 }), false)
  assert.deepEqual(p.steps[d.day], ['精读'])
})

type Guess = [string[], number]
function ranks(rows: Guess[]) {
  const counts = [0, 0, 0, 0]
  for (const [options, answer] of rows) {
    const lengths = options.map((v) => [...v.replace(/\s/g, '')].length)
    const n = lengths[answer]
    const earlier = lengths.filter((k) => k < n).length
    const same = lengths.filter((k) => k === n).length
    for (let i = 0; i < same; i++) counts[earlier + i] += 1 / same
  }
  return counts
}
test('依次猜最短、次短、次长、最长，精读和三类小测都接近四选一基线', () => {
  const selections: Guess[][] = [
    courses.map((d) => [d.clue.choices, d.clue.correct]),
    ...[0, 1, 2].map((i) => courses.map((d) => [d.quiz[i].answers, 0] as Guess)),
    bossDays.flatMap((day) =>
      bossPaper(day, courses)
        .filter((q) => q.id.startsWith('d'))
        .map((q) => [q.answers, 0] as Guess),
    ),
  ]
  for (const group of selections) {
    for (const count of ranks(group)) assert.ok(Math.abs(count - group.length / 4) <= 3.5, String(count))
  }
  for (let n = 0; n < 4; n++)
    assert.ok(Math.abs(courses.filter((d) => d.clue.correct === n).length - 25) <= 3)
})
