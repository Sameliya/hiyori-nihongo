import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { chapters } from '../src/story/chapters'
import { regions } from '../src/regional/registry'
import { type Mission, type Round, type Branch, puzzle } from '../src/regional/types'
import { adjacent, regionalSchema, type Shift } from '../src/regional/schema'
import {
  advance,
  begin,
  canCheck,
  commitRegional,
  compatible,
  currentRegion,
  describe,
  inFrame,
  independent,
  initial,
  legal,
  lowerBead,
  memory,
  proved,
  regionalStatus,
  routeStep,
  solved,
  type Action,
  type RegionalLedger,
} from '../src/regional/engine'
import type { Course } from '../src/lib/course'
import { fresh, profileSchema } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'

const lessons: Course[] = JSON.parse(readFileSync('public/library.json', 'utf8')).courses
const missions = regions.map(
  ([, id]) => JSON.parse(readFileSync('content/regional/' + id + '.json', 'utf8')) as Mission,
)
function visit(m: Mission, b: Branch) {
  const fields = { plays: 0, transcript: false, hint: false, misses: 0, solved: false }
  const trail = (choice: Branch) =>
    [0, 1, 2, 3].map((i) => ({
      ...fields,
      solved: true,
      last: i === m.memory.slot ? m.memory.choices[choice] : '好',
    }))
  return {
    ['adventure:v1:' + m.memory.day]: JSON.stringify({
      seed: 5,
      firstRun: trail(b),
      history: trail(b === 0 ? 1 : 0),
      current: fields,
    }),
  }
}
function roundTrip(m: Mission, s: Shift) {
  const copy = regionalSchema.parse(JSON.parse(JSON.stringify({ [m.day]: s })))[m.day]
  assert(compatible(m, copy), m.id + ' ' + s.version)
  return copy
}
function play(m: Mission, b: Branch, rehearsal = false) {
  const p: RegionalLedger = { drafts: visit(m, b) }
  const doIt = (a: Action, ok = true) => {
    const last = currentRegion(m, p)
    assert.equal(commitRegional(p, m, last.version, a), ok, m.id + ' ' + JSON.stringify(a))
    const next = currentRegion(m, p)
    if (ok) {
      assert.equal(next.version, last.version + 1)
      assert(!commitRegional(p, m, last.version, a))
      p.regional![m.day] = roundTrip(m, next)
    } else assert.deepEqual(next, last)
  }
  const read = () => currentRegion(m, p)
  function complete(byEar: boolean) {
    for (let i = 0; i < 3; i++) {
      if (i) doIt({ kind: 'next' })
      const q = puzzle(m, i, read().branch)
      doIt({ kind: 'arrange', slots: q.answer }, false)
      if (byEar) {
        doIt({ kind: 'listen' })
        const token = read().version
        doIt({ kind: 'heard', token: token - 1 }, false)
        doIt({ kind: 'heard', token })
        doIt({ kind: 'heard', token }, false)
      } else doIt({ kind: 'read' })
      doIt({ kind: 'arrange', slots: q.answer })
      doIt({ kind: 'check' })
      doIt({ kind: 'check' }, false)
    }
  }
  assert.equal(memory(m, p), b)
  assert.equal(regionalStatus(p, m.day).started, false)
  complete(!rehearsal)
  return { p, doIt, read, complete }
}

