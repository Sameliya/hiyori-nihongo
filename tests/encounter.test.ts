import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeFor } from '../content/journey'
import { readSources } from '../scripts/parse'
import { taskFor } from '../src/adventure/scenes'
import { adventurePath, stops, type Stop } from '../src/adventure/route'
import {
  advance,
  resume,
  sessionKey,
  start,
  type Action,
  type Session,
  type Task,
} from '../src/adventure/session'
import { perform } from '../src/adventure/memory'
import { legalBoard } from '../src/adventure/boards'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'
import {
  allowsEncounter,
  assistedEncounter,
  encounterFor,
  paperMove,
  receivedFrom,
  sceneEvidence,
  senderOf,
  type PaperAction,
} from '../src/encounter/engine'
import { encounterSchema, type Sender } from '../src/encounter/schema'
import { readingAid } from '../src/encounter/clues'
import { firstReminder } from '../src/encounter/reminders'

const courses = readSources().courses.map((d) => ({ ...d, ...routeFor(d.day) }))
const stopFor = (day: number): Stop =>
  stops.find((s) => s.day === day) ?? {
    day,
    title: courses[day - 1].trip!.title,
    task: courses[day - 1].trip!.action,
    steps: 4,
  }
const courseOf = (d: Stop) => courses[d.day - 1]
const raw = (p: Profile, d: Stop) => readRecord(p, sessionKey(d))
const restore = (p: Profile, d: Stop) => resume(d, raw(p, d), 0)
const blocked: Action[] = [
  { type: 'answer', value: '白伞' },
  { type: 'edit', field: 0, value: '一碗面' },
  { type: 'deliver' },
  { type: 'tile', index: 0 },
  { type: 'dial', row: 0, value: 1 },
  { type: 'reset' },
]

function ready(d: Stop, s: Session, t: Task) {
  if (!t.lines?.length || s.current.plays || s.current.transcript) return s
  return advance(d, s, t, { type: 'showText' })
}
function solve(d: Stop, s: Session, t: Task, branch = 0) {
  if (t.branch) {
    return advance(d, s, t, {
      type: 'answer',
      value: t.beat
        ? t.choices[branch]
        : d.day === 1
          ? ['听林的留言', '听田中的留言'][branch]
          : t.choices[branch],
    })
  }
  if (t.choices.length) return advance(d, s, t, { type: 'answer', value: t.choices.find(t.accepts)! })
  return advance(d, { ...s, current: { ...s.current, ink: t.beat!.answer } }, t, { type: 'deliver' })
}

function wrongs(d: Stop, s: Session, t: Task) {
  if (t.choices.length)
    return t.choices
      .filter((x) => !t.accepts(x))
      .map((value) => advance(d, s, t, { type: 'answer', value }))
  const b = t.beat!
  const incorrect: number[][] = []
  for (const [i, n] of b.answer.entries()) {
    if (b.mode === 'dial') {
      for (let v = 0; v < b.dials[i].length - 1; v++) {
        if (v === n) continue
        const x = [...b.answer]
        x[i] = v
        incorrect.push(x)
      }
    } else if (b.mode === 'pack') {
      incorrect.push([n])
    } else {
      const x = [...b.answer],
        j = (i + 1) % x.length
      ;[x[i], x[j]] = [x[j], x[i]]
      incorrect.push(x)
    }
  }
  return incorrect
    .filter((x) => legalBoard(b, x, true) && !t.accepts(x.join('.')))
    .map((ink) => advance(d, { ...s, current: { ...s.current, ink } }, t, { type: 'deliver' }))
}

function pin(p: Profile, d: Stop, s: Session, action: PaperAction) {
  const card = encounterFor(p, d, courseOf(d), s)
  assert(card)
  return paperMove(p, d, courseOf(d), raw(p, d), card, action)
}

