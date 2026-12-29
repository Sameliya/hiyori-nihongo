import { readRecord, removeRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { packets } from '../content/trial'
import { readSources } from '../scripts/parse'
import { currentXp, fresh, profileSchema } from '../src/lib/profile'
import {
  assisted,
  changeTrial,
  duration,
  listeningCounts,
  oneListen,
  order,
  questions,
  readTrial,
  score,
  tapeCount,
  tapeKey,
  totalCount,
  trialKey,
  update,
  writtenCount,
  type Decision,
  type Trial,
} from '../src/trial/engine'
import {
  changeRepair,
  repairKey,
  repairPath,
  repairSession,
  repairSummary,
  repairTargets,
  type PracticeAction,
} from '../src/trial/repair'

const start = Date.UTC(2026, 5, 1)
const begin = () => update(undefined, { type: 'start', seed: 127 }, start)!
const restore = (s: Trial) => readTrial(JSON.stringify(s))!
const normalize = (s: string) => s.normalize('NFKC').replace(/[\p{P}\s]/gu, '')
const library = readSources()
const oldQuestions = [...library.courses.flatMap((c) => c.quiz), ...Object.values(library.papers).flat()]
const packet = packets[0]
const docs = questions(packet)

test('六套短卷各有 8 道语言知识、3 篇双题阅读、6 道听力，每题四个不同选项', () => {
  assert.equal(packets.length, 6)
  assert.deepEqual([totalCount, writtenCount, tapeCount], [20, 14, 6])
  const keys = new Set<string>()
  const stems = new Set<string>()
  const choices = new Set<string>()
  const oldChoices = new Set(oldQuestions.map((q) => q.answers.map(normalize).sort().join('|')))
  const oldPrompts = new Set(oldQuestions.map((q) => normalize(q.prompt)))
  for (const t of packets) {
    assert.ok(t.id && t.name.trim())
    keys.add(trialKey(t.id))
    assert.deepEqual(
      t.language.map((q) => q.kind).sort(),
      ['読み', '語彙', '言い換え', '用法', '文法', '文法', '文法', '文脈'].sort(),
    )
    assert.deepEqual(t.reading.map((r) => r.kind).sort(), ['論説', '比較', '情報'].sort())
    assert.deepEqual(
      t.listening.map((q) => q.kind).sort(),
      ['課題', '要点', '概要', '応答', '応答', '統合'].sort(),
    )
    const qs = questions(t)
    assert.equal(qs.length, totalCount)
    for (const [group, r] of t.reading.entries()) {
      const pair = qs.filter((q) => q.part === '阅读' && q.group === group)
      assert.equal(pair.length, 2)
      assert.ok(pair.every((q) => q.passage === r.text && q.kind === r.kind))
      assert.deepEqual(
        pair.map((q) => q.ask),
        r.items.map((q) => q.ask),
      )
    }
    for (const [i, q] of qs.entries()) {
      const ref = t.id + ' ' + (i + 1)
      assert.equal(q.part, i < t.language.length ? '语言知识' : i < writtenCount ? '阅读' : '听力', ref)
      const material = q.tape ? q.tape.script.map(([, line]) => line).join('') : q.passage
      assert.ok(normalize(material) && normalize(q.ask) && normalize(q.why), ref)
      assert.equal(q.options.length, 4, ref)
      const options = q.options.map(normalize)
      assert.ok(options.every(Boolean), ref)
      assert.equal(new Set(options).size, 4, ref)
      assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < options.length, ref)
      stems.add(normalize(material) + '|' + normalize(q.ask))
      if (q.part === '语言知识') assert.ok(!oldPrompts.has(normalize(material)), ref)
      const key = options.sort().join('|')
      assert.ok(!oldChoices.has(key), ref)
      choices.add(key)
    }
  }
  assert.equal(keys.size, 6)
  assert.equal(stems.size, 120)
  assert.equal(choices.size, 120)
})

