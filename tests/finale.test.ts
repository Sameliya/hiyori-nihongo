import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Course } from '../src/lib/course'
import {
  advance,
  canCheck,
  commitFinale,
  currentShift,
  finaleStatus,
  rearrange,
  start,
  type Action,
  type Ledger,
} from '../src/finale/engine'
import { finaleSchema, type Shift } from '../src/finale/schema'
import {
  blankBoard,
  discrepancy,
  ends,
  hourTick,
  leadMinutes,
  proofCount,
  sequence,
  tender,
  timeText,
  validBoard,
  type Board,
  type End,
  type Kind,
} from '../src/finale/rules'
import { story } from '../src/finale/story'

const workouts = (kind: Kind, seed: number): Action[] => {
  const add = (piece: number, target = 0): Action => ({ kind: 'put', piece, target })
  switch (kind) {
    case 'edit':
      return [add(1 - (seed % 2))]
    case 'cash':
      return [...(seed % 2 ? [add(0)] : []), add(1), add(1)]
    case 'serve':
      return [add(0), add(3), add(1, 1), add(2, 2), add(3, 2)]
    case 'sort':
      return [add(2), add(0, 1), add(1, 2)]
    case 'print':
      return [add(0), add(2, 1), add(4, 2)]
    case 'time':
      return [6, 12].map((tick, target) => ({
        kind: 'time',
        target,
        tick: tick - leadMinutes(seed) / 30,
      }))
  }
}
function shift(day: End, seed: number) {
  let s = start(day, seed),
    at = 1000
  const go = (a: Action, changed = true) => {
    const next = advance(day, s, a, at++)
    assert.equal(next !== s, changed, day + ' / ' + s.receipts.length + ' / ' + JSON.stringify(a))
    const parsed = finaleSchema.parse(JSON.parse(JSON.stringify({ [day]: next })))
    s = parsed[day === 7 ? '7' : '11']!
  }
  function finish(spoken: boolean) {
    for (const [i, k] of sequence[day].entries()) {
      if (i) go({ kind: 'next' })
      if (spoken) {
        go({ kind: 'listen' })
        go({ kind: 'heard', token: s.version })
      } else go({ kind: 'text' })
      for (const a of workouts(k, s.seed)) go(a)
      assert(canCheck(s.current!))
      go({ kind: 'check' })
    }
  }
  const status = () => finaleStatus({ finale: { [day]: s } }, day)
  return { go, finish, status, read: () => s }
}

test('两章六轮全部使用本人课件原话和已编译录音，纠错证据逐句有据可查', () => {
  const courses = (JSON.parse(readFileSync('public/library.json', 'utf8')) as { courses: Course[] })
    .courses
  const clips = Object.assign(
    {},
    ...[1, 2].map((n) => JSON.parse(readFileSync('src/data/voice-day' + n + '.json', 'utf8'))),
  )
  for (const day of ends) {
    const source = new Set(
      courses
        .slice(day === 7 ? 0 : 7, day)
        .flatMap((c) => [...c.listen.map((l) => l.jp), c.speak[1], c.grammar.example, c.japanese]),
    )
    for (const key of sequence[day]) {
      const { clips: lines, evidence } = story[key]
      assert.equal(evidence.length, proofCount(key))
      assert.equal(new Set(evidence.map((e) => e.jp)).size, evidence.length)
      for (const { jp } of lines) {
        assert(source.has(jp), jp)
        assert(clips[jp]?.[1] > 0, 'Missing voice ' + jp)
      }
      for (const proof of evidence) {
        assert(
          lines.some((v) => v.jp.includes(proof.jp)),
          proof.jp,
        )
        assert(proof.fact.length > 4)
      }
    }
  }
})

