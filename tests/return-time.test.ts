import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { returnsFor, routeFor } from '../content/journey'
import { buildMailbags } from '../scripts/mailbags'
import { readSources } from '../scripts/parse'
import { assess, memoryKey, perform, readStamps, recalls, type Mark } from '../src/adventure/memory'
import { visitPlan, firstTripNote } from '../src/adventure/visitPlan'
import { stops, type Stop } from '../src/adventure/route'
import { taskFor } from '../src/adventure/scenes'
import { resume, sessionKey, type Action } from '../src/adventure/session'
import { wordId } from '../src/lib/course'
import { currentXp, fresh, profileSchema, type Profile } from '../src/lib/profile'
import {
  delivery,
  dueAt,
  finished,
  needsAudio,
  officeKey,
  options,
  post,
  readOffice,
  type Move,
  type Round,
} from '../src/postoffice/game'

const hour = 3600000
const day = 24 * hour
const t0 = Date.UTC(2026, 5, 1, 1)
const courses = readSources().courses.map((d) => ({ ...d, ...routeFor(d.day) }))
const reload = (p: Profile) => profileSchema.parse(JSON.parse(JSON.stringify(p)))

// Use the same saved moves as the two-speaker, form, and board UIs, including the final next.
function play(p: Profile, n: number, at: number, variation?: 'help' | 'miss' | 'showText' | 'replay') {
  const course = courses[n - 1]
  const stop: Stop = course.trip
    ? { day: n, title: course.trip.title, task: course.trip.action, steps: 4 }
    : stops.find((t) => t.day === n)!
  const key = sessionKey(stop)
  let s = resume(stop, readRecord(p, key), n)
  function move(a: Action) {
    assert.ok(perform(p, stop, course, s, readRecord(p, key), a, at), n + ' ' + JSON.stringify(a))
    s = resume(stop, readRecord(p, key), n)
  }
  if (variation === 'replay') move({ type: 'replay', seed: s.seed + 1 })
  for (let step = 0; step < stop.steps; step++) {
    const task = taskFor(stop, course, s)!
    if (!step && variation === 'help') move({ type: 'help' })
    if (!step && variation === 'showText') move({ type: 'showText' })
    else if (task.seats) {
      move({ type: 'voice', side: 0 })
      move({ type: 'voice', side: 1 })
    } else if (task.lines?.length) move({ type: 'heard' })
    if (!step && variation === 'miss') {
      const wrong = task.choices.find((v) => !task.accepts(v))
      assert.ok(wrong)
      move({ type: 'answer', value: wrong })
      assert.equal(s.current.misses, 1)
    }
    if (task.choices.length) {
      const right = task.choices.find(task.accepts)!
      task.fields?.forEach(({ options }, field) => {
        const v = options.find((item) => right.includes(item))
        if (v) move({ type: 'edit', field, value: v })
      })
      move({ type: 'answer', value: right })
    } else {
      const b = task.beat!
      b.answer.forEach((value, row) =>
        move(b.mode === 'dial' ? { type: 'dial', row, value } : { type: 'tile', index: value }),
      )
      move({ type: 'deliver' })
    }
    assert.equal(s.current.solved, true)
    move({ type: 'next' })
  }
  assert.equal(s.history.length, 4)
  assert.equal(s.updated, at)
  return s
}

function card(p: Profile, n: number, at: number) {
  const item = recalls(p, at).cards.find((c) => c.day === n)
  assert.ok(item, n + ' has no return')
  return item
}

function visit(
  p: Profile,
  n: number,
  i: 0 | 1,
  at: number,
  op: 'right' | 'wrong' | 'fix' | 'close',
  expected = true,
) {
  const q = returnsFor(n)[i]
  const a: Mark =
    op === 'close'
      ? { kind: 'close' }
      : {
          kind: op === 'fix' ? 'fix' : 'respond',
          text: op === 'wrong' ? (q.distractors?.[0] ?? 'ちがうよ') : q.accept[0],
        }
  const key = memoryKey(n)
  const raw = readRecord(p, key)
  const logs = p.log.length
  assert.equal(assess(p, courses[n - 1], raw, i, a, at), expected, [n, i, at, op].join('/'))
  assert.equal(p.log.length, logs + Number(expected && a.kind === 'respond'))
  if (!expected) assert.equal(readRecord(p, key), raw)
  return readStamps(readRecord(p, key))[i]
}