test('18 组阅读和 36 段听力互不复用，也没有照搬百课和五套模考材料', () => {
  const { courses, papers } = library
  assert.equal(courses.length, 100)
  assert.equal(Object.keys(papers).length, 5)
  const bank = [
    ...courses.flatMap((c) => [
      c.japanese,
      c.listen.map((l) => l.jp).join(''),
      ...c.listen.map((l) => l.jp),
    ]),
    ...oldQuestions.map((q) => q.material),
  ]
    .map(normalize)
    .filter(Boolean)
  const added: string[] = []
  for (const t of packets) {
    const materials = [
      ...t.reading.map((r) => r.text),
      ...t.listening.map((q) => q.script.map(([, text]) => text).join('')),
    ]
    for (const text of materials.map(normalize)) {
      const duplicate = (old: string) => old.includes(text) || (old.length >= 20 && text.includes(old))
      assert.ok(!bank.some(duplicate) && !added.some(duplicate), t.id + ' ' + text.slice(0, 30))
      added.push(text)
    }
  }
  assert.equal(added.length, 54)
})

test('36 段听力按角色、题干和录音索引核对，口述选项始终跟随音轨', () => {
  const base = 'public/trial-voice/'
  const audio = JSON.parse(readFileSync(base + 'index.json', 'utf8')) as Record<string, [number, number]>
  const scripts = JSON.parse(readFileSync(base + 'texts.json', 'utf8'))
  const keys = new Set<string>()
  for (const t of packets) {
    for (const [position, q] of questions(t).entries()) {
      const layouts = new Set<string>()
      for (const seed of [0, 41, 782, 9001, 0x7fffffff]) {
        const indices = order(q, seed, position)
        assert.deepEqual(indices, order(q, seed, position))
        assert.deepEqual(
          [...indices].sort(),
          q.options.map((_, i) => i),
        )
        layouts.add(indices.join())
        if (q.kind === '応答')
          assert.deepEqual(
            indices.map((n) => q.options[n]),
            scripts[tapeKey(t.id, q.group)].options,
          )
      }
      if (q.kind !== '応答') assert.ok(layouts.size > 1)
      if (q.part !== '听力') continue
      const key = tapeKey(t.id, q.group)
      keys.add(key)
      assert.deepEqual(q.tape, t.listening[position - writtenCount])
      const script = q.tape!.script
      assert.deepEqual(scripts[key].script, script)
      assert.equal(scripts[key].ask, q.ask)
      const voices = script.map(([voice]) => voice)
      if (q.kind === '応答') {
        assert.equal(voices.length, 1)
        assert.ok(['A', 'B'].includes(voices[0]))
      } else if (q.kind === '概要') assert.deepEqual(voices, ['narrator'])
      else assert.deepEqual(new Set(voices), new Set(['A', 'B']))
      for (const [, line] of script) assert.ok(line.trim() && !/^[ABＡＢ][:：]/.test(line), key)
    }
  }
  assert.equal(keys.size, 36)
  assert.deepEqual(new Set(Object.keys(audio)), keys)
  assert.deepEqual(new Set(Object.keys(scripts)), keys)
  let end = 0
  for (const [offset, size] of Object.values(audio).sort(([a], [b]) => a - b)) {
    assert.equal(offset, end)
    assert.ok(Number.isSafeInteger(size) && size > 0)
    end += size
  }
  assert.equal(end, statSync(base + 'data.pack').size)
})

test('六套卷按原题索引计分，选项换位后仍能正确区分满分、全错和空卷', () => {
  for (const t of packets) {
    const qs = questions(t)
    for (const correct of [true, false]) {
      let s = begin()
      assert.equal(score(qs, s.current).answered, 0)
      assert.equal(score(qs, s.current).total, 0)
      for (const [i, q] of qs.entries()) {
        if (i === writtenCount) {
          s = update(s, { type: 'submit' }, start)!
          s = update(s, { type: 'listen' }, start)!
        }
        s = update(s, { type: 'move', value: i }, start)!
        if (q.tape) {
          s = update(s, { type: 'play' }, start)!
          s = update(s, { type: 'ended' }, start)!
        }
        const displayed = order(q, s.current.seed, i)
        const value = displayed.find((j) => (q.options[j] === q.options[q.correct]) === correct)!
        s = update(s, { type: 'pick', value }, start)!
      }
      const saved = restore(update(s, { type: 'finish' }, start)!)
      const report = score(qs, saved.first!)
      assert.deepEqual(report.sections, correct ? [8, 6, 6] : [0, 0, 0])
      assert.deepEqual(report.checks, Array(totalCount).fill(correct))
      assert.equal(report.answered, totalCount)
      assert.equal(report.independent, correct ? tapeCount : 0)
      assert.equal(report.assistedCount, 0)
    }
  }
})

