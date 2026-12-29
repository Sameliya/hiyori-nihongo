import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { byDay, returnsFor, routeFor, trips } from '../content/journey'
import { journalHeading } from '../src/story/headlines'
import type { Beat, Trip } from '../content/journey/types'
import { readSources } from '../scripts/parse'
import {
  arrangement,
  changeBoard,
  entryValue,
  fitsBeat,
  legalBoard,
  renderBoard,
} from '../src/adventure/boards'
import { assess, matches, memoryKey, perform, readStamps } from '../src/adventure/memory'
import { stops, type Stop } from '../src/adventure/route'
import { taskFor } from '../src/adventure/scenes'
import { encounterFor } from '../src/encounter/engine'
import { firstReminder } from '../src/encounter/reminders'
import { advance, resume, sessionKey, start, type Action, type Session } from '../src/adventure/session'
import { normalize } from '../src/lib/japanese'
import { fresh, profileSchema } from '../src/lib/profile'

const courses = readSources().courses.map((d) => ({ ...d, ...routeFor(d.day) }))
const voice = new Set(
  readdirSync('src/data')
    .filter((file) => /^voice-.*\.json$/.test(file))
    .flatMap((file) => Object.keys(JSON.parse(readFileSync('src/data/' + file, 'utf8')))),
)
const range = (length: number) => Array.from({ length }, (_, i) => i)
test('百页手帐把地名和短语留在一起，标题仍与课件同步', () => {
  for (const { day, title } of courses) {
    const original = day === 1 ? '今天，到博多！' : title
    const lines = journalHeading(original).split('\n')
    assert.equal(lines.join(''), original)
    assert.ok(lines.length >= 2 && lines.length <= 3, original)
    assert.ok(
      lines.every((s) => [...s].length >= 2 && [...s].length <= 6),
      original,
    )
  }
  assert.equal(journalHeading('另一个标题'), '另一个标题')
})
const station = (t: Trip): Stop => ({ day: t.day, title: t.title, task: t.action, steps: 4 })
function filled(values: string[], where: string) {
  for (const v of values) assert.ok(v && v.trim() === v, where + ' 空白或缺字')
}
function distinct(values: string[], where: string) {
  filled(values, where)
  const keys = values.map(normalize)
  assert.ok(keys.every(Boolean), where)
  assert.equal(new Set(keys).size, values.length, where + ' 选项重复')
}

test('100 站各有一套委托、两次回访，两个分支都能听到本课的真实录音', () => {
  assert.deepEqual(
    stops.map((s) => s.day),
    [1, 2, 7, 91],
  )
  const days = range(100).map((i) => i + 1)
  assert.deepEqual(
    courses.map((c) => c.day),
    days,
  )
  assert.deepEqual(
    [...stops, ...trips].map((s) => s.day).sort((a, b) => a - b),
    days,
  )
  assert.equal(trips.length, 96)
  assert.equal(byDay.size, 96)
  assert.throws(() => routeFor(101))
  for (const d of courses) {
    const where = '第 ' + d.day + ' 站'
    assert.equal(d.trip, byDay.get(d.day), where)
    assert.equal(d.trip?.echoes ?? d.echoes, returnsFor(d.day), where)
    assert.equal(returnsFor(d.day).length, 2, where)
    if (!d.trip) continue
    const { title, action, intro, ending, scenes, fork } = d.trip
    filled([title, action, intro, ending, fork.prompt], where)
    assert.equal(scenes.length, 3)
    assert.ok(fork.at === 1 || fork.at === 2, where)
    assert.equal(fork.paths.length, 2)
    distinct(fork.paths, where)
    assert.notEqual(scenes[fork.at].prompt, fork.other.prompt, where)
    for (const role of [scenes[fork.at], fork.other]) {
      assert.ok(
        scenes.some((b, i) => (i === fork.at ? role : b).audio),
        where,
      )
    }
    for (const b of [...scenes, fork.other]) {
      if (!b.audio) continue
      const lines = d.listen.map((q) => q.jp)
      const keys =
        b.audio === 'passage'
          ? [d.japanese]
          : b.audio === 'dialogue'
            ? lines
            : b.audio.map((i) => {
                assert.ok(Number.isInteger(i) && i >= 0 && i < lines.length, where)
                return lines[i]
              })
      assert.ok(keys.length > 0)
      for (const key of keys) assert.ok(voice.has(key), where + ' 缺少课内录音 ' + key)
    }
  }
})

