import assert from 'node:assert/strict'
import test from 'node:test'
import { planFor } from '../content/station'
import { readSources } from '../scripts/parse'
import {
  changeCheckpoint,
  checkpointStatus,
  questionOrder,
  type CheckAction,
} from '../src/checkpoint/engine'
import { start } from '../src/adventure/session'
import { writeRecord } from '../src/lib/domains'
import { dateKey, fresh, grammarCue, enqueue, wordCue, mistake, type Profile } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { lessonTopic, topicKey } from '../src/knowledge/schedule'
import { interval } from '../src/checkpoint/schema'
import { beginToday, gradeToday, todayPlan, checkForCard, priorityChecks } from '../src/today/plan'
import { planReminders } from '../src/native/reminders'

const at = new Date(2027, 4, 12, 12).getTime()
const lessons = readSources().courses
const step = (p: Profile, day: number, action: CheckAction, when: number) => {
  const r = checkpointStatus(p, day, when)
  assert.ok(changeCheckpoint(p, planFor(day), r.revision, action, when), JSON.stringify(action))
}
function clear(p: Profile, day: number, when = at) {
  const session = start(17)
  session.history = Array.from({ length: 4 }, () => ({ ...session.current, solved: true, last: '收到' }))
  session.firstRun = session.history.slice()
  session.firstAt = session.updated = when
  session.cleared = 1
  writeRecord(p, 'adventure:v1:' + day, session)
  p.steps[day] = ['新知']
  const plan = planFor(day)
  for (const index of questionOrder(p.created, day, 1)) {
    if (index === 2) step(p, day, { type: 'show' }, when)
    step(p, day, { type: 'pick', index, value: plan.check[index].key }, when)
    step(p, day, { type: 'next', index }, when)
  }
  assert.equal(checkpointStatus(p, day, when).passed, true)
}
function transfer(p: Profile, day: number, when: number, hit: boolean) {
  const { due: phase, dueId } = checkpointStatus(p, day, when)
  assert(phase && dueId)
  const value = (planFor(day)[phase].key + Number(!hit)) % 3
  step(p, day, { type: 'prepare', phase, dueId, value }, when)
  const old = checkpointStatus(p, day, when)
  assert.equal(old.dueId, dueId)
  step(p, day, { type: 'transfer', phase, dueId }, when)
  assert(!changeCheckpoint(p, planFor(day), old.revision, { type: 'transfer', phase, dueId }, when))
}

test('提前走完多站不会提前打开迁移题，隔日到期与本月重复的语法、照片、知识卡只问一次', () => {
  const p = fresh()
  clear(p, 3)
  clear(p, 4, at + 1000)
  clear(p, 5, at + 2000)
  enqueue(p, grammarCue(lessons[2]), at)
  for (const delta of [0, interval - 1])
    assert(!todayPlan(p, at + delta).tasks.some((r) => r.task.kind === 'checkpoint'))
  const before = structuredClone(p)
  const plan = todayPlan(p, at + interval)
  assert.deepEqual(p, before)
  assert.equal(plan.next?.task.kind, 'checkpoint')
  const windows = plan.tasks.filter((r) => r.task.kind === 'checkpoint')
  assert.equal(windows.length, 1)
  assert.equal(windows[0].task.kind === 'checkpoint' && windows[0].task.phase, 'tomorrow')
  assert.equal(plan.nextAt, at + interval + 1000)
  assert(!plan.tasks.some((r) => r.task.kind === 'recall' && r.task.day === 3))
  assert(
    !plan.tasks.some((r) => r.task.kind === 'cards' && r.task.cards.some((c) => c.id === 'grammar:3')),
  )
  const all = todayPlan(p, at + interval + 2000)
  assert.deepEqual(
    all.tasks.map((r) => r.task.kind === 'checkpoint' && r.task.day),
    [3, 4, 5],
  )
  assert.equal(all.remaining, 3)
  assert.equal(p.today, undefined)
})