test('刷新后笔试仍按原起点倒计时，到点冻结作答，休息后只能进入听力', () => {
  assert.equal(duration, 18 * 60_000)
  const deadline = start + duration
  let s = begin()
  s = update(s, { type: 'move', value: writtenCount - 1 }, start + 1000)!
  s = update(s, { type: 'flag' }, start + 2000)!
  s = restore(update(s, { type: 'pick', value: 2 }, deadline - 1)!)
  assert.equal(s.current.begin, start)
  assert.equal(s.current.flags.at(-1), true)
  assert.equal(update(s, { type: 'expire' }, deadline - 1), s)
  for (const action of [{ type: 'expire' }, { type: 'pick', value: 1 }, { type: 'submit' }] as const) {
    const frozen = restore(update(s, action, action.type === 'pick' ? deadline : deadline + 120000)!)
    assert.equal(frozen.current.phase, 'pause')
    assert.equal(frozen.current.writtenAt, deadline)
    assert.equal(frozen.current.timedOut, true)
    assert.deepEqual(frozen.current.marks, s.current.marks)
    assert.equal(update(frozen, { type: 'pick', value: 0 }, deadline), frozen)
    assert.equal(update(frozen, { type: 'start', seed: 0 }, deadline), frozen)
    const listening = restore(update(frozen, { type: 'listen' }, deadline + duration)!)
    assert.equal(listening.current.index, writtenCount)
    assert.equal(listening.current.phase, 'listening')
    assert.equal(update(listening, { type: 'move', value: 0 }, deadline + duration), listening)
  }
})

test('种子、选项和题号必须是范围内的整数，阶段外操作不改变记录', () => {
  const writing = begin()
  const pause = update(writing, { type: 'submit' }, start + 5000)!
  const listening = update(pause, { type: 'listen' }, start + 7000)!
  const done = update(listening, { type: 'finish' }, start + 8000)!
  for (const now of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.equal(update(undefined, { type: 'start', seed: 1 }, now), undefined)
    assert.equal(update(writing, { type: 'submit' }, now), writing)
    assert.equal(update(listening, { type: 'finish' }, now), listening)
  }
  for (const value of [-1, 0.5, Infinity, NaN, 0x80000000]) {
    assert.equal(update(undefined, { type: 'start', seed: value }, start), undefined)
    assert.equal(update(done, { type: 'start', seed: value }, start), done)
  }
  for (const value of [-1, 0.5, Infinity, NaN, 4, totalCount])
    assert.equal(update(writing, { type: 'pick', value }, start), writing)
  for (const value of [-1, 0.5, Infinity, NaN, writtenCount, totalCount])
    assert.equal(update(writing, { type: 'move', value }, start), writing)
  for (const value of [0, writtenCount - 1, writtenCount + 0.5, totalCount, Infinity, NaN])
    assert.equal(update(listening, { type: 'move', value }, start), listening)
  for (const type of ['listen', 'finish', 'play', 'ended', 'read'] as const)
    assert.equal(update(writing, { type }, start), writing)
  for (const type of ['flag', 'play', 'ended', 'read', 'finish', 'submit'] as const)
    assert.equal(update(pause, { type }, start), pause)
  for (const type of ['flag', 'submit', 'listen', 'ended'] as const)
    assert.equal(update(listening, { type }, start), listening)
  assert.equal(update(undefined, { type: 'submit' }, start), undefined)
  assert.equal(update(done, { type: 'finish' }, start), done)
  assert.equal(update(done, { type: 'pick', value: 1 }, start), done)
})

