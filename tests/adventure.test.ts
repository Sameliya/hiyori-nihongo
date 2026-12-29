import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readSources } from '../scripts/parse'
import { fresh, profileSchema } from '../src/lib/profile'
import { type Stop, stopFor, stops } from '../src/adventure/route'
import { orderTicket, taskFor, umbrellaScene } from '../src/adventure/scenes'
import { advance, canResubmit, resume, sessionKey, start, type Session } from '../src/adventure/session'

const { courses } = readSources()
const next = (stop: Stop, s: Session) => taskFor(stop, courses[stop.day - 1], s)!
function solve(stop: Stop, s: Session, choice?: string) {
  const task = next(stop, s)
  if (task.seats) {
    for (const side of [0, 1] as const) s = advance(stop, s, task, { type: 'voice', side })
  } else if (task.lines) s = advance(stop, s, task, { type: 'heard' })
  const value = choice ?? task.choices.find(task.accepts)!
  const cleared = advance(stop, s, task, { type: 'answer', value })
  assert.ok(cleared.current.solved, value)
  return advance(stop, cleared, task, { type: 'next' })
}
test('关卡的每种变式均能结算，重玩不覆盖第一次，音频来自本地区课件', () => {
  for (const stop of stops) {
    const lesson = courses[stop.day - 1]
    const audio = [lesson.japanese, lesson.speak[1], ...lesson.listen.map((l) => l.jp)]
    for (let seed = 0; seed < 16; seed++) {
      let s = start(seed)
      for (let i = 0; i < stop.steps; i++) {
        const task = next(stop, s)
        assert.ok(task.choices.every((v) => v && v.length <= 180))
        assert.equal(new Set(task.choices).size, task.choices.length)
        assert.equal(task.choices.filter(task.accepts).length, task.branch ? task.choices.length : 1)
        if (task.lines) {
          assert.ok(task.lines.every((k) => audio.includes(k)))
          assert.equal(
            advance(stop, s, task, { type: 'answer', value: task.choices.find(task.accepts)! }),
            s,
          )
        }
        s = solve(stop, s)
        assert.deepEqual(resume(stop, JSON.stringify(s), 123), s)
      }
      assert.equal(next(stop, s), undefined)
      assert.equal(advance(stop, s, undefined, { type: 'next' }), s)
      const replay = advance(stop, s, undefined, { type: 'replay', seed: seed + 16 })
      assert.notEqual(replay.seed, s.seed)
      assert.deepEqual(replay.firstRun, s.history)
      assert.equal(replay.history.length, 0)
    }
  }
})
test('白伞与黑伞两套原声，取伞人不变时只切换说话人就要改指示词', () => {
  const stop = stopFor(2)!
  for (const seed of [0, 1, 2, 3])
    for (const person of ['林', '店员']) {
      let s = start(seed)
      const initial = next(stop, s)
      const color = umbrellaScene(s).owner
      assert.ok(initial.lines!.join('').includes(color === '黑伞' ? '黒い傘' : '白い傘'))
      s = solve(stop, solve(stop, s), person)
      const scene = umbrellaScene(s)
      const first = scene.speaker === person ? 'これ' : 'それ'
      s = solve(stop, s, first)
      assert.equal(umbrellaScene(s).carrier, person)
      assert.equal(umbrellaScene(s).speaker, scene.listener)
      assert.ok(!next(stop, s).accepts(first))
      assert.equal(solve(stop, s, first === 'これ' ? 'それ' : 'これ').history.length, 4)
    }
})
test('客人的单据决定出餐，师傅的复述不能替代原单', () => {
  const stop = stopFor(7)!
  for (let seed = 0; seed < 8; seed++) {
    const ticket = orderTicket(seed),
      other = orderTicket(seed ^ 4)
    assert.notEqual(ticket.call, other.call)
    assert.equal(ticket.right, other.right)
    assert.notEqual(ticket.right, orderTicket(seed ^ 2).right)
    const state = solve(stop, start(seed), '一碗面和一盘饺子')
    assert.ok(next(stop, state).accepts(ticket.reply))
    assert.notEqual(ticket.reply, other.reply)
    const plating = solve(stop, state)
    assert.ok(next(stop, plating).accepts(ticket.right))
    assert.ok(!next(stop, plating).accepts(orderTicket(seed ^ 1).right))
    const last = next(stop, solve(stop, plating))
    assert.ok(last.accepts('おにぎりを二つください。'))
  }
})
test('剧评的猜测不能当成确定事实。换委托人需求，前后排的推荐随之改变', () => {
  const stop = stopFor(91)!
  for (const seed of [0, 1]) {
    const s = start(seed)
    const seats = solve(stop, s, '改成疑问，文中没有定论')
    const reasons = solve(stop, seats, seed ? '最前列' : '最後列')
    const evidence = next(stop, reasons)
    assert.equal(evidence.choices.length, 5)
    assert.match(evidence.choices.find(evidence.accepts)!, seed ? /握り潰して/ : /視野に収まる/)
    assert.ok(evidence.choices.every((q) => courses[90].japanese.includes(q)))
    const call = solve(stop, reasons)
    assert.equal(next(stop, call).lines?.length, 5)
    assert.ok(next(stop, call).accepts('一起下单，前后分坐'))
  }
})
test('字幕、提示、重听和首答独立记录，恢复后不影响正式课程和复习数据', () => {
  const stop = stopFor(2)!,
    session = start(0),
    task = next(stop, session)
  const before = fresh()
  const raw = structuredClone(before)
  let s = advance(stop, session, task, { type: 'showText' })
  s = advance(stop, s, task, { type: 'help' })
  s = advance(stop, s, task, { type: 'answer', value: '红伞' })
  assert.equal(s.current.misses, 1)
  assert.equal(advance(stop, s, task, { type: 'answer', value: '红伞' }), s)
  s = advance(stop, s, task, { type: 'heard' })
  s = solve(stop, s, '白伞')
  assert.deepEqual(s.history[0], {
    plays: 2,
    hint: true,
    transcript: true,
    first: '红伞',
    last: '白伞',
    solved: true,
    misses: 1,
  })
  raw.drafts[sessionKey(stop)] = JSON.stringify(s)
  const saved = profileSchema.parse(raw)
  assert.deepEqual(resume(stop, saved.drafts[sessionKey(stop)], 10), s)
  assert.deepEqual({ ...saved, drafts: {} }, before)
  for (const value of [
    undefined,
    'oops',
    'null',
    '{}',
    JSON.stringify({ ...s, history: Array(5).fill(s.history[0]) }),
  ])
    assert.deepEqual(resume(stop, value, 0), session)
})