test('未完成短组中途收到新检验，原来打开的同知识点卡拒绝晚到评分，其他词照常恢复', async () => {
  const p = fresh()
  clear(p, 3)
  delete p.knowledge
  const grammar = grammarCue(lessons[2])
  const word = wordCue(lessons[2].words[0], 3)
  enqueue(p, grammar, at)
  enqueue(p, word, at + 1)
  const now = at + interval
  assert(beginToday(p, now - 1000))
  const old = p.today!.tasks[0]
  assert.equal(old.kind, 'cards')
  assert.deepEqual(
    old.cards.map((r) => r.id),
    [grammar.id, word.id],
  )
  const original = structuredClone(p.today)
  const restored = await restore(await backup(p, ''), '')
  const due = todayPlan(restored, now)
  assert.equal(due.remaining, 2)
  assert.equal(due.next?.task.kind, 'checkpoint')
  assert.equal(due.tasks[1]?.card?.id, word.id)
  assert(!gradeToday(restored, old.cards[0], 4, 2, now))
  assert.deepEqual(restored.today, original)
  transfer(restored, 3, now, true)
  const remaining = todayPlan(restored, now)
  assert.equal(remaining.remaining, 1)
  assert.equal(remaining.next?.card?.id, word.id)
  assert(gradeToday(restored, old.cards[1], 3, 3, now))
  assert.equal(todayPlan(restored, now).complete, true)
  assert.equal(todayPlan(restored, now).remaining, 0)
  assert.equal(restored.cards[grammar.id].memory.reps, 0)
  assert.equal(restored.knowledge!.nodes[topicKey(lessonTopic(3)!)].memory.reps, 1)
  assert.deepEqual(restored.scores, [])
})

test('当天短组提前做完，仍准时收到隔日测，答错后不立刻补分。七日测受日历与相邻作答双重约束', () => {
  const p = fresh()
  clear(p, 3)
  const first = at + interval
  const cue = wordCue(lessons[1].words[0], 2)
  enqueue(p, cue, first - 3000)
  assert(beginToday(p, first - 2000))
  const pack = p.today!.tasks[0]
  assert.equal(pack.kind, 'cards')
  assert(gradeToday(p, pack.cards[0], 3, 3, first - 1000))
  assert.equal(todayPlan(p, first - 1).remaining, 0)
  const live = todayPlan(p, first)
  assert(!live.complete)
  assert.equal(live.remaining, 1)
  assert.equal(live.next?.task.kind, 'checkpoint')
  assert.equal(live.done, 1)
  transfer(p, 3, first, false)
  assert.equal(todayPlan(p, first).remaining, 0)
  assert.equal(todayPlan(p, first + 600000).remaining, 0)
  assert(!todayPlan(p, first + interval - 1).tasks.some((r) => r.task.kind === 'checkpoint'))
  const late = at + 8 * interval
  const retry = todayPlan(p, late)
  assert.equal(retry.next?.task.kind, 'checkpoint')
  assert.equal(retry.next.task.phase, 'tomorrow')
  assert.equal(retry.letters.pending.length, 0)
  transfer(p, 3, late, true)
  assert(!todayPlan(p, late + interval - 1).tasks.some((r) => r.task.kind === 'checkpoint'))
  const week = todayPlan(p, late + interval)
  assert.equal(week.next?.task.kind, 'checkpoint')
  assert.equal(week.next.task.phase, 'week')
  transfer(p, 3, late + interval, true)
  assert(checkpointStatus(p, 3, late + interval).mastered)
  assert(!todayPlan(p, late + interval).tasks.some((r) => r.task.kind === 'checkpoint'))
  assert.equal(p.today?.date, dateKey(first))
  assert.equal(p.transfer, undefined)
})

test('新到复习只在原组三张完成后另开一组，不自动拉入旧积压或同组再次到期卡', () => {
  const p = fresh()
  const words = lessons[0].words.slice(0, 5).map((w) => wordCue(w, 1))
  words.forEach((w, i) => enqueue(p, w, i === 4 ? at + 60000 : at))
  assert(beginToday(p, at))
  const t = p.today!.tasks[0]
  assert.equal(t.kind, 'cards')
  assert.equal(t.cards.length, 3)
  for (const [i, card] of t.cards.entries()) assert(gradeToday(p, card, i ? 3 : 1, 4, at + i + 1))
  assert.equal(todayPlan(p, at + 59999).complete, true)
  const later = todayPlan(p, at + 60000)
  assert.equal(later.started, false)
  assert.equal(later.next?.task.kind, 'cards')
  assert.deepEqual(
    later.next.task.cards.map((c) => c.id),
    [words[4].id],
  )
  assert(beginToday(p, at + 60000))
  assert(!gradeToday(p, t.cards[0], 4, 2, at + 60001))
  assert(gradeToday(p, later.next.task.cards[0], 3, 2, at + 60002))
  assert.equal(todayPlan(p, at + 130000).remaining, 0)
})