test('只听一遍、重播、看原文、听完后看原文、答错和未听完逐题区分', () => {
  const pause = update(begin(), { type: 'submit' }, start)!
  let s = update(pause, { type: 'listen' }, start)!
  const send = (action: Decision) => {
    s = restore(update(s, action, start)!)
  }
  for (let group = 0; group < tapeCount; group++) {
    const i = writtenCount + group
    send({ type: 'move', value: i })
    const value = docs[i].correct
    assert.equal(update(s, { type: 'pick', value }, start), s)
    if (group === 2) send({ type: 'read' })
    else {
      send({ type: 'play' })
      assert.equal(update(s, { type: 'pick', value }, start), s)
      if (group === 5) continue
      send({ type: 'ended' })
      assert.equal(update(s, { type: 'ended' }, start), s)
    }
    send({ type: 'pick', value: group === 4 ? (value + 1) % 4 : value })
    // Revealing the transcript or replaying after an answer still counts as assistance.
    if (group === 1) send({ type: 'play' })
    if (group === 3) send({ type: 'read' })
  }
  send({ type: 'finish' })
  const a = s.first!
  const report = score(docs, a)
  assert.deepEqual(
    a.played.map((_, i) => oneListen(a, i)),
    [true, false, false, false, true, false],
  )
  assert.deepEqual(
    a.played.map((_, i) => assisted(a, i)),
    [false, true, true, true, false, false],
  )
  assert.deepEqual(report.sections, [0, 0, 4])
  assert.equal(report.answered, 5)
  assert.equal(report.assistedCount, 3)
  assert.equal(report.independent, 1)
  assert.deepEqual(listeningCounts([a]), { once: 2, replay: 1, transcript: 2, blank: 1 })
})

test('跨标签旧答题、旧音频结束和重复交卷均不生效，重练保留首卷及其简报', () => {
  const p = fresh()
  const key = trialKey(packet.id)
  let now = start
  function send(action: Decision) {
    assert.ok(changeTrial(p, packet, readRecord(p, key), action, now++), action.type)
  }
  const stale = (raw: string | undefined, action: Decision) => {
    const before = structuredClone(p)
    assert.equal(changeTrial(p, packet, raw, action, now++), false)
    assert.deepEqual(p, before)
  }
  function run(repeat: boolean) {
    send({ type: 'start', seed: repeat ? 991 : 31 })
    const initial = readRecord(p, key)
    let priorPlay: string | undefined
    stale(undefined, { type: 'start', seed: 123 })
    for (const [i, q] of docs.entries()) {
      if (i === writtenCount) {
        send({ type: 'submit' })
        send({ type: 'listen' })
      } else if (i > 0) send({ type: 'move', value: i })
      if (q.tape) {
        if (!repeat && !q.group) send({ type: 'read' })
        else {
          send({ type: 'play' })
          if (priorPlay) stale(priorPlay, { type: 'ended' })
          priorPlay = readRecord(p, key)
          send({ type: 'ended' })
        }
      }
      send({ type: 'pick', value: !repeat && !i ? (q.correct + 1) % 4 : q.correct })
      if (!i) stale(initial, { type: 'pick', value: (q.correct + 2) % 4 })
    }
    const last = readRecord(p, key)
    send({ type: 'finish' })
    stale(last, { type: 'finish' })
    stale(readRecord(p, key), { type: 'finish' })
    return readTrial(readRecord(profileSchema.parse(JSON.parse(JSON.stringify(p))), key))!
  }
  const first = run(false)
  assert.equal(first.rounds, 1)
  assert.deepEqual(first.current, first.first)
  assert.deepEqual(first.firstStats?.sections, [7, 6, 6])
  assert.equal(first.firstStats?.independent, 5)
  assert.equal(first.firstStats?.assistedCount, 1)
  assert.ok(currentXp(p) > 0)
  const awarded = structuredClone(p.log)
  const second = run(true)
  assert.equal(second.rounds, 2)
  assert.equal(score(docs, second.current).total, totalCount)
  assert.equal(score(docs, second.current).independent, tapeCount)
  assert.deepEqual(second.first, first.first)
  assert.deepEqual(second.firstStats, first.firstStats)
  assert.deepEqual(p.log, awarded)
  assert.deepEqual([p.scores, p.attempts, p.mistakes, p.cards], [[], {}, {}, {}])
  assert.equal(readRecord(p, trialKey(packets[1].id)), undefined)
})

