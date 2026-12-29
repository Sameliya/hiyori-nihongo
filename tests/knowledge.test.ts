import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { produce } from 'immer'
import { routeFor } from '../content/journey'
import { papers } from '../content/press'
import { readSources } from '../scripts/parse'
import { buildMailbags } from '../scripts/mailbags'
import { buildCabinets } from '../scripts/typecase'
import { assess, memoryKey } from '../src/adventure/memory'
import { sessionKey, start } from '../src/adventure/session'
import { changeDuty, dutyKey, type Assignment, type DutyAction, type DutyIndex } from '../src/duty/record'
import {
  currentXp,
  due,
  enqueue,
  fresh,
  grammarCue,
  logEvent,
  nextCard,
  reviewCard,
  wordCue,
  type Profile,
} from '../src/lib/profile'
import { wordId } from '../src/lib/course'
import { backup, restore } from '../src/lib/storage'
import {
  advanceKnowledge,
  applyKnowledge,
  migrateKnowledge,
  reconcileKnowledge,
  reviewKnowledge,
  type KnowledgeEvent,
} from '../src/knowledge/engine'
import { mastery, masteryState } from '../src/knowledge/mastery'
import {
  articleTopic,
  flashKey,
  knowledgeKey,
  lessonTopic,
  nodeDue,
  onePerTopic,
  scheduledCard,
  topicKey,
} from '../src/knowledge/schedule'
import { knowledgeSchema } from '../src/knowledge/schema'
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
} from '../src/postoffice/game'
import { editIssue, issueKey, type PrintAction } from '../src/press/desk'
import { drawerKey, loadCase, promptAt, work, type TypeAction } from '../src/typecase/case'
import { beginToday, todayPlan, gradeToday } from '../src/today/plan'

const now = Date.UTC(2028, 0, 15, 5)
const day = 86_400_000
const bag = buildMailbags()[0]
const tray = buildCabinets()[0].trays[0]
const course = { ...readSources().courses[2], ...routeFor(3) }
const issue = papers[0]
const shift = JSON.parse(readFileSync('content/duty/hakata.json', 'utf8')) as Assignment

function save(p: Profile, change: (draft: Profile) => void, at = now) {
  const prev = structuredClone(p)
  change(p)
  reconcileKnowledge(prev, p, at)
  assert.equal(knowledgeSchema.optional().safeParse(p.knowledge).success, true)
}
const signal = (item: Partial<KnowledgeEvent> = {}): KnowledgeEvent => ({
  type: 'word',
  id: wordId(bag.words[0]),
  label: bag.words[0].term,
  day: 1,
  rating: 3,
  at: now,
  source: 'edition',
  route: 'edition/08-01',
  eventId: 'edition:08-01:word:0',
  ...item,
})
const key = knowledgeKey('word', wordId(bag.words[0]))
const n = (p: Profile, id = key) => p.knowledge!.nodes[id]
const taskKinds = (p: Profile, at: number) => todayPlan(p, at).tasks.map((row) => row.task.kind)

test('一个知识点只有一份 FSRS，翻卡使用不同题型留下的进度，原卡收据仍可核对', () => {
  const p = fresh()
  const cue = wordCue(bag.words[0], 1)
  enqueue(p, cue, now)
  assert.equal(due(p, now).length, 1)
  const card = p.cards[cue.id]
  assert.equal(applyKnowledge(p, signal({ rating: 1 })), true)
  const failed = n(p)
  assert.equal(failed.weak, true)
  assert.equal(failed.misses, 1)
  assert.equal(card.memory.reps, 0)
  assert.equal(due(p, now).length, 0)
  assert.equal(scheduledCard(p, card).memory, failed.memory)
  const again = nodeDue(failed)
  assert.ok(again > now)
  assert.equal(beginToday(p, again), true)
  const row = todayPlan(p, again).next!
  assert.equal(row.task.kind, 'cards')
  const ref = row.task.cards[0]
  assert.equal(ref.reps, 1)
  const expected = nextCard(scheduledCard(p, card), 3, again)
  save(p, (d) => assert.ok(gradeToday(d, ref, 3, 5, again)), again)
  assert.deepEqual(n(p).memory, expected)
  assert.equal(n(p).memory.reps, 2)
  assert.equal(n(p).weak, true)
  assert.equal(n(p).correct, 0)
  assert.equal(n(p).ratings, 1)
  assert.equal(n(p).first, 'miss')
  assert.equal(n(p).last, 'rated')
  assert.equal(applyKnowledge(p, signal({ at: again + day })), false)
  assert.equal(gradeToday(p, ref, 4, 1, again), false)
  assert.ok(todayPlan(p, again).complete)
  assert.equal(p.log.filter((v) => v.kind === '温习').length, 1)
})

