import assert from 'node:assert/strict'
import test from 'node:test'
import { produce } from 'immer'
import { planFor, stationPlans } from '../content/station'
import { start } from '../src/adventure/session'
import {
  canCheck,
  changeCheckpoint,
  checkpointPath,
  checkpointStatus,
  choices,
  compatible,
  questionOrder,
  type CheckAction,
} from '../src/checkpoint/engine'
import { checkpointsSchema, interval, lastTime, type TransferPhase } from '../src/checkpoint/schema'
import { applyStationKnowledge, reconcileKnowledge } from '../src/knowledge/engine'
import { lessonTopic, scheduledCard, topicKey } from '../src/knowledge/schedule'
import { writeRecord } from '../src/lib/domains'
import { enqueue, fresh, grammarCue, profileSchema } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { combine, share, sections, reunite } from '../src/services/replica'
import { readSources } from '../scripts/parse'
import { wholeClip } from '../src/lib/voice'
const now = Date.UTC(2026, 11, 20, 9)
const key = (day: number) => topicKey(lessonTopic(day)!)
function aboard(day = 1) {
  const p = fresh()
  p.created = now - 1
  p.onboarding = 'skipped'
  p.steps[day] = ['新知']
  const s = start(33)
  s.history = Array.from({ length: 4 }, (_, i) => ({
    ...s.current,
    solved: true,
    last: i === 1 ? (day === 2 ? '林' : '听林的留言') : '已交付',
  }))
  s.firstRun = s.history.slice()
  s.firstAt = now - 1
  writeRecord(p, 'adventure:v1:' + day, s)
  return p
}
function play(day = 1, p = aboard(day)) {
  const plan = planFor(day)
  const status = (at = now) => checkpointStatus(p, day, at)
  const row = () => p.checkpoints![day]
  function change(action: CheckAction, at = now, expected = status(at).revision) {
    const done = changeCheckpoint(p, plan, expected, action, at)
    assert.ok(done, day + ' ' + JSON.stringify(action))
    // A crash can interrupt any tap, not just the completed paper.
    checkpointsSchema.parse(p.checkpoints)
  }
  function refuse(action: CheckAction, at = now, expected = status(at).revision) {
    const before = structuredClone(p)
    assert.equal(changeCheckpoint(p, plan, expected, action, at), false)
    assert.deepEqual(p, before)
  }
  function submit(
    missed: number[] = [],
    mode: 'silent' | 'one' | 'replay' | 'simulated' = 'silent',
    at = now,
  ) {
    for (const index of questionOrder(p.created, day, p.checkpoints?.[day]?.active?.round ?? 1)) {
      if (index === 2) {
        if (mode === 'silent') change({ type: 'show' }, at)
        else {
          if (mode === 'replay') change({ type: 'play', token: 'interrupted' }, at)
          change({ type: 'play', token: 'fresh' }, at)
          change({ type: 'heard', token: 'fresh', verified: mode !== 'simulated' }, at)
        }
      }
      const value = (plan.check[index].key + Number(missed.includes(index))) % 3
      change({ type: 'pick', index, value }, at)
      change({ type: 'next', index }, at)
    }
  }
  function transfer(phase: TransferPhase, at: number, hit = true) {
    const dueId = status(at).dueId!
    assert.ok(dueId)
    const value = (plan[phase].key + Number(!hit)) % 3
    change({ type: 'prepare', phase, value, dueId }, at)
    assert.equal(status(at).dueId, dueId)
    change({ type: 'transfer', phase, dueId }, at)
    return dueId
  }
  return { p, plan, status, change, refuse, row, submit, transfer }
}