test('十五章内容按章末课号对齐，全部录音和选段逐字可追到本章', () => {
  const dayAudio = Object.assign(
    {},
    ...Array.from({ length: 10 }, (_, i) =>
      JSON.parse(readFileSync('src/data/voice-day' + (i + 1) + '.json', 'utf8')),
    ),
  )
  assert.equal(missions.length, 15)
  assert.equal(readdirSync('content/regional').filter((n) => n.endsWith('.json')).length, 15)
  const seen = new Set<string>()
  for (const [i, m] of missions.entries()) {
    const ch = chapters[i + 2]
    const [day, id, title, kinds] = regions[i]
    assert.equal(m.day, ch.end)
    assert.equal(day, m.day)
    assert.equal(m.id, ch.id)
    assert.equal(id, m.id)
    assert.equal(m.title, title)
    assert.equal(regionalStatus({}, day).title, m.title)
    assert.equal(m.rounds.map((q) => q.kind[0]).join(''), kinds)
    assert.equal(new Set(m.rounds.map((q) => q.kind)).size, 3)
    assert.equal(new Set(m.rounds.map((q) => q.day)).size, 3)
    for (const [step, r] of m.rounds.entries()) {
      assert(r.day >= ch.start && r.day <= ch.end)
      const d = lessons[r.day - 1]
      const source = [...d.listen.map((t) => t.jp), d.speak[1], d.japanese, d.grammar.example]
      for (const clip of r.clips) {
        assert(source.includes(clip), m.id + ' ' + clip)
        assert(dayAudio[clip]?.[1] > 0, m.id + ' 缺少原始录音 ' + clip)
      }
      assert(!seen.has(r.name))
      seen.add(r.name)
      for (const b of [0, 1] as const) {
        const q = puzzle(m, step, b)
        assert(legal(q, q.answer, true), m.id + ' ' + q.name)
        assert(!solved(q, initial(q)))
        assert.equal(new Set(q.proof).size, day >= 39 ? 2 : 1)
        assert(q.evidence.length <= 6)
        for (const text of q.evidence)
          assert(
            [...q.clips, q.note].some((src) => src.includes(text)),
            m.id + ' 找不到 ' + text,
          )
        if (q.proof.length === 2)
          assert.equal(q.proof.filter((n) => q.note.includes(q.evidence[n])).length, 1)
        assert(proved(q, [...q.proof].reverse()))
        assert(q.proof.every((n) => n >= 0 && n < q.evidence.length))
        assert(q.explain && q.miss && q.win && q.ask && q.note)
        if (q.kind === 'frame' || q.kind === 'walk') assert.equal(q.labels.length, 9)
        if (q.kind === 'frame') assert.equal(q.labels.filter((_, i) => inFrame(q.answer[0], i)).length, 4)
      }
    }
  }
  assert.equal(seen.size, 45)
  for (const day of [1, 7, 11, 23, 97, 101]) assert.equal(regionalStatus({}, day).title, '')
})