test('同日连续首通一百站，提前辨义不算隔日首答，新站用完后仍能完成全部两百道回访', () => {
  let p = fresh()
  for (let n = 1; n <= 100; n++) {
    const at = t0 + n * 60000
    const s = play(p, n, at)
    assert.equal(s.firstAt, at)
    assert.equal(s.cleared, n)
    assert.ok(s.firstRun!.every((a) => !a.misses && !a.transcript && !a.hint))
  }
  p = reload(p)
  const early = t0 + 2 * hour
  const first = recalls(p, early)
  assert.equal(first.count, 100)
  assert.equal(currentXp(p), 1000)
  assert.deepEqual(
    first.pending.map((c) => c.day),
    Array.from({ length: 98 }, (_, i) => i + 1),
  )
  assert.deepEqual(
    first.waiting.map((c) => c.day),
    [99, 100],
  )
  assert.equal(first.delayed.length, 0)
  for (const c of first.pending) {
    const reply = visit(p, c.day, 0, early, 'right')
    assert.equal(reply.interval, early - c.firstAt)
    visit(p, c.day, 0, early, 'close')
  }
  assert.equal(recalls(p, early).pending.length, 0)
  assert.equal(recalls(p, early).delayed.length, 0)
  const nextDay = early + day
  const later = recalls(reload(p), nextDay)
  assert.deepEqual(
    later.pending.map((c) => c.day),
    [99, 100],
  )
  for (const n of [99, 100]) {
    visit(p, n, 0, nextDay, 'right')
    visit(p, n, 0, nextDay, 'close')
  }
  const week = early + 6 * day
  assert.equal(recalls(p, week - 1).pending.length, 0)
  assert.equal(recalls(p, week).pending.length, 98)
  assert.equal(recalls(p, week + day).pending.length, 100)
  for (let n = 1; n <= 100; n++) {
    const stamp = visit(p, n, 1, week + day, 'right')
    assert.equal(stamp.interval, n > 98 ? 6 * day : 7 * day)
    visit(p, n, 1, week + day, 'close')
  }
  const end = recalls(reload(p), week + day)
  assert.equal(end.completed, 100)
  assert.equal(end.delayed.length, 102)
  assert.ok(end.delayed.every((t) => t.firstHit))
  assert.equal(end.pending.length + end.waiting.length, 0)
  assert.equal(currentXp(p), 1800)
  assert.deepEqual([p.steps, p.cards, p.mistakes], [{}, {}, {}])
})

test('一次求助、看原文或一次错误比独立首通少等一个新站；重玩既不充当新站也不洗掉首次表现', () => {
  for (const action of ['help', 'showText', 'miss', undefined] as const) {
    const p = fresh()
    const run = play(p, 2, t0, action)
    assert.equal(card(p, 2, t0).stations, action ? 1 : 2)
    assert.equal(card(p, 2, t0).missed, action === 'miss')
    assert.equal(card(p, 2, t0 + day - 1).stage, 'waiting')
    assert.equal(card(p, 2, t0 + day).stage, 'pending')
    const replay = play(p, 2, t0 + hour, 'replay')
    assert.deepEqual(replay.firstRun, run.firstRun)
    assert.equal(replay.firstAt, t0)
    assert.equal(replay.cleared, 1)
    assert.equal(recalls(p, t0 + hour).count, 1)
    assert.equal(currentXp(p), 10)
    assert.equal(card(p, 2, t0 + day).stage, 'waiting')
    play(p, 3, t0 + hour)
    assert.equal(card(p, 2, t0 + hour).stage, action ? 'pending' : 'waiting')
    if (!action) play(p, 4, t0 + hour)
    const stamp = visit(p, 2, 0, t0 + hour + 1, 'right')
    assert.equal(stamp.interval, 1)
    assert.equal(recalls(p, t0 + hour + 1).delayed.length, 0)
  }
})

test('第二题须同时满 24 小时和另五个新站，只有四站时即便隔日仍需等到第六天', () => {
  const p = fresh()
  play(p, 1, t0)
  const start = t0 + day
  visit(p, 1, 0, start, 'right')
  visit(p, 1, 0, start, 'close')
  for (let n = 2; n <= 5; n++) play(p, n, start + hour)
  assert.equal(card(p, 1, start + day).stations, 1)
  assert.equal(card(p, 1, start + day).readyAt, start + 6 * day)
  visit(p, 1, 1, start + day, 'right', false)
  const four = reload(p)
  visit(four, 1, 1, start + 6 * day - 1, 'right', false)
  assert.equal(visit(four, 1, 1, start + 6 * day, 'right').interval, 6 * day)
  play(p, 6, start + hour)
  assert.equal(card(p, 1, start + hour).stations, 0)
  assert.equal(card(p, 1, start + hour).readyAt, start + day)
  visit(p, 1, 1, start + day - 1, 'right', false)
  assert.equal(visit(p, 1, 1, start + day, 'right').interval, day)
})

