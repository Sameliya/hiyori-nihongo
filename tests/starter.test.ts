import { test } from 'node:test'
import assert from 'node:assert/strict'
import { produce } from 'immer'
import { kana } from '../src/data/kana'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { share, sections, reunite, combine } from '../src/services/replica'
import { snapshot, changeStarter, counts, starterDone, type StarterAction } from '../src/starter/engine'
import { task, tickets, label } from '../src/starter/itinerary'
import { starterSchema } from '../src/starter/schema'

const base = Date.UTC(2026, 11, 29)
const begin = { type: 'begin' } as const
const pick = (glyph: string): StarterAction => ({ type: 'pick', glyph })
function act(p: Profile, day: number, action: StarterAction) {
  assert(changeStarter(p, snapshot(p, day), action, base + 1000 * (p.starter?.[day]?.rev ?? 0)))
  assert(starterSchema.safeParse(p.starter).success)
}
function exercise(p: Profile, day: number) {
  const row = p.starter![day]!
  const e = task(day, row.completed.length, row.seed)
  const at = row.turn!.at
  return { ...e, at, current: e.answers[at], other: e.choices.filter((g) => g !== e.answers[at]) }
}
function complete(p: Profile, day: number) {
  const total = tickets[day].length
  let taps = 0
  while ((p.starter?.[day]?.completed.length ?? 0) < total) {
    if (!p.starter?.[day]?.turn) act(p, day, begin)
    else act(p, day, pick(exercise(p, day).current))
    assert(++taps < 64)
  }
  return taps
}

test('第 0 站只上两行清音和四次拼读。十站小组依次覆盖假名表，不拆开拗音', () => {
  const all = tickets
    .flat()
    .filter((t) => t.kind === 'read')
    .flatMap((t) => t.glyphs)
  assert.equal(all.length, 219)
  assert.equal(new Set(all).size, 219)
  assert.deepEqual(new Set(all), new Set(kana.map((t) => t.glyph)))
  assert.equal(tickets.length, 11)
  assert.deepEqual(
    tickets[0].map((row) => row.glyphs.join('')),
    ['あいうえお', 'かきくけこ', 'リン', 'たなか', 'はい', 'です'],
  )
  const seen = new Set<string>()
  for (const [day, batch] of tickets.entries()) {
    assert(batch.length > 0)
    for (const [idx, unit] of batch.entries()) {
      assert(unit.glyphs.length <= 5)
      assert(new Set(unit.bank).size === unit.bank.length)
      assert.equal(new Set(unit.bank.map(label)).size, unit.bank.length)
      for (const glyph of unit.glyphs) seen.add(glyph)
      for (const glyph of unit.bank) assert(seen.has(glyph), '未介绍过的假名 ' + glyph)
      for (const seed of [0, 10, 2147483647]) {
        const { answers, choices } = task(day, idx, seed)
        assert.deepEqual(new Set(choices), new Set(unit.bank))
        if (unit.kind === 'spell') assert.deepEqual(answers, unit.glyphs)
        else assert.deepEqual(new Set(answers), new Set(unit.glyphs))
      }
    }
  }
})

test('干净存档用 25 次操作走完准备，不把拼读当认读，不预先完成任何站', () => {
  const p = fresh()
  assert.equal(starterDone(p), false)
  assert.equal(complete(p, 0), 25)
  assert.equal(starterDone(p), true)
  assert.equal(p.onboarding, 'zero')
  assert.deepEqual(counts(0, p.starter?.[0]), { read: 10, spelled: 4, corrected: 0 })
  assert.deepEqual(Object.keys(p.kanaLog).sort(), Array.from('あいうえおかきくけこ').sort())
  assert.equal(p.log.length, 10)
  assert.equal(Object.keys(p.cards).length, 10)
  assert.equal(Object.keys(p.awards).length, 10)
  assert.equal(p.day, 1)
  assert.deepEqual(p.steps, {})
  assert.equal(p.domains?.adventure, undefined)
  assert.deepEqual(p.scores, [])
  assert.deepEqual(p.attempts, {})
  assert.equal(p.knowledge, undefined)
  const before = structuredClone(p)
  assert.equal(changeStarter(p, snapshot(p, 0), begin), false)
  assert.equal(changeStarter(p, snapshot(p, 0), pick('あ')), false)
  assert.deepEqual(p, before)
})

test('两个标签同时答，只认一次。改错和刷新后不补认读标记、分数或第二次错误', async () => {
  let p = fresh()
  act(p, 0, begin)
  const before = snapshot(p, 0)
  const { current, other } = exercise(p, 0)
  act(p, 0, pick(other[0]))
  const key = 'kana:' + current + ':认读'
  assert.equal(p.mistakes[key].count, 1)
  assert.equal(changeStarter(p, before, pick(current)), false)
  assert.equal(changeStarter(p, snapshot(p, 0), pick(other[0])), false)
  p = await restore(await backup(p, ''), '')
  assert.deepEqual(p.starter?.[0].turn?.wrong, [other[0]])
  assert.equal(exercise(p, 0).current, current)
  act(p, 0, pick(other[1]))
  act(p, 0, pick(current))
  assert.equal(p.mistakes[key].solved, true)
  assert.equal(p.mistakes[key].count, 1)
  assert.equal(p.kanaLog[current], undefined)
  assert.equal(p.cards['kana:' + current], undefined)
  assert.equal(p.awards[key], undefined)
  assert.equal(p.log.filter((e) => e.id === key && e.good && !e.correction).length, 0)
  complete(p, 0)
  assert.deepEqual(counts(0, p.starter?.[0]), { read: 9, spelled: 4, corrected: 1 })
  assert.deepEqual(reunite(sections(share(p))), JSON.parse(JSON.stringify(share(p))))
})