test('原生提醒按是否开启今日复习订阅计划，重叠七日纸条不再并发提示', () => {
  const p = fresh()
  clear(p, 3)
  const on = { review: true, note: true, call: false }
  const list = planReminders(p, on, at)
  assert(list.some((r) => r.kind === 'review' && r.route === 'today' && r.at === at + interval))
  assert(!list.some((r) => r.kind === 'note'))
  const notes = planReminders(p, { ...on, review: false }, at)
  assert.equal(notes.length, 1)
  assert.equal(notes[0].route, 'transfer/3')
  transfer(p, 3, at + interval, true)
  const week = planReminders(p, on, at + interval)
  assert(week.some((r) => r.route === 'today' && r.at === at + 7 * interval))
})

test('主动打开卡片时同站语法、日课及旧周测同一道错题都先让给迁移，其他卡不受影响', () => {
  const p = fresh()
  clear(p, 3)
  const cue = grammarCue(lessons[2]),
    unrelated = grammarCue(lessons[3])
  enqueue(p, cue, at)
  enqueue(p, unrelated, at)
  const items = ['d3-1', 'daily:d3-1', 'exam:boss7:d3-1']
  for (const id of items)
    mistake(
      p,
      {
        id,
        day: 3,
        skill: '语法',
        prompt: '写一个问句',
        given: '誰が',
        answer: '誰の',
        why: '问的是归属。',
      },
      at,
    )
  const before = structuredClone(p),
    future = at + interval
  assert.equal(priorityChecks(p, future - 1).pending.size, 0)
  const pending = priorityChecks(p, future).pending
  assert.equal(checkForCard(pending, p.cards[cue.id])?.phase, 'tomorrow')
  for (const id of items) assert.equal(checkForCard(pending, p.cards['err:' + id])?.day, 3)
  assert.equal(checkForCard(pending, p.cards[unrelated.id]), undefined)
  assert.deepEqual(p, before)
  transfer(p, 3, future, true)
  const again = priorityChecks(p, future + 1000)
  assert.equal(checkForCard(again.pending, p.cards[cue.id]), undefined)
  const week = priorityChecks(p, at + 7 * interval)
  assert.equal(checkForCard(week.pending, p.cards[cue.id])?.phase, 'week')
  assert.equal(checkForCard(week.pending, p.cards[unrelated.id]), undefined)
})

test('混进旧版周测的语法和普通语法卡由同一个真实知识点占一个位置', () => {
  const p = fresh()
  const cue = grammarCue(lessons[2])
  enqueue(p, cue, at)
  mistake(
    p,
    {
      id: 'exam:boss7:d3-1',
      day: 3,
      skill: '语法',
      prompt: '写一个问句',
      given: '誰が',
      answer: '誰の',
      why: '问的是归属。',
    },
    at + 1,
  )
  const row = todayPlan(p, at + 20).next
  assert.equal(row?.task.kind, 'cards')
  assert.equal(row.task.cards.length, 1)
  assert.equal(row.task.cards[0].id, 'err:exam:boss7:d3-1')
})

test('错过迁移后仅次日再检验，同一语法的短间隔 FSRS 不抢发提醒或提前翻面', () => {
  const p = fresh()
  clear(p, 3)
  const now = at + interval
  const cue = grammarCue(lessons[2])
  enqueue(p, cue, at)
  transfer(p, 3, now, false)
  const next = todayPlan(p, now)
  assert.equal(next.remaining, 0)
  assert.equal(next.nextAt, now + interval)
  const alarms = planReminders(p, { review: true, note: true, call: false }, now)
  assert.deepEqual(
    alarms.map((a) => [a.kind, a.at]),
    [['review', now + interval]],
  )
  assert.equal(
    gradeToday(p, { id: cue.id, due: p.cards[cue.id].memory.due, reps: 0 }, 4, 5, now + 600000),
    false,
  )
})

test('把时间拨回当天的开始之前不能提交旧清单，原记录保持原样', () => {
  const p = fresh()
  const cue = wordCue(lessons[2].words[0], 3)
  enqueue(p, cue, at - 1000)
  assert(beginToday(p, at))
  const pack = p.today!.tasks[0]
  assert.equal(pack.kind, 'cards')
  const before = structuredClone(p)
  assert.equal(gradeToday(p, pack.cards[0], 3, 5, at - 1), false)
  assert.deepEqual(p, before)
})