// Enumerate complete submissions independently of the production validators.
// For packs, test every ordering of every nonempty subset, not just the authored order.
function* submissions(b: Beat, row: number[] = []): Generator<number[]> {
  if (b.mode === 'dial') {
    if (row.length === b.dials.length) yield row
    else for (const n of range(b.dials[row.length].length - 1)) yield* submissions(b, [...row, n])
    return
  }
  if (b.mode === 'pack') {
    if (row.length) yield row
  } else {
    const count =
      b.mode === 'match' ? b.slots!.length : b.mode === 'pick' || b.mode === 'quote' ? 1 : b.answer.length
    if (row.length === count) {
      yield row
      return
    }
  }
  for (const n of range(b.items.length)) if (!row.includes(n)) yield* submissions(b, [...row, n])
}
const code = (b: Beat, row: number[]) =>
  (b.mode === 'pack' ? [...row].sort((a, b) => a - b) : row).join('.')
const answers = (b: Beat) => [b.answer, ...(b.also ?? [])]

test('逐题穷举七种操作，主解和备选解之外的排列、组合及拨盘值均不通过', () => {
  const modes = new Set<string>()
  for (const t of trips) {
    for (const b of [...t.scenes, t.fork.other]) {
      const where = t.day + ' · ' + b.mode + ' · ' + b.prompt
      modes.add(b.mode)
      filled([b.prompt, b.hint, b.win, b.miss, ...(b.note === undefined ? [] : [b.note])], where)
      if (b.mode === 'dial') {
        distinct(
          b.dials.map(([label]) => label),
          where,
        )
        for (const [, ...options] of b.dials) {
          assert.ok(options.length >= 2, where)
          distinct(options, where)
        }
      } else {
        distinct(b.items, where)
        assert.ok(b.items.length >= 2, where)
        if (b.mode === 'match') {
          assert.ok(b.slots?.length, where)
          distinct(b.slots, where)
          assert.equal(b.slots.length, b.answer.length, where)
        }
      }
      const solutions = new Set(answers(b).map((row) => code(b, row)))
      assert.equal(solutions.size, answers(b).length, where)
      const reached = new Set<string>()
      let wrong = 0
      for (const row of submissions(b)) {
        const key = code(b, row)
        assert.ok(legalBoard(b, row, true), where)
        assert.equal(entryValue(b, row), key, where)
        assert.equal(fitsBeat(b, row), solutions.has(key), where + ' ' + key)
        if (solutions.has(key)) reached.add(key)
        else wrong++
      }
      assert.ok(wrong > 0, where + ' 没有真正的干扰项')
      assert.deepEqual(reached, solutions, where + ' 答案越界或不可达')
      for (const row of answers(b)) {
        const rendered = renderBoard(b, row)
        assert.ok(rendered.trim() && !rendered.includes('undefined'), where)
        if (b.mode === 'say') {
          assert.equal(rendered, row.map((i) => b.items[i]).join(''), where)
          assert.match(rendered, /^[^。、！？\s＿_][^\s＿_]*[。！？]$/u, where)
        }
      }
    }
  }
  assert.deepEqual([...modes].sort(), ['dial', 'match', 'order', 'pack', 'pick', 'quote', 'say'])
})

test('从船票归属到迎新接待，核对七种题型的语义样例并拒绝缺位、超额和伪造下标', () => {
  // Independent fixtures catch an answer that still points to a valid but incorrect tile.
  const solution = (day: number, scene = 0) => {
    const beat = byDay.get(day)!.scenes[scene]
    return renderBoard(beat, beat.answer)
  }
  assert.match(solution(3), /船票 → 林的哥哥，岛上的地图 → 林$/)
  assert.match(solution(6), /起床 六点 · 早饭开始 六点半 · 玄关碰头 七点/)
  assert.match(solution(12, 1), /取号码牌.*坐下等候.*听见叫自己的号.*出示车票/)
  assert.match(solution(39), /配送公司查询单号/)
  assert.equal(solution(55, 1), '右足の跡しか残っていない。')
  assert.equal(
    solution(96),
    '入口には「自画像」とだけ出す、手を動かす人が出るまで待つ、解説文を出口に回す',
  )
  assert.match(solution(100), /受付の手元.*話が行き詰まったとき.*指で示して確かめる/)
  const say = byDay.get(5)!.scenes[2]
  assert.equal(say.mode, 'say')
  assert.deepEqual(
    answers(say)
      .map((a) => renderBoard(say, a))
      .sort(),
    ['私は兄と一緒に長崎へ行きます。', '私は長崎へ兄と一緒に行きます。'].sort(),
  )
  for (const t of trips)
    for (const b of [...t.scenes, t.fork.other]) {
      const empty = arrangement(b)
      assert.equal(legalBoard(b, empty, true), false)
      assert.equal(fitsBeat(b, empty), false)
      assert.equal(renderBoard(b, empty), '')
      assert.deepEqual(changeBoard(b, b.answer, { type: 'reset' }), empty)
      const bound = b.mode === 'dial' ? b.dials[0].length - 1 : b.items.length
      for (const index of [-1, 0.5, NaN, Infinity, bound]) {
        const bad = [index, ...b.answer.slice(1)]
        assert.equal(fitsBeat(b, bad), false)
        assert.equal(legalBoard(b, bad, true), false)
        assert.equal(changeBoard(b, empty, { type: 'tile', index }), undefined)
        assert.equal(changeBoard(b, empty, { type: 'dial', row: 0, value: index }), undefined)
      }
      if (b.mode === 'dial') {
        assert.equal(changeBoard(b, empty, { type: 'dial', row: b.dials.length, value: 0 }), undefined)
      } else {
        assert.equal(legalBoard(b, [0, 0]), false)
        if (b.mode !== 'pack' && b.items.length > b.answer.length) {
          const overfilled = range(b.answer.length + 1)
          assert.equal(legalBoard(b, overfilled), false)
          assert.deepEqual(arrangement(b, overfilled), empty)
        }
      }
    }
})