test('实际 Immer 写入只吸收改动，重复提交、浏览与不相关草稿都不产生评分', () => {
  const p = fresh()
  const cue = wordCue(bag.words[0], 1)
  enqueue(p, cue, now)
  const next = produce(p, (d) => {
    reviewCard(d, cue.id, 1, 9, now)
    reconcileKnowledge(p, d, now)
    reconcileKnowledge(p, d, now)
  })
  assert.equal(p.knowledge, undefined)
  assert.equal(n(next).memory.reps, 1)
  assert.equal(n(next).misses, 1)
  assert.equal(n(next).correct, 0)
  assert.equal(n(next).first, 'miss')
  assert.deepEqual(n(next).memory, next.cards[cue.id].memory)
  const draft = produce(next, (d) => {
    d.drafts.note = '备忘'
    reconcileKnowledge(next, d, now)
  })
  assert.equal(next.knowledge, draft.knowledge)
  const updated = {
    ...next,
    cards: structuredClone(next.cards),
    log: [...next.log],
    awards: { ...next.awards },
  }
  reviewCard(updated, cue.id, 3, 4, now + day)
  reconcileKnowledge(next, updated, now + day)
  assert.equal(n(next).memory.reps, 1)
  assert.equal(n(updated).memory.reps, 2)
})

test('知识点使用词形与读音，语法归一化波浪线，未作答和自由摘抄不计入', () => {
  assert.equal(knowledgeKey('grammar', ' 〜にして '), knowledgeKey('grammar', '～にして'))
  assert.notEqual(knowledgeKey('word', '生・せい'), knowledgeKey('word', '生・なま'))
  const p = fresh()
  const cue = grammarCue(course)
  for (const id of [cue.id, 'week-pin:3', 'snapshot:3']) enqueue(p, { ...cue, id }, now)
  assert.equal(flashKey(p.cards['snapshot:3']), undefined)
  assert.equal(flashKey(p.cards[cue.id]), topicKey(lessonTopic(3)!))
  assert.equal(onePerTopic(Object.values(p.cards)).length, 2)
  migrateKnowledge(p)
  assert.equal(mastery(p, now).all.studied, 0)
  save(p, (d) => logEvent(d, 'contrast:3', '语法', false, 6, 3, '练习', 0, now))
  assert.equal(mastery(p, now).all.weak, 1)
  assert.equal(scheduledCard(p, p.cards['week-pin:3']).memory.reps, 1)
  assert.equal(scheduledCard(p, p.cards['snapshot:3']).memory.reps, 0)
  assert.equal(due(p, now).length, 1)
})

test('看提示、答错、翻卡不会制造较稳，隔日证据和到期时间可独立复核', () => {
  const p = fresh()
  const add = (i: number, at: number, rating: KnowledgeEvent['rating'], assisted = false) =>
    assert.ok(applyKnowledge(p, signal({ at, rating, assisted, eventId: 'edition:try:' + i })))
  add(0, now, 3, true)
  assert.equal(n(p).last, 'assisted')
  assert.equal(n(p).assisted, 1)
  assert.deepEqual(n(p).memory, advanceKnowledge(undefined, 2, now))
  add(1, now + 10 * 60_000, 3)
  add(2, now + 20 * 60_000, 3)
  assert.equal(n(p).streak, 1)
  assert.equal(masteryState(n(p), now + 20 * 60_000), 'learning')
  let at = now + 2 * day
  for (let i = 3; i < 8 && masteryState(n(p), at) !== 'stable'; i++) {
    at = Math.max(at + day, nodeDue(n(p)))
    add(i, at, 3)
  }
  assert.equal(mastery(p, at).byType.word.stable, 1)
  const next = nodeDue(n(p))
  assert.equal(masteryState(n(p), next), 'learning')
  const ref = { id: key, due: n(p).memory.due, reps: n(p).memory.reps }
  assert.equal(reviewKnowledge(p, ref, 3, next - 1, true), false)
  assert.equal(reviewKnowledge(p, ref, 1, next, true), true)
  assert.equal(reviewKnowledge(p, ref, 3, next, true), false)
  assert.equal(n(p).streak, 0)
  assert.equal(masteryState(n(p), next), 'weak')
  assert.equal(n(p).first, 'assisted')
  assert.equal(currentXp(p), 0)
})

