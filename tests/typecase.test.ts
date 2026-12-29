import { readRecord, removeRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { readSources } from '../scripts/parse'
import { buildCabinets, inventory as joyo } from '../scripts/typecase'
import { useLibrary } from '../src/lib/course'
import { currentXp, diagnostics, finishStep, fresh, type Profile } from '../src/lib/profile'
import { newSitting, updateExam } from '../src/lib/seats'
import { backup, restore } from '../src/lib/storage'
import {
  caseCursor,
  caseDay,
  casePath,
  drawerKey,
  findType,
  inventory,
  loadCase,
  matchesReading,
  phase,
  pieces,
  promptAt,
  trayLetters,
  work,
  type TypeAction,
} from '../src/typecase/case'
import type { CabinetLink, Tray } from '../src/typecase/types'

const start = Date.UTC(2026, 5, 1, 23, 59, 59)
const cabinets = buildCabinets()
const trays = cabinets.flatMap((c) => c.trays)
const sorts = trays.flatMap((t) => t.sorts)
const links: CabinetLink[] = readFileSync('content/typecase/drawers.txt', 'utf8')
  .trimEnd()
  .split(/\r?\n/)
  .map((keys, i) => ({ day: i + 1, keys, path: casePath(i + 1) }))
const [a, b] = trays
const raw = (p: Profile, t: Tray): string | undefined => readRecord(p, drawerKey(t.day, t.index))
const begin = (seed = 42): TypeAction => ({ type: 'begin', seed })
const set = (value: string): TypeAction => ({ type: 'set', value })
const spell = (value: string): TypeAction => ({ type: 'spell', value })
const keep = { type: 'keep' } as const
const help = { type: 'help' } as const

function saved(p: Profile, t: Tray) {
  const s = loadCase(raw(p, t), t)
  assert.ok(s, drawerKey(t.day, t.index))
  return s
}

function act(p: Profile, t: Tray, action: TypeAction, at = start) {
  const before = raw(p, t)
  assert.equal(work(p, t, before, action, at), true, [t.day, t.index, action.type, at].join(' '))
  assert.notEqual(raw(p, t), before)
  assert.equal(p.drafts[caseCursor], String(t.day))
  return saved(p, t)
}

function reject(p: Profile, t: Tray, action: TypeAction, at = start, version = { raw: raw(p, t) }) {
  const before = structuredClone(p)
  assert.equal(work(p, t, version.raw, action, at), false, JSON.stringify(action))
  assert.deepEqual(p, before)
}

function cast(p: Profile, t: Tray, at = start) {
  let s = act(p, t, begin(), at)
  for (let i = 0; i < 4; i++) {
    act(p, t, set(promptAt(t, s).glyph), at)
    s = act(p, t, keep, at)
  }
  return s
}

test('百柜按原字序分成 534 盘，2136 个字、词和例句各自唯一，每个字均可定位', () => {
  assert.deepEqual([cabinets.length, trays.length, sorts.length], [100, 534, 2136])
  assert.equal(cabinets.filter((c) => c.trays.length === 6).length, 34)
  assert.equal(cabinets.filter((c) => c.trays.length === 5).length, 66)
  assert.equal(new Set(trays.map((t) => drawerKey(t.day, t.index))).size, 534)
  assert.equal(new Set(trays.map((t) => casePath(t.day, t.index))).size, 534)
  assert.deepEqual([casePath(), casePath(1), casePath(1, 0)], ['typecase', 'typecase/1', 'typecase/1/1'])
  assert.equal(new Set(joyo).size, 2136)
  assert.deepEqual(new Set(sorts.map((s) => s.glyph)), new Set(joyo))
  assert.equal(new Set(sorts.map((s) => s.word.term)).size, 2136)
  assert.equal(new Set(sorts.map((s) => s.word.example)).size, 2136)
  assert.equal(sorts.filter((s) => s.source === '旅途').length, 1152)
  assert.equal(sorts.filter((s) => s.source === '补充').length, 984)
  for (const [i, c] of cabinets.entries()) {
    assert.equal(c.day, i + 1)
    assert.equal(c.trays.map(trayLetters).join(''), links[i].keys)
    for (const [index, t] of c.trays.entries()) {
      assert.deepEqual([t.day, t.index, t.sorts.length], [c.day, index, 4])
      const answers = new Set<string>()
      for (const { glyph, word, readings } of t.sorts) {
        assert.match(glyph, /^\p{Script=Han}$/u)
        assert.deepEqual(findType(links, glyph), { day: c.day, index, glyph })
        assert.equal([...word.term].filter((x) => x === glyph).length, 1, word.term)
        assert.equal([...word.example].filter((x) => x === glyph).length, 1, word.example)
        assert.equal(word.example.split(word.term).length, 2, word.example)
        assert.ok(word.zh.trim() && word.day >= 1 && word.day <= 100, word.term)
        assert.deepEqual(
          t.sorts.filter((x) => word.term.includes(x.glyph)).map((x) => x.glyph),
          [glyph],
        )
        for (const text of [word.reading, ...(readings ?? [])]) {
          assert.match(text, /^[ぁ-ゖー]+$/u)
          assert.ok(!answers.has(text), word.term)
          answers.add(text)
        }
      }
    }
  }
})

test('检字接受常见字形，U+20B9F 在查找、补字、重载及整盘计数中只占一格', () => {
  const rare = String.fromCodePoint(0x20b9f)
  for (const [alias, glyph] of [
    ['叱', rare],
    ['剥', '剝'],
    ['頬', '頰'],
    ['填', '塡'],
  ]) {
    const where = findType(links, '　' + alias + ' ')
    assert.ok(where)
    assert.equal(where.glyph, glyph)
    assert.deepEqual(findType(links, glyph), where)
  }
  for (const text of ['', '　', '。', 'あ', '龘', '😀', rare[0], rare[1]]) {
    assert.equal(findType(links, text), undefined)
  }
  const t = trays.find((t) => trayLetters(t).includes(rare))!
  const p = fresh()
  let s = act(p, t, begin(0))
  for (const text of [rare[0], rare[1], rare + rare, '叱', '']) reject(p, t, set(text))
  for (const i of t.sorts.keys()) {
    const glyph = promptAt(t, s).glyph
    act(p, t, set(glyph))
    s = act(p, t, keep)
    assert.equal(s.completed[i].first, glyph)
  }
  assert.ok(s.completed.some((r) => r.last === rare))
  assert.equal(inventory(p, links, start).cast, 4)
})

test('整词读音兼容片假名、半角和登记的异读，不能把相似音或词头当作读音', () => {
  for (const item of sorts) {
    for (const answer of [item.word.reading, ...(item.readings ?? [])]) {
      assert.ok(matchesReading(item, answer), item.word.term)
    }
    assert.ok(!matchesReading(item, item.word.term))
  }
  const accepts = (term: string, input: string) =>
    matchesReading(
      sorts.find((s) => s.word.term === term)!,
      input,
    )
  assert.ok(accepts('毎年', '　ﾏｲ ﾈﾝ '))
  assert.ok(accepts('翌朝', 'ヨクチョウ'))
  assert.ok(accepts('良い', 'いい'))
  assert.ok(accepts('頰杖', 'ﾎﾎﾂﾞｴ'))
  assert.ok(!accepts('頰杖', 'ほおずえ'))
  assert.ok(!accepts('翌朝', 'よくちょー'))
  assert.ok(!accepts('毎年', 'まい'))
})

test('字粒、补字和读音各自覆盖 24 种排列，同盘重载后顺序稳定', () => {
  const orders = [new Set<string>(), new Set<string>(), new Set<string>()]
  const positions = new Set<string>()
  for (let seed = 0; seed < 512; seed++) {
    const p = fresh()
    const state = act(p, a, begin(seed))
    function layout(s: typeof state) {
      const prompts = (offset: number) => a.sorts.map((_, i) => promptAt(a, s, i + offset))
      return [pieces(a, s), prompts(0), prompts(4)].map((row) => row.map((x) => x.glyph).join(''))
    }
    const rows = layout(state)
    assert.deepEqual(rows, layout(saved(p, a)))
    for (const { glyph } of a.sorts) positions.add(rows.map((row) => [...row].indexOf(glyph)).join())
    for (const [i, row] of rows.entries()) {
      assert.deepEqual([...row].sort(), [...trayLetters(a)].sort())
      orders[i].add(row)
    }
  }
  assert.deepEqual(
    orders.map((o) => o.size),
    [24, 24, 24],
  )
  assert.equal(positions.size, 4 ** 3)
})

test('同一存档走完所有盘两轮，错答和辅助分开统计，4272 次过关不改模考首答与诊断', async () => {
  const library = readSources()
  useLibrary(library)
  const p = fresh()
  p.created = start
  finishStep(p, library.courses[0], '新知')
  p.drafts['quiz:1:0'] = '2'
  p.attempts.N1 = newSitting('N1', false, start)
  p.attempts.N1.answers.fill(0)
  p.attempts.N1.answers[0] = 1
  updateExam(p, 'N1', start)
  p.attempts.N1 = newSitting('N1', true, start)
  assert.ok(p.scores.length && Object.keys(p.mistakes).length)
  const before = structuredClone(p)
  const original = structuredClone(cabinets)
  const order = trays.toReversed()
  let now = start
  for (const [seed, tray] of order.entries()) {
    let s = act(p, tray, begin(seed), now++)
    for (let i = 0; i < 4; i++) {
      const { glyph, word } = promptAt(tray, s)
      const slot = word.example.replace(glyph, '＿')
      const choices = pieces(tray, s)
      const correct = choices.find((x) => slot.replace('＿', x.glyph) === word.example)!
      if (i === 0) act(p, tray, set(choices.find((x) => x !== correct)!.glyph), now++)
      assert.ok(act(p, tray, set(correct.glyph), now++).solved)
      s = act(p, tray, keep, now++)
      assert.equal(s.completed[i].firstHit, i !== 0)
    }
    assert.equal(phase(s, now), 'dry')
  }
  const drying = inventory(p, links, now)
  assert.deepEqual([drying.cast, drying.first, drying.read, drying.due.length], [2136, 1602, 0, 0])
  now += caseDay
  const { due } = inventory(p, links, now)
  assert.deepEqual(
    due.map((t) => t.glyphs),
    order.map(trayLetters),
  )
  for (const { day, index } of due) {
    const tray = cabinets[day - 1].trays[index]
    let s = saved(p, tray)
    for (let i = 0; i < 4; i++) {
      const item = promptAt(tray, s)
      if (i === 0) act(p, tray, help, now++)
      if (i === 1) act(p, tray, spell('んんん'), now++)
      const answer = item.readings?.[0] ?? item.word.reading
      assert.ok(act(p, tray, spell(answer), now++).solved)
      s = act(p, tray, keep, now++)
      assert.equal(s.completed[i + 4].assisted, i === 0)
      assert.equal(s.completed[i + 4].firstHit, i >= 2)
    }
    assert.equal(phase(s, now), 'filed')
  }
  const tally = inventory(p, links, now)
  assert.deepEqual([tally.cast, tally.first, tally.read, tally.retained], [2136, 1602, 2136, 1068])
  assert.equal(tally.due.length, 0)
  assert.equal(tally.running, undefined)
  assert.ok(tally.boxes.every((c) => c.trays.every((t) => t.status === 'filed')))
  assert.deepEqual(cabinets, original)
  assert.deepEqual(diagnostics(p), diagnostics(before))
  const migrated = await restore(await backup(p, ''), '')
  assert.deepEqual(migrated.domains?.quiz?.['1:0'], { first: null, answer: 2 })
  assert.deepEqual(migrated.domains?.typecase, p.domains?.typecase)
  const legacy = { ...p.drafts }
  delete legacy['quiz:1:0']
  assert.deepEqual(migrated.drafts, legacy)
  assert.equal(currentXp(p) - currentXp(before), 4272)
  const added = p.log.splice(before.log.length)
  assert.equal(added.length, 4272)
  const events = new Map(added.map((e) => [e.id, e]))
  for (const t of trays) {
    for (const { glyph } of t.sorts) {
      for (const stage of ['cast', 'read']) {
        const id = 'type:' + stage + ':' + glyph
        const e = events.get(id)!
        assert.deepEqual([e.day, e.kind, e.skill, e.xp, p.awards[id]], [t.day, '过关', '词汇', 1, 1])
        delete p.awards[id]
      }
    }
    removeRecord(p, drawerKey(t.day, t.index))
  }
  delete p.drafts[caseCursor]
  assert.deepEqual(p, before)
})

test('过期页面、错序操作、连点、跨盘字粒和重复结算均无副作用，订正保留首答及时间', () => {
  const p = fresh()
  const empty = { raw: raw(p, a) }
  for (const action of [keep, help, set(a.sorts[0].glyph), spell('あ')]) reject(p, a, action)
  const s = act(p, a, begin())
  const right = promptAt(a, s)
  const wrong = a.sorts.filter((x) => x !== right)
  reject(p, a, begin(), start, empty)
  reject(p, a, set(right.glyph), start, empty)
  for (const action of [begin(), keep, help, spell(right.word.reading), set(b.sorts[0].glyph)]) {
    reject(p, a, action)
  }
  const first = wrong[0].glyph
  act(p, a, set(first))
  const stale = { raw: raw(p, a) }
  reject(p, a, set(first))
  reject(p, a, keep)
  act(p, a, set(wrong[1].glyph), start + 1)
  reject(p, a, set(right.glyph), start + 2, stale)
  const solved = act(p, a, set(right.glyph), start + 3)
  assert.deepEqual(solved.current, {
    first,
    last: right.glyph,
    tries: 3,
    firstHit: false,
    assisted: false,
    at: start,
  })
  assert.equal(currentXp(p), 0)
  assert.equal(inventory(p, links, start).cast, 0)
  const receipt = { raw: raw(p, a) }
  for (const action of [set(first), set(right.glyph), begin(), help]) reject(p, a, action)
  const done = act(p, a, keep, start + 4)
  assert.deepEqual(done.completed, [solved.current])
  assert.equal(done.current, undefined)
  reject(p, a, keep, start + 5, receipt)
  reject(p, a, keep, start + 5)
  assert.equal(currentXp(p), 1)
  assert.equal(p.log.length, 1)
  assert.equal(inventory(p, links, start).first, 0)
})

test('从第四字确认起等足 24 小时，跨零点或还差一毫秒都不能抢答或看提示', () => {
  const p = fresh()
  assert.equal(caseDay, 86_400_000)
  const printed = start + 500
  const unlock = printed + caseDay
  let s = act(p, a, begin())
  for (const i of a.sorts.keys()) {
    const correct = act(p, a, set(promptAt(a, s).glyph))
    assert.equal(phase(correct, unlock), 'cast')
    s = act(p, a, keep, i === 3 ? printed : start)
  }
  assert.equal(s.printedAt, printed)
  const { glyph, word } = promptAt(a, s)
  for (const at of [start, start + 1000, start + caseDay, unlock - 1]) {
    assert.equal(phase(s, at), 'dry')
    assert.equal(inventory(p, links, at).due.length, 0)
    for (const action of [help, set(glyph), spell(word.reading), keep, begin()]) reject(p, a, action, at)
  }
  assert.equal(phase(s, unlock), 'read')
  assert.equal(inventory(p, links, unlock).due.length, 1)
  for (const value of ['', '　', word.term, 'romaji', 'か。', 'あ'.repeat(25)])
    reject(p, a, spell(value), unlock)
  reject(p, a, set(glyph), unlock)
  const old = { raw: raw(p, a) }
  act(p, a, spell(' ﾝﾝﾝ '), unlock)
  reject(p, a, spell('んんん'), unlock + 1)
  reject(p, a, spell(word.reading), unlock + 1, old)
  reject(p, a, help, unlock + 1)
  reject(p, a, keep, unlock + 1)
  const solved = act(p, a, spell(word.reading), unlock + 2)
  assert.deepEqual(solved.current, {
    first: 'んんん',
    last: word.reading,
    at: unlock,
    tries: 2,
    firstHit: false,
    assisted: false,
  })
  assert.equal(inventory(p, links, unlock).read, 0)
  const receipt = { raw: raw(p, a) }
  act(p, a, keep, unlock + 3)
  reject(p, a, keep, unlock + 4, receipt)
  const result = inventory(p, links, unlock + 4)
  assert.deepEqual([result.read, result.retained, currentXp(p)], [1, 0, 5])
})

test('回拨不缩短等待，次日看过提示或已落笔则可跨重载续做，完成后不能再领奖', async () => {
  const p = fresh()
  let s = act(p, a, begin())
  for (const i of a.sorts.keys()) {
    act(p, a, set(promptAt(a, s).glyph), start - i)
    s = act(p, a, keep, start - i - 1)
  }
  assert.equal(s.printedAt, start)
  cast(p, b)
  const due = start + caseDay
  reject(p, a, help, due - 1)
  act(p, a, help, due)
  reject(p, a, help, due)
  act(p, b, spell('んんん'), due + 15)
  const next = await restore(await backup(p, ''), '')
  assert.equal(inventory(next, links, start).due.length, 2)
  for (const tray of [a, b]) {
    s = saved(next, tray)
    for (let i = 0; i < 4; i++) {
      assert.equal(phase(s, start), 'read')
      const item = promptAt(tray, s)
      act(next, tray, spell(item.word.reading), start)
      s = act(next, tray, keep, start)
      assert.equal(s.completed[i + 4].at, tray === b && i === 0 ? due + 15 : due)
      assert.equal(s.completed[i + 4].assisted, tray === a && i === 0)
      assert.equal(s.completed[i + 4].firstHit, i > 0)
    }
    assert.equal(phase(s, start), 'filed')
    for (const action of [begin(), set(tray.sorts[0].glyph), spell('ん'), keep, help]) {
      reject(next, tray, action, due + caseDay)
    }
  }
  const result = inventory(next, links, start)
  assert.deepEqual([result.due.length, result.read, result.retained, currentXp(next)], [0, 8, 6, 16])
})

test('多盘到期仍能续做首道读音题，提示、错答和答对待确认都是有效进度', () => {
  const later = trays.at(-1)!
  const now = start + caseDay + 1
  for (const first of [help, spell('んんん')]) {
    const p = fresh()
    cast(p, a)
    const s = cast(p, later, start + 1)
    assert.equal(inventory(p, links, now).running, undefined)
    for (const action of [first, spell(promptAt(later, s).word.reading), keep]) {
      act(p, later, action, now)
      const { running, due } = inventory(p, links, now)
      assert.equal(due[0].glyphs, trayLetters(a))
      assert.equal(running?.glyphs, trayLetters(later))
    }
  }
})

test('提示后反复订正直到计数封顶，仍可完成且不会重置为独立首答', () => {
  const p = fresh()
  const item = promptAt(a, cast(p, a))
  const due = start + caseDay
  act(p, a, help, due)
  const first = 'あ'.repeat(24)
  for (let i = 0; i < 1000; i++) act(p, a, spell(i % 2 === 0 ? first : 'んんん'), due + i)
  assert.equal(saved(p, a).current?.tries, 999)
  act(p, a, spell(item.word.reading), due + 1000)
  const s = act(p, a, keep, due + 1001)
  assert.deepEqual(s.completed[4], {
    first,
    last: item.word.reading,
    at: due,
    tries: 999,
    firstHit: false,
    assisted: true,
  })
  const result = inventory(p, links, due + 1001)
  assert.deepEqual([result.read, result.retained], [1, 0])
})

test('越界柜号和盘号、损坏字盘、非法种子或时刻都不写草稿', () => {
  const p = fresh()
  for (const day of [0, -1, 101, 1.5, NaN, Infinity]) reject(p, { ...a, day }, begin())
  for (const { trays } of cabinets) reject(p, { ...trays[0], index: trays.length }, begin())
  for (const index of [-1, 0.5, NaN, Infinity]) reject(p, { ...a, index }, begin())
  for (const sorts of [[], a.sorts.slice(1), [...a.sorts, b.sorts[0]], a.sorts.map(() => a.sorts[0])]) {
    reject(p, { ...a, sorts }, begin())
  }
  for (const seed of [-1, 0.5, NaN, Infinity, 0x80000000]) reject(p, a, begin(seed))
  for (const at of [-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER]) reject(p, a, begin(), at)
  const s = act(p, a, begin(0x7fffffff), 0)
  reject(p, a, set(promptAt(a, s).glyph), -1)
})

test('目录无需载入词库也能排除错盘、乱序、伪首答、非法字形和提前回填的损坏记录', () => {
  const p = fresh()
  const dry = cast(p, a)
  cast(p, b)
  const other = raw(p, b)!
  const due = start + caseDay
  act(p, a, spell(promptAt(a, dry).word.reading), due)
  const s = act(p, a, keep, due)
  const [one, two, three, four, read] = s.completed
  const corrupt = [
    { ...dry, solved: true },
    { ...dry, seed: -1 },
    { ...dry, printedAt: undefined },
    { ...dry, printedAt: start - 1 },
    { ...dry, completed: [one, two, three] },
    { ...dry, completed: [two, one, three, four] },
    { ...dry, completed: [one, one, three, four] },
    { ...dry, current: { ...read, assisted: true } },
    { ...s, completed: [...s.completed, read, read, read, read] },
    { ...s, completed: [...s.completed, read, read, read], help: true },
    ...[
      { first: '偽', last: '偽' },
      { first: two.first },
      { firstHit: false },
      { assisted: true, firstHit: false },
      { tries: 0 },
      { tries: 1000 },
      { at: -1 },
    ].map((patch) => ({ ...dry, completed: [{ ...one, ...patch }, two, three, four] })),
    ...[
      { first: '偽', last: '偽' },
      { first: 'あ', last: 'ア', tries: 2, firstHit: false },
      { at: due - 1 },
      { firstHit: false },
      { assisted: true },
      { tries: 2, firstHit: false },
    ].map((patch) => ({ ...s, completed: [...dry.completed, { ...read, ...patch }] })),
  ]
  const key = drawerKey(a.day, a.index)
  for (const bad of ['{', 'null', '[]', other, ...corrupt.map((v) => JSON.stringify(v))]) {
    p.drafts[key] = bad
    assert.equal(loadCase(bad, a), undefined, bad)
    const summary = inventory(p, links, due)
    assert.deepEqual([summary.cast, summary.first, summary.read, summary.retained], [4, 4, 0, 0], bad)
    assert.deepEqual(
      summary.due.map((t) => t.glyphs),
      [trayLetters(b)],
    )
    reject(p, a, keep, due)
    assert.equal(raw(p, b), other)
  }
  // A structurally plausible but incorrect reading also fails with the actual tray loaded.
  const wrong = { ...read, first: 'んんん', last: 'んんん' }
  p.drafts[key] = JSON.stringify({ ...s, completed: [...dry.completed, wrong] })
  assert.equal(loadCase(raw(p, a), a), undefined)
  reject(p, a, keep, due)
  const xp = currentXp(p)
  cast(p, a, due)
  assert.equal(currentXp(p), xp)
  assert.equal(raw(p, b), other)
})