test('不同首访改变第三轮，双页与换版重玩仍保留第一趟账单和是否看稿的事实', () => {
  for (const m of missions)
    for (const b of [0, 1] as const) {
      const { p, doIt, read, complete } = play(m, b, b === 1)
      const first = structuredClone(read().slips)
      assert(first.every((s) => independent(s) === (b === 0)))
      assert.equal(read().remembered, true)
      assert.equal(read().branch, b)
      assert.deepEqual(first.at(-1)?.final, puzzle(m, 2, b).answer)
      assert.deepEqual(regionalStatus(p, m.day), {
        started: true,
        completed: true,
        stage: 3,
        title: m.title,
      })
      p.drafts = visit(m, b === 1 ? 0 : 1)
      assert.equal(read().branch, b)
      doIt({ kind: 'replay' })
      assert.equal(regionalStatus(p, m.day).stage, 0)
      assert.equal(regionalStatus(p, m.day).completed, true)
      assert.equal(read().remembered, false)
      assert.notEqual(read().branch, b)
      complete(b === 1)
      assert.deepEqual(read().original, { branch: b, slips: first })
      assert.notDeepEqual(read().slips.at(-1)?.final, first.at(-1)?.final)
    }
})
function combinations(q: Round): number[][] {
  if (q.kind === 'trim')
    return q.labels.flatMap((_, i) => q.labels.map((_, j) => [i, j])).filter((v) => legal(q, v, true))
  if (q.kind === 'frame') return [[0], [1], [3], [4]]
  if (q.kind === 'beads')
    return Array.from({ length: 10 ** q.labels.length }, (_, i) =>
      String(i).padStart(q.labels.length, '0').split('').map(Number),
    )
  const out: number[][] = []
  function walk(prefix: number[]) {
    if (legal(q, prefix, true)) out.push(prefix)
    for (let i = 0; i < 9; i++) {
      if (prefix.includes(i) || !adjacent(prefix.at(-1)!, i)) continue
      const next = routeStep(prefix, i)
      if (legal(q, next)) walk(next)
    }
  }
  walk(initial(q))
  return out
}
test('穷举每个可提交局面。错误先核对证据，不能再次交原单；新摆法不能洗去首次错答', () => {
  let total = 0
  for (const m of missions)
    for (const b of [0, 1] as const) {
      const p = play(m, b).read()
      for (let i = 0; i < 3; i++) {
        const q = puzzle(m, i, b),
          boards = combinations(q)
        const section = begin(m, { drafts: visit(m, b) })
        section.slips = p.slips.slice(0, i)
        const s: Shift = { ...section, current: { ...section.current!, slots: initial(q), reads: true } }
        assert(compatible(m, s))
        let successes = 0
        for (const board of boards) {
          assert(describe(q, board))
          const filled = advance(m, s, { kind: 'arrange', slots: board })
          const submitted = advance(m, filled, { kind: 'check' })
          assert.notEqual(filled, submitted)
          if (!submitted.current) {
            successes++
            continue
          }
          total++
          assert(submitted.current.checking)
          assert.equal(advance(m, submitted, { kind: 'next' }), submitted)
          assert.equal(advance(m, submitted, { kind: 'arrange', slots: q.answer }), submitted)
          let corrected = submitted
          for (const index of q.proof) corrected = advance(m, corrected, { kind: 'quote', index })
          corrected = advance(m, corrected, { kind: 'verify' })
          assert(!corrected.current?.checking)
          assert(!canCheck(q, corrected.current!))
          assert.equal(advance(m, corrected, { kind: 'check' }), corrected)
          corrected = advance(m, corrected, { kind: 'arrange', slots: q.answer })
          const done = advance(m, corrected, { kind: 'check' })
          assert(compatible(m, done))
          assert.deepEqual(done.slips.at(-1)?.first, board)
          assert.deepEqual(done.slips.at(-1)?.final, q.answer)
          assert.equal(done.slips.at(-1)?.misses, 1)
          assert(!independent(done.slips.at(-1)!))
        }
        assert.equal(successes, 1, m.id + ' ' + i)
      }
    }
  assert(total > 10000)
})
test('二次听完、跨页的旧结束事件、错夹证据和无效坐标都不能越关', () => {
  const m = missions.find((x) => x.id === 'yokohama')!,
    q = m.rounds[0]
  const p: RegionalLedger = { drafts: visit(m, 1) }
  assert(commitRegional(p, m, 0, { kind: 'listen' }))
  assert(commitRegional(p, m, 1, { kind: 'listen' }))
  assert(!commitRegional(p, m, 2, { kind: 'heard', token: 1 }))
  assert(!commitRegional(p, m, 2, { kind: 'arrange', slots: q.answer }))
  assert(commitRegional(p, m, 2, { kind: 'heard', token: 2 }))
  assert(!commitRegional(p, m, 3, { kind: 'heard', token: 3 }))
  for (const bad of [[6], [1.1], [NaN], [1, 2], [-2]]) {
    assert(!commitRegional(p, m, 3, { kind: 'arrange', slots: bad }))
  }
  const wrong = combinations(q).find((v) => !solved(q, v))!
  assert(commitRegional(p, m, 3, { kind: 'arrange', slots: wrong }))
  assert(commitRegional(p, m, 4, { kind: 'check' }))
  assert(!commitRegional(p, m, 5, { kind: 'quote', index: -1 }))
  const pair = q.evidence.map((_, i) => i).filter((i) => !q.proof.includes(i))
  assert(commitRegional(p, m, 5, { kind: 'quote', index: pair[0] }))
  assert(commitRegional(p, m, 6, { kind: 'quote', index: pair[1] }))
  assert(commitRegional(p, m, 7, { kind: 'verify' }))
  const s = roundTrip(m, currentRegion(m, p))
  assert(s.current!.wrong)
  assert(!commitRegional(p, m, 8, { kind: 'verify' }))
  for (const [i, index] of q.proof.entries())
    assert(commitRegional(p, m, 8 + i, { kind: 'quote', index }))
  assert(commitRegional(p, m, 10, { kind: 'verify' }))
  assert(!currentRegion(m, p).current!.checking)
})
test('按章核对签收单和素材长度，坏数据不能改写另一章；旧存档仍可导入', async () => {
  const p = fresh()
  assert(profileSchema.safeParse(p).success)
  assert.equal(p.regional, undefined)
  p.regional = {}
  for (const m of missions) {
    p.regional[m.day] = play(m, 1).read()
    const wrong = structuredClone(p.regional[m.day])
    const image = wrong.slips[2]
    image.final = puzzle(m, 2, 0).answer
    image.first = image.final
    assert(!compatible(m, wrong))
    const bad = structuredClone(wrong)
    bad.slips.push(image)
    assert(!regionalSchema.safeParse({ [m.day]: bad }).success)
    const broken = begin(m, {})
    broken.current!.slots = [100]
    assert(!regionalSchema.safeParse({ [m.day]: broken }).success)
  }
  assert(!regionalSchema.safeParse({ 7: p.regional[15] }).success)
  const copy = await restore(await backup(p, ''), '')
  assert.deepEqual(copy.regional, p.regional)
  assert.deepEqual(copy.steps, {})
  assert.deepEqual(copy.scores, [])
  const snapshot = structuredClone(copy.regional)
  copy.regional![15].slips[2].final = [3]
  assert(!commitRegional(copy, missions[0], copy.regional![15].version, { kind: 'replay' }))
  assert.deepEqual(copy.regional![21], snapshot![21])
})
test('算盘一根柱可通过真实珠位拨出十种数字，上珠和下珠彼此独立', () => {
  for (const i of [0, 5])
    for (let n = 1; n <= 4; n++) {
      assert.equal(lowerBead(i, n), i + n)
      assert.equal(lowerBead(i + n, n), i)
    }
  assert.deepEqual(routeStep([0, 1, 4], 0), [0])
  assert.deepEqual(routeStep([0, 1, 2], 3), [0, 1, 2])
})