test('迟关闭反馈与重玩依次重置间隔；跨页恢复时既不能抢答，又不能靠推迟结算冲高首答', () => {
  let p = fresh()
  play(p, 1, t0)
  const first = t0 + day
  visit(p, 1, 0, first, 'right')
  const closed = first + 8 * day
  p = reload(p)
  assert.equal(recalls(p, closed).pending[0].stage, 'report')
  visit(p, 1, 1, closed, 'right', false)
  assert.equal(visit(p, 1, 0, closed, 'close').closedAt, closed)
  assert.equal(card(p, 1, closed).readyAt, closed + 6 * day)
  for (let n = 2; n <= 6; n++) play(p, n, closed + hour)
  visit(p, 1, 1, closed + day - 1, 'right', false)
  assert.equal(card(p, 1, closed + day).stage, 'pending')
  const replay = closed + day + hour
  play(p, 1, replay, 'replay')
  assert.equal(card(p, 1, replay).earliest, replay + day)
  visit(p, 1, 1, replay + day - 1, 'right', false)
  const second = visit(p, 1, 1, replay + day, 'right')
  assert.equal(second.interval, day)
  visit(p, 1, 1, replay + 10 * day, 'close')
  assert.equal(card(p, 1, replay + 10 * day).stage, 'passed')
  assert.deepEqual(
    recalls(p, replay + 10 * day).delayed.map((t) => t.interval),
    [day, day],
  )
})

test('提前答错不能靠订正挪到隔日报表，第二题的隔日错答重做成功仍保留原分母与首答', () => {
  let p = fresh()
  play(p, 2, t0, 'miss')
  play(p, 3, t0 + hour)
  const early = t0 + 2 * hour
  const miss = visit(p, 2, 0, early, 'wrong')
  assert.equal(miss.firstHit, false)
  visit(p, 2, 0, early, 'right', false)
  const fix = visit(p, 2, 0, early + 1, 'fix')
  assert.equal(fix.corrected, true)
  assert.equal(fix.hit, false)
  visit(p, 2, 0, early + 2, 'close')
  p = reload(p)
  const retry = early + day + 2
  visit(p, 2, 0, retry - 1, 'right', false)
  const corrected = visit(p, 2, 0, retry, 'right')
  assert.deepEqual(
    [corrected.first, corrected.firstAt, corrected.firstHit, corrected.interval, corrected.tries],
    [miss.first, early, false, 2 * hour, 2],
  )
  assert.equal(corrected.hit, true)
  visit(p, 2, 0, retry, 'close')
  assert.equal(recalls(p, retry).delayed.length, 0)
  const write = retry + 6 * day
  const wrong = visit(p, 2, 1, write, 'wrong')
  assert.equal(wrong.interval, 6 * day)
  visit(p, 2, 1, write, 'fix')
  visit(p, 2, 1, write, 'close')
  for (let n = 4; n <= 10; n++) play(p, n, write + hour)
  visit(p, 2, 1, write + day - 1, 'right', false)
  visit(p, 2, 1, write + day, 'right')
  visit(p, 2, 1, write + day, 'close')
  const report = recalls(reload(p), write + day)
  assert.equal(report.completed, 1)
  assert.equal(report.delayed.length, 1)
  const [t] = report.delayed
  assert.deepEqual(
    [t.tries, t.first, t.firstHit, t.firstAt, t.hit, t.interval],
    [2, wrong.first, false, write, true, 6 * day],
  )
  assert.equal(report.delayed.filter((s) => s.firstHit).length, 0)
  assert.deepEqual(p.cards, {})
})

const bag = buildMailbags()[0]
const bagKey = officeKey(bag.day)
function office(p: Profile) {
  const state = readOffice(readRecord(p, bagKey), bag)
  assert.ok(state)
  return state
}
function mail(
  p: Profile,
  at: number,
  mode: Round['mode'],
  repeat?: (id: string, listen: boolean) => boolean,
) {
  const send = (action: Move, expected = true) => {
    const raw = readRecord(p, bagKey)
    assert.equal(post(p, bag, raw, action, at), expected, JSON.stringify(action))
    if (!expected) assert.equal(readRecord(p, bagKey), raw)
  }
  send({ type: 'begin', mode, seed: 30 })
  const start = office(p).round!
  for (let step = 0; step < 2 * start.ids.length; step++) {
    const r = office(p).round!
    const { w, listen } = delivery(bag, r)!
    const id = wordId(w)
    assert.ok(!r.repeated)
    send({ type: 'repeat' }, false)
    if (listen || needsAudio(w)) {
      send({ type: 'heard' })
      if (repeat?.(id, listen)) {
        send({ type: 'repeat' })
        assert.equal(office(reload(p)).round!.repeated, true)
        send({ type: 'repeat' }, false)
      }
    }
    send(listen ? { type: 'pick', value: id } : { type: 'write', value: w.reading })
    send({ type: 'repeat' }, false)
    send({ type: 'next' })
  }
  const result = office(p)
  assert.ok(finished(result.round!))
  return result
}

