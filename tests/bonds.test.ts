import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { produce } from 'immer'
import { byDay, routeFor } from '../content/journey'
import { readSources } from '../scripts/parse'
import { advance, resume, sessionKey, start, type Action, type Session } from '../src/adventure/session'
import { taskFor } from '../src/adventure/scenes'
import { choices, moveGift, readBonds, reconcileBonds, remembered, seals } from '../src/bonds/engine'
import { bondsSchema, companions, errands, type Side } from '../src/bonds/schema'
import { lineFor, stories, finalNotes } from '../src/bonds/stories'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'
import { chapters } from '../src/story/chapters'

const stations = Object.keys(choices).map(Number)
const courses = readSources().courses.map((d) => ({ ...d, ...routeFor(d.day) }))
const stop = (day: number) => ({ day, steps: 4 as const, title: '', task: '' })
// Build real first runs through the production session engine, never by marking
// an incomplete or unplayed branch as solved in a fixture.
function visit(p: Profile, day: number, side: Side, at = day * 1000) {
  const d = courses[day - 1],
    station = stop(day)
  let s = start(day)
  function move(action: Action) {
    const next = advance(station, s, taskFor(station, d, s), action)
    assert.notEqual(next, s, day + ' ' + JSON.stringify(action))
    s = next
  }
  for (let i = 0; i < 4; i++) {
    const task = taskFor(station, d, s)!
    if (task.lines) move({ type: 'showText' })
    const b = task.beat
    if (b && !task.choices.length) {
      b.answer.forEach((value, row) =>
        move(b.mode === 'dial' ? { type: 'dial', row, value } : { type: 'tile', index: value }),
      )
      move({ type: 'deliver' })
    } else {
      const value = task.branch ? choices[day][side === 0 ? 2 : 3] : task.choices.find(task.accepts)!
      move({ type: 'answer', value })
    }
    assert.equal(s.current.solved, true, day + ' / ' + i)
    move({ type: 'next' })
  }
  s.firstAt = at
  p.drafts[sessionKey(station)] = JSON.stringify(s)
  return s
}
function route(side: Side) {
  const p = fresh()
  stations.forEach((day) => visit(p, day, side))
  return p
}

test('没有完整决定不写档，错误存档和未通过的最后一步不能发放回礼', () => {
  const p = fresh(),
    key = sessionKey(stop(3))
  assert.equal(reconcileBonds(p, 10), false)
  assert.equal(Object.hasOwn(p, 'bonds'), false)
  const complete = visit(p, 3, 0)
  for (const raw of [
    '{',
    '{}',
    JSON.stringify({ ...complete, firstRun: undefined }),
    JSON.stringify({ ...complete, firstRun: complete.history.slice(0, 3) }),
    JSON.stringify({
      ...complete,
      firstRun: complete.history.map((a, i) => (i === 1 ? { ...a, last: '从未作出的选择' } : a)),
    }),
    JSON.stringify({
      ...complete,
      firstRun: complete.history.map((a, i) => (i === 3 ? { ...a, solved: false } : a)),
    }),
  ]) {
    p.drafts[key] = raw
    const before = JSON.stringify(p)
    assert.equal(reconcileBonds(p, 100), false)
    assert.equal(moveGift(p, 'rin', { kind: 'open', order: [...seals.rin] }, 200), false)
    assert.equal(JSON.stringify(p), before)
  }
  visit(p, 3, 0)
  for (const time of [-1, 1.5, NaN, Infinity]) assert.equal(reconcileBonds(p, time), false)
  assert.equal(reconcileBonds(p, 10000), true)
  assert.equal(p.bonds?.rin?.gift, undefined)
})