test('先逐组读再拼。名牌拼到一半时可以换设备接着拼，只认本组字库', async () => {
  const p = fresh()
  for (let unit = 0; unit < 2; unit++) {
    act(p, 0, begin)
    for (const glyph of exercise(p, 0).answers) act(p, 0, pick(glyph))
  }
  assert(!starterDone(p))
  assert(!changeStarter(p, snapshot(p, 0), pick('リ')))
  act(p, 0, begin)
  assert(!changeStarter(p, snapshot(p, 0), pick('り')))
  act(p, 0, pick('リ'))
  const another = await restore(await backup(p, ''), '')
  assert.equal(exercise(another, 0).current, 'ン')
  act(another, 0, pick('リ'))
  act(another, 0, pick('ン'))
  complete(another, 0)
  assert.deepEqual(another.kanaLog, p.kanaLog)
  assert.deepEqual(another.cards, JSON.parse(JSON.stringify(p.cards)))
  assert.deepEqual(another.log, p.log)
  assert.deepEqual(another.starter?.[0].completed[2], ['ン'])
  assert(starterDone(another))
})

test('中途更换用户、入门路线、传入错误组或记录时不会强行写入，也不改定级与起点', () => {
  const p = fresh()
  p.day = 36
  p.onboarding = 'placed'
  p.placement = 36
  const snap = snapshot(p, 0)
  const other = structuredClone(p)
  other.created++
  assert(!changeStarter(other, snap, begin))
  other.created = p.created
  other.onboarding = 'skipped'
  assert(!changeStarter(other, snap, begin))
  for (const day of [-1, 0.5, 11, NaN]) assert(!changeStarter(p, snapshot(p, day), begin))
  assert(!changeStarter(p, snap, begin, -1))
  assert.equal(p.starter, undefined)
  complete(p, 0)
  assert.equal(p.onboarding, 'placed')
  assert.equal(p.day, 36)
  assert.equal(p.placement, 36)
  const r = p.starter![0]
  for (const bad of [
    { 0: { ...r, rev: 1 } },
    { 0: { ...r, turn: { at: 0, wrong: [], misses: [] } } },
    { 0: { ...r, completed: [['ン']] } },
    { 0: { ...r, completed: [['あ', 'あ']] } },
    { 0: { ...r, completed: [['あ']], turn: { at: 5, wrong: [], misses: [] } } },
    { 11: r },
    { '01': r },
    { 0: { ...r, completed: Array(7).fill([]) } },
  ])
    assert(!starterSchema.safeParse(bad).success)
})

test('选学不改当前站，云端可以合并两站独立进度，同一组冲突不会拼成假进度', () => {
  const p = fresh()
  p.onboarding = 'zero'
  p.day = 4
  const a = produce(structuredClone(p), (d) => act(d, 1, begin))
  const b = produce(structuredClone(p), (d) => act(d, 2, begin))
  const joined = combine(share(p), share(a), share(b))
  assert.deepEqual(joined.conflicts, [])
  assert.deepEqual(Object.keys(joined.merged!.starter!), ['1', '2'])
  const x = exercise(a, 1)
  const first = produce(a, (d) => act(d, 1, pick(x.current)))
  const wrong = produce(a, (d) => act(d, 1, pick(x.other[0])))
  assert(combine(share(a), share(first), share(wrong)).conflicts.includes('starter'))
  complete(p, 0)
  for (let day = 1; day <= 10; day++) complete(p, day)
  assert.equal(p.day, 4)
  assert.equal(Object.keys(p.kanaLog).length, 219)
  assert.equal(Object.keys(p.cards).length, 219)
  assert.deepEqual(profileSchema.parse(p), p)
  assert.deepEqual(p.steps, {})
})

test('同一用户回退到另一份同版本的手帐时，不把旧题的动作写入新题', () => {
  const p = fresh()
  act(p, 0, begin)
  const { current, other } = exercise(p, 0)
  const alternate = structuredClone(p)
  act(p, 0, pick(current))
  act(alternate, 0, pick(other[0]))
  const stale = snapshot(p, 0)
  assert.equal(stale.rev, alternate.starter?.[0].rev)
  const frozen = structuredClone(alternate)
  assert(!changeStarter(alternate, stale, pick(current)))
  assert.deepEqual(frozen, alternate)
})

test('每题排除所有干扰项也不会多记得分，仍可订正并在别处恢复', () => {
  const p = fresh()
  for (let day = 0; day <= 10; day++) {
    for (const item of tickets[day]) {
      act(p, day, begin)
      for (let index = 0; index < item.glyphs.length; index++) {
        const { current, other } = exercise(p, day)
        for (const choice of other) act(p, day, pick(choice))
        act(p, day, pick(current))
      }
    }
    assert.equal(counts(day, p.starter?.[day]).read, 0)
  }
  assert(starterDone(p))
  assert.deepEqual(p.kanaLog, {})
  assert.deepEqual(p.awards, {})
  assert.equal(Object.keys(p.mistakes).length, 219)
  assert(Object.values(p.mistakes).every((m) => m.count === 1 && m.solved))
  assert(profileSchema.safeParse(p).success)
})