test('配餐与点餐词块在刷新后可继续，重复提交不重复计数', () => {
  const station = stopFor(7)!
  let state = start(5)
  const first = next(station, state)
  const add = { type: 'edit', field: 0, value: '一碗面' } as const
  assert.equal(advance(station, state, first, add), state)
  state = advance(station, state, first, { type: 'showText' })
  state = advance(station, state, first, add)
  state = resume(station, JSON.stringify(state), 0)
  assert.deepEqual(state.current.parts, ['一碗面', ''])
  assert.equal(advance(station, state, first, { type: 'answer', value: '一碗面和一盘饺子' }), state)
  state = advance(station, state, first, { type: 'answer', value: '一碗面' })
  assert.equal(state.current.misses, 1)
  assert.equal(advance(station, state, first, { type: 'answer', value: '一碗面' }), state)
  state = advance(station, state, first, { type: 'edit', field: 1, value: '和一盘饺子' })
  state = solve(station, state)
  assert.equal(state.history[0].first, '一碗面')
  assert.equal(state.history[0].last, '一碗面和一盘饺子')
  state = solve(station, solve(station, state))
  const last = next(station, state)
  for (const [field, value] of ['おにぎりを', '二つ', 'ください。'].entries()) {
    state = advance(station, state, last, { type: 'edit', field, value })
    state = resume(station, JSON.stringify(state), 0)
  }
  assert.equal(state.current.parts?.join(''), courses[6].translation[1])
  assert.equal(solve(station, state).history.length, 4)
})