test('首次同行保留报名对象和首次分工，重玩、旧档刷新和不同步标签页不改写经历', () => {
  const p = fresh()
  for (const day of [1, 2, 4]) {
    const original = visit(p, day, 0)
    const retry = visit(p, day, 1)
    const replay: Session = { ...retry, firstRun: original.firstRun, firstAt: original.firstAt }
    p.drafts[sessionKey(stop(day))] = JSON.stringify(replay)
    assert.equal(
      resume(stop(day), p.drafts[sessionKey(stop(day))], 0).firstRun?.[1].last,
      original.history[1].last,
    )
  }
  const old = JSON.stringify(p)
  const projected = readBonds(p, 30000)
  assert.equal(JSON.stringify(p), old)
  assert.equal(projected?.tanaka, undefined)
  assert.equal(remembered(projected?.rin, 1), 0)
  assert.equal(remembered(projected?.rin, 2), 0)
  assert.equal(remembered(projected?.haru, 4), 0)
  assert.equal(lineFor(projected, 1), undefined)
  assert.equal(lineFor(projected, 2)?.actor, 'rin')
  const saved = produce(p, (draft) => {
    assert.ok(reconcileBonds(draft, 31000))
  })
  assert.deepEqual(saved.bonds, projected)
  assert.equal(
    produce(saved, (draft) => {
      assert.equal(reconcileBonds(draft, 40000), false)
    }),
    saved,
  )
  const other = fresh()
  visit(other, 1, 1)
  assert.equal(lineFor(readBonds(other, 2000), 2)?.actor, 'tanaka')
  assert.equal(lineFor(readBonds(other, 2000), 5), undefined)
})

test('23 处选择和真实课件保持一致，两条路线都有同行记忆，十七章各有不同的后续台词', () => {
  assert.equal(stations.length, 23)
  for (const day of stations.filter((d) => d > 2)) {
    const trip = byDay.get(day)!
    assert.equal(trip.fork.at, choices[day][1])
    assert.deepEqual(trip.fork.paths, choices[day].slice(2))
  }
  const a = route(0),
    b = route(1)
  for (const p of [a, b]) {
    const before = structuredClone(p)
    assert.equal(reconcileBonds(p, 200000), true)
    const { bonds, ...rest } = p
    assert.deepEqual(rest, before)
    assert.deepEqual(bondsSchema.parse(bonds), bonds)
    assert.deepEqual(profileSchema.parse(JSON.parse(JSON.stringify(p))).bonds, bonds)
    assert.equal(
      companions.reduce((n, actor) => n + bonds![actor]!.memories.length, 0),
      stations.length,
    )
    assert.equal(readBonds(p, 300000), bonds)
    for (const actor of companions) assert.equal(bonds![actor]!.gift?.station, errands[actor][1])
  }
  for (const c of chapters) {
    const lines = Array.from({ length: c.end - c.start + 1 }, (_, i) => c.start + i).filter((day) =>
      lineFor(a.bonds, day),
    )
    assert.ok(lines.length, c.id)
    for (const day of lines) assert.notEqual(lineFor(a.bonds, day)?.text, lineFor(b.bonds, day)?.text)
  }
})

test('逆序补完委托后才收到回礼，收件、回复都只记一次，成绩和课程进度不变', () => {
  const callbacks = { rin: [18, 59, 93], haru: [28, 77, 98], tanaka: [35, 69, 99], chiyo: [39, 51, 87] }
  for (const actor of companions) {
    const [a, b] = errands[actor]
    const p = fresh()
    visit(p, b, 1, 100)
    reconcileBonds(p, 110)
    assert.equal(p.bonds?.[actor]?.gift, undefined)
    visit(p, a, 0, 200)
    const before = structuredClone(p)
    const order = [...seals[actor]]
    assert.equal(moveGift(p, actor, { kind: 'reply', side: 0 }, 300), false)
    assert.equal(moveGift(p, actor, { kind: 'open', order: [...order].reverse() }, 300), false)
    assert.deepEqual(p, before)
    assert.equal(moveGift(p, actor, { kind: 'open', order }, 300), true)
    assert.equal(readBonds(p, 301)?.[actor]?.gift?.station, a)
    assert.equal(moveGift(p, actor, { kind: 'open', order }, 320), false)
    const variant = structuredClone(p)
    assert.equal(moveGift(variant, actor, { kind: 'reply', side: 1 }, 330), true)
    assert.equal(moveGift(p, actor, { kind: 'reply', side: 0 }, 330), true)
    assert.equal(moveGift(p, actor, { kind: 'reply', side: 1 }, 340), false)
    for (const day of callbacks[actor]) {
      assert.equal(lineFor(p.bonds, day)?.actor, actor)
      assert.notEqual(lineFor(p.bonds, day)?.text, lineFor(variant.bonds, day)?.text)
    }
    const { bonds, ...untouched } = p
    delete before.bonds
    assert.deepEqual(untouched, before)
    assert.deepEqual(bondsSchema.parse(JSON.parse(JSON.stringify(bonds))), bonds)
  }
})