test('无声看稿和首遍独立分开记录，重玩不替换第一次，刷新逐动作可恢复', () => {
  for (const day of ends)
    for (const seed of [0, 1])
      for (const first of [true, false]) {
        const s = shift(day, seed)
        s.finish(first)
        const initial = s.read()
        assert.deepEqual(s.status(), {
          completed: true,
          started: true,
          independent: first,
          cleared: first ? 3 : 0,
          stage: 3,
        })
        s.go({ kind: 'check' }, false)
        s.go({ kind: 'next' }, false)
        s.go({ kind: 'retry' })
        assert.equal(s.status().stage, 0)
        assert(s.status().completed)
        assert.equal(s.read().seed, seed ^ 1)
        s.finish(!first)
        assert.equal(s.status().independent, first)
        assert.deepEqual(s.read().original, { seed, receipts: initial.receipts })
      }
})
test('点错后托盘冻结，夹错的句子不会开锁，查对后仍得亲手改餐', () => {
  const s = shift(7, 0)
  s.go({ kind: 'put', piece: 1, target: 0 }, false)
  s.go({ kind: 'check' }, false)
  s.go({ kind: 'text' })
  s.go({ kind: 'put', piece: 0, target: 0 })
  s.go({ kind: 'check' })
  assert.deepEqual(s.read().current?.first, [[0]])
  s.go({ kind: 'proof', index: 4 }, false)
  s.go({ kind: 'proof', index: 1 })
  s.go({ kind: 'proof', index: 1 }, false)
  s.go({ kind: 'remove', target: 0, piece: 0 }, false)
  s.go({ kind: 'next' }, false)
  s.go({ kind: 'check' }, false)
  s.go({ kind: 'proof', index: 2 })
  s.go({ kind: 'check' }, false)
  s.go({ kind: 'remove', target: 0, piece: 0 })
  s.go({ kind: 'put', target: 0, piece: 2 })
  s.go({ kind: 'check' })
  s.go({ kind: 'proof', index: 2 })
  s.go({ kind: 'remove', target: 0, piece: 2 })
  s.go({ kind: 'put', target: 0, piece: 1 })
  s.go({ kind: 'check' })
  const slip = s.read().receipts[0]
  assert.equal(slip.misses, 2)
  assert.deepEqual(slip.first, [[0]])
  assert.deepEqual(slip.final, [[1]])
  assert.equal(s.status().cleared, 0)
})
test('柜台能交换盖错位置的章，现金按币值共计，两面提醒钟都要提前', () => {
  const sorted = [[2], [0], [1]]
  assert.deepEqual(rearrange('sort', sorted, { kind: 'put', target: 1, source: 0, piece: 2 }), [
    [0],
    [2],
    [1],
  ])
  assert.deepEqual(sorted, [[2], [0], [1]])
  const dinner = [[3], [1], [0]]
  assert.deepEqual(rearrange('serve', dinner, { kind: 'put', source: 2, target: 0, piece: 0 }), [
    [3, 0],
    [1],
    [],
  ])
  assert(!validBoard('serve', [[3, 0], [3], [3, 2]]))
  assert(!validBoard('sort', [[0], [0], []]))
  assert(!validBoard('print', [[4, 2], [1], [0]]))
  assert(!validBoard('time', [[24], []]))
  assert.equal(tender(0), 1500)
  assert.equal(tender(1), 2000)
  assert.equal(discrepancy('cash', [[2, 2, 1]], 0), null)
  assert.equal(discrepancy('cash', [[1, 2, 0, 2]], 1), null)
  for (const seed of [0, 1]) {
    const tea = 6 - leadMinutes(seed) / 30,
      bridge = 12 - leadMinutes(seed) / 30
    assert.equal(discrepancy('time', [[6], [12]], seed), 1)
    assert.equal(discrepancy('time', [[tea], [12]], seed), 2)
    assert.equal(discrepancy('time', [[tea], [bridge]], seed), null)
  }
  assert.equal(timeText(5), '14:30')
  assert.equal(timeText(11), '17:30')
  for (let i = 0; i < 24; i++)
    assert.equal(hourTick(Math.sin((i * Math.PI) / 12), -Math.cos((i * Math.PI) / 12)), i)
})
test('两页同时操作不能越轮，迟到的音频结束、重听及没播完都不能领首听章', () => {
  const p: Ledger = { created: 1000 }
  const apply = (v: number, a: Action) => commitFinale(p, 7, v, a)
  assert(!finaleStatus(p, 7).started)
  assert(apply(0, { kind: 'listen' }))
  assert(!apply(0, { kind: 'text' }))
  assert(!apply(1, { kind: 'heard', token: 0 }))
  assert(!apply(1, { kind: 'check' }))
  assert(apply(1, { kind: 'listen' }))
  assert(!apply(2, { kind: 'heard', token: 1 }))
  assert(apply(2, { kind: 'heard', token: 2 }))
  assert(!apply(3, { kind: 'heard', token: 3 }))
  assert(!commitFinale(p, 11, 0, { kind: 'next' }))
  assert(!finaleStatus(p, 11).started)
  for (const a of workouts('edit', currentShift(p, 7).seed)) assert(apply(currentShift(p, 7).version, a))
  const at = currentShift(p, 7).version
  assert(apply(at, { kind: 'check' }))
  assert(!apply(at, { kind: 'check' }))
  assert(!apply(at, { kind: 'next' }))
  assert(apply(at + 1, { kind: 'next' }))
  assert.equal(currentShift(p, 7).receipts.length, 1)
  assert.equal(finaleStatus(p, 7).cleared, 0)
  assert.equal(currentShift(p, 7).current!.heard, 0)
  assert(!apply(at + 2, { kind: 'heard', token: 2 }))
})
test('六轮中的每一种判错都指向可操作的一句证据，非法拖动和畸形存档均拒绝', () => {
  for (const day of ends)
    for (const kind of sequence[day]) {
      const start = blankBoard(kind)
      for (const bad of [-1, 0.5, NaN, 1000]) {
        assert.equal(rearrange(kind, start, { kind: 'put', piece: bad, target: 0 }), start)
        assert.equal(rearrange(kind, start, { kind: 'put', piece: 0, target: bad }), start)
        assert.equal(rearrange(kind, start, { kind: 'time', tick: bad, target: 0 }), start)
      }
      const samples: Record<Kind, Board[]> = {
        edit: [[[0]]],
        cash: [[[0]]],
        serve: [
          [[2], [1], [0]],
          [[0], [3], [2]],
          [[0], [1], [2]],
        ],
        sort: [
          [[3], [0], [1]],
          [[2], [3], [0]],
          [[2], [0], [3]],
        ],
        print: [
          [[1], [2], [4]],
          [[0], [3], [4]],
          [[0], [2], [5]],
        ],
        time: [
          [[6], [12]],
          [[5], [12]],
        ],
      }
      for (const board of samples[kind]) {
        const index = discrepancy(kind, board, 0)
        assert.notEqual(index, null)
        const proof = story[kind].evidence[index!]
        assert(proof.miss && proof.ask)
      }
    }
  const a = shift(11, 1)
  a.finish(true)
  for (const sabotage of [
    (s: Shift) => {
      s.receipts[2].first[0] = [23]
    },
    (s: Shift) => {
      s.receipts[2].final[0] = [2]
    },
    (s: Shift) => {
      s.receipts[1].heard = 4
    },
    (s: Shift) => {
      s.receipts = []
    },
    (s: Shift) => {
      s.receipts[1].misses = 1
    },
    (s: Shift) => {
      s.current = start(11, 0).current
    },
  ]) {
    const data = structuredClone(a.read())
    sabotage(data)
    assert(!finaleSchema.safeParse({ '11': data }).success)
  }
})