function moves(b: Beat, row: number[]): Action[] {
  if (b.mode === 'pick' || b.mode === 'quote') return [{ type: 'answer', value: b.items[row[0]] }]
  const input: Action[] =
    b.mode === 'dial'
      ? row.map((value, row) => ({ type: 'dial', row, value }))
      : row.map((index) => ({ type: 'tile', index }))
  return [...input, { type: 'deliver' }]
}

// Use the same actions as Board.tsx rather than submitting the answer indices directly.
function playBoth(trip: Trip) {
  const stop = station(trip),
    d = courses[stop.day - 1]
  const p = fresh(),
    key = sessionKey(stop)
  let state = start(trip.day)
  let at = Date.UTC(2026, 0, 1)
  function move(action: Action, changed = true) {
    const prior = readRecord(p, key),
      visible = state
    const label = stop.day + '/' + state.history.length + ' ' + JSON.stringify(action)
    assert.equal(perform(p, stop, d, visible, prior, action, ++at), changed, label)
    if (!changed) return assert.equal(readRecord(p, key), prior, label)
    // A delayed event with the old revision must not mutate the next screen.
    if (action.type !== 'heard') {
      const now = readRecord(p, key)
      assert.equal(perform(p, stop, d, visible, prior, action, ++at), false, label)
      assert.equal(readRecord(p, key), now, label)
    }
    state = resume(stop, readRecord(p, key), 0)
    assert.deepEqual(state, JSON.parse(readRecord(p, key)!), label)
  }
  let first: Session | undefined
  for (const path of [0, 1]) {
    const expected: (Beat | undefined)[] = [...trip.scenes]
    if (path) expected[trip.fork.at] = trip.fork.other
    expected.splice(trip.fork.at, 0, undefined)
    for (const [i, b] of expected.entries()) {
      const where = [trip.day, path, i].join('/')
      const task = taskFor(stop, d, state)!
      assert.equal(state.history.length, i, where)
      assert.equal(task.beat, b, where)
      move({ type: 'next' }, false)
      move({ type: 'answer', value: '不存在的选项' }, false)
      if (!b) {
        assert.ok(task.branch, where)
        assert.deepEqual(new Set(task.choices), new Set(trip.fork.paths), where)
        move({ type: 'answer', value: trip.fork.paths[path] })
        assert.equal(state.current.misses, 0)
      } else {
        const choices = b.mode === 'pick' || b.mode === 'quote' ? b.items : []
        assert.deepEqual(new Set(task.choices), new Set(choices), where)
        const value = (row: number[]) => (choices.length ? choices[row[0]] : code(b, row))
        const right = path ? (b.also?.[0] ?? b.answer) : b.answer
        const wrong = Array.from(submissions(b)).find(
          (row) => !answers(b).some((a) => code(b, a) === code(b, row)),
        )!
        for (const a of answers(b)) assert.ok(task.accepts(value(a)), where)
        assert.ok(!task.accepts(value(wrong)), where)
        assert.ok(task.feedback(value(wrong)), where)
        if (!choices.length) {
          assert.ok(!task.accepts(code(b, right).replace(/\d+/, '')), where)
          assert.ok(!task.accepts(' ' + code(b, right)), where)
          move({ type: 'answer', value: code(b, right) }, false)
        }
        move({ type: 'deliver' }, false)
        move({ type: 'tile', index: -1 }, false)
        move({ type: 'dial', row: 0, value: Infinity }, false)
        if (b.audio) {
          const lines = d.listen.map((v) => v.jp)
          assert.deepEqual(
            task.lines,
            b.audio === 'dialogue'
              ? lines
              : b.audio === 'passage'
                ? [d.japanese]
                : b.audio.map((n) => lines[n]),
            where,
          )
          move(moves(b, right)[0], false)
          move(path ? { type: 'showText' } : { type: 'heard' })
          assert.equal(state.current.plays, 1 - path)
          assert.equal(state.current.transcript, !!path)
        }
        const failed = moves(b, wrong)
        for (const action of failed) move(action)
        assert.equal(state.current.solved, false, where)
        assert.equal(state.current.first, value(wrong))
        assert.equal(encounterFor(p, stop, d, state), null)
        assert.equal(!!firstReminder(stop.day, state), stop.day <= 11)
        move(failed.at(-1)!, false)
        move({ type: 'next' }, false)
        move({ type: 'help' })
        move({ type: 'help' }, false)
        if (!choices.length) move({ type: 'reset' })
        const correction = moves(b, b.mode === 'pack' ? [...right].reverse() : right)
        for (const action of correction) move(action)
        move(correction.at(-1)!, false)
        assert.equal(state.current.misses, 1)
        assert.equal(state.current.first, value(wrong))
        assert.equal(state.current.last, value(right))
      }
      assert.ok(state.current.solved, where)
      move({ type: 'next' })
    }
    assert.equal(taskFor(stop, d, state), undefined)
    assert.equal(state.history[trip.fork.at].last, trip.fork.paths[path])
    assert.deepEqual(state.firstRun, first?.history ?? state.history)
    assert.equal(state.firstAt, first?.firstAt ?? state.updated)
    move({ type: 'next' }, false)
    for (const seed of [state.seed, -1, 1.5, NaN, Infinity, 2 ** 31])
      move({ type: 'replay', seed }, false)
    if (!path) {
      first = state
      move({ type: 'replay', seed: 1000 + trip.day })
      assert.deepEqual(state.history, [])
      assert.deepEqual(state.firstRun, first.history)
    }
  }
  assert.deepEqual(p.awards, { ['adventure:' + trip.day]: 10 })
  assert.equal(p.log.length, 1)
  assert.deepEqual([p.cards, p.steps, p.mistakes], [{}, {}, {}])
  profileSchema.parse(p)
}