test('回礼不允许抢先打开、重复记忆或将同一张报名卡同时交给两位旅伴', () => {
  const first = { day: 1, side: 0 },
    map = { day: 3, side: 0 },
    photo = { day: 15, side: 1 }
  const gift = { station: 15, earned: 10 }
  for (const forged of [
    {},
    { version: 1 },
    { version: 1, rin: { memories: [first], gift } },
    { version: 1, rin: { memories: [first, map, map] } },
    { version: 1, rin: { memories: [first] }, tanaka: { memories: [{ day: 1, side: 1 }] } },
    { version: 1, haru: { memories: [map] } },
    { version: 1, rin: { memories: [map, photo], gift: { ...gift, reply: 0 } } },
    { version: 1, rin: { memories: [map, photo], gift: { ...gift, opened: 12, reply: 3 } } },
  ])
    assert.equal(bondsSchema.safeParse(forged).success, false)
})

test('所有番外语句逐句对应课件和现有音源，八个专属物件不重复', () => {
  const voice = new Set(
    readdirSync('src/data')
      .filter((f) => /^voice-.*\.json$/.test(f))
      .flatMap((f) => Object.keys(JSON.parse(readFileSync('src/data/' + f, 'utf8')))),
  )
  const cells = new Set<number>()
  for (const actor of companions) {
    const story = stories[actor]
    const turns = courses[story.source - 1].listen.slice(story.offset, story.offset + story.lines.length)
    assert.deepEqual(
      story.lines,
      turns.map((t) => t.jp),
    )
    story.lines.forEach((line) => assert.ok(voice.has(line), line))
    assert.equal(new Set([...seals[actor], story.extra]).size, 3)
    for (const gift of story.gifts) {
      assert.ok(gift.cell >= 0 && gift.cell < 24)
      cells.add(gift.cell)
    }
  }
  assert.equal(cells.size, 8)
})

test('第一百站封底只留下实际收到回信的旅伴，每个选择分别写出不同结局', () => {
  const p = fresh()
  for (const actor of companions) {
    const [a, b] = errands[actor]
    visit(p, a, 0)
    visit(p, b, 1)
    assert.equal(moveGift(p, actor, { kind: 'open', order: [...seals[actor]] }, 300000), true)
  }
  const variant = structuredClone(p)
  for (const actor of companions) {
    assert.equal(moveGift(p, actor, { kind: 'reply', side: 0 }, 310000), true)
    assert.equal(moveGift(variant, actor, { kind: 'reply', side: 1 }, 310000), true)
  }
  assert.deepEqual(finalNotes(p.bonds), [])
  for (const diary of [p, variant]) {
    visit(diary, 100, 1, 320000)
    assert.ok(reconcileBonds(diary, 320000))
    assert.deepEqual(
      finalNotes(diary.bonds).map((x) => x.actor),
      companions,
    )
  }
  for (const i of companions.keys())
    assert.notEqual(finalNotes(p.bonds)[i].text, finalNotes(variant.bonds)[i].text)
  const partial = structuredClone(p)
  delete partial.bonds!.rin!.gift!.reply
  assert.deepEqual(
    finalNotes(partial.bonds).map((x) => x.actor),
    companions.slice(1),
  )
})

test('同一次存档写入既能完成委托也能记住分工，后续收信不改其他人的经历', () => {
  let p = fresh()
  stations.forEach((day) => {
    const completed = visit(fresh(), day, day % 2 === 0 ? 0 : 1)
    const original = p
    p = produce(p, (draft) => {
      draft.drafts[sessionKey(stop(day))] = JSON.stringify(completed)
      assert.equal(reconcileBonds(draft, day * 1000), true)
      assert.equal(reconcileBonds(draft, day * 1000 + 1), false)
    })
    assert.notEqual(original.bonds, p.bonds)
    assert.deepEqual(profileSchema.parse(JSON.parse(JSON.stringify(p))).bonds, p.bonds)
  })
  for (const actor of companions) {
    const before = p
    p = produce(p, (draft) => {
      assert.ok(moveGift(draft, actor, { kind: 'open', order: [...seals[actor]] }, 105000))
      assert.ok(moveGift(draft, actor, { kind: 'reply', side: 1 }, 105100))
      assert.equal(reconcileBonds(draft, 105500), false)
    })
    assert.deepEqual(profileSchema.parse(JSON.parse(JSON.stringify(p))).bonds, p.bonds)
    for (const other of companions)
      if (other !== actor) assert.equal(before.bonds?.[other], p.bonds?.[other])
  }
})