test('第九站首轮圈路会改变敲门时间，重玩那一站不能把两面钟悄悄拨回去', () => {
  const entry = (route: string) => {
    const current = { plays: 0, transcript: false, hint: false, misses: 0, solved: false }
    const firstRun = ['小房间', '挂钥匙', route, '出门'].map((last) => ({
      ...current,
      solved: true,
      last,
    }))
    const history = firstRun.map((item, i) =>
      i === 2 ? { ...item, last: route === '替林圈条小路' ? '给照片印题签' : '替林圈条小路' } : item,
    )
    return JSON.stringify({ current, seed: 19, firstRun, history })
  }
  for (const route of ['替林圈条小路', '给照片印题签']) {
    const drafts = { 'adventure:v1:9': entry(route) }
    const p: Ledger = { created: 180, drafts }
    assert(commitFinale(p, 11, 0, { kind: 'text' }))
    const active = currentShift(p, 11)
    assert.equal(active.walk, route === '替林圈条小路' ? 'trail' : 'direct')
    assert.equal(leadMinutes(active.seed), route === '替林圈条小路' ? 60 : 30)
    drafts['adventure:v1:9'] = 'garbage'
    assert.equal(currentShift(p, 11), active)
    assert.deepEqual(
      finaleSchema.parse(JSON.parse(JSON.stringify(p.finale))),
      JSON.parse(JSON.stringify(p.finale)),
    )
    assert(!finaleSchema.safeParse({ '11': { ...active, seed: active.seed ^ 1 } }).success)
    assert(!finaleSchema.safeParse({ '7': active }).success)
  }
})

test('旧档不补假成绩，章末托盘与云仙路线随项目备份导出，新标签还可从原单订正', async () => {
  const [{ fresh, profileSchema }, { backup, restore }] = await Promise.all([
    import('../src/lib/profile'),
    import('../src/lib/storage'),
  ])
  const p = fresh()
  assert.equal(profileSchema.parse(p).finale, undefined)
  assert(!finaleStatus(p, 7).completed)
  assert(commitFinale(p, 7, 0, { kind: 'text' }))
  assert(commitFinale(p, 7, 1, { kind: 'put', target: 0, piece: 2 }))
  assert(commitFinale(p, 7, 2, { kind: 'check' }))
  const rounds = shift(11, 0)
  rounds.finish(false)
  p.finale!['11'] = rounds.read()
  const restored = await restore(await backup(p, ''), '')
  assert.deepEqual(JSON.parse(JSON.stringify(p.finale)), restored.finale)
  assert(!finaleStatus(restored, 11).independent)
  assert(commitFinale(restored, 7, 3, { kind: 'proof', index: 2 }))
  assert(!commitFinale(restored, 7, 4, { kind: 'check' }))
  assert.equal(restored.finale?.['7']?.current?.checking, false)
  assert.deepEqual(restored.scores, [])
  assert.deepEqual(restored.steps, {})
})