function resubmit(d: Stop, s: Session, t: Task) {
  const attempt = t.choices.length
    ? ({ type: 'answer', value: s.current.last! } as const)
    : ({ type: 'deliver' } as const)
  assert.equal(advance(d, s, t, attempt), s)
  const again = advance(d, s, t, { ...attempt, repeat: true })
  assert.equal(again.current.misses, 2)
  assert.equal(again.current.first, s.current.first)
  assert.equal(again.current.last, s.current.last)
  assert.equal(advance(d, again, t, { ...attempt, repeat: true }), again)
  assert.equal(firstReminder(d.day, again), undefined)
  return again
}
test('前十一站的首错可直接改，同一步再错要核对原句，保留首次作答', () => {
  const covered = new Set<string>(),
    asks = new Set<string>(),
    strips = new Map<string, number[]>(),
    positions = new Set<number>()
  let total = 0
  for (let day = 1; day <= 11; day++) {
    const d = stopFor(day),
      course = courseOf(d)
    for (const branch of [0, 1]) {
      for (let seed = 0; seed < 8; seed++) {
        let s = start(seed)
        for (let step = 0; step < 4; step++) {
          const task = taskFor(d, course, s)!
          s = ready(d, s, task)
          const p = fresh()
          assert.equal(encounterFor(p, d, course, s), null)
          assert(!assistedEncounter(p, day))
          if (task.branch) {
            assert(wrongs(d, s, task).length === 0)
          } else {
            const bad = wrongs(d, s, task)
            assert(bad.length > 0, 'no mistake ' + day + '.' + step)
            for (const first of bad) {
              assert.equal(first.current.misses, 1)
              assert.equal(first.current.solved, false)
              assert.equal(encounterFor(p, d, course, first), null)
              assert.equal(sceneEvidence(p, d, course, first), null)
              assert(firstReminder(day, first)?.[1].length)
              for (const action of blocked) assert(allowsEncounter(p, d, course, first, action))
              const corrected = solve(d, first, task)
              assert(corrected.current.solved)
              assert.equal(corrected.current.misses, 1)
              assert.equal(corrected.current.first, first.current.first)
              assert.equal(firstReminder(day, corrected), undefined)
              const wrong = resubmit(d, first, task)
              p.drafts[sessionKey(d)] = JSON.stringify(wrong)
              delete p.encounters
              const card = encounterFor(p, d, course, wrong)
              assert(card, 'no clue ' + day + '.' + step)
              assert.equal(card.fragments.length, 3)
              assert.equal(new Set(card.fragments.map(([j]) => j)).size, 3)
              assert(card.fragments.every(([j, z]) => j.trim() === j && j !== '' && z.length > 4))
              assert(card.ask.length > 5)
              assert(readingAid(card.slot, card.sender)?.length >= 10)
              assert(card.object.length > 1)
              assert.deepEqual(encounterFor(p, d, course, restore(p, d)), card)
              positions.add(card.right)
              asks.add(card.ask)
              const [right] = card.fragments[card.right]
              const labels = card.fragments.map(([text]) => text)
              const ordered = [right, ...labels.filter((label) => label !== right).sort()]
              strips.set(
                JSON.stringify(ordered),
                ordered.map((label) => Array.from(label.replace(/[^\p{L}\p{N}]/gu, '')).length),
              )
              covered.add(card.slot)
              assert.equal(wrong.current.misses, 2)
              assert.equal(wrong.current.first, wrong.current.last)
              for (const a of blocked) assert(!allowsEncounter(p, d, course, wrong, a))
              for (const type of ['showText', 'heard', 'help'] as const)
                assert(allowsEncounter(p, d, course, wrong, { type }))
              assert(pin(p, d, wrong, { type: 'place', index: card.right }))
              assert.equal(encounterFor(p, d, course, wrong), null)
              assert(sceneEvidence(p, d, course, wrong)?.slip?.found)
              assert.deepEqual(restore(p, d), wrong)
              for (const a of blocked) assert(allowsEncounter(p, d, course, wrong, a))
              const repaired = solve(d, wrong, task)
              assert(repaired.current.solved)
              assert.equal(repaired.current.first, wrong.current.first)
              assert.equal(repaired.current.misses, 2)
              assert.equal(encounterFor(p, d, course, repaired), null)
              total++
            }
          }
          const pass = solve(d, s, task, branch)
          assert(pass.current.solved)
          s = advance(d, pass, task, { type: 'next' })
        }
        assert.equal(s.firstRun?.length, 4)
      }
    }
  }
  assert.equal(covered.size, 34)
  assert(asks.size >= 45)
  assert.equal(positions.size, 3)
  assert(total > 1000)
  for (const choose of [Math.min, Math.max]) {
    const wins = [...strips.values()].reduce((sum, lengths) => {
      const n = choose(...lengths)
      return sum + (lengths[0] === n ? 1 / lengths.filter((v) => v === n).length : 0)
    }, 0)
    const rate = wins / strips.size
    assert(
      rate < 0.39 && rate > 0.27,
      choose.name + ' ' + rate + ' from ' + strips.size + ' unique groups',
    )
  }
})