function deliver(p: Profile, at: number, move: Move) {
  save(p, (d) => assert.ok(post(d, bag, readRecord(d, officeKey(bag.day)), move, at)), at)
}
function sendRound(p: Profile, at: number, helped: boolean) {
  for (let i = 0; i < 60; i++) {
    const r = readOffice(readRecord(p, officeKey(bag.day)), bag)?.round
    assert.ok(r)
    if (finished(r)) return r
    const { w, listen } = delivery(bag, r)!
    if (!r.solved) {
      if (helped) deliver(p, at, { type: 'help' })
      else if (listen || needsAudio(w)) deliver(p, at, { type: 'heard' })
      deliver(p, at, listen ? { type: 'pick', value: wordId(w) } : { type: 'write', value: w.reading })
    }
    deliver(p, at, { type: 'next' })
  }
  assert.fail('词袋未完成')
}
test('邮局两趟每词只记一次，普通加练不延后，词袋以一天和当前统一到期的较晚者为准', () => {
  const p = fresh()
  const cue = wordCue(bag.words[0], 1)
  enqueue(p, cue, now)
  deliver(p, now, { type: 'begin', mode: 'new', seed: 33 })
  const r = sendRound(p, now, true)
  assert.equal(mastery(p, now).all.studied, r.ids.length)
  assert.equal(n(p).memory.reps, 1)
  assert.equal(n(p).assisted, 1)
  assert.equal(p.cards[cue.id].memory.reps, 0)
  const id = wordId(bag.words[0])
  let ledger = readOffice(readRecord(p, officeKey(1)))!.ledger
  assert.equal(dueAt(ledger[id], p, id), now + day)
  deliver(p, now + 5_000, { type: 'begin', mode: 'practice', seed: 44 })
  sendRound(p, now + 5_000, false)
  assert.equal(n(p).memory.reps, 1)
  const next = nodeDue(n(p))
  save(p, (d) => reviewCard(d, cue.id, 4, 2, next), next)
  ledger = readOffice(readRecord(p, officeKey(1)))!.ledger
  assert.ok(nodeDue(n(p)) > now + day)
  assert.equal(dueAt(ledger[id], p, id), nodeDue(n(p)))
  assert.equal(
    options(bag, ledger, now + day, p).due.some((w) => wordId(w) === id),
    false,
  )
  const row = todayPlan(p, now + day).tasks.find((r) => r.task.kind === 'office')!
  assert.equal(row.task.kind, 'office')
  assert.ok(!row.task.ids.includes(id))
  assert.equal(
    options(bag, ledger, nodeDue(n(p)), p).due.some((w) => wordId(w) === id),
    true,
  )
})

test('活字房重试不会改写首错，隔日整词拼写同时反馈到对应汉字和同一词', () => {
  const p = fresh()
  const k = drawerKey(tray.day, tray.index)
  const play = (action: TypeAction, at = now) => {
    save(p, (d) => assert.ok(work(d, tray, readRecord(d, k), action, at)), at)
    return loadCase(readRecord(p, k), tray)!
  }
  let s = play({ type: 'begin', seed: 42 })
  const first = promptAt(tray, s)
  const glyph = knowledgeKey('kanji', first.glyph)
  play({ type: 'set', value: tray.sorts.find((x) => x.glyph !== first.glyph)!.glyph })
  assert.equal(n(p, glyph).first, 'miss')
  for (let i = 0; i < 4; i++) {
    play({ type: 'set', value: promptAt(tray, s).glyph })
    s = play({ type: 'keep' })
  }
  assert.equal(n(p, glyph).memory.reps, 1)
  assert.deepEqual(taskKinds(p, now + day - 1), [])
  assert.deepEqual(taskKinds(p, now + day), ['typecase'])
  const firstWord = promptAt(tray, s)
  const word = knowledgeKey('word', wordId(firstWord.word))
  play({ type: 'help' }, now + day)
  play({ type: 'spell', value: firstWord.word.reading }, now + day)
  s = play({ type: 'keep' }, now + day)
  assert.equal(n(p, word).first, 'assisted')
  assert.equal(n(p, word).memory.reps, 1)
  for (let i = 1; i < 4; i++) {
    play({ type: 'spell', value: promptAt(tray, s).word.reading }, now + day)
    s = play({ type: 'keep' }, now + day)
  }
  assert.equal(n(p, glyph).memory.reps, 2)
  assert.equal(n(p, glyph).first, 'miss')
  assert.equal(mastery(p, now + day).byType.word.studied, 4)
  assert.equal(mastery(p, now + day).byType.kanji.studied, 4)
  assert.equal(Object.keys(p.cards).length, 0)
  assert.deepEqual(taskKinds(p, now + 8 * day), ['knowledge'])
})