test('空卷保留首轮暴露记录但不发奖，旧档缺少简报仍可读取', () => {
  const p = fresh()
  const key = trialKey(packet.id)
  for (const action of [
    { type: 'start', seed: 0 },
    { type: 'submit' },
    { type: 'listen' },
    { type: 'finish' },
  ] as const)
    assert.ok(changeTrial(p, packet, readRecord(p, key), action, start))
  const h = readTrial(readRecord(p, key))!
  assert.equal(h.rounds, 1)
  assert.equal(score(docs, h.first!).answered, 0)
  assert.equal(currentXp(p), 0)
  assert.deepEqual(h.firstStats?.sections, [0, 0, 0])
  delete h.firstStats
  assert.deepEqual(restore(h), h)
})

test('首卷简报即使每项都在数值范围内，也必须有对应答卷、作答题数和听力记录', () => {
  const writing = begin()
  let s = writing
  for (const action of [
    { type: 'submit' },
    { type: 'listen' },
    { type: 'play' },
    { type: 'ended' },
    { type: 'pick', value: docs[writtenCount].correct },
    { type: 'move', value: writtenCount + 1 },
    { type: 'read' },
    { type: 'pick', value: docs[writtenCount + 1].correct },
    { type: 'finish' },
  ] as const)
    s = update(s, action, start)!
  const stats = { sections: [0, 0, 2], independent: 1, assistedCount: 1 }
  assert.deepEqual(readTrial(JSON.stringify({ ...s, firstStats: stats }))?.firstStats, stats)
  const zero = { sections: [0, 0, 0], independent: 0, assistedCount: 0 }
  assert.equal(readTrial(JSON.stringify({ ...writing, firstStats: zero })), null)
  for (const invalid of [
    { sections: [0, 0, 0] }, // 独立答对数大于听力答对数
    { sections: [1, 0, 2] }, // 未作答的分项却有分
    { sections: [0, 1, 2] },
    { assistedCount: 0 }, // 漏记一次查看听稿
    { independent: 0 }, // 两道答对题最多一道用过辅助
    { independent: 2 }, // 只有一道题独立听答
    { independent: 2, sections: [0, 0, 3] }, // 只作答了两题
  ]) {
    const raw = JSON.stringify({ ...s, firstStats: { ...stats, ...invalid } })
    assert.equal(readTrial(raw), null, JSON.stringify(invalid))
  }
  const aided = { ...s.first!, shown: Array(tapeCount).fill(true) }
  const allShown = {
    ...s,
    first: aided,
    current: aided,
    firstStats: { ...stats, assistedCount: tapeCount },
  }
  assert.equal(readTrial(JSON.stringify(allShown)), null)
  const partlyBlank = structuredClone(s.first!)
  partlyBlank.marks[writtenCount + 1] = -1
  const inaccurate = {
    ...s,
    first: partlyBlank,
    current: partlyBlank,
    firstStats: { ...stats, sections: [0, 0, 1], independent: 0 },
  }
  assert.equal(readTrial(JSON.stringify(inaccurate)), null)
})