test('词袋提前练习不推迟到期日，未离开词面满 24 小时的到期轮不算独立延迟回忆', () => {
  const p = fresh()
  const s = mail(p, t0, 'new')
  const ids = s.round!.ids
  const lastPractice = t0 + 23 * hour
  const later = mail(p, lastPractice, 'practice')
  for (const id of ids) {
    assert.equal(later.ledger[id].exposedAt, lastPractice)
    assert.equal(dueAt(later.ledger[id]), t0 + day)
  }
  const due = t0 + day
  assert.equal(options(bag, later.ledger, due).due.length, 4)
  const warm = mail(p, due, 'return')
  for (const id of ids) {
    assert.equal(warm.ledger[id].checkedAt, undefined)
    assert.equal(warm.ledger[id].lastHit, undefined)
    assert.equal(warm.ledger[id].retained, 0)
    assert.equal(warm.ledger[id].exposedAt, due)
    assert.equal(dueAt(warm.ledger[id]), due + day)
  }
  const cold = mail(reload(p), due + day, 'return')
  for (const id of ids) {
    assert.equal(cold.ledger[id].checkedAt, due + day)
    assert.equal(cold.ledger[id].lastHit, true)
    assert.equal(cold.ledger[id].retained, 1)
    assert.equal(dueAt(cold.ledger[id]), due + 8 * day)
  }
})

test('首听不罚，重听帮助只影响当词。回访先写的重听丢失独立命中，后听的重听只拦住升档', () => {
  const p = fresh()
  const kana = wordId(bag.words[0])
  const kanji = wordId(bag.words[2])
  assert.equal(needsAudio(bag.words[0]), true)
  assert.equal(needsAudio(bag.words[2]), false)
  const first = mail(p, t0, 'new', (id, listen) => id === kana && listen)
  for (const id of first.round!.ids) assert.equal(first.ledger[id].first, id !== kana)
  assert.equal(first.round!.results.filter((r) => r.helped).length, 1)
  const later = mail(p, t0 + day, 'return', (id, listen) => (listen ? id === kanji : id === kana))
  for (const id of later.round!.ids) {
    const entry = later.ledger[id]
    assert.equal(entry.checkedAt, t0 + day)
    assert.equal(entry.first, id !== kana)
    assert.equal(entry.lastHit, id !== kana)
    assert.equal(entry.retained, Number(id !== kanji && id !== kana))
    assert.equal(entry.mistakes, 0)
  }
  assert.deepEqual(p.cards, {})
  assert.ok(post(p, bag, readRecord(p, bagKey), { type: 'queue' }, t0 + day))
  assert.deepEqual(new Set(Object.keys(p.cards)), new Set(['word:' + kana, 'word:' + kanji]))
  assert.ok(Object.values(p.cards).every((c) => c.memory.reps === 0))
})
test('三张旧照片保留未读反馈，换句书写优先，同时照顾最早一站', () => {
  const p = fresh()
  for (let d = 1; d <= 8; d++) play(p, d, t0 + d * 10000, d === 7 ? 'miss' : 'showText')
  const today = t0 + day
  visit(p, 3, 0, today, 'right')
  visit(p, 3, 0, today, 'close')
  const future = today + 7 * day
  let set = recalls(p, future)
  const order = () => visitPlan(set.pending, set.all, 7).map((c) => c.day)
  assert.deepEqual(order(), [3, 7, 1])
  assert.match(firstTripNote(set.all.get(7)), /改过/)
  assert.match(firstTripNote(set.all.get(4)), /看过原文/)
  visit(p, 6, 0, future, 'wrong')
  set = recalls(p, future)
  assert.deepEqual(order(), [6, 3, 7])
  assert.equal(new Set(order()).size, 3)
  const cached = set.pending.filter((v) => [1, 4].includes(v.day))
  assert.deepEqual(visitPlan(cached, set.all, 7), cached)
})
