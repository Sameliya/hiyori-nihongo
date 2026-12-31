import { readRecord, removeRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { papers } from '../content/press'
import { routeFor } from '../content/journey'
import { buildMailbags } from '../scripts/mailbags'
import { readSources } from '../scripts/parse'
import { buildCabinets } from '../scripts/typecase'
import { assess, memoryKey, readStamps } from '../src/adventure/memory'
import { sessionKey, start } from '../src/adventure/session'
import { changeDuty, dutyKey, type Assignment, type DutyAction, type DutyIndex } from '../src/duty/record'
import { wordId } from '../src/lib/course'
import {
  currentXp,
  dateKey,
  enqueue,
  fresh,
  grammarCue,
  mistake,
  reviewCard,
  wordCue,
  type Profile,
} from '../src/lib/profile'
import { delivery, finished, officeKey, post, readOffice, type Move } from '../src/postoffice/game'
import { editIssue, issueKey, type PrintAction } from '../src/press/desk'
import { drawerKey, loadCase, promptAt, work, type TypeAction } from '../src/typecase/case'
import { todaySchema } from '../src/today/schema'
import { backup, restore } from '../src/lib/storage'
import { beginToday, gradeToday, openParcel, resumeToday, todayPlan } from '../src/today/plan'

const seed = new Date(2026, 4, 14, 11).getTime()
const day = 86400000,
  now = seed + day
const bag = buildMailbags()[0]
const tray = buildCabinets()[0].trays[0]
const issue = papers[0]
const shift = JSON.parse(readFileSync('content/duty/hakata.json', 'utf8')) as Assignment
const course = { ...readSources().courses[2], ...routeFor(3) }
const book = fresh

function act(p: Profile, i: DutyIndex, when: number, ...moves: DutyAction[]) {
  for (const move of moves)
    assert.ok(changeDuty(p, shift, i, readRecord(p, dutyKey(shift.id)), move, when))
}
function handoff(p: Profile) {
  act(
    p,
    0,
    seed,
    { kind: 'begin', seed: 44 },
    { kind: 'transcript' },
    { kind: 'choose', index: shift.call.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  act(
    p,
    1,
    seed,
    ...shift.desk.proof.map((index) => ({ kind: 'clip', index }) as const),
    { kind: 'choose', index: shift.desk.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
}
function deliver(p: Profile, at: number, move: Move) {
  assert.ok(post(p, bag, readRecord(p, officeKey(bag.day)), move, at))
}
function round(p: Profile, at: number) {
  while (true) {
    const r = readOffice(readRecord(p, officeKey(bag.day)), bag)?.round
    assert.ok(r)
    if (finished(r)) return r
    const { w, listen } = delivery(bag, r)!
    if (!r.solved) {
      deliver(p, at, { type: 'help' })
      deliver(p, at, listen ? { type: 'pick', value: wordId(w) } : { type: 'write', value: w.reading })
    }
    deliver(p, at, { type: 'next' })
  }
}
function print(p: Profile) {
  const k = drawerKey(tray.day, tray.index)
  const move = (action: TypeAction, at = seed) => {
    assert.ok(work(p, tray, readRecord(p, k), action, at))
    return loadCase(readRecord(p, k), tray)!
  }
  let s = move({ type: 'begin', seed: 27 })
  for (let i = 0; i < 4; i++) {
    move({ type: 'set', value: promptAt(tray, s).glyph })
    s = move({ type: 'keep' })
  }
  return (index: number) => {
    for (let i = 0; i < index; i++) {
      move({ type: 'spell', value: promptAt(tray, s).word.reading }, now)
      s = move({ type: 'keep' }, now)
    }
  }
}
function publish(p: Profile) {
  const k = issueKey(issue.day)
  const move = (n: number, a: PrintAction, at = seed, side: 'proof' | 'news' = 'proof') =>
    assert.ok(editIssue(p, issue, readRecord(p, k), side, n, a, at))
  for (let i = 0; i < 3; i++) {
    move(i, { type: 'answer', value: 0 })
    move(i, { type: 'advance' })
  }
  return (n: number) => {
    move(n, { type: 'answer', value: 0 }, now, 'news')
    move(n, { type: 'advance' }, now, 'news')
  }
}
function visited(p: Profile, n = 3, at = seed) {
  const session = start(3)
  session.history = Array.from({ length: 4 }, () => ({ ...session.current, solved: true, last: '已交' }))
  session.firstRun = session.history.slice()
  session.firstAt = at
  session.cleared = 1
  session.updated = at
  p.drafts[sessionKey({ day: n, title: '', task: '', steps: 4 })] = JSON.stringify(session)
}
function difficult(p: Profile, id: string, at = now) {
  mistake(p, { id, skill: '语法', day: 1, prompt: '请填一句', given: 'a', answer: 'b', why: '说明' }, at)
}
const kinds = (p: Profile, when = now) => todayPlan(p, when).tasks.map((t) => t.task.kind)

test('初次打开、浏览清单和空队列都不写入存档，不把新教学当到期复习', () => {
  const p = book(),
    before = structuredClone(p)
  assert.equal(todayPlan(p, now).next, undefined)
  assert.equal(beginToday(p, now), false)
  assert.deepEqual(p, before)
  enqueue(p, wordCue(bag.words[0], 1), now + 1000)
  assert.equal(todayPlan(p, now).nextAt, now + 1000)
  assert.deepEqual(kinds(p), [])
  const snapshot = structuredClone(p)
  assert.deepEqual(kinds(p, now + 1000), ['cards'])
  assert.deepEqual(p, snapshot)
})

test('首日三张卡完成后不会自动加练，其他窗口已有评分不会重复记入', () => {
  const p = book()
  for (const w of bag.words) enqueue(p, wordCue(w, bag.day), seed)
  assert.ok(beginToday(p, now))
  const pack = p.today!.tasks[0]
  assert.equal(pack.kind, 'cards')
  assert.equal(pack.cards.length, 3)
  assert.equal(todaySchema.safeParse(p.today).success, true)
  assert.equal(gradeToday(p, pack.cards[1], 3, 4, now), false)
  assert.equal(gradeToday(p, pack.cards[0], 3, 4, now), true)
  assert.equal(gradeToday(p, pack.cards[0], 3, 4, now), false)
  reviewCard(p, pack.cards[1].id, 3, 8, now)
  assert.equal(todayPlan(p, now).next?.card?.id, pack.cards[2].id)
  const saved = JSON.parse(JSON.stringify(p))
  assert.equal(gradeToday(saved, pack.cards[2], 1, 4, now + 10), true)
  assert.equal(todayPlan(saved, now + 120000).complete, true)
  assert.equal(beginToday(saved, now + 120000), false)
  assert.equal(saved.log.length, 3)
  assert.deepEqual(saved.steps, {})
  assert.equal(todayPlan(saved, now + day).started, false)
  assert.ok(beginToday(saved, now + day))
  assert.equal(saved.today.date, dateKey(now + day))
  assert.deepEqual(saved.scores, [])
})

test('回电、回投、小报回信、字盘在 24 小时之前不进清单，到点优先回电与易错项', () => {
  const p = book()
  handoff(p)
  print(p)
  publish(p)
  deliver(p, seed, { type: 'begin', mode: 'new', seed: 33 })
  round(p, seed)
  visited(p)
  assert.deepEqual(kinds(p, now - 1), [])
  assert.equal(todayPlan(p, now - 1).nextAt, now)
  difficult(p, 'd1-0')
  const list = todayPlan(p, now)
  assert.equal(list.tasks[0].task.kind, 'duty')
  assert.equal(list.tasks.length, 3)
  assert.ok(list.tasks.some((r) => r.card?.id === 'err:d1-0'))
  assert.equal(beginToday(p, now), true)
  assert.equal(todayPlan(p, now - 1).tasks[0].status, 'waiting')
  act(p, 2, now, { kind: 'transcript' }, { kind: 'submit', text: shift.later.accept[0] })
  assert.equal(todayPlan(p, now).done, 0)
  act(p, 2, now, { kind: 'close' })
  assert.equal(todayPlan(JSON.parse(JSON.stringify(p)), now).done, 1)
  assert.equal(todayPlan(p, now).next?.task.kind !== 'duty', true)
  assert.equal(p.day, 1)
})

test('回访只在合上反馈后完成，订正保留首错，下一天才有再次独立作答', () => {
  const p = book()
  visited(p)
  const q = course.trip!.echoes[0]
  const send = (text: string, at = now) =>
    assert.ok(assess(p, course, readRecord(p, memoryKey(3)), 0, { kind: 'respond', text }, at))
  const close = (at = now) =>
    assert.ok(assess(p, course, readRecord(p, memoryKey(3)), 0, { kind: 'close' }, at))
  assert.ok(beginToday(p, now))
  send(q.distractors![0])
  assert.equal(todayPlan(p, now).complete, false)
  assert.ok(assess(p, course, readRecord(p, memoryKey(3)), 0, { kind: 'fix', text: q.accept[0] }, now))
  assert.equal(todayPlan(p, now).complete, false)
  close()
  assert.ok(todayPlan(p, now).complete)
  assert.deepEqual(kinds(p, now + day - 1), [])
  assert.ok(beginToday(p, now + day))
  assert.equal(todayPlan(p, now + day).complete, false)
  send(q.accept[0], now + day)
  close(now + day)
  assert.ok(todayPlan(p, now + day).complete)
  const s = readStamps(readRecord(p, memoryKey(3)))[0]
  assert.equal(s.firstHit, false)
  assert.equal(s.tries, 2)
})

test('回投固定到期词，不能跳到新词或重启别处已在做的词袋', () => {
  const p = book()
  deliver(p, seed, { type: 'begin', mode: 'new', seed: 40 })
  const first = round(p, seed)
  for (const w of bag.words.slice(0, 4)) enqueue(p, wordCue(w, 1), seed)
  assert.deepEqual(kinds(p), ['office'])
  assert.ok(beginToday(p, now))
  const task = p.today!.tasks[0]
  assert.equal(task.kind, 'office')
  assert.deepEqual(new Set(task.ids), new Set(first.ids))
  assert.equal(openParcel(p, bag, task, 77, now - 1), false)
  assert.equal(openParcel(p, bag, task, 77, now), true)
  assert.equal(openParcel(p, bag, task, 78, now), false)
  const r = round(p, now + 10)
  assert.equal(r.mode, 'return')
  assert.ok(todayPlan(p, now + 20).complete)
  for (const c of Object.values(p.cards)) assert.equal(c.memory.reps, 0)
  assert.equal(kinds(p, now + day).includes('cards'), true)
})

test('读信、写读音进入同一队列，隐藏相同语法与汉字的提示卡，分别以原记录收件', () => {
  const p = book()
  const typeset = print(p)
  const reply = publish(p)
  const glyph = tray.sorts[0].glyph
  enqueue(
    p,
    {
      id: 'kanji:' + glyph + ':1',
      kind: '汉字',
      front: glyph,
      back: '读音',
      skill: '词汇',
      day: 1,
      audio: '',
    },
    seed,
  )
  enqueue(
    p,
    {
      id: 'press:' + issue.day + ':0',
      kind: '语法',
      front: '例句',
      back: '反馈',
      skill: '语法',
      day: issue.day,
      audio: '',
    },
    seed,
  )
  enqueue(p, grammarCue(course), seed)
  assert.ok(beginToday(p, now))
  assert.deepEqual(new Set(kinds(p)), new Set(['typecase', 'press', 'cards']))
  const rows = todayPlan(p, now).tasks
  assert.equal(rows.find((r) => r.task.kind === 'cards')?.card?.id, 'grammar:3')
  typeset(2)
  reply(0)
  assert.equal(todayPlan(p, now).done, 0)
  typeset(2)
  assert.equal(todayPlan(p, now).done, 1)
  reply(1)
  reply(2)
  assert.equal(todayPlan(p, now).done, 2)
  const last = todayPlan(p, now).next
  assert.equal(last?.task.kind, 'cards')
  assert.ok(gradeToday(p, last.task.cards[0], 3, 1, now))
  assert.ok(todayPlan(p, now).complete)
})

test('回想同一道旧周测和课本错题只保留一次，错误优先，先处理最早的一次', () => {
  const p = book()
  for (const w of bag.words.slice(0, 3)) enqueue(p, wordCue(w, 1), seed)
  difficult(p, 'daily:d1-0', seed + 2)
  difficult(p, 'exam:boss7:d1-0', seed + 5)
  difficult(p, 'd2-2', seed)
  const before = currentXp(p)
  assert.ok(beginToday(p, now))
  const batch = p.today!.tasks[0]
  assert.equal(batch.kind, 'cards')
  assert.deepEqual(
    batch.cards.slice(0, 2).map((c) => c.id),
    ['err:d2-2', 'err:daily:d1-0'],
  )
  assert.ok(!batch.cards.some((c) => c.id === 'err:exam:boss7:d1-0'))
  assert.equal(currentXp(p), before)
  assert.equal(p.log.length, 0)
})

test('正在进行的普通词袋不会被回投打断，损坏的旧页在预览时也不影响别的任务', () => {
  const p = book()
  deliver(p, seed, { type: 'begin', mode: 'new', seed: 1 })
  round(p, seed)
  deliver(p, now, { type: 'begin', mode: 'new', seed: 2 })
  p.drafts[drawerKey(1, 1)] = '{bad'
  p.drafts[dutyKey('hakata')] = '[]'
  p.drafts[officeKey(2)] = 'null'
  p.drafts[issueKey(issue.day)] = '2'
  const before = structuredClone(p)
  assert.equal(beginToday(p, now), false)
  assert.deepEqual(p, before)
  difficult(p, 'd2-4')
  assert.deepEqual(kinds(p), ['cards'])
  assert.equal(readOffice(readRecord(p, officeKey(1)))?.round?.mode, 'new')
})

test('真实备份只携带来源引用，换页与重新导入后仍定位未结束的一项', async () => {
  const p = book()
  handoff(p)
  visited(p)
  difficult(p, 'd-begin')
  assert.ok(beginToday(p, now))
  assert.equal(todayPlan(p, now).next?.task.kind, 'duty')
  assert.ok(resumeToday(p, 'recall', now, now))
  const encoded = JSON.stringify(p.today)
  assert(!encoded.includes(shift.later.script[0]))
  assert(!encoded.includes('请填一句'))
  const copy = await restore(await backup(p, ''), '')
  assert.deepEqual(copy.today, p.today)
  assert.equal(todayPlan(copy, now).next?.task.kind, 'recall')
  assert.equal(resumeToday(copy, 'office', now, now), false)
  assert.equal(resumeToday(copy, 'cards', now - 1, now), false)
  assert.equal(resumeToday(copy, 'cards', now, now + day), false)
  assert.deepEqual(copy.today, p.today)
})

test('旧存档没有今日安排也能正常迁移；重复项目、错误选择和额外的明文答案会被挡住', async () => {
  const before = fresh()
  const copy = await restore(await backup(before, ''), '')
  assert.equal(copy.today, undefined)
  enqueue(copy, wordCue(bag.words[0], 1), seed)
  assert.ok(beginToday(copy, now))
  const plan = copy.today!
  const pack = plan.tasks[0]
  assert.equal(pack.kind, 'cards')
  const c = pack.cards[0]
  for (const invalid of [
    { ...plan, tasks: [pack, pack] },
    { ...plan, tasks: [{ ...pack, cards: [c, c] }] },
    { ...plan, tasks: [{ ...pack, answer: '隐藏答案' }] },
    { ...plan, focus: 'duty' },
    { ...plan, tasks: [{ kind: 'office', day: 1, ids: ['abc'] }] },
    { ...plan, tasks: [{ kind: 'typecase', index: 100, printedAt: now, day: 1 }] },
  ])
    assert(!todaySchema.safeParse(invalid).success)
  assert.equal(gradeToday(copy, c, 4, 0, now + day), false)
  assert.equal(copy.cards[c.id].memory.reps, 0)
})

test('21 天后大量卡片和回访同时到期，仍只安排短组；逾期的旧站不会被新题挤走', () => {
  const p = book()
  for (let i = 3; i <= 100; i++) visited(p, i, seed + i)
  handoff(p)
  publish(p)
  print(p)
  for (const w of bag.words) enqueue(p, wordCue(w, 1), seed)
  difficult(p, 'recent', seed + 21 * day - 10)
  const at = seed + 21 * day
  const plan = todayPlan(p, at)
  assert.equal(plan.tasks.length, 3)
  assert.equal(plan.next?.task.kind, 'duty')
  const t = plan.tasks.find((r) => r.task.kind === 'recall')?.task
  assert.equal(t?.kind, 'recall')
  assert.equal(t.day, 3)
  assert.deepEqual(todayPlan(p, at), plan)
})

test('没有排入今天的回访不能挡住另一站的语法卡，同一周的待办不会抢占所有卡', () => {
  const p = book()
  visited(p, 4, seed - 1000)
  visited(p, 3, seed)
  const cue = grammarCue(course)
  enqueue(p, cue, seed)
  const plan = todayPlan(p, now)
  assert.deepEqual(
    plan.tasks.map((r) => r.task.kind),
    ['recall', 'cards'],
  )
  assert.equal(plan.tasks[1].card?.id, cue.id)
  const first = plan.tasks[0].task
  assert.equal(first.kind, 'recall')
  assert.equal(first.day, 4)
})

test('午夜只刷新当天清单，未满 24 小时的回电仍需等待，满七天的旧卡优先于新到练习', () => {
  const p = book()
  handoff(p)
  const before = new Date(2026, 4, 15, 0, 0).getTime()
  assert.ok(seed < before && before < now)
  assert.deepEqual(kinds(p, before), [])
  assert.equal(todayPlan(p, before).nextAt, now)
  enqueue(p, wordCue(bag.words[0], 1), now - 8 * day)
  enqueue(p, wordCue(bag.words[1], 1), now)
  visited(p, 3, seed)
  const rows = todayPlan(p, now).tasks
  assert.deepEqual(
    rows.map((r) => r.task.kind),
    ['duty', 'cards', 'recall'],
  )
  assert.equal(rows[1].card?.id, wordCue(bag.words[0], 1).id)
})

test('某个来源已不存在时，不假装这一项已完成，也不锁死其他可做任务', () => {
  const p = book()
  handoff(p)
  visited(p)
  assert.ok(beginToday(p, now))
  removeRecord(p, dutyKey(shift.id))
  const plan = todayPlan(p, now)
  assert.equal(plan.tasks[0].status, 'missing')
  assert.equal(plan.done, 0)
  assert.equal(plan.next?.task.kind, 'recall')
  assert.equal(resumeToday(p, 'duty', now, now), false)
  assert.equal(plan.complete, false)
})

test('当日清单中途有新回电，预览不改原卡，主动接听才占用空位且过期快照不能抢写', async () => {
  const p = book()
  handoff(p)
  enqueue(p, wordCue(bag.words[0], 1), now - 1000)
  assert(beginToday(p, now - 500))
  const prior = structuredClone(p.today!)
  const waiting = todayPlan(p, now - 1)
  assert.equal(waiting.nextAt, now)
  assert.equal(waiting.remaining, 1)
  const plan = todayPlan(p, now)
  assert.equal(plan.remaining, 2)
  assert.equal(plan.next?.task.kind, 'cards')
  const callback = plan.tasks[1]
  assert.equal(callback.task.kind, 'duty')
  assert.equal(callback.arrival, true)
  assert.deepEqual(p.today, prior)
  assert(!resumeToday(p, 'duty', prior.startedAt, now, { ...callback.task, due: now + 1 }))
  assert.deepEqual(p.today, prior)
  assert(resumeToday(p, 'duty', prior.startedAt, now, callback.task))
  assert.equal(p.today!.tasks.length, 2)
  assert(todaySchema.safeParse(p.today).success)
  assert.deepEqual(p.today!.tasks[0], prior.tasks[0])
  const restored = await restore(await backup(p, ''), '')
  assert.equal(todayPlan(restored, now).next?.task.kind, 'duty')
  assert.equal(todayPlan(restored, now).tasks[1].arrival, undefined)
  act(
    restored,
    2,
    now,
    { kind: 'transcript' },
    { kind: 'submit', text: shift.later.accept[0] },
    { kind: 'close' },
  )
  assert.equal(todayPlan(restored, now).remaining, 1)
  const task = prior.tasks[0]
  assert.equal(task.kind, 'cards')
  assert(gradeToday(restored, task.cards[0], 3, 2, now + 1))
  assert(todayPlan(restored, now + 1).complete)
})
test('已有短组的同一知识点不再以刚到期的照片重复出现', () => {
  const p = book()
  visited(p)
  enqueue(p, grammarCue(course), now - 1000)
  assert(beginToday(p, now - 500))
  const after = todayPlan(p, now)
  assert.equal(after.remaining, 1)
  assert.deepEqual(kinds(p), ['cards'])
  assert.equal(after.next?.card?.id, 'grammar:3')
})