test('损坏记录与未开卷分开处理，拒绝用旧操作或新开卷覆盖损坏原文', () => {
  const writing = begin()
  const pause = update(writing, { type: 'submit' }, start + 5)!
  const listening = update(pause, { type: 'listen' }, start + 10)!
  const result = update(listening, { type: 'finish' }, start + 15)!
  const bad = (h: Trial, fields: Partial<Trial['current']>) => ({
    ...h,
    current: { ...h.current, ...fields },
  })
  const marks = [...writing.current.marks]
  marks[writtenCount] = 0
  const heard = [...listening.current.heard]
  heard[0] = true
  const broken = [
    {},
    null,
    [],
    { ...writing, rounds: 1 },
    { ...result, first: undefined },
    { ...result, first: writing.current },
    { ...result, rounds: 1000 },
    { ...result, firstStats: { sections: [9, 6, 6], independent: 6, assistedCount: 0 } },
    bad(writing, { index: writtenCount }),
    bad(writing, { timedOut: true }),
    bad(writing, { seed: -1 }),
    bad(writing, { flags: [] }),
    bad(writing, { marks }),
    bad(writing, { marks: Array(totalCount).fill(4) }),
    bad(writing, { writtenAt: start }),
    bad(pause, { index: writtenCount }),
    bad(pause, { timedOut: true }),
    bad(pause, { writtenAt: start - 1 }),
    bad(pause, { writtenAt: start + duration + 1 }),
    bad(pause, { shown: Array(tapeCount).fill(true) }),
    bad(listening, { played: [] }),
    bad(listening, { index: totalCount }),
    bad(listening, { index: 0 }),
    bad(listening, { marks }),
    bad(listening, { heard }),
    bad(listening, { ended: start + 10 }),
    bad(result, { ended: start }),
    bad(result, { index: 0 }),
  ]
  const p = fresh()
  const key = trialKey(packet.id)
  assert.equal(readTrial(undefined), undefined)
  for (const raw of ['', '{', ...broken.map((h) => JSON.stringify(h))]) {
    p.drafts[key] = raw
    assert.equal(readTrial(raw), null, raw)
    assert.equal(changeTrial(p, packet, raw, { type: 'start', seed: 1 }, start), false)
    assert.equal(readRecord(p, key), raw)
  }
  assert.deepEqual(p.log, [])
})

function submitted(wrong: number[], blank: number[], aided: number[]) {
  const p = fresh()
  function send(action: Decision) {
    assert.ok(changeTrial(p, packet, readRecord(p, trialKey(packet.id)), action, start), action.type)
  }
  send({ type: 'start', seed: 495 })
  for (const [i, q] of docs.entries()) {
    if (i === writtenCount) {
      send({ type: 'submit' })
      send({ type: 'listen' })
    } else if (i) send({ type: 'move', value: i })
    if (blank.includes(i)) continue
    if (q.tape) {
      if (aided.includes(i)) send({ type: 'read' })
      else {
        send({ type: 'play' })
        send({ type: 'ended' })
      }
    }
    send({ type: 'pick', value: wrong.includes(i) ? (q.correct + 1) % 4 : q.correct })
  }
  send({ type: 'finish' })
  return p
}

test('完整作答全错、只靠文字稿答对听力都不发奖，满分独立作答不用订正', () => {
  const all = docs.map((_, i) => i),
    written = all.slice(0, writtenCount)
  for (const p of [submitted(all, [], []), submitted(written, [], all.slice(writtenCount))]) {
    assert.equal(currentXp(p), 0)
    assert.deepEqual(repairSummary(p, packet.id), { total: 20, fixed: 0, pending: 20 })
  }
  const p = submitted([], [], [])
  assert.equal(currentXp(p), 12)
  assert.deepEqual(repairSummary(p, packet.id), { total: 0, fixed: 0, pending: 0 })
  assert.equal(repairSession(readTrial(readRecord(p, trialKey(packet.id)))!, docs), undefined)
  assert.equal(repairSummary(fresh(), packet.id), undefined)
})

test('重听又读稿、读稿后留空互斥统计，辅助答错只进入一次订正', () => {
  const p = submitted([14], [], [14, 15])
  const first = readTrial(readRecord(p, trialKey(packet.id)))!.first!
  first.played[0] = 2
  first.marks[15] = -1
  first.played[16 - writtenCount] = 2
  assert.deepEqual(listeningCounts([first]), { once: 3, replay: 1, transcript: 1, blank: 1 })
  assert.deepEqual(repairTargets(docs, first), [14, 15, 16])
})

