import { readRecord, removeRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { stationCards } from '../src/departure/cards'
import {
  changeGuide,
  guideKey,
  locate,
  messageKey,
  readGuide,
  type Guide,
  type GuideAction,
} from '../src/departure/guide'
import { fresh } from '../src/lib/profile'
import { shuffle } from '../src/lib/exam'

function run(first: Guide['first'], seed = 17) {
  const profile = fresh()
  const raw = () => readRecord(profile, guideKey)
  const state = () => readGuide(raw())!
  const position = () => locate(state())!
  function send(action: GuideAction) {
    assert.equal(changeGuide(profile, raw(), action), true)
  }
  function reject(action: GuideAction, stale = raw()) {
    const before = raw()
    assert.equal(changeGuide(profile, stale, action), false)
    assert.equal(raw(), before)
  }
  function answer(result: 'right' | 'wrong' | 'skip', support?: 'text' | 'both') {
    const q = stationCards[position().index]
    if (q.kind === '听留言') {
      if (result !== 'skip' && support !== 'text') send({ type: 'heard' })
      if (support) send({ type: 'show' })
    }
    const value = result === 'skip' ? -1 : result === 'right' ? q.correct : (q.correct + 1) % 3
    send({ type: 'answer', value })
    assert.equal(state().current.value, value)
    send({ type: 'next' })
  }
  send({ type: 'start', first, seed })
  return { profile, state, position, send, reject, answer, raw }
}

test('五个课段各有三种独立差事，留言键与本地合成文本逐字一致', () => {
  assert.equal(stationCards.length, 15)
  const recordings = JSON.parse(readFileSync('public/departure-voice/texts.json', 'utf8'))
  const expected: Record<string, string> = {}
  for (const [i, q] of stationCards.entries()) {
    assert.equal(q.kind, ['读便条', '听留言', '传句话'][i % 3])
    assert.ok(q.title && q.text && q.prompt && q.why)
    assert.equal(q.choices.length, 3)
    assert.equal(new Set(q.choices).size, 3)
    assert.ok(q.choices[q.correct])
    if (q.kind === '听留言') expected[messageKey(i)] = q.text
  }
  assert.deepEqual(recordings, expected)
})

test('播放结束、看原文和跳过分开记录，旧标签的提交和迟到的回调不能跨题写入', () => {
  const { send, reject, raw, answer, state, position } = run(0)
  reject({ type: 'next' })
  reject({ type: 'heard' })
  reject({ type: 'show' })
  reject({ type: 'restart' })
  reject({ type: 'start', first: 4, seed: 1 })
  for (const value of [-2, 3, 0.5, NaN]) reject({ type: 'answer', value })
  const old = raw()
  answer('right')
  const listening = raw()
  reject({ type: 'answer', value: stationCards[1].correct })
  send({ type: 'show' })
  reject({ type: 'heard' }, listening)
  reject({ type: 'show' })
  const before = raw()
  send({ type: 'answer', value: stationCards[1].correct })
  reject({ type: 'answer', value: 1 })
  reject({ type: 'heard' })
  reject({ type: 'next' }, before)
  send({ type: 'next' })
  reject({ type: 'heard' }, listening)
  reject({ type: 'answer', value: 1 }, old)
  assert.equal(position().index, 2)
  assert.equal(position().helped, 1)
  assert.equal(position().audible, 0)
  answer('skip')
  assert.equal(position().skip, 1)
  assert.equal(state().answers[2].value, -1)
  assert.equal(position().complete, true)
  reject({ type: 'next' })
})

test('只有独立完成的任务决定上探或回退，听完又看原文仍属辅助', () => {
  for (const support of ['text', 'both'] as const) {
    const assisted = run(4)
    assisted.answer('right')
    assisted.answer('right', support)
    assisted.answer('skip')
    assert.equal(assisted.position().complete, false)
    assert.ok(assisted.position().tier < 4)
    assert.equal(assisted.position().audible, 0)
    assert.equal(assisted.position().helped, 1)
    const stay = run(2)
    stay.answer('right')
    stay.answer('right', support)
    stay.answer('right')
    assert.equal(stay.position().complete, true)
    assert.equal(stay.position().route.start, 36)
  }
  const independent = run(2)
  independent.answer('right')
  independent.answer('right')
  independent.answer('right')
  assert.equal(independent.position().complete, false)
  assert.equal(independent.position().tier, 3)
  assert.equal(independent.position().audible, 1)
})

test('遍历三个入口及每组命中组合，最多九件、连续三种题型、不重访同一课段', () => {
  const visited = new Set<number>()
  for (const first of [0, 2, 4] as const) {
    for (let bits = 0; bits < 512; bits++) {
      const g = run(first, bits)
      const levels = new Set<number>()
      for (let group = 0; group < 3; group++) {
        const level = g.position().tier
        assert.ok(!levels.has(level))
        levels.add(level)
        let hits = 0
        for (let i = 0; i < 3; i++) {
          const status = g.position()
          assert.equal(status.index, 3 * level + i)
          assert.equal(status.complete, false)
          const hit = Boolean(bits & (1 << (3 * group + i)))
          if (hit) hits++
          g.answer(hit ? 'right' : 'wrong')
        }
        const status = g.position()
        if (hits === 2) {
          assert.equal(status.complete, true)
          assert.equal(status.tier, level)
        }
        if (status.complete) break
        assert.ok(hits === 3 ? status.tier > level : status.tier < level)
      }
      const status = g.position()
      assert.ok(status.complete)
      assert.ok([3, 6, 9].includes(status.indices.length))
      assert.equal(status.indices.length, g.state().answers.length)
      visited.add(status.route.start)
      if (bits === 0) assert.equal(status.route.start, 1)
      if (bits === 511) assert.equal(status.route.start, 86)
    }
  }
  assert.deepEqual(
    [...visited].sort((a, b) => a - b),
    [1, 16, 36, 61, 86],
  )
})

test('选项乱序与存档往返一致，重选只清路书，旧提交不能覆盖新一轮', () => {
  const g = run(2)
  g.profile.day = 77
  g.profile.drafts['note:77'] = '写给明天的自己'
  const before = structuredClone(g.profile)
  removeRecord(before, guideKey)
  const stale = g.raw()
  const slots = new Set<number>()
  for (let seed = 0; seed < 64; seed++) {
    const trial = run(2, seed)
    const ix = trial.position().index
    const order = shuffle(3, seed + ix)
    assert.deepEqual(shuffle(3, trial.state().seed + ix), order)
    slots.add(order.indexOf(stationCards[ix].correct))
  }
  assert.equal(slots.size, 3)
  g.answer('right')
  g.answer('skip')
  g.answer('right')
  assert.equal(g.position().skip, 1)
  assert.equal(g.position().audible, 0)
  g.send({ type: 'restart' })
  assert.deepEqual(g.profile, before)
  g.send({ type: 'start', first: 2, seed: 18 })
  g.reject({ type: 'answer', value: 0 }, stale)
})

test('损坏、错序或越过听力门槛的路书不续用，原有课程存档仍能保留', () => {
  const g = run(0)
  g.answer('right')
  const s = g.state()
  const invalid = [
    undefined,
    '',
    '{',
    'null',
    '{}',
    ...[
      { ...s, first: 1 },
      { ...s, seed: -1 },
      { ...s, current: { ...s.current, value: 2 } },
      { ...s, answers: [{ ...s.answers[0], heard: true }] },
      { ...s, answers: [...s.answers, { value: 1, shown: false, heard: false }] },
      { ...s, answers: Array(10).fill(s.answers[0]) },
    ].map((item) => JSON.stringify(item)),
  ]
  for (const raw of invalid) assert.equal(readGuide(raw), undefined)
  const p = fresh()
  p.drafts[guideKey] = '{'
  p.drafts['note:4'] = '旅舍里的猫'
  assert.equal(changeGuide(p, '{', { type: 'answer', value: 0 }), false)
  assert.equal(changeGuide(p, '{', { type: 'start', first: 0, seed: 0 }), true)
  assert.equal(p.drafts['note:4'], '旅舍里的猫')
})