test('没有学过新知或办完委托，直达链接不得答题。选项顺序稳定，改选和重开保留草稿', async () => {
  const waiting = play(1, fresh())
  assert.equal(canCheck(waiting.p, 1), false)
  const first = questionOrder(waiting.p.created, 1, 1)[0]
  waiting.refuse({ type: 'pick', value: 0, index: first })
  waiting.p.steps[1] = ['新知']
  waiting.refuse({ type: 'pick', value: 0, index: first })
  const game = play()
  const { p, change, refuse, row } = game
  assert(canCheck(p, 1))
  assert(!canCheck(p, 2))
  assert(!canCheck(p, -1))
  const order = questionOrder(p.created, 1, 1)
  assert.equal(order[2], 2)
  const index = order[0]
  refuse({ type: 'next', index })
  refuse({ type: 'pick', index, value: 3 })
  refuse({ type: 'pick', index: order[1], value: 1 })
  refuse({ type: 'show' })
  refuse({ type: 'play', token: 'early' })
  change({ type: 'pick', index, value: 1 })
  refuse({ type: 'pick', index, value: 1 })
  refuse({ type: 'next', index }, now, 0)
  refuse({ type: 'next', index }, now - 1)
  change({ type: 'pick', index, value: 2 })
  assert.equal(row().active?.pencil, 2)
  const ready = await restore(await backup(p, ''), '')
  assert.deepEqual(ready, p)
  assert.deepEqual(questionOrder(ready.created, 1, 1), order)
  assert.deepEqual(choices(ready.created, 1, 1, index), choices(p.created, 1, 1, index))
  change({ type: 'next', index })
  refuse({ type: 'next', index })
  refuse({ type: 'pick', index, value: 1 })
  assert.equal(p.knowledge, undefined)
  assert.equal(p.log.length, 0)
  assert.deepEqual(row().active?.locked, [2])
  assert(!row().first)
})
test('每站三题和两次迁移在同一知识点排期，含无声路线、24 小时和 168 小时边界', () => {
  assert.equal(stationPlans.length, 100)
  const orders = new Set<string>(),
    answers = new Set<string>()
  for (const plan of stationPlans) {
    const { day } = plan
    const { p, submit, row, transfer, status } = play(day)
    orders.add(questionOrder(p.created, day, 1).join())
    for (let i = 0; i < 3; i++) answers.add(choices(p.created, day, 1, i).join())
    submit()
    assert(status().passed)
    assert.equal(status().correct, 3)
    assert(!status().independent && status().assisted)
    assert(!status().mastered)
    assert.equal(status(now + interval - 1).due, undefined)
    assert.equal(status(now + interval).due, 'tomorrow')
    assert.equal(status().nextAt, now + interval)
    assert.equal(status().nextPhase, 'tomorrow')
    assert.equal(checkpointPath(day), 'check/' + day)
    transfer('tomorrow', now + interval)
    assert.equal(status(now + 7 * interval - 1).due, undefined)
    assert.equal(status(now + 7 * interval).due, 'week')
    assert.equal(status().nextAt, now + 7 * interval)
    assert.equal(checkpointPath(day, status().nextPhase), 'check/' + day + '/week')
    transfer('week', now + 7 * interval)
    assert.equal(status().transferred, 2)
    assert.equal(status().masteredAt, now + 7 * interval)
    assert.equal(status().nextAt, undefined)
    assert(status().mastered)
    assert(compatible(row(), plan))
    assert.equal(p.log.filter((e) => e.skill === '听力').length, 0)
    assert.deepEqual(p.attempts, {})
    assert.deepEqual(p.scores, [])
    assert.deepEqual(p.steps[day], ['新知'])
    assert.equal(Object.keys(p.knowledge!.nodes).length, 1)
    assert.equal(p.knowledge!.nodes[key(day)].memory.reps, 3)
    assert.equal(p.knowledge!.nodes[key(day)].receipts?.length, 3)
    assert(checkpointsSchema.safeParse(p.checkpoints).success)
  }
  assert.equal(orders.size, 2)
  assert.equal(answers.size, 6)
})
test('听力须完整播放而且只能一次。中止、迟到的回调、文字、模拟结束均不能冒充首听', () => {
  for (const mode of ['one', 'replay', 'silent', 'simulated'] as const) {
    const { p, status, submit } = play()
    submit([], mode)
    const independent = mode === 'one'
    assert.equal(status().independent, independent)
    assert.equal(status().assisted, !independent)
    assert.equal(p.log.filter((e) => e.skill === '听力').length, independent ? 1 : 0)
    assert.deepEqual(p.scores, [])
  }
  const { p, change, refuse, row } = play()
  for (const index of questionOrder(p.created, 1, 1).slice(0, 2)) {
    change({ type: 'pick', index, value: 0 })
    change({ type: 'next', index })
  }
  refuse({ type: 'pick', index: 2, value: 0 })
  refuse({ type: 'heard', token: 'first', verified: true })
  change({ type: 'play', token: 'first' })
  const version = row().revision
  refuse({ type: 'play', token: 'first' })
  refuse({ type: 'pick', index: 2, value: 0 })
  change({ type: 'play', token: 'second' })
  refuse({ type: 'heard', token: 'first', verified: true }, now, version)
  refuse({ type: 'heard', token: 'first', verified: true })
  change({ type: 'show' })
  refuse({ type: 'heard', token: 'second', verified: true })
  refuse({ type: 'play', token: 'third' })
  assert(!row().active?.heard)
})
test('首答锁定，错后修正才能通关。立即订正和重练都不能重排语法或提高首答', async () => {
  const { p, status, submit, change, refuse, row, plan } = play()
  const card = grammarCue(readSources().courses[0])
  enqueue(p, card, now - 5)
  submit([0, 1, 2], 'one')
  const original = structuredClone(row().first)
  const missed = structuredClone(p.knowledge)
  assert(status().submitted && !status().passed && !status().mastered)
  assert.equal(status().correct, 0)
  assert.equal(status(now + 8 * interval).due, undefined)
  assert.equal(missed!.nodes[key(1)].first, 'miss')
  assert.equal(scheduledCard(p, p.cards[card.id]).memory.reps, 1)
  refuse({ type: 'again' })
  refuse({ type: 'confirm', index: 0 })
  refuse({ type: 'repair', index: 1, value: 0 })
  const wrong = (plan.check[0].key + 1) % 3
  change({ type: 'repair', index: 0, value: wrong })
  change({ type: 'confirm', index: 0 })
  refuse({ type: 'repair', index: 0, value: wrong })
  assert.equal(row().rejected, wrong)
  for (let i = 0; i < 3; i++) {
    change({ type: 'repair', index: i, value: plan.check[i].key }, now + 2)
    change({ type: 'confirm', index: i }, now + 2)
    refuse({ type: 'confirm', index: i }, now + 2)
  }
  assert.equal(status().passedAt, now + 2)
  assert(!status().independent)
  assert.equal(status().nextAt, now + 2 + interval)
  const log = structuredClone(p.log)
  change({ type: 'again' }, now + 3)
  refuse({ type: 'again' }, now + 3)
  change({ type: 'leave' }, now + 3)
  change({ type: 'again' }, now + 4)
  submit([], 'one', now + 5)
  assert.equal(row().practice?.round, 2)
  assert.equal(row().practice?.hits.filter(Boolean).length, 3)
  assert.deepEqual(row().first, original)
  assert.deepEqual(p.log, log)
  assert.deepEqual(p.knowledge, missed)
  assert.equal(scheduledCard(p, p.cards[card.id]).memory.reps, 1)
  assert.equal(status().correct, 0)
  assert.equal(status().nextAt, now + 2 + interval)
  const snapshot = await restore(await backup(p, ''), '')
  assert.deepEqual(snapshot.checkpoints, p.checkpoints)
  assert.deepEqual(reunite(sections(share(p))), share(snapshot))
})
test('迟到的隔日题和七日题不能连做，订正至少再隔 24 小时，旧轮次收据不能重用', () => {
  const { p, status, submit, row, transfer, refuse } = play()
  submit()
  const later = now + 9 * interval
  assert.equal(status(later).due, 'tomorrow')
  refuse({ type: 'prepare', phase: 'week', value: 0, dueId: status(later).dueId! }, later)
  const old = transfer('tomorrow', later, false)
  assert.equal(status(later + interval - 1).due, undefined)
  assert(!status(later).mastered)
  assert.equal(status(later + interval).due, 'tomorrow')
  refuse({ type: 'prepare', phase: 'tomorrow', value: 0, dueId: old }, later + interval)
  const id = transfer('tomorrow', later + interval)
  assert.notEqual(id, old)
  assert.equal(row().tomorrow?.first?.hit, false)
  assert.equal(row().tomorrow?.latest?.hit, true)
  assert.equal(status(later + interval).due, undefined)
  assert.equal(status(later + 2 * interval).due, 'week')
  const first = transfer('week', later + 2 * interval, false)
  assert.equal(status(later + 2 * interval).mastered, false)
  refuse({ type: 'transfer', phase: 'week', dueId: first }, later + 3 * interval)
  transfer('week', later + 3 * interval)
  assert.equal(status(later).transferred, 2)
  assert.equal(row().week?.first?.hit, false)
  assert.equal(row().week?.attempts, 2)
  assert.equal(status(later + 3 * interval).mastered, true)
  assert.equal(p.knowledge!.nodes[key(1)].memory.reps, 5)
  assert.equal(p.knowledge!.nodes[key(1)].misses, 2)
  assert.equal(p.log.filter((e) => e.correction).length, 2)
  assert.deepEqual(profileSchema.parse(p), p)
})
test('冻结存档、同题双页和跨端合并。旧页面不能多记一笔或覆盖别处提交，跨入口共用语法卡', () => {
  const { p, plan, submit } = play()
  submit([], 'one')
  const previous = share(p)
  const at = now + interval
  const v = checkpointStatus(p, 1, at)
  const success = {
    type: 'prepare',
    value: plan.tomorrow.key,
    phase: 'tomorrow',
    dueId: v.dueId!,
  } as const
  const left = produce(p, (d) => {
    assert(changeCheckpoint(d, plan, v.revision, success, at))
  })
  const right = produce(p, (d) => {
    assert(changeCheckpoint(d, plan, v.revision, { ...success, value: (success.value + 1) % 3 }, at))
  })
  assert.deepEqual(combine(previous, share(left), share(right)).conflicts, ['checkpoints'])
  const final = produce(left, (d) => {
    assert(
      changeCheckpoint(
        d,
        plan,
        v.revision + 1,
        { type: 'transfer', phase: 'tomorrow', dueId: v.dueId! },
        at,
      ),
    )
    reconcileKnowledge(left, d, at)
  })
  assert.equal(final.knowledge!.nodes[key(1)].memory.reps, 2)
  assert.equal(final.checkpoints![1].tomorrow?.attempts, 1)
  const same = produce(final, (d) => {
    assert(
      !changeCheckpoint(
        d,
        plan,
        v.revision + 1,
        { type: 'transfer', phase: 'tomorrow', dueId: v.dueId! },
        at,
      ),
    )
    assert(!applyStationKnowledge(d, 1, 'station:1:check', 3, at + 100))
  })
  assert.equal(same, final)
  const fromOld = structuredClone(final)
  assert(!applyStationKnowledge(fromOld, 1, 'station:2:stale', 3, at + 2))
  assert.deepEqual(fromOld, final)
  assert.equal(checkpointStatus(final, 1, at + 1).due, undefined)
})
test('时间、站号、听辨和复查记录不完整时不能签发，提前访问不透露答案或生成空记录', () => {
  const { p, plan, row, submit, transfer, refuse } = play()
  refuse({ type: 'again' }, -1)
  refuse({ type: 'pick', index: 0, value: 0 }, NaN)
  refuse({ type: 'pick', index: 0, value: 0 }, lastTime + 1)
  refuse({ type: 'prepare', phase: 'tomorrow', value: 0, dueId: 'early' })
  assert.equal(p.checkpoints, undefined)
  submit()
  const forged = structuredClone(row())
  forged.first!.hits[0] = false
  assert(!compatible(forged, plan))
  transfer('tomorrow', now + interval)
  transfer('week', now + 7 * interval)
  for (const edge of [
    { day: 0 },
    { day: 2 },
    { revision: 0 },
    { revision: 1 },
    { passedAt: undefined },
    { tomorrow: undefined },
    { first: { ...row().first, script: false, plays: 0, heard: true, verified: true } },
    { tomorrow: { attempts: 0 } },
    { tomorrow: { attempts: 1, first: { at: now, choice: 1, hit: true } } },
    { week: { attempts: 1, first: { at: now + 2 * interval, choice: 1, hit: true } } },
    { week: { attempts: 1, first: { at: now + 7 * interval, choice: 1, hit: true }, pencil: 1 } },
    {
      week: {
        attempts: 2,
        first: { at: now + 7 * interval, choice: 1, hit: false },
        latest: { at: now + 7 * interval, choice: 2, hit: true },
      },
    },
  ]) {
    assert(!checkpointsSchema.safeParse({ '1': { ...row(), ...edge } }).success, JSON.stringify(edge))
  }
})

test('自然结束事件不能代替播放区间，空白、跳播或缺失语音均不计独立听辨', () => {
  const spans = (...rows: [number, number][]) => ({
    length: rows.length,
    start: (i: number) => rows[i][0],
    end: (i: number) => rows[i][1],
  })
  assert(!wholeClip(4, spans()))
  assert(!wholeClip(4, spans([0, 2], [2.2, 4])))
  assert(!wholeClip(4, spans([0.25, 4])))
  assert(!wholeClip(4, spans([0, 3])))
  assert(!wholeClip(NaN, spans([0, 1])))
  assert(!wholeClip(0, spans([0, 0])))
  assert(!wholeClip(2, spans([2, 1])))
  assert(!wholeClip(1, spans([-1, 1])))
  assert(!wholeClip(2, spans([0, Infinity])))
  assert(!wholeClip(99, spans([0, 98])))
  assert(wholeClip(2, spans([0, 2])))
  assert(wholeClip(3, spans([0.01, 2.99])))
})
