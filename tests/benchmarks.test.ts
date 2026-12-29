import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSources } from '../scripts/parse'
import { reservePaper } from '../scripts/reserve'
import { putPaper, questionPool, useLibrary } from '../src/lib/course'
import { fullPapers } from '../src/lib/editions'
import { fresh, type Profile } from '../src/lib/profile'
import { newSitting, updateExam } from '../src/lib/seats'
import { fullSummary, overview, submitPractice } from '../src/study/progress'
import { adviceFor, benchmark, focusPath, setLink, stepFrom } from '../src/study/benchmarks'
import { coaching } from '../content/repair'

const lib = readSources()
useLibrary(lib)
for (const id of ['N1B', 'N1C'] as const) putPaper(id, reservePaper(id))
const tests = Object.fromEntries(
  fullPapers.map((id) => [id, { topics: questionPool(id).map((q) => q.type) }]),
)
const minute = 60000
const day = 1440 * minute
const begin = Date.UTC(2026, 1, 1)
function turnIn(p: Profile, id: string, at: number, miss: number[], complete = true) {
  const s = newSitting(id, true, at)
  p.attempts[id] = s
  s.answers = s.answers.map((_, i) => (miss.includes(i + 1) ? 1 : 0))
  updateExam(p, id, at + 110 * minute)
  s.break = false
  s.played = Array.from({ length: complete ? 30 : 29 }, (_, i) => i + 71)
  updateExam(p, id, at + 165 * minute)
  return p.scores[0]
}

test('18 类题按分项分开，综合理解的听力与阅读分别计算；空缺音轨和重考均不进入正式比较', () => {
  const p = fresh()
  const a = turnIn(p, 'N1', begin, [1, 2, 3, 4, 5, 6, 99])
  const b = turnIn(p, 'N1B', a.at + day, [3, 7, 68, 99])
  turnIn(p, 'N1B', b.at + day, [])
  turnIn(p, 'N1C', b.at + 2 * day, [83, 84, 85], false)
  const report = benchmark(overview(p, []).exam, tests)
  assert.equal(report.all.length, 18)
  assert.equal(
    report.all.reduce((n, t) => n + t.total, 0),
    202,
  )
  assert.equal(
    report.all.reduce((n, t) => n + t.missed, 0),
    11,
  )
  assert.equal(report.pair?.latest.first, b)
  assert.equal(report.pair?.earlier.first, a)
  assert.equal(report.all.filter((t) => t.name === '综合理解').length, 2)
  const repeated = report.all.filter((t) => t.affected > 1)
  assert.deepEqual(
    repeated.map((t) => [t.name, t.skill, t.missed]),
    [
      ['汉字读音', '词汇', 7],
      ['综合理解', '听力', 2],
    ],
  )
  assert.equal(focusPath(repeated[0].review[1]), 'revisit/N1B/3/set-1')
  assert.notEqual(
    adviceFor({ bank: '听力', type: '综合理解' }),
    adviceFor({ bank: '阅读', type: '综合理解' }),
  )
})

test('最近两份首卷不够一天时，比较更早交卷的那一份，完成同题型最多三道后回到记录', () => {
  const p = fresh()
  const a = turnIn(p, 'N1C', begin, [1, 2, 3, 4])
  const b = turnIn(p, 'N1B', a.at + day - 1, [5])
  assert.equal(benchmark(overview(p, []).exam, tests).pair, undefined)
  const c = turnIn(p, 'N1', b.at + 1, [6])
  const report = () => benchmark(overview(p, []).exam, tests)
  assert.equal(report().pair?.earlier.first, a)
  assert.equal(report().pair?.latest.first, c)
  assert.deepEqual(
    report().all[0].review.map((x) => x.id),
    ['N1C', 'N1B', 'N1', 'N1C', 'N1C', 'N1C'],
  )
  const rotation = [
    { id: 'N1C', n: 1 },
    { id: 'N1B', n: 5 },
    { id: 'N1', n: 6 },
  ]
  for (let step = 1; step <= 3; step++) {
    const { id, n } = rotation[step - 1]
    const paper = questionPool(id),
      item = coaching[id as keyof typeof coaching][n - 1]
    assert.ok('choices' in item)
    assert.ok(
      submitPractice(p, id, paper[n - 1], item, undefined, { type: 'answer', position: item.correct }),
    )
    const group = setLink(fullSummary(p, id), n, step, overview(p, []).exam, tests)
    assert.equal(group?.step, step)
    if (step === 3) assert.equal(group.more, undefined)
    else assert.equal(group.more?.route, focusPath(rotation[step], step + 1))
  }
  assert.equal(report().all[0].missed, 6)
  assert.equal(report().all[0].review.length, 3)
  assert.equal(stepFrom('set-2'), 2)
  for (const malformed of ['set-4', 'set-0', 'set-1x', '-1', '']) assert.equal(stepFrom(malformed), 0)
})