test('错后点纸条、求助、错夹、重开和改夹都有独立状态，旧页和迟到的点击不能代夹', () => {
  const p = fresh(),
    d = stopFor(2),
    course = courseOf(d)
  const t = taskFor(d, course, start(3))!
  const first = advance(d, ready(d, start(3), t), t, { type: 'answer', value: '红伞' })
  const s = resubmit(d, first, t)
  const original = (p.drafts[sessionKey(d)] = JSON.stringify(s))
  const initial = encounterFor(p, d, course, s)!
  for (const index of [-1, 3, 0.5, NaN]) {
    assert(!pin(p, d, s, { type: 'select', index }))
    assert(!pin(p, d, s, { type: 'place', index }))
  }
  assert(!pin(p, d, s, { type: 'attach' }))
  assert.equal(p.encounters, undefined)
  const wrong = (initial.right + 1) % 3
  assert(pin(p, d, s, { type: 'select', index: wrong }))
  assert(!paperMove(p, d, course, original, initial, { type: 'place', index: initial.right }))
  assert(pin(p, d, s, { type: 'attach' }))
  assert(!pin(p, d, s, { type: 'attach' }))
  assert(pin(p, d, s, { type: 'hint' }))
  assert(!pin(p, d, s, { type: 'hint' }))
  const saved = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  assert.equal(saved.encounters?.repairs['2.0'].last, wrong)
  assert(saved.encounters?.repairs['2.0'].hint)
  assert(!saved.encounters?.repairs['2.0'].found)
  const active = encounterFor(saved, d, course, s)!
  assert(!paperMove(saved, d, course, undefined, active, { type: 'select', index: initial.right }))
  assert(pin(saved, d, s, { type: 'select', index: initial.right }))
  assert(pin(saved, d, s, { type: 'select', index: initial.right }))
  assert(!pin(saved, d, s, { type: 'attach' }))
  assert(pin(saved, d, s, { type: 'select', index: initial.right }))
  assert(pin(saved, d, s, { type: 'attach' }))
  assert(!paperMove(saved, d, course, original, active, { type: 'hint' }))
  assert.deepEqual(saved.encounters?.repairs['2.0'], {
    key: initial.key,
    version: 7,
    tries: 2,
    hint: true,
    first: wrong,
    picked: initial.right,
    last: initial.right,
    found: true,
  })
  assert.equal(raw(saved, d), original)
  assert.deepEqual(saved.log, [])
  assert.deepEqual(saved.steps, {})
  assert.deepEqual(saved.cards, {})
  assert.deepEqual(saved.scores, [])
  const third = advance(d, s, t, { type: 'answer', value: '白伞' })
  assert.equal(third.current.misses, 3)
  const newer = encounterFor(saved, d, course, third)
  assert(newer)
  assert.notEqual(newer.key, initial.key)
  assert(!newer.slip)
})

function passHakata(p: Profile, who: Sender, seed = 4) {
  const d = stopFor(1)
  const course = courseOf(d)
  const act = (action: Action) => {
    const raw = readRecord(p, sessionKey(d))
    const s = resume(d, raw, seed)
    assert(allowsEncounter(p, d, course, s, action))
    assert(perform(p, d, course, s, raw, action, 1234))
  }
  if (restore(p, d).firstRun) act({ type: 'replay', seed })
  for (let step = 0; step < 4; step++) {
    if (step === 0 || step === 2) act({ type: 'showText' })
    const task = taskFor(d, course, restore(p, d))!
    const value =
      step === 1 ? (who === 'rin' ? '听林的留言' : '听田中的留言') : task.choices.find(task.accepts)!
    if (step === 3)
      for (const [field, v] of ['私は', '留学生', 'です。'].entries())
        act({ type: 'edit', field, value: v })
    act({ type: 'answer', value })
    act({ type: 'next' })
  }
}

test('博多回执决定云仙的寄存物，重玩首站不能替换原寄件人，单独进入云仙无前置要求', () => {
  const hosts = new Set<string>()
  for (const branch of ['rin', 'tanaka'] as const) {
    const p = fresh(),
      d = stopFor(9),
      course = courseOf(d)
    const start9 = start(123)
    const task = taskFor(d, course, start9)!
    const s9 = ready(d, start9, task)
    assert.equal(encounterFor(p, d, course, s9), null)
    passHakata(p, branch)
    assert.equal(senderOf(restore(p, stopFor(1))), branch)
    assert.equal(encounterFor(p, d, course, start9), null)
    assert(perform(p, d, course, start9, undefined, { type: 'showText' }))
    const s = restore(p, d)
    const card = encounterFor(p, d, course, s)!
    assert.equal(card.sender, branch)
    assert(readingAid(card.slot, card.sender)?.length >= 10)
    const answer = { type: 'answer', value: task.choices.find(task.accepts)! } as const
    assert(!allowsEncounter(p, d, course, s, answer))
    const label = card.fragments[card.right][0]
    hosts.add(label)
    assert.equal(label, branch === 'rin' ? '留学生' : 'リンさんへ　田中より')
    const events = JSON.stringify(p.log)
    if (branch === 'rin') {
      assert(pin(p, d, s, { type: 'hint' }))
      assert(assistedEncounter(p, 9))
      assert(!receivedFrom(p))
    }
    assert(pin(p, d, s, { type: 'place', index: card.right }))
    assert.equal(assistedEncounter(p, 9), branch === 'rin')
    assert.equal(receivedFrom(p), branch)
    assert.equal(JSON.stringify(p.log), events)
    assert(allowsEncounter(p, d, course, s, answer))
    assert(perform(p, d, course, s, raw(p, d), answer))
    assert(restore(p, d).current.solved)
    passHakata(p, branch === 'rin' ? 'tanaka' : 'rin', 9)
    assert.equal(senderOf(restore(p, stopFor(1))), branch)
    const restored = profileSchema.parse(JSON.parse(JSON.stringify(p)))
    assert.equal(receivedFrom(restored), branch)
    assert.equal(assistedEncounter(restored, 9), branch === 'rin')
    assert.equal(assistedEncounter(restored, 8), false)
  }
  assert.equal(hosts.size, 2)
})