test('重玩保留第一次的回答，残缺的取伞人记录不进入后续判题', () => {
  const station = stopFor(2)!
  let state = start(0)
  for (let n = 0; n < 4; n++) state = solve(station, state)
  const replay = advance(station, state, undefined, { type: 'replay', seed: 3 })
  assert.deepEqual(replay.firstRun, state.history)
  const damaged = structuredClone(replay)
  damaged.history = structuredClone(state.history.slice(0, 2))
  damaged.history[1].last = '错误角色'
  assert.deepEqual(resume(station, JSON.stringify(damaged), 7), start(7))
})

test('博多 · 两席都听完才可交票，中断后保留进度，也可看有座位标记的原文', () => {
  const stop = stopFor(1)!
  for (const seed of [0, 1, 2, 3]) {
    const initial = start(seed)
    const task = next(stop, initial)
    const lin = task.lines!.findIndex((line) => line === '私はリンです。')
    const seat = task.seats![task.prompt.includes('リン') ? lin : 1 - lin]
    const send = { type: 'answer', value: seat } as const
    assert.equal(advance(stop, initial, task, { type: 'heard' }), initial)
    let state = advance(stop, initial, task, { type: 'voice', side: 0 })
    state = resume(stop, JSON.stringify(state), seed + 20)
    state = advance(stop, state, task, { type: 'voice', side: 0 })
    assert.equal(advance(stop, state, task, send), state)
    state = advance(stop, state, task, { type: 'voice', side: 1 })
    assert.equal(state.current.plays, 1)
    const wrong = task.choices.find((c) => c !== seat)!
    assert.ok(!task.feedback(wrong).includes(seat))
    state = advance(stop, state, task, { type: 'answer', value: wrong })
    assert.equal(state.current.solved, false)
    state = advance(stop, state, task, send)
    assert.equal(state.current.first, wrong)
    assert.ok(state.current.solved)
    const read = advance(stop, initial, task, { type: 'showText' })
    const silent = advance(stop, read, task, send)
    assert.equal(silent.current.plays, 0)
    assert.ok(silent.current.solved)
  }
})

test('博多 · 留言决定所填身份，最后替林以第一人称陈述', () => {
  const stop = stopFor(1)!
  const afterTicket = solve(stop, start(0))
  for (const name of ['林', '田中']) {
    const state = solve(stop, afterTicket, '听' + name + '的留言')
    const profile = next(stop, state)
    assert.deepEqual(
      profile.lines,
      name === '林' ? [courses[0].japanese] : courses[0].listen.slice(2).map((x) => x.jp),
    )
    const final = next(stop, solve(stop, state, name === '林' ? '留学生' : '日语老师'))
    assert.ok(!final.accepts('田中さんは留学生です。'))
    assert.ok(!final.accepts('私は留学生ですか。'))
    assert.ok(final.accepts('私は留学生です。'))
  }
})

test('重复点选与主动重交是两件事，重交只对同一份首错答案生效', () => {
  const d = stopFor(1)!
  const t = next(d, start(0))
  const right = t.choices.find(t.accepts)!
  const wrong = t.choices.find((v) => !t.accepts(v))!
  const shown = advance(d, start(0), t, { type: 'showText' })
  const repeat = { type: 'answer', value: wrong, repeat: true } as const
  assert.equal(advance(d, shown, t, repeat), shown)
  const one = advance(d, shown, t, { type: 'answer', value: wrong })
  assert(canResubmit(1, one))
  assert(!canResubmit(12, one))
  assert(!canResubmit(undefined, one))
  assert.equal(advance(d, one, t, { type: 'answer', value: wrong }), one)
  assert.equal(advance(d, one, t, { ...repeat, value: right }), one)
  const two = advance(d, one, t, repeat)
  assert.equal(two.current.misses, 2)
  assert(!canResubmit(1, two))
  assert.equal(advance(d, two, t, repeat), two)
  const fixed = advance(d, one, t, { type: 'answer', value: right })
  assert(fixed.current.solved)
  assert.equal(fixed.current.misses, 1)
  assert.equal(fixed.current.first, wrong)
  const nextStep = advance(d, fixed, t, { type: 'next' })
  assert.equal(nextStep.current.misses, 0)
  assert(!canResubmit(1, nextStep))
  assert.equal(advance(d, nextStep, next(d, nextStep), repeat), nextStep)
})