test('小报首答唯一，校样订正不冲销错误，回信不提前，归档后无卡可继续原题', () => {
  const p = fresh()
  const k = issueKey(issue.day)
  const apply = (index: number, action: PrintAction, news = false) => {
    const at = now + Number(news) * day
    save(
      p,
      (d) => assert.ok(editIssue(d, issue, readRecord(d, k), news ? 'news' : 'proof', index, action, at)),
      at,
    )
  }
  const id = topicKey(articleTopic(issue.day, 0)!)
  apply(0, { type: 'answer', value: 1 })
  apply(0, { type: 'correct' })
  assert.equal(n(p, id).weak, true)
  for (let i = 0; i < 3; i++) {
    apply(i, { type: 'answer', value: 0 })
    apply(i, { type: 'advance' })
  }
  assert.equal(n(p, id).memory.reps, 1)
  assert.deepEqual(taskKinds(p, now + day - 1), [])
  assert.deepEqual(taskKinds(p, now + day), ['press'])
  for (let i = 0; i < 3; i++) {
    apply(i, { type: 'answer', value: 0 }, true)
    apply(i, { type: 'advance' }, true)
  }
  assert.equal(n(p, id).first, 'miss')
  assert.equal(n(p, id).last, 'correct')
  assert.equal(n(p, id).memory.reps, 2)
  const at = now + 20 * day
  const xp = currentXp(p)
  assert.ok(beginToday(p, at))
  const ref = todayPlan(p, at).next!.task
  assert.equal(ref.kind, 'knowledge')
  assert.ok(reviewKnowledge(p, ref, 3, at, true))
  assert.equal(reviewKnowledge(p, ref, 3, at, true), false)
  assert.ok(todayPlan(p, at).complete)
  assert.equal(currentXp(p), xp)
  assert.equal(Object.keys(p.cards).length, 0)
})