test('错答与寄物不越界到第三章，旧档不额外加关，损坏的纸条不能混到其他题', () => {
  const p = fresh(),
    d = stopFor(12)
  assert.equal(adventurePath(d), 'adventure/12')
  const course = courseOf(d),
    s = start(0),
    task = taskFor(d, course, s)!
  const wrong = wrongs(d, ready(d, s, task), task)[0]
  assert(wrong)
  assert.equal(encounterFor(p, d, course, wrong), null)
  assert(allowsEncounter(p, d, course, wrong, { type: 'reset' }))
  assert.deepEqual(profileSchema.parse(p).encounters, undefined)
  const base = { key: 'x', version: 1, tries: 0, hint: false, found: false }
  assert(!encounterSchema.safeParse({ repairs: { '12.0': base } }).success)
  assert(!encounterSchema.safeParse({ repairs: { '1.4': base } }).success)
  assert(!encounterSchema.safeParse({ repairs: { '2.2': { ...base, found: true } } }).success)
  assert(!encounterSchema.safeParse({ repairs: { '2.2': { ...base, picked: 3 } } }).success)
  assert(
    !encounterSchema.safeParse({ repairs: {}, parcel: { sender: 'unknown', receipt: base } }).success,
  )
  passHakata(p, 'rin')
  const past9 = stopFor(9),
    oldCourse = courseOf(past9)
  let done = start(19)
  for (let i = 0; i < 4; i++) {
    const cur = taskFor(past9, oldCourse, done)!
    done = advance(past9, solve(past9, ready(past9, done, cur), cur), cur, { type: 'next' })
  }
  const repeat = advance(past9, done, undefined, { type: 'replay', seed: 2027 })
  assert.equal(
    encounterFor(p, past9, oldCourse, ready(past9, repeat, taskFor(past9, oldCourse, repeat)!)),
    null,
  )
  const broken = fresh()
  broken.drafts[sessionKey(stopFor(1))] = '{"firstRun":'
  assert.equal(
    encounterFor(broken, past9, oldCourse, ready(past9, s, taskFor(past9, oldCourse, s)!)),
    null,
  )
})

test('领回的画册与取信牌分别改变第十站和第十一站的核证材料，不能拿旧的纸条跳过', () => {
  for (const who of ['rin', 'tanaka'] as const) {
    const p = fresh()
    passHakata(p, who)
    const d = stopFor(9)
    assert(perform(p, d, courseOf(d), start(0), undefined, { type: 'heard' }))
    const active = restore(p, d)
    const counter = encounterFor(p, d, courseOf(d), active)!
    const bad = (counter.right + 2) % 3
    assert(pin(p, d, active, { type: 'place', index: bad }))
    assert(assistedEncounter(p, 9))
    assert(!receivedFrom(p))
    assert(pin(p, d, active, { type: 'place', index: counter.right }))
    assert(assistedEncounter(p, 9))
    assert.equal(receivedFrom(p), who)
    for (const day of [10, 11]) {
      const stop = stopFor(day)
      const course = courseOf(stop)
      let s = start(2)
      const first = taskFor(stop, course, s)!
      s = ready(stop, s, first)
      if (day === 11) s = advance(stop, solve(stop, s, first), first, { type: 'next' })
      const t = taskFor(stop, course, s)!
      const wrong = resubmit(stop, wrongs(stop, s, t)[0], t)
      const raw = (p.drafts[sessionKey(stop)] = JSON.stringify(wrong))
      const original = encounterFor(fresh(), stop, course, wrong)!
      const changed = encounterFor(p, stop, course, wrong)!
      if (day === 10 ? who === 'rin' : who === 'tanaka') {
        assert.notEqual(changed.object, original.object)
        assert.notEqual(changed.fragments[changed.right][0], original.fragments[original.right][0])
        assert(!paperMove(p, stop, course, raw, original, { type: 'place', index: original.right }))
      } else {
        assert.equal(changed.object, original.object)
      }
      assert(pin(p, stop, wrong, { type: 'place', index: changed.right }))
      assert.equal(encounterFor(p, stop, course, wrong), null)
      assert.equal(readRecord(p, sessionKey(stop)), raw)
    }
  }
})