test('首次错题、未答、辅助分组三题，听完才能选，错后可收起解析重试，订正不改首卷或发奖', () => {
  const p = submitted([2, 17], [0, 8], [17, 18])
  const id = packet.id,
    paperKey = trialKey(id),
    raw = readRecord(p, paperKey),
    key = repairKey(id)
  const before = structuredClone(p)
  const trial = readTrial(raw)!
  const state = () => repairSession(trial, docs, readRecord(p, key))!
  const send = (action: PracticeAction, ok = true, seen = readRecord(p, key)) => {
    const previous = readRecord(p, key)
    assert.equal(changeRepair(p, id, docs, raw, seen, action), ok, action.type)
    if (!ok) assert.equal(readRecord(p, key), previous)
    else assert.ok(state())
  }
  assert.equal(repairPath(id), 'trial/repair-' + id)
  assert.deepEqual(state().group, [2, 8, 17])
  assert.deepEqual(repairSummary(p, id), { total: 5, fixed: 0, pending: 5 })
  send({ type: 'next' }, false)
  send({ type: 'heard' }, false)
  for (const value of [-1, 0.5, 4, Infinity, NaN]) send({ type: 'pick', value }, false)
  const wrong = (docs[2].correct + 1) % 4
  send({ type: 'pick', value: wrong })
  const stale = readRecord(p, key)
  send({ type: 'pick', value: docs[2].correct }, false)
  send({ type: 'retry' })
  send({ type: 'retry' }, false, stale)
  assert.equal(state().reveal, false)
  send({ type: 'pick', value: docs[2].correct })
  assert.deepEqual(state().answers[0], {
    index: 2,
    initial: wrong,
    last: docs[2].correct,
    tries: 2,
    fixed: true,
  })
  send({ type: 'retry' }, false)
  send({ type: 'next' })
  send({ type: 'pick', value: docs[8].correct })
  send({ type: 'next' })
  send({ type: 'pick', value: docs[17].correct }, false)
  const beforePlay = readRecord(p, key)
  send({ type: 'heard' })
  send({ type: 'pick', value: (docs[17].correct + 1) % 4 })
  send({ type: 'retry' })
  send({ type: 'heard' }, false, beforePlay)
  send({ type: 'pick', value: docs[17].correct }, false)
  send({ type: 'heard' })
  send({ type: 'pick', value: docs[17].correct })
  send({ type: 'next' })
  assert.deepEqual(repairSummary(p, id), { total: 5, fixed: 3, pending: 2 })
  send({ type: 'batch' })
  assert.deepEqual(state().group, [0, 18])
  for (const i of state().group) {
    if (docs[i].tape) send({ type: 'heard' })
    send({ type: 'pick', value: docs[i].correct })
    send({ type: 'next' })
  }
  send({ type: 'batch' }, false)
  assert.deepEqual(repairSummary(p, id), { total: 5, fixed: 5, pending: 0 })
  assert.equal(readRecord(p, paperKey), raw)
  removeRecord(p, key)
  assert.deepEqual(p, before)
})

test('错后跳过的题重新出现，整卷重练中的旧答题和损坏订正原文不覆盖', () => {
  const p = submitted([0], [], [])
  const id = packet.id,
    raw = readRecord(p, trialKey(id)),
    key = repairKey(id)
  const trial = readTrial(raw)!
  for (const action of [
    { type: 'pick', value: (docs[0].correct + 1) % 4 },
    { type: 'next' },
    { type: 'batch' },
  ] as const)
    assert.ok(changeRepair(p, id, docs, raw, readRecord(p, key), action))
  const draft = readRecord(p, key)!
  const s = repairSession(trial, docs, draft)!
  assert.deepEqual(s.group, [0])
  assert.equal(s.reveal, false)
  const pick = { type: 'pick', value: docs[0].correct } as const
  for (const broken of [
    '{',
    JSON.stringify({ ...s, seed: s.seed + 1 }),
    JSON.stringify({ ...s, group: [1] }),
    JSON.stringify({ ...s, heard: true }),
    JSON.stringify({ ...s, position: 3 }),
  ]) {
    p.drafts[key] = broken
    assert.equal(repairSession(trial, docs, broken), null)
    assert.equal(changeRepair(p, id, docs, raw, broken, pick), false)
    assert.equal(readRecord(p, key), broken)
  }
  p.drafts[key] = draft
  assert.ok(changeTrial(p, packet, raw, { type: 'start', seed: 5 }, start + 1))
  assert.equal(changeRepair(p, id, docs, raw, draft, pick), false)
  assert.equal(changeRepair(p, id, docs, readRecord(p, trialKey(id)), draft, pick), false)
  assert.equal(readRecord(p, key), draft)
})
