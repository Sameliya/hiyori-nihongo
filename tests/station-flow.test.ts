import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from '../src/adventure/session'
import { currentStop } from '../src/adventure/route'
import { start as beginChapter } from '../src/finale/engine'
import { writeRecord } from '../src/lib/domains'
import { fresh, type Profile } from '../src/lib/profile'
import { verify } from '../src/lib/storage'
import {
  baselineSections,
  combine,
  localize,
  reunite,
  sections,
  share,
  slotCount,
} from '../src/services/replica'
import { changeStarter, snapshot } from '../src/starter/engine'
import {
  needsOnboarding,
  selectStart,
  setPlacement,
  stationProgress,
  stationTotals,
} from '../src/station/progress'

function deliver(p: Profile, day: number, corrected = false) {
  const run = start(17)
  run.history = Array.from({ length: 4 }, (_, i) => ({
    ...run.current,
    solved: true,
    misses: i === 0 && corrected ? 1 : 0,
    last: i === 1 && day === 1 ? '听林的留言' : '已交付',
  }))
  run.firstRun = run.history.slice()
  run.firstAt = run.updated = p.created
  run.cleared = 1
  writeRecord(p, 'adventure:v1:' + day, run)
}

test('仅空白手帐首次选择路线，零基础可中途改走会假名路径', () => {
  const p = fresh()
  assert(needsOnboarding(verify(p)))
  selectStart(p, 'zero')
  assert.equal(stationProgress(verify(p), 1).nextPath, 'starter/0')
  assert(changeStarter(p, snapshot(p, 0), { type: 'begin' }))
  const lane = structuredClone(p.starter)
  selectStart(p, 'skipped')
  assert.deepEqual(verify(p).starter, lane)
  assert.equal(needsOnboarding(p), false)
  assert.equal(stationProgress(p, 1).nextPath, 'lesson/1/0')
  const old = fresh()
  delete old.onboarding
  assert.equal(verify(old).onboarding, 'skipped')
  assert.equal(needsOnboarding(verify(old)), false)
})

test('保存笔记、完成专项或已开始章末任务后，访问假名页不会改写学习路线', () => {
  const profiles = [fresh(), fresh(), fresh()]
  profiles[0].finale = { 7: beginChapter(7, 82) }
  profiles[1].drafts['note:1'] = 'は 在这里读 wa'
  profiles[2].drafts['progress:last-step'] = '2026-12-29'
  for (const p of profiles) {
    assert.equal(needsOnboarding(verify(p)), false)
    assert(changeStarter(p, snapshot(p, 0), { type: 'begin' }))
    assert.notEqual(p.onboarding, 'zero')
    assert.equal(stationProgress(p, 1).needsKana, false)
  }
})

test('定级只标出未尝试的前置站，可回看且不折算成绩和掌握印', () => {
  const p = fresh()
  deliver(p, 2)
  p.steps[15] = ['新知']
  p.drafts[currentStop] = '2'
  const before = structuredClone(p)
  assert.equal(setPlacement(p, 64), false)
  assert.deepEqual(p, before)
  assert(setPlacement(p, 61))
  assert.equal(p.day, 61)
  assert.equal(p.drafts[currentStop], undefined)
  assert.equal(stationProgress(p, 1).skipped, true)
  assert.equal(stationProgress(p, 2).skipped, false)
  assert.equal(stationProgress(p, 15).current, 'practice')
  assert.equal(stationProgress(p, 61).nextPath, 'lesson/61/0')
  const totals = stationTotals(verify(p))
  assert.deepEqual(
    totals.levels.map((r) => r.skipped),
    [13, 20, 25, 0, 0],
  )
  assert.deepEqual([totals.skipped, totals.cleared, totals.mastered], [58, 0, 0])
  p.steps[1] = ['新知']
  assert.equal(stationTotals(p).skipped, 57)
  assert.deepEqual(p.scores, [])
  assert.deepEqual(p.cards, {})
})

function previous() {
  const old = fresh()
  delete old.onboarding
  old.steps[1] = ['新知', '小测']
  old.steps[2] = ['新知', '听力', '口语', '精读', '写作', '小测']
  old.steps[3] = ['新知']
  deliver(old, 1, true)
  deliver(old, 3)
  return old
}

test('迁移只承接已有学、练、旧测三项凭据，保留改答记录，不虚构听力或跨日掌握', () => {
  const p = verify(previous())
  assert.deepEqual(p.legacyStations, [1])
  const one = stationProgress(p, 1)
  assert(one.cleared && one.carried && !one.independent && !one.mastered)
  assert(one.lessonPractice.corrected && !one.lessonPractice.helped)
  assert.equal(one.result.due, undefined)
  assert.equal(stationProgress(p, 2).current, 'practice')
  assert.equal(stationProgress(p, 3).current, 'test')
  p.steps[3].push('小测')
  assert.equal(stationProgress(verify(p), 3).cleared, false)
  assert.equal(stationTotals(p).cleared, 1)
  assert.deepEqual(verify(p), p)
})

test('旧版云存档的升级标记和旧通关凭据随下一次增量同步一起发送', () => {
  const raw = sections(share(previous()))
  assert.equal(raw.length, slotCount)
  const first = reunite(raw)
  const baseline = baselineSections(first)
  assert.deepEqual(
    baseline.flatMap((v, i) => (v === undefined ? [i] : [])),
    [0, 1],
  )
  const local = localize(first, fresh())
  local.drafts['note:1'] = '次日记得回来'
  const updated = sections(share(local))
  const changed = updated.flatMap((v, i) => (baseline[i] === v ? [] : [i]))
  assert.deepEqual(changed, [0, 1, 2])
  const synced = reunite(raw.map((s, i) => (changed.includes(i) ? updated[i] : s)))
  assert.equal(synced.onboarding, 'skipped')
  assert.deepEqual(synced.legacyStations, [1])
  assert.deepEqual(baselineSections(synced), updated)
  assert.equal(stationProgress(synced, 1).carried, true)
  const withoutCredit = fresh()
  delete withoutCredit.onboarding
  assert.deepEqual(
    baselineSections(reunite(sections(share(withoutCredit)))).flatMap((v, i) =>
      v === undefined ? [i] : [],
    ),
    [0],
  )
})

test('跨设备不同起点不拼接，回看记录可以与定级一起保留', () => {
  const base = fresh()
  const a = structuredClone(base)
  const b = structuredClone(base)
  setPlacement(a, 36)
  setPlacement(b, 61)
  const conflict = combine(share(base), share(a), share(b))
  assert(!conflict.merged && conflict.conflicts.includes('placement'))
  const c = structuredClone(base)
  c.drafts['note:1'] = '回去看过车票'
  const merged = combine(share(base), share(a), share(c))
  assert(merged.merged)
  assert.equal(merged.merged.day, 36)
  assert.equal(merged.merged.placement, 36)
  assert.equal(merged.merged.drafts['note:1'], c.drafts['note:1'])
})
