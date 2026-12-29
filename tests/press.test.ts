import { readRecord, removeRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { papers } from '../content/press'
import type { Issue } from '../content/press/types'
import { coaching } from '../content/repair'
import { packets } from '../content/trial'
import { readSources } from '../scripts/parse'
import { reservePaper } from '../scripts/reserve'
import { useLibrary } from '../src/lib/course'
import { reserves } from '../src/lib/editions'
import { normalize } from '../src/lib/japanese'
import { currentXp, diagnostics, finishStep, fresh, type Profile } from '../src/lib/profile'
import { newSitting, updateExam } from '../src/lib/seats'
import { backup, restore } from '../src/lib/storage'
import {
  articleKey,
  blankIssue,
  count,
  editIssue,
  firstDay,
  hours24,
  indexOfDay,
  issueKey,
  issueState,
  lastIssueKey,
  optionsFor,
  printed,
  readingOrder,
  readIssue,
  type PrintAction,
  type Side,
} from '../src/press/desk'
import { changeTrial, questions, trialKey } from '../src/trial/engine'

const start = Date.UTC(2026, 5, 1, 23, 59)
const sides = ['proof', 'news'] as const
const library = readSources()
const paper = papers[0]
const raw = (p: Profile, issue: Issue) => readRecord(p, issueKey(issue.day))
const saved = (p: Profile, issue = paper) => readIssue(raw(p, issue))
const answer = (value: number): PrintAction => ({ type: 'answer', value })
const correct = { type: 'correct' } as const
const advance = { type: 'advance' } as const

function act(p: Profile, issue: Issue, side: Side, n: number, action: PrintAction, at: number) {
  const before = raw(p, issue)
  assert.equal(
    editIssue(p, issue, before, side, n, action, at),
    true,
    [issue.day, side, n, action.type, at].join(' '),
  )
  assert.notEqual(raw(p, issue), before)
  assert.equal(p.drafts[lastIssueKey], String(issue.day))
  const s = saved(p, issue)
  assert.deepEqual(s, JSON.parse(raw(p, issue)!))
  return s
}

function solvePage(p: Profile, issue: Issue, side: Side, at: number) {
  for (const n of issue.notes.keys()) {
    act(p, issue, side, n, answer(0), at)
    act(p, issue, side, n, advance, at)
  }
}

test('61～100 课每期三张卡，120 个语法点和 240 组题干、选项均独立', () => {
  assert.deepEqual([firstDay, count], [61, 40])
  assert.deepEqual(
    papers.map((i) => i.day),
    Array.from({ length: 40 }, (_, i) => i + 61),
  )
  const quizzes = [
    ...library.courses.flatMap((c) => c.quiz),
    ...Object.values(library.papers).flat(),
    ...reserves.flatMap(reservePaper),
  ]
  const trials = packets.flatMap(questions)
  const reviews = Object.values(coaching)
    .flat()
    .filter((q) => 'context' in q)
  const prior = new Set(
    [
      ...library.courses.flatMap((c) => [c.japanese, c.grammar.example, ...c.listen.map((l) => l.jp)]),
      ...quizzes.flatMap((q) => [q.material, q.prompt]),
      ...trials.flatMap((q) => [q.passage, q.ask, ...(q.tape?.script.map(([, line]) => line) ?? [])]),
      ...reviews.flatMap((q) => [q.context, q.prompt]),
    ].map(normalize),
  )
  const optionsKey = (values: string[]) => values.map(normalize).sort().join('|')
  const priorChoices = new Set([
    ...quizzes.map((q) => optionsKey(q.answers)),
    ...trials.map((q) => optionsKey(q.options)),
    ...reviews.map((q) => optionsKey(q.choices)),
  ])
  const patterns = new Set<string>()
  const stems = new Set<string>()
  const texts = new Set<string>()
  const choices = new Set<string>()
  for (const { day, notes } of papers) {
    assert.ok(indexOfDay(day))
    assert.equal(notes.length, 3)
    for (const q of notes) {
      const ref = day + ' ' + q.pattern
      patterns.add(normalize(q.pattern))
      for (const text of [q.pattern, q.link, q.sense, ...q.proof, ...q.news]) {
        assert.ok(normalize(text) && text === text.trim(), ref)
      }
      assert.match(q.proof[0], /^[^＿_]*＿＿[^＿_]*$/u, ref)
      assert.equal(printed(q), q.proof[0].split('＿＿').join(q.proof[1]), ref)
      for (const side of sides) {
        const row = q[side]
        assert.equal(row.length, 5, ref)
        const options = row.slice(1, 4)
        assert.equal(new Set(options.map(normalize)).size, 3, ref)
        assert.match(row[0], /\p{Script=Hiragana}/u, ref)
        assert.match(row[4], /\p{Script=Han}/u, ref)
        if (side === 'news') for (const option of options) assert.match(option, /\p{Script=Han}/u, ref)
        const text = side === 'proof' ? printed(q) : row[0]
        assert.doesNotMatch(text, /[＿_]/u, ref)
        assert.ok(!prior.has(normalize(row[0])) && !prior.has(normalize(text)), ref)
        assert.ok(!priorChoices.has(optionsKey(options)), ref)
        stems.add(normalize(row[0]))
        texts.add(normalize(text))
        choices.add(optionsKey(options))
      }
    }
  }
  assert.deepEqual([patterns.size, stems.size, texts.size, choices.size], [120, 240, 240, 240])
})

test('每题两面各覆盖六种排列、九种正解位置组合，同一存档刷新顺序稳定', () => {
  const sequences = new Set<string>()
  for (const { day, notes } of papers) {
    for (const [n, note] of notes.entries()) {
      const pairs = new Set<string>()
      const orders = { proof: [] as string[], news: [] as string[] }
      for (let seed = 1; seed <= 128; seed++) {
        const positions = sides.map((side) => {
          const order = optionsFor(seed, day, n, side)
          assert.deepEqual([...order].sort(), [0, 1, 2])
          assert.deepEqual(optionsFor(seed, day, n, side), order)
          orders[side].push(order.join(''))
          return order.indexOf(0)
        })
        pairs.add(positions.join(''))
      }
      assert.equal(pairs.size, 9, note.pattern)
      for (const side of sides) {
        assert.equal(new Set(orders[side]).size, 6, note.pattern + ' ' + side)
        sequences.add(orders[side].join(''))
      }
    }
  }
  assert.equal(sequences.size, 240)
})

test('同一存档逐一完成 40 期两面，按显示内容作答，订正两次也保留首答与时间', async () => {
  const p = fresh()
  p.created = start
  let now = start
  const expected = structuredClone(papers)
  for (const side of sides) {
    if (side === 'news') now += hours24
    for (const issue of papers) {
      for (const [n, q] of issue.notes.entries()) {
        const order = optionsFor(p.created, issue.day, n, side)
        const labels = order.map((i) => q[side][i + 1])
        const first = (issue.day + n + (side === 'news' ? 1 : 0)) % 3
        const tries = first === 0 ? [0] : [first, 3 - first, 0]
        const at = now
        for (const [i, value] of tries.entries()) {
          const pos = labels.indexOf(q[side][value + 1])
          const state = act(p, issue, side, n, answer(order[pos]), now++)
          assert.deepEqual(state[side].active, { first, at, last: value, tries: i + 1 })
          assert.equal(issueState(state, now).review, true)
          if (value !== 0) {
            const retry = act(p, issue, side, n, correct, now++)
            assert.deepEqual(retry[side].active, { first, at, tries: i + 1 })
            assert.equal(issueState(retry, now).review, false)
          }
        }
        const done = act(p, issue, side, n, advance, now++)
        assert.deepEqual(done[side].done[n], { first, at, last: 0, tries: tries.length })
        assert.equal(done[side].active, undefined)
        assert.equal(done[side].done.length, n + 1)
        assert.equal(p.awards[articleKey(issue.day, n) + ':' + side], 3)
        assert.equal(issueState(done, now).complete, side === 'news' && n === 2)
      }
    }
    const order = readingOrder(p, now)
    assert.equal(order.printed, 40)
    assert.deepEqual([order.answerCount, order.firstHits], [120, 40])
    assert.deepEqual([order.freshCount, order.freshHits], side === 'news' ? [120, 40] : [0, 0])
    assert.equal(order.newDay, undefined)
    assert.equal(order.due.length, 0)
    if (side === 'proof') assert.equal(readingOrder(p, now + hours24).due.length, 40)
  }
  assert.deepEqual(papers, expected)
  assert.equal(p.log.length, 240)
  assert.equal(currentXp(p), 720)
  assert.deepEqual(readingOrder(await restore(await backup(p, ''), ''), now), readingOrder(p, now))
})

test('不抢答、不越题、过期页面和重复点击均无副作用，同一题不能重刷首答', () => {
  const p = fresh()
  function reject(side: Side, n: number, action: PrintAction, version = { raw: raw(p, paper) }) {
    const copy = structuredClone(p)
    assert.equal(editIssue(p, paper, version.raw, side, n, action, start), false)
    assert.deepEqual(p, copy)
  }
  reject('news', 0, answer(0))
  reject('proof', 1, answer(0))
  reject('proof', 0, advance)
  reject('proof', 0, correct)
  const empty = { raw: raw(p, paper) }
  act(p, paper, 'proof', 0, answer(1), start)
  reject('proof', 0, answer(0))
  reject('proof', 0, advance)
  const wrong = { raw: raw(p, paper) }
  act(p, paper, 'proof', 0, correct, start)
  reject('proof', 0, correct)
  reject('proof', 0, answer(0), empty)
  reject('proof', 0, answer(0), wrong)
  const retry = { raw: raw(p, paper) }
  act(p, paper, 'proof', 0, answer(2), start)
  act(p, paper, 'proof', 0, correct, start)
  reject('proof', 0, answer(0), retry)
  act(p, paper, 'proof', 0, answer(0), start)
  reject('proof', 0, correct)
  reject('proof', 0, answer(1))
  assert.equal(currentXp(p), 0)
  const right = { raw: raw(p, paper) }
  act(p, paper, 'proof', 0, advance, start)
  reject('proof', 0, advance, right)
  reject('proof', 0, advance)
  reject('proof', 0, answer(0))
  assert.equal(currentXp(p), 3)
  assert.equal(readingOrder(p, start).firstHits, 0)
})

test('出刊时刻取最终确认，经过午夜仍须等满 24 小时，完成后不能重答领奖', () => {
  const p = fresh()
  assert.equal(hours24, 86_400_000)
  const publish = start + 30_000
  for (const n of paper.notes.keys()) {
    const s = act(p, paper, 'proof', n, answer(0), start + n)
    assert.equal(s.published, undefined)
    assert.equal(issueState(s, start + 2 * hours24).available, false)
    act(p, paper, 'proof', n, advance, n === 2 ? publish : start + n)
  }
  const due = publish + hours24
  assert.equal(saved(p).published, publish)
  assert.equal(issueState(saved(p), publish).due, due)
  const copy = structuredClone(p)
  for (const t of [start, publish, start + hours24, due - 1]) {
    assert.equal(issueState(saved(p), t).available, false)
    assert.equal(editIssue(p, paper, raw(p, paper), 'news', 0, answer(0), t), false)
  }
  assert.deepEqual(p, copy)
  assert.equal(issueState(saved(p), due).available, true)
  solvePage(p, paper, 'news', due)
  const final = structuredClone(p)
  for (const side of sides)
    for (const n of paper.notes.keys()) {
      for (const action of [answer(0), correct, advance]) {
        assert.equal(editIssue(p, paper, raw(p, paper), side, n, action, due + hours24), false)
      }
    }
  assert.deepEqual(p, final)
  assert.equal(currentXp(p), 18)
})

test('回拨不能提前出刊，已开启的次日题可继续订正并完成，重载也不回锁', async () => {
  const p = fresh()
  for (const n of paper.notes.keys()) {
    act(p, paper, 'proof', n, answer(0), start - n)
    act(p, paper, 'proof', n, advance, start - n - 1)
  }
  assert.equal(saved(p).published, start)
  const due = start + hours24
  assert.equal(editIssue(p, paper, raw(p, paper), 'news', 0, answer(1), due - 1), false)
  act(p, paper, 'news', 0, answer(1), due + 10)
  act(p, paper, 'news', 0, correct, start)
  const next = await restore(await backup(p, ''), '')
  assert.ok(issueState(saved(next), start).available)
  for (const n of paper.notes.keys()) {
    act(next, paper, 'news', n, answer(0), start)
    act(next, paper, 'news', n, advance, start)
  }
  const result = saved(next)
  assert.deepEqual(result.news.done[0], { at: due + 10, first: 1, last: 0, tries: 2 })
  assert.ok(result.news.done.every((a) => a.at >= due))
  assert.equal(issueState(result, start).complete, true)
  assert.equal(readingOrder(next, start).freshHits, 2)
})

test('多期断点优先恢复最后编辑的题，随后按出刊时间而非课号回访，再推荐未读期', async () => {
  const p = fresh()
  const [a, b, c, d] = papers
  assert.equal(readingOrder(p, start).suggested.day, a.day)
  solvePage(p, c, 'proof', start)
  solvePage(p, b, 'proof', start + 1)
  const now = start + hours24 + 1
  assert.deepEqual(
    readingOrder(p, now).due.map((v) => v.day),
    [c.day, b.day],
  )
  assert.equal(readingOrder(p, now).suggested.day, c.day)
  act(p, a, 'proof', 0, answer(0), now)
  act(p, d, 'proof', 0, answer(2), now)
  const next = await restore(await backup(p, ''), '')
  const last = readingOrder(next, now).suggested
  assert.deepEqual([last.day, last.n, last.review, last.page.active?.last], [d.day, 0, true, 2])
  act(next, d, 'proof', 0, correct, now)
  const retry = readingOrder(next, now).suggested
  assert.deepEqual([retry.day, retry.n, retry.review, retry.page.active?.first], [d.day, 0, false, 2])
  solvePage(next, d, 'proof', now)
  assert.equal(readingOrder(next, now).suggested.day, a.day)
  act(next, a, 'proof', 0, advance, now)
  for (const n of [1, 2]) {
    act(next, a, 'proof', n, answer(0), now)
    act(next, a, 'proof', n, advance, now)
  }
  for (const issue of [c, b]) {
    assert.equal(readingOrder(next, now).suggested.day, issue.day)
    solvePage(next, issue, 'news', now)
  }
  assert.equal(readingOrder(next, now).suggested.day, papers[4].day)
})

test('非法期号、缺题、选项和时间直接拒绝，不能创建草稿或写入奖励', () => {
  const p = fresh(),
    before = structuredClone(p)
  for (const day of [60, 101, 61.1, NaN, Infinity]) {
    assert.equal(indexOfDay(day), false)
    assert.equal(editIssue(p, { ...paper, day }, undefined, 'proof', 0, answer(0), start), false)
  }
  for (const notes of [paper.notes.slice(1), [...paper.notes, paper.notes[0]]]) {
    assert.equal(editIssue(p, { ...paper, notes }, undefined, 'proof', 0, answer(0), start), false)
  }
  for (const i of [-1, 0.5, 3, NaN, Infinity]) {
    assert.equal(editIssue(p, paper, undefined, 'proof', i, answer(0), start), false)
    assert.equal(editIssue(p, paper, undefined, 'proof', 0, answer(i), start), false)
  }
  for (const at of [-1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.equal(editIssue(p, paper, undefined, 'proof', 0, answer(0), at), false)
  }
  assert.deepEqual(p, before)
})

test('损坏或不可能的校样只影响本期，伪订正和未到期记录不能虚增成绩', () => {
  const p = fresh()
  solvePage(p, papers[1], 'proof', start)
  const second = raw(p, papers[1])
  const hit = { first: 0, last: 0, tries: 1, at: start }
  const done = [hit, hit, hit]
  const invalid = [
    ...[
      { tries: 0 },
      { tries: 1000 },
      { at: -1 },
      { first: 3 },
      { last: 1 },
      { tries: 2 },
      { first: 1, last: 0 },
      { first: 1, last: 2 },
    ].map((change) => ({ proof: { done: [], active: { ...hit, ...change } }, news: { done: [] } })),
    { proof: { done: [{ ...hit, first: 1, last: 1 }] }, news: { done: [] } },
    { proof: { done: [{ ...hit, first: 1 }] }, news: { done: [] } },
    { proof: { done: [...done, hit] }, news: { done: [] }, published: start },
    { proof: { done, active: hit }, news: { done: [] }, published: start },
    { proof: { done }, news: { done: [] } },
    { proof: { done }, news: { done: [] }, published: start - 1 },
    { ...blankIssue(), published: start },
    { proof: { done: [] }, news: { done: [], active: hit } },
    { proof: { done }, news: { done: [{ ...hit, at: start + hours24 - 1 }] }, published: start },
  ]
  for (const bad of ['{', 'null', '[]', ...invalid.map((s) => JSON.stringify(s))]) {
    p.drafts[issueKey(paper.day)] = bad
    assert.deepEqual(saved(p), blankIssue(), bad)
    const order = readingOrder(p, start)
    assert.deepEqual([order.printed, order.answerCount, order.firstHits, order.freshCount], [1, 3, 3, 0])
    assert.equal(raw(p, papers[1]), second)
    assert.equal(raw(p, paper), bad)
  }
})

test('编辑和改错只记独立过关奖励，不改课程、复习卡、错题、模考、短卷或诊断', () => {
  useLibrary(library)
  const p = fresh()
  p.day = paper.day
  finishStep(p, library.courses[paper.day - 1], '新知')
  p.drafts['quiz:61:0'] = '2'
  p.attempts.N1 = newSitting('N1', false, start)
  p.attempts.N1.answers.fill(0)
  p.attempts.N1.answers[0] = 1
  updateExam(p, 'N1', start)
  p.attempts.N1 = newSitting('N1', true, start)
  const packet = packets[0]
  assert.equal(changeTrial(p, packet, undefined, { type: 'start', seed: 19 }, start), true)
  assert.ok(readRecord(p, trialKey(packet.id)) && p.scores.length && Object.keys(p.mistakes).length)
  const before = structuredClone(p)
  for (const side of sides) {
    const at = side === 'proof' ? start : start + hours24
    act(p, paper, side, 0, answer(1), at)
    act(p, paper, side, 0, correct, at)
    solvePage(p, paper, side, at)
  }
  assert.deepEqual(diagnostics(p), diagnostics(before))
  assert.equal(currentXp(p) - currentXp(before), 18)
  const added = p.log.slice(before.log.length)
  assert.equal(added.length, 6)
  for (const e of added) {
    assert.equal(e.kind, '过关')
    assert.equal(e.xp, 3)
    assert.match(e.id, /^press:61:[0-2]:(proof|news)$/)
    delete p.awards[e.id]
  }
  p.log.length = before.log.length
  removeRecord(p, issueKey(paper.day))
  delete p.drafts[lastIssueKey]
  assert.deepEqual(p, before)
})