test('96 站各走两条路，192 条路径每次先答错再订正，刷新、旧事件和重玩不改首通', () => {
  for (const trip of trips) playBoth(trip)
})

test('第三站的空拨盘与空格不可被解释成选项零', () => {
  const trip = byDay.get(3)!,
    stop = station(trip),
    d = courses[2]
  let s = start(8)
  for (const action of [
    { type: 'heard' },
    { type: 'tile', index: 2 },
    { type: 'tile', index: 0 },
    { type: 'deliver' },
    { type: 'next' },
    { type: 'answer', value: trip.fork.paths[0] },
    { type: 'next' },
  ] as const)
    s = advance(stop, s, taskFor(stop, d, s), action)
  const task = taskFor(stop, d, s)!
  assert.equal(task.beat?.mode, 'dial')
  assert.ok(task.accepts('1.0.0'))
  for (const value of ['1..', '1. .0', '1.0.', '01.0.0', '1.0.0.0'])
    assert.ok(!task.accepts(value), value)
})

test('100 道辨义和 100 道默填回访题仅有一处空格，所有备选写法和干扰项分别判定', () => {
  const seen = new Set<string>()
  for (const d of courses) {
    const pair = returnsFor(d.day)
    for (const [i, q] of pair.entries()) {
      const where = d.day + ' · ' + q.line
      filled([q.prompt, q.line, q.why, ...q.accept], where)
      assert.ok(q.accept.length, where)
      assert.equal(new Set(q.accept).size, q.accept.length, where)
      assert.match(q.line, /^[^＿_\s]*＿＿[^＿_\s]*$/u, where)
      assert.ok(!seen.has(q.line), where)
      seen.add(q.line)
      for (const value of q.accept) {
        assert.doesNotMatch(value, /[\s＿_]/u, where)
        assert.ok(matches(q, value), where)
        assert.ok(matches(q, '　' + value + '。 '), where)
      }
      assert.ok(!matches(q, ' 　。'), where)
      if (i === 0) {
        assert.ok(q.distractors && [2, 3].includes(q.distractors.length), where)
        distinct([q.accept[0], ...q.distractors], where)
        for (const value of q.distractors) assert.ok(!matches(q, value), where)
      } else assert.equal(q.distractors, undefined, where)
    }
  }
  assert.equal(seen.size, 200)
})