test('值班看稿听辨只计为借助提示，书面选证据不作听力反馈，未满一天不回电', () => {
  const p = fresh()
  const act = (i: DutyIndex, at: number, ...actions: DutyAction[]) => {
    for (const a of actions)
      save(p, (d) => assert.ok(changeDuty(d, shift, i, readRecord(d, dutyKey(shift.id)), a, at)), at)
  }
  act(
    0,
    now,
    { kind: 'begin', seed: 44 },
    { kind: 'transcript' },
    { kind: 'choose', index: shift.call.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  act(
    1,
    now,
    ...shift.desk.proof.map((index) => ({ kind: 'clip', index }) as const),
    { kind: 'choose', index: shift.desk.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  const id = knowledgeKey('listening', 'duty:' + shift.id)
  assert.equal(n(p, id).memory.reps, 1)
  assert.equal(n(p, id).assisted, 1)
  assert.equal(n(p, id).correct, 0)
  assert.deepEqual(taskKinds(p, now + day - 1), [])
  assert.deepEqual(taskKinds(p, now + day), ['duty'])
  act(
    2,
    now + day,
    { kind: 'transcript' },
    { kind: 'submit', text: shift.later.accept[0] },
    { kind: 'close' },
  )
  assert.equal(n(p, id).memory.reps, 2)
  assert.equal(n(p, id).correct, 0)
  assert.equal(mastery(p, now + day).byType.listening.weak, 1)
})

test('旅途回访归到课内语法，订正与收起不二次评分，日后独立答对仍保留首错', () => {
  const p = fresh()
  const s = start(3)
  s.history = Array.from({ length: 4 }, () => ({ ...s.current, solved: true, last: '已交' }))
  s.firstRun = s.history.slice()
  s.firstAt = s.updated = now - day
  s.cleared = 1
  p.drafts[sessionKey({ day: 3, title: '', task: '', steps: 4 })] = JSON.stringify(s)
  const k = memoryKey(3)
  const id = topicKey(lessonTopic(3)!)
  const q = course.trip!.echoes[0]
  const cue = grammarCue(course)
  enqueue(p, cue, now)
  const send = (action: Parameters<typeof assess>[4], at = now) =>
    save(p, (d) => assert.ok(assess(d, course, readRecord(d, k), 0, action, at)), at)
  send({ kind: 'respond', text: q.distractors![0] })
  send({ kind: 'fix', text: q.accept[0] })
  send({ kind: 'close' })
  assert.equal(n(p, id).memory.reps, 1)
  assert.equal(n(p, id).first, 'miss')
  assert.deepEqual(taskKinds(p, now + day), ['recall'])
  send({ kind: 'respond', text: q.accept[0] }, now + day)
  send({ kind: 'close' }, now + day)
  assert.equal(n(p, id).memory.reps, 2)
  assert.equal(n(p, id).first, 'miss')
  assert.equal(n(p, id).last, 'correct')
  assert.equal(n(p, id).weak, false)
  assert.deepEqual(scheduledCard(p, p.cards[cue.id]).memory, n(p, id).memory)
})

test('旧档合并只导入可归属的记录，保留原时间和 7 天到期，备份恢复幂等', async () => {
  const p = fresh()
  const cue = wordCue(bag.words[1], 1)
  enqueue(p, cue, now)
  reviewCard(p, cue.id, 3, 10, now)
  const id = wordId(bag.words[0])
  p.drafts[officeKey(1)] = JSON.stringify({
    sets: 2,
    ledger: {
      [id]: {
        visits: 2,
        at: now,
        first: true,
        mistakes: 0,
        lastHit: true,
        retained: 1,
        checkedAt: now,
      },
    },
  })
  p.drafts['press:v1:61'] = 'broken'
  const before = structuredClone(p)
  migrateKnowledge(p)
  const copy = structuredClone(p)
  migrateKnowledge(p)
  assert.deepEqual(p, copy)
  assert.deepEqual(p.drafts, before.drafts)
  assert.deepEqual(p.cards, before.cards)
  assert.deepEqual(p.log, before.log)
  assert.equal(mastery(p, now).all.studied, 2)
  assert.equal(mastery(p, now).all.stable, 0)
  assert.equal(nodeDue(n(p)), now + 7 * day)
  assert.equal(n(p, flashKey(p.cards[cue.id])!).first, 'legacy')
  const restored = await restore(await backup(p, ''), '')
  assert.deepEqual(restored.knowledge, p.knowledge)
  assert.equal(knowledgeSchema.safeParse({ ...p.knowledge, version: 3 }).success, false)
  assert.equal(
    knowledgeSchema.safeParse({ version: 1, nodes: { [key]: { ...n(p), answer: '明文' } } }).success,
    false,
  )
})

test('日课小测只认作答时的语法首选，订正不可洗掉首错，非听辨证据不增加听力', async () => {
  const { mistake, fix } = await import('../src/lib/profile')
  const p = fresh()
  const k = topicKey(lessonTopic(3)!)
  const cue = grammarCue(course)
  enqueue(p, cue, now)
  save(p, (d) => {
    d.drafts['quiz:3:1'] = '1'
    logEvent(d, 'daily:d3-1', '语法', false, 8, 3, '练习', 0, now)
    mistake(
      d,
      { id: 'd3-1', skill: '语法', day: 3, prompt: '补一句', given: 'a', answer: 'b', why: '句型' },
      now,
    )
  })
  assert.equal(n(p, k).memory.reps, 1)
  assert.equal(n(p, k).first, 'miss')
  assert.deepEqual(n(p, k).origin, { source: 'course', day: 3, quiz: true })
  assert.equal(flashKey(p.cards['err:d3-1']), k)
  save(
    p,
    (d) => {
      d.drafts['quiz:3:1'] = '0'
      logEvent(d, 'daily:d3-1', '语法', true, 8, 3, '练习', 0, now + 1_000)
      fix(d, 'd3-1', now + 1_000)
      d.drafts['quiz:3:2'] = '0'
      logEvent(d, 'daily:d3-2', '听力', true, 8, 3, '练习', 0, now + 1_000)
    },
    now + 1_000,
  )
  assert.equal(n(p, k).memory.reps, 1)
  assert.equal(n(p, k).correct, 0)
  assert.equal(mastery(p, now).byType.listening.studied, 0)
  assert.equal(due(p, now + day).length, 1)
  const old = structuredClone(p)
  delete old.knowledge
  migrateKnowledge(old)
  assert.equal(n(old, k).first, 'miss')
  assert.equal(n(old, k).correct, 0)
  assert.equal(n(old, k).weak, true)
})

test('N1 加练首答、改正、读音与词卡准确共用同一词，缺失日期的旧答卷不补分', async () => {
  const { problem, record, readings, cueFor } = await import('../src/advanced/practice')
  const p = fresh()
  const word = readings[0]
  const cue = cueFor(word)
  const context = problem(word, false)
  const sound = problem(word, true)
  enqueue(p, cue, now)
  const k = flashKey(p.cards[cue.id])!
  save(p, (d) => record(d, context, word.alternatives[0]))
  save(p, (d) => record(d, context, word.term), now + 100)
  assert.equal(n(p, k).memory.reps, 1)
  assert.equal(n(p, k).weak, true)
  assert.equal(n(p, k).source, 'advanced')
  assert.equal(p.cards[cue.id].memory.reps, 0)
  save(p, (d) => record(d, sound, word.reading), now + day)
  assert.equal(n(p, k).memory.reps, 2)
  assert.equal(n(p, k).first, 'miss')
  assert.equal(n(p, k).last, 'correct')
  assert.equal(n(p, k).weak, false)
  const old = structuredClone(p)
  delete old.knowledge
  migrateKnowledge(old)
  assert.equal(old.knowledge, undefined)
})

test('跨章节重复投递按收据去重，第二季已归档练习可精准跳转，听力不可复考时不锁死今日', async () => {
  const { editionRoute } = await import('../src/knowledge/mastery')
  const p = fresh()
  const first = signal({ route: 'edition/society-01/g0' })
  assert.ok(applyKnowledge(p, first))
  assert.equal(editionRoute(n(p)), first.route)
  assert.ok(
    applyKnowledge(p, signal({ route: 'edition/business-03/w0', eventId: 'second', at: now + day })),
  )
  const copy = await restore(await backup(p, ''), '')
  assert.equal(applyKnowledge(copy, { ...first, at: now + 2 * day }), false)
  assert.deepEqual(n(copy).receipts, [first.eventId, 'second'])
  assert.equal(editionRoute(n(copy)), 'edition/business-03/w0')
  assert.equal(
    editionRoute({ ...n(copy), origin: { source: 'edition', route: 'edition/x/../../' } }),
    undefined,
  )
  const hearing = fresh()
  assert.ok(applyKnowledge(hearing, signal({ type: 'listening', id: '任务理解', label: '任务理解' })))
  assert.deepEqual(taskKinds(hearing, now + 10 * day), [])
  assert.deepEqual(taskKinds(copy, now + 20 * day), ['knowledge'])
})

test('自评困难只标记薄弱，不虚记看提示，重复学习不会冒充隔天检验', () => {
  const p = fresh()
  const cue = wordCue(bag.words[0], 1)
  enqueue(p, cue, now)
  save(p, (d) => reviewCard(d, cue.id, 2, 5, now))
  assert.equal(n(p).lastRating, 2)
  assert.equal(n(p).last, 'rated')
  assert.equal(n(p).weak, true)
  assert.equal(n(p).assisted, 0)
  assert.equal(n(p).correct, 0)
  assert.equal(n(p).memory.reps, 1)
})

test('不同原稿可合成三题小组，单篇不连考，跨页交稿后依次继续且不塞进新题', async () => {
  const { todaySchema } = await import('../src/today/schema')
  const p = fresh()
  for (let i = 0; i < 6; i++) {
    const route = 'edition/society-0' + (i < 2 ? 1 : i) + '/g' + (i % 2)
    assert.ok(
      applyKnowledge(
        p,
        signal({
          type: 'grammar',
          id: '测试句式' + i,
          label: '测试句式' + i,
          route,
          eventId: 'first:' + i,
          at: now + i,
        }),
      ),
    )
  }
  const at = now + day
  const before = JSON.stringify(p)
  let today = todayPlan(p, at)
  assert.equal(today.tasks.length, 1)
  assert.equal(JSON.stringify(p), before)
  const task = today.next!.task
  assert.equal(task.kind, 'knowledge')
  assert.equal(task.more?.length, 2)
  const refs = [task, ...task.more!]
  assert.deepEqual(
    refs.map((r) => r.id),
    [0, 2, 3].map((i) => knowledgeKey('grammar', '测试句式' + i)),
  )
  assert.equal(beginToday(p, at), true)
  assert.ok(todaySchema.safeParse(p.today).success)
  const duplicate = {
    ...p.today,
    tasks: [{ ...task, more: [{ id: task.id, reps: task.reps, due: task.due }] }],
  }
  assert.equal(todaySchema.safeParse(duplicate).success, false)
  for (const ref of refs) {
    today = todayPlan(p, at)
    assert.equal(today.next!.item?.id, ref.id)
    const node = n(p, ref.id)
    const source = node.origin
    assert.equal(source.source, 'edition')
    assert.ok(
      applyKnowledge(
        p,
        signal({
          type: 'grammar',
          id: node.label,
          label: node.label,
          route: source.route,
          eventId: 'second:' + node.label,
          at,
        }),
      ),
    )
  }
  assert.equal(todayPlan(p, at).complete, true)
  assert.equal(todayPlan(p, at).next, undefined)
})

test('成长记录支持按读音、来源和句型查找，知识点类型不匹配与伪造的稳定次数不能恢复', async () => {
  const { searchKnowledge } = await import('../src/knowledge/mastery')
  const p = fresh()
  const event = signal({ type: 'word', id: '障壁・しょうへき', label: '障壁' })
  assert.ok(applyKnowledge(p, event))
  const rows = mastery(p, now).rows
  assert.equal(searchKnowledge(rows, 'ショウヘキ').length, 1)
  assert.equal(searchKnowledge(rows, '障壁').length, 1)
  assert.equal(searchKnowledge(rows, '第二季').length, 1)
  assert.equal(searchKnowledge(rows, '障子').length, 0)
  const node = rows[0].node
  const valid = (copy: typeof node) =>
    knowledgeSchema.safeParse({ version: 1, nodes: { [rows[0].key]: copy } }).success
  assert.equal(valid({ ...node, type: 'grammar' }), false)
  assert.equal(valid({ ...node, streak: node.correct + 1 }), false)
  assert.equal(valid({ ...node, receipts: [event.eventId, event.eventId] }), false)
})

test('同一保存事务在同一时刻改变同一语法的两种题型，重放也不重复评分', () => {
  const p = fresh()
  const prev = structuredClone(p)
  const id = topicKey(lessonTopic(3)!)
  p.drafts['quiz:3:1'] = '0'
  logEvent(p, 'contrast:3', '语法', false, 6, 3, '练习', 0, now)
  logEvent(p, 'daily:d3-1', '语法', true, 8, 3, '练习', 0, now)
  reconcileKnowledge(prev, p, now)
  const saved = structuredClone(p.knowledge)
  assert.equal(n(p, id).memory.reps, 2)
  assert.equal(n(p, id).first, 'miss')
  reconcileKnowledge(prev, p, now)
  assert.deepEqual(p.knowledge, saved)
})

test('迁移旧今日清单时，早于清单开始的词袋证据不能冒充今天翻过这张卡', () => {
  const p = fresh()
  const cue = wordCue(bag.words[0], 1)
  const id = wordId(bag.words[0])
  enqueue(p, cue, now)
  const next = now + 3_600_000
  p.drafts[officeKey(1)] = JSON.stringify({
    sets: 1,
    ledger: {
      [id]: {
        visits: 1,
        at: next - day,
        first: false,
        mistakes: 1,
        retained: 0,
      },
    },
  })
  assert.ok(beginToday(p, now))
  assert.equal(todayPlan(p, now).next?.task.kind, 'cards')
  migrateKnowledge(p)
  assert.equal(todayPlan(p, now).done, 0)
  assert.equal(todayPlan(p, now).tasks[0].status, 'waiting')
  assert.equal(p.cards[cue.id].memory.reps, 0)
  const row = todayPlan(p, next).next!
  assert.equal(row.task.kind, 'cards')
  const ref = row.task.cards[0]
  assert.equal(ref.id, cue.id)
  assert.equal(ref.reps, 1)
  save(p, (d) => assert.ok(gradeToday(d, ref, 3, 4, next)), next)
  assert.ok(todayPlan(p, next).complete)
  assert.equal(n(p).memory.reps, 2)
  assert.equal(p.log.filter((e) => e.kind === '温习').length, 1)
})
