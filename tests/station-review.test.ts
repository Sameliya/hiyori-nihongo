import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import records from '../content/station/review.json' with { type: 'json' }
import { stationPlans } from '../content/station'
import { readSources } from '../scripts/parse'

// The reviewer chose answer text after seeing the stimulus and three options,
// without the official answer or explanation. Reordering options is harmless
// precisely when the key still points to that same text. See docs/station-review.md.
test('百站盲审记录覆盖 500 道题，题面、听力材料和答案文字均与独立作答一致', () => {
  const lessons = readSources().courses
  assert.equal(records.length, 100)
  assert.equal(stationPlans.length, records.length)
  const changed: number[] = []
  for (const [i, plan] of stationPlans.entries()) {
    const record = records[i]
    assert.equal(record.day, plan.day)
    assert.equal(new Set(record.reviewedAgain).size, record.reviewedAgain.length)
    assert(record.reviewedAgain.every((n) => Number.isInteger(n) && n >= 1 && n <= 5))
    const observed = [...plan.check, plan.tomorrow, plan.week].map((q, j) => [
      j === 2 ? lessons[i].quiz[2].material : q.source,
      q.ask,
      ...[...q.options].sort(),
      q.options[q.key],
    ])
    const digest = createHash('sha256').update(JSON.stringify(observed)).digest('hex')
    if (record.sha256 !== digest) changed.push(plan.day)
  }
  assert.deepEqual(changed, [], '题面或答案有变动，请按 docs/station-review.md 重新盲审涉及站点。')
})