// Use the original undated completion format. Scheduling intervals are exercised separately.
test('回访的订正不覆盖首答，越界输入和重复发送不改记录', () => {
  for (const d of courses) {
    const stop = d.trip ? station(d.trip) : stops.find((s) => s.day === d.day)!
    let s = start(d.day)
    for (let i = 0; i < stop.steps; i++) {
      const task = taskFor(stop, d, s)!
      if (task.lines) s = advance(stop, s, task, { type: 'showText' })
      const actions: Action[] = task.beat
        ? moves(task.beat, task.beat.answer)
        : [{ type: 'answer', value: task.choices.find(task.accepts)! }]
      for (const action of actions) s = advance(stop, s, task, action)
      assert.ok(s.current.solved, '第 ' + d.day + ' 站')
      s = advance(stop, s, task, { type: 'next' })
    }
    const p = fresh(),
      key = memoryKey(d.day)
    p.drafts[sessionKey(stop)] = JSON.stringify(s)
    let at = Date.UTC(2026, 0, 1)
    for (const [i, q] of returnsFor(d.day).entries()) {
      const right = q.accept[0],
        wrong = q.distractors?.[0] ?? 'テスト用誤答'
      function mark(action: Parameters<typeof assess>[4], ok: boolean) {
        const prior = readRecord(p, key)
        assert.equal(assess(p, d, prior, i, action, at), ok, d.day + ' · ' + q.line + ' ' + action.kind)
        const saved = readRecord(p, key)
        if (!ok) assert.equal(saved, prior)
        assert.equal(assess(p, d, prior, i, action, at), false)
        assert.equal(readRecord(p, key), saved)
      }
      assert.equal(assess(p, d, readRecord(p, key), 2, { kind: 'respond', text: right }, at), false)
      for (const text of [' 　。', 'あ'.repeat(65), ...(i === 0 ? ['不在选项中'] : [])])
        mark({ kind: 'respond', text }, false)
      mark({ kind: 'respond', text: wrong }, true)
      mark({ kind: 'respond', text: right }, false)
      mark({ kind: 'fix', text: wrong }, false)
      mark({ kind: 'fix', text: right }, true)
      mark({ kind: 'fix', text: right }, false)
      const corrected = readStamps(readRecord(p, key))[i]
      assert.equal(corrected.corrected, true)
      assert.equal(corrected.hit, false)
      mark({ kind: 'close' }, true)
      at += 30 * 86400000
      mark({ kind: 'respond', text: q.accept.at(-1)! }, true)
      mark({ kind: 'close' }, true)
      const stamp = readStamps(readRecord(p, key))[i]
      assert.deepEqual([stamp.first, stamp.firstHit, stamp.hit, stamp.tries], [wrong, false, true, 2])
      at += 30 * 86400000
    }
    assert.deepEqual(p.cards, {})
  }
})

// Same length gives fractional credit. This check looks at displayed choices,
// independently of the randomized order and of the player's reading ability.
test('选择和找依据无法通过总选最长或最短项获得明显优势', () => {
  const choices = trips
    .flatMap((t) => [...t.scenes, t.fork.other])
    .flatMap((b) =>
      b.mode === 'pick' || b.mode === 'quote'
        ? [
            {
              mode: b.mode,
              lengths: b.items.map((s) => Array.from(s.replace(/\s/g, '')).length),
              answer: b.answer[0],
            },
          ]
        : [],
    )
  assert.equal(choices.length, 83)
  for (const mode of ['pick', 'quote', 'all']) {
    const rows = choices.filter((q) => mode === 'all' || q.mode === mode)
    const baseline = rows.reduce((n, row) => n + 1 / row.lengths.length, 0)
    for (const extreme of [Math.max, Math.min]) {
      const expected = rows.reduce((n, { lengths, answer }) => {
        const guess = extreme(...lengths)
        return n + (lengths[answer] === guess ? 1 / lengths.filter((v) => v === guess).length : 0)
      }, 0)
      assert.ok(
        Math.abs(expected - baseline) < Math.max(1.5, rows.length * 0.04),
        mode + ' ' + extreme.name + ': ' + expected + ' / ' + rows.length + '，盲猜 ' + baseline,
      )
    }
  }
})
