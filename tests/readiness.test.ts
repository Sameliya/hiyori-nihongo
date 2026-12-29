import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coaching } from '../content/repair'
import { packets } from '../content/trial'
import { readSources } from '../scripts/parse'
import { readAudio, reservePaper, verifyEdition } from '../scripts/reserve'
import base from '../src/data/n1-timeline.json' with { type: 'json' }
import { putPaper, questionPool, useLibrary } from '../src/lib/course'
import {
  coveredSlots,
  firstPaper,
  fullPapers,
  independentPaper,
  playedThrough,
  recordingKeys,
  reserves,
  type PlaybackSlot,
} from '../src/lib/editions'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'
import { newSitting, updateExam } from '../src/lib/seats'
import {
  entryKey,
  fullSummary,
  overview,
  parts,
  readEntry,
  remedialPath,
  sectionOf,
  sourceOf,
  submitPractice,
  type PracticeAction,
} from '../src/study/progress'
import { changeTrial, trialKey } from '../src/trial/engine'
import { repairPath } from '../src/trial/repair'

const lib = readSources()
useLibrary(lib)
for (const id of reserves) putPaper(id, reservePaper(id))
const forms = fullPapers.map((id) => ({ id, qs: questionPool(id), items: coaching[id] }))
const start = Date.UTC(2026, 5, 1)
const minute = 60_000
const day = 1440 * minute
const audioIndices = Array.from({ length: 30 }, (_, i) => 71 + i)
const clean = (s: string) => s.normalize('NFKC').replace(/[\p{P}\s]/gu, '')

// Use the same registration, stage transition and grade path as the exam page.
function sit(
  p: Profile,
  id: string,
  at: number,
  answer: (i: number) => number = () => 0,
  played: number[] = audioIndices,
  timed = true,
) {
  const a = newSitting(id, timed, at)
  p.attempts[id] = a
  if (timed) {
    for (let i = 0; i < 71; i++) a.answers[i] = answer(i)
    updateExam(p, id, at + 110 * minute)
    assert.ok(a.break)
    assert.equal(a.stage, 1)
    a.break = false
    a.deadline = at + 165 * minute
  }
  a.answers = a.answers.map((_, i) => answer(i))
  a.played = [...played]
  updateExam(p, id, at + (timed ? 165 : 10) * minute)
  assert.equal(p.attempts[id], undefined)
  assert.equal(p.scores[0].id, id)
  return p.scores[0]
}

test('三套整卷的 303 道考后任务与原题逐一对应，135 道语言题有独立语境和三个不同选项', () => {
  assert.deepEqual(fullPapers, ['N1', 'N1B', 'N1C'])
  const old = forms.flatMap(({ qs }) =>
    qs.flatMap((q) => [q.prompt, q.material, ...q.answers].map(clean)),
  )
  const contexts = new Set<string>(),
    keys = new Set<string>(),
    focuses = new Set<string>()
  for (const { id, qs, items } of forms) {
    assert.equal(qs.length, 101)
    assert.equal(items.length, qs.length)
    for (const [i, item] of items.entries()) {
      const q = qs[i]
      const ref = id + '-' + (i + 1)
      assert.equal(q.id, ref)
      assert.equal(item.number, i + 1, ref)
      assert.equal(q.bank, sectionOf(item.number), ref)
      keys.add(entryKey(id, item.number))
      assert.equal('choices' in item, i < 45, ref)
      if (!('choices' in item)) continue
      for (const text of [item.context, item.focus, item.prompt, item.why, ...item.choices])
        assert.ok(clean(text), ref)
      if (i < 25) {
        assert.ok(item.reading?.trim(), ref)
        focuses.add(clean(item.focus))
      }
      assert.equal(item.choices.length, 3, ref)
      assert.equal(new Set(item.choices.map(clean)).size, 3, ref)
      assert.ok(Number.isInteger(item.correct) && item.choices[item.correct], ref)
      const sentence = clean(item.context)
      assert.ok(!old.some((source) => source.includes(sentence)), ref + ' 直接沿用了试卷文字')
      contexts.add(sentence)
    }
  }
  assert.equal(keys.size, 303)
  assert.equal(contexts.size, 135)
  assert.equal(focuses.size, 75)
})

test('整卷初见材料彼此独立，每卷 11 组阅读、29 组听力，最后两题共用对话', () => {
  for (const [bank, count] of [
    ['阅读', 11],
    ['听力', 29],
  ] as const) {
    const seen = new Set<string>()
    for (const { id, qs } of forms) {
      const fresh = new Set(qs.filter((q) => q.bank === bank).map((q) => clean(q.material)))
      assert.equal(fresh.size, count, id)
      for (const text of fresh) {
        assert.ok(text && !seen.has(text), id + ' ' + bank + ' 重用材料 ' + text.slice(0, 30))
        seen.add(text)
      }
      if (bank === '听力') assert.equal(qs[99].material, qs[100].material, id)
    }
  }
})

test('168 道阅读和听力题的证据在原文中唯一且互不交叠，切句后仍准确指向原段和音频', () => {
  let reading = 0,
    listening = 0
  for (const { qs, items } of forms) {
    for (const item of items) {
      if (!('evidence' in item)) continue
      const q = qs[item.number - 1],
        ref = q.id
      if (q.bank === '听力') listening++
      else reading++
      assert.ok(item.seek.trim() && item.comparison.trim(), ref)
      assert.ok(item.evidence.length >= 1 && item.evidence.length <= 3, ref)
      const rows = parts(q, item)
      const original = q.material.split('\n')
      const keys = recordingKeys(q)
      const spans = item.evidence
        .map((text) => {
          const at = q.material.indexOf(text)
          assert.ok(text.trim() && at >= 0, ref + ' 缺少证据 ' + text)
          assert.equal(q.material.lastIndexOf(text), at, ref + ' 证据不唯一')
          return [at, at + text.length]
        })
        .sort(([a], [b]) => a - b)
      for (let j = 1; j < spans.length; j++) assert.ok(spans[j - 1][1] <= spans[j][0], ref)
      let offset = 0
      const found = new Set<number>()
      for (const [line, paragraph] of original.entries()) {
        const sub = rows.filter((row) => row.line === line)
        assert.equal(sub.map((row) => row.text).join(''), paragraph, ref + ' 原文切分不完整')
        for (const row of sub) {
          const end = offset + row.text.length
          assert.equal(q.material.slice(offset, end), row.text, ref)
          const matched = spans.flatMap(([a, b], j) => (a >= offset && b <= end ? [j] : []))
          assert.equal(row.target, matched.length > 0, ref + ' 错误高亮')
          for (const j of matched) found.add(j)
          if (q.bank === '听力' && row.target)
            assert.equal(keys[line], q.id.startsWith('N1-') ? paragraph : q.id + ':line:' + line, ref)
          offset = end
        }
        offset++
      }
      assert.equal(found.size, spans.length, ref + ' 证据被截断')
      assert.ok(rows.filter((r) => r.target).length <= 4, ref)
      if (q.type === '即时应答') assert.equal(rows.length, 1, ref)
    }
  }
  assert.deepEqual([reading, listening], [78, 90])
})

test('303 道任务均先交卷再练，逐题拒绝跳步、越界和过期事件，不覆盖原试卷与错题', () => {
  const p = fresh()
  let done = 0
  for (const { id, qs, items } of forms) {
    p.attempts[id] = newSitting(id, true, start)
    const run = (i: number, action: PracticeAction, expected: boolean) => {
      const q = qs[i],
        item = items[i],
        key = entryKey(id, i + 1)
      const before = readRecord(p, key)
      assert.equal(
        submitPractice(p, id, q, item, before, action),
        expected,
        q.id + ' ' + JSON.stringify(action),
      )
      if (!expected) assert.equal(readRecord(p, key), before)
      else {
        const saved = readRecord(p, key)
        assert.notEqual(saved, before)
        assert.equal(submitPractice(p, id, q, item, before, action), false, q.id + ' 重复事件')
        assert.equal(readRecord(p, key), saved)
      }
      return readEntry(readRecord(p, key))
    }
    for (const [i, item] of items.entries()) {
      if ('choices' in item) run(i, { type: 'answer', position: item.correct }, false)
      else run(i, qs[i].bank === '听力' ? { type: 'reveal' } : { type: 'mark', position: 0 }, false)
    }
    assert.equal(fullSummary(p, id).first, undefined)
    delete p.attempts[id]
    sit(p, id, start, () => 1)
    const { domains: books, ...original } = structuredClone(p)
    assert.ok(!books || Object.keys(books).every((k) => k === 'version' || k === 'revisit'))
    assert.equal(fullSummary(p, id).todo.length, 101)
    assert.equal(
      submitPractice(p, id, qs[0], items[1], undefined, { type: 'answer', position: 1 }),
      false,
    )
    for (const [i, item] of items.entries()) {
      const q = qs[i],
        key = entryKey(id, i + 1)
      const step = (action: PracticeAction, ok = true) => run(i, action, ok)
      const check = (position: number, ok = true) =>
        step({ type: 'choices' in item ? 'answer' : 'mark', position }, ok)
      const instant = q.type === '即时应答'
      const rows = 'evidence' in item ? parts(q, item) : []
      const max = 'choices' in item ? item.choices.length : instant ? q.answers.length : rows.length
      assert.equal(sourceOf(p.mistakes['exam:' + id + ':' + q.id])?.question, i + 1, q.id)
      step({ type: 'finished' }, false)
      step({ type: 'compare' }, false)
      step({ type: 'clear' }, false)
      if (q.bank === '听力') {
        check(0, false)
        step({ type: 'heard' })
        step({ type: 'heard' }, false)
        step({ type: 'reveal' }, false)
      } else {
        step({ type: 'heard' }, false)
        step({ type: 'reveal' }, false)
      }
      for (const n of [-1, max, 0.5, NaN, Infinity]) check(n, false)
      if ('choices' in item) {
        const wrong = (item.correct + 1) % 3
        const missed = check(wrong)
        assert.equal(missed.first, wrong)
        assert.equal(missed.done, false)
        check(item.correct, false)
        step({ type: 'clear' })
        const corrected = check(item.correct)
        assert.equal(corrected.first, wrong)
        assert.equal(corrected.picked, item.correct)
      } else {
        const target = instant ? [0] : rows.flatMap((line, j) => (line.target ? [j] : []))
        for (const n of target) check(n)
        step({ type: 'finished' }, false)
        const compared = step({ type: 'compare' })
        assert.deepEqual(compared.proposed, target)
        assert.ok(compared.seen && !compared.done)
        check(0, false)
        step({ type: 'finished' })
      }
      assert.equal(readEntry(readRecord(p, key)).done, true, q.id)
      step({ type: 'finished' }, false)
      step({ type: 'clear' }, false)
      done++
    }
    assert.deepEqual(fullSummary(p, id).todo, [])
    assert.equal(fullSummary(p, id).misses.length, 101)
    const { domains, ...remaining } = p
    assert.deepEqual(Object.keys(domains!).sort(), ['revisit', 'version'])
    assert.deepEqual(remaining, original)
  }
  assert.equal(done, 303)
  assert.equal(Object.keys(p.domains!.revisit!).length, done)
  assert.deepEqual(p.drafts, {})
  assert.equal(profileSchema.parse(JSON.parse(JSON.stringify(p))).scores.length, 3)
})

test('异步听完事件不能覆盖新选择，读稿辅助独立保存，证据最多选四处且可撤销', () => {
  const p = fresh(),
    { id, items, qs } = forms[1]
  sit(p, id, start, () => 1)
  const n = qs.findIndex((q, i) => {
    const item = items[i]
    return q.bank === '听力' && 'evidence' in item && parts(q, item).length > 4
  })
  assert.ok(n >= 71)
  const key = entryKey(id, n + 1)
  const send = (action: PracticeAction, raw = readRecord(p, key)) =>
    submitPractice(p, id, qs[n], items[n], raw, action)
  assert.ok(send({ type: 'reveal' }))
  const before = readRecord(p, key)
  for (const position of [0, 1, 2, 3]) assert.ok(send({ type: 'mark', position }))
  const current = readRecord(p, key)
  assert.equal(send({ type: 'heard' }, before), false)
  assert.equal(send({ type: 'mark', position: 4 }), false)
  assert.equal(readRecord(p, key), current)
  assert.ok(send({ type: 'mark', position: 1 }))
  assert.ok(send({ type: 'mark', position: 4 }))
  assert.ok(send({ type: 'compare' }))
  const state = readEntry(readRecord(p, key))
  assert.deepEqual(state.proposed, [0, 2, 3, 4])
  assert.equal(state.replay, true)
  assert.equal(state.heard, false)
  assert.equal(state.done, false)
  assert.deepEqual(readEntry('{'), readEntry(undefined))
})

test('整卷只取首次交卷，后来的限时满分和 N5 的分数、错题不改变 N1 分项', () => {
  const p = fresh()
  const opening = sit(
    p,
    'N1',
    start,
    (i) => ([0, 25, 45, 71, 72].includes(i) ? 0 : 1),
    audioIndices.slice(1),
  )
  const initial = fullSummary(p, 'N1')
  assert.deepEqual(initial.hits, [1, 1, 1, 1])
  assert.equal(initial.count, 29)
  assert.equal(initial.complete, false)
  assert.ok(initial.todo.includes(72))
  assert.ok(!initial.todo.includes(73))
  assert.equal(initial.misses.length, 97)
  sit(p, 'N1', start + day)
  sit(p, 'N5', start + 2 * day, () => 0, [], false)
  sit(p, 'N5', start + 3 * day, () => 1, [], false)
  const data = overview(p, packets)
  assert.equal(firstPaper(p, 'N1'), opening)
  assert.deepEqual(data.primary, initial.hits)
  assert.deepEqual(data.exam[0].todo, initial.todo)
  assert.deepEqual(data.recorded, [])
  assert.deepEqual(data.toReview, [])
  assert.equal(data.clean.length, 1)
  assert.deepEqual(
    data.unseen.map((t) => t.id),
    [...reserves],
  )
  assert.equal(data.recommendation.route, remedialPath('N1', 2))
  p.attempts.N1C = newSitting('N1C', true, start + 4 * day)
  assert.equal(overview(p, packets).recommendation.route, 'exam/N1C')
  assert.deepEqual(
    overview(p, packets).unseen.map((t) => t.id),
    ['N1B'],
  )
})

test('自由首卷、留空和缺段均不算完整限时；重复播放和笔试题号不能补足 30 段', () => {
  const p = fresh()
  const free = sit(p, 'N1', start, () => 0, audioIndices, false)
  const blank = sit(p, 'N1B', start + day, (i) => (i === 9 ? -1 : 0))
  const skipped = sit(p, 'N1C', start + 2 * day, () => 0, [70, ...audioIndices.slice(1), 100])
  assert.equal(playedThrough(skipped.sitting), 29)
  assert.equal(playedThrough({ ...skipped.sitting, id: 'N5' }), 0)
  for (const r of [free, blank, skipped]) assert.equal(independentPaper(r.sitting), false)
  for (const id of fullPapers) sit(p, id, start + 8 * day)
  const data = overview(p, [])
  assert.equal(data.comparable, false)
  assert.deepEqual(data.recorded, [])
  assert.deepEqual(data.unseen, [])
  assert.deepEqual(data.primary, [74, 60, 78, 89])
  assert.deepEqual(
    data.exam.map((e) => e.todo),
    [[], [10], [72]],
  )
  assert.deepEqual(
    data.exam.map((e) => e.marks),
    [101, 100, 101],
  )
})

test('两份不同整卷的间隔从前一份交卷算到后一份开考，差一毫秒也不满 24 小时', () => {
  for (const gap of [day - 1, day]) {
    const p = fresh()
    const first = sit(p, 'N1C', start, (i) => (i < 25 ? 1 : 0))
    assert.ok(independentPaper(first.sitting))
    assert.equal(overview(p, []).comparable, false)
    sit(p, 'N1B', first.at + gap)
    const data = overview(p, [])
    assert.equal(data.comparable, gap === day)
    assert.deepEqual(data.primary, [25, 40, 52, 60])
    assert.equal(data.recorded.length, 2)
    assert.deepEqual(
      data.unseen.map((t) => t.id),
      ['N1'],
    )
    assert.equal(data.toReview.length, 25)
    assert.ok(data.toReview.every((t) => sourceOf(t)?.id === 'N1C'))
    assert.equal(data.recommendation.route, remedialPath('N1C', 1))
  }
})

test('概览只计短卷初次独立听答，未完成的限时卷与已提交的订正能分别回到相应入口', () => {
  const p = fresh(),
    packet = packets[0],
    key = trialKey(packet.id)
  const change = (action: Parameters<typeof changeTrial>[3]) =>
    assert.ok(changeTrial(p, packet, readRecord(p, key), action, start))
  assert.equal(overview(p, packets).recommendation.route, 'trial/' + packet.id)
  change({ type: 'start', seed: 1 })
  change({ type: 'pick', value: packet.language[0].correct })
  change({ type: 'submit' })
  change({ type: 'listen' })
  change({ type: 'read' })
  change({ type: 'pick', value: packet.listening[0].correct })
  change({ type: 'move', value: 15 })
  change({ type: 'play' })
  change({ type: 'ended' })
  change({ type: 'pick', value: packet.listening[1].correct })
  change({ type: 'finish' })
  const data = overview(p, packets)
  assert.equal(data.shortCount, 1)
  assert.deepEqual(data.shortHits, [1, 0, 1])
  assert.deepEqual(data.primary, [0, 0, 0, 0])
  assert.equal(data.trials[0].repair?.pending, 18)
  assert.equal(data.recommendation.route, repairPath(packet.id))
  change({ type: 'start', seed: 3 })
  assert.equal(overview(p, packets).recommendation.route, 'trial/' + packet.id)
  change({ type: 'submit' })
  change({ type: 'listen' })
  change({ type: 'finish' })
  assert.deepEqual(overview(p, packets).shortHits, data.shortHits)
  assert.equal(overview(p, packets).recommendation.route, repairPath(packet.id))
})

function ranges(...intervals: [number, number][]) {
  return {
    length: intervals.length,
    start: (i: number) => intervals[i][0],
    end: (i: number) => intervals[i][1],
  }
}
function coverage(slots: PlaybackSlot[]) {
  assert.deepEqual(coveredSlots(slots, ranges(), []), [])
  const whole = ranges([0, slots.at(-1)!.end])
  assert.deepEqual(coveredSlots(slots, whole, []), audioIndices)
  assert.deepEqual(coveredSlots(slots, whole, audioIndices), [])
  for (const slot of slots) {
    const from = slot.resume ?? slot.begin
    const to = slot.answer
    const key = String(slot.index + 1)
    const known = slot.index === 100 ? [99] : []
    const edge = Math.min(0.1, (to - from) * 0.01)
    const mid = (from + to) / 2
    assert.deepEqual(coveredSlots(slots, ranges([from + edge, to - edge]), known), [slot.index], key)
    assert.deepEqual(coveredSlots(slots, ranges([from, mid - 0.5], [mid + 0.5, to]), known), [], key)
    // Even a small break in the spoken sentence is different from late edge sampling.
    assert.deepEqual(coveredSlots(slots, ranges([from, mid - 0.15], [mid + 0.15, to]), known), [], key)
    assert.deepEqual(coveredSlots(slots, ranges([to, slot.end]), known), [], key)
    if (slot.resume !== undefined)
      assert.deepEqual(coveredSlots(slots, ranges([slot.begin, slot.resume]), known), [], key)
  }
  // The final question uses the preceding item's dialogue. Seeking to the
  // standalone question alone cannot count the shared passage as heard.
  const shared = slots.at(-2)!,
    last = slots.at(-1)!
  assert.deepEqual(coveredSlots(slots, ranges([last.begin, last.answer]), []), [])
  assert.deepEqual(
    coveredSlots(slots, ranges([0, shared.begin], [last.begin, last.answer]), []),
    audioIndices.slice(0, -2),
  )
  assert.deepEqual(
    coveredSlots(
      slots,
      ranges([shared.resume ?? shared.begin, shared.answer], [last.begin, last.answer]),
      [],
    ),
    [99, 100],
  )
}

test('A 卷播放区间按实听部分核对，预读、作答时间和跳过的音频不给播放记录', () => {
  coverage(base.items)
})
for (const id of reserves) {
  test(id + ' · 逐题核对原稿、音频索引、口述选项顺序和不连续的播放区间', () => {
    const qs = questionPool(id)
    const audio = readAudio(id)
    verifyEdition(id, qs, audio)
    assert.ok(audio.track.byteLength)
    for (const slot of audio.timeline.items) {
      const q = qs[slot.index]
      const expected = q.material.split('\n').map((_, i) => q.id + ':line:' + i)
      if (q.type !== '即时应答') expected.push(q.id + ':prompt')
      if (['即时应答', '概要理解'].includes(q.type))
        expected.push(...slot.order.map((i) => q.id + ':choice:' + i))
      assert.deepEqual(recordingKeys(q, slot.order), expected)
    }
    coverage(audio.timeline.items)
  })
}

test('损坏的首卷不能通过重练恢复为新材料，也不能解锁考后练习', () => {
  const { id, qs, items } = forms[1]
  for (const kind of ['time', 'paper', 'answers', 'answer-range']) {
    const p = fresh()
    const { sitting } = sit(p, id, start)
    if (kind === 'time') sitting.seconds.pop()
    if (kind === 'paper') sitting.id = 'N1C'
    if (kind === 'answers') sitting.answers.length = sitting.seconds.length = 1
    if (kind === 'answer-range') sitting.answers[0] = 5
    sit(p, id, start + day)
    assert.equal(firstPaper(p, id), undefined)
    assert.equal(overview(p, []).recorded.length, 0)
    assert.equal(overview(p, []).unseen.length, 2)
    assert.equal(
      submitPractice(p, id, qs[0], items[0], undefined, { type: 'answer', position: 0 }),
      false,
    )
  }
})

test('题号越界、题库和题型不符时拒绝订正', () => {
  const { id, qs, items } = forms[1]
  const p = fresh()
  sit(p, id, start)
  for (const number of [0, -1, 1.5, 46, 102]) {
    const q = { ...qs[0], id: id + '-' + number, bank: sectionOf(number) }
    assert.equal(
      submitPractice(p, id, q, { ...items[0], number }, undefined, { type: 'answer', position: 0 }),
      false,
    )
  }
  assert.equal(
    submitPractice(p, id, { ...qs[0], bank: '听力' }, items[0], undefined, {
      type: 'answer',
      position: 0,
    }),
    false,
  )
})

test('完整限时首卷与自由分开统计，漏听猜对不授予过关或听力经验', () => {
  const p = fresh()
  const free = sit(p, 'N1', start, () => 0, audioIndices, false)
  assert.deepEqual(overview(p, []).independent, [0, 0, 0, 0])
  assert.equal(free.passed, false)
  const skipped = sit(p, 'N1B', start + day, () => 0, [])
  assert.equal(skipped.score, 180)
  assert.equal(skipped.passed, false)
  assert.equal(p.awards['pass:N1B'], undefined)
  const audio = p.log.filter((x) => x.skill === '听力' && x.id.startsWith('exam:N1B:'))
  assert.equal(audio.length, 30)
  assert.ok(audio.every((x) => !x.good && !x.xp))
  const real = sit(p, 'N1C', start + day * 2)
  assert.equal(real.passed, true)
  assert.deepEqual(overview(p, []).independent, [25, 20, 26, 30])
  assert.deepEqual(overview(p, []).primary, [75, 60, 78, 60])
  assert.ok(p.awards['pass:N1C'])
})

test('备考记录和手帐都优先提醒最先到时的答卷，已交笔试和自由练习可以等', async () => {
  const { currentWork } = await import('../src/study/resume')
  const p = fresh()
  const now = Date.now()
  p.attempts.N1 = newSitting('N1', true, now - 60000)
  updateExam(p, 'N1', now)
  p.attempts.N1C = newSitting('N1C', false, now)
  p.attempts.N1B = newSitting('N1B', true, now)
  function check(route: string) {
    assert.equal(currentWork(p, packets)?.route, route)
    assert.equal(overview(p, packets).recommendation.route, route)
  }
  check('exam/N1B')
  const packet = packets[2]
  const key = trialKey(packet.id)
  assert.ok(changeTrial(p, packet, readRecord(p, key), { type: 'start', seed: 33 }, now))
  check('trial/' + packet.id)
  p.attempts.N1B.deadline = now - 1
  check('exam/N1B')
  assert.match(overview(p, packets).recommendation.why, /时间已到/)
  updateExam(p, 'N1B', now)
  check('trial/' + packet.id)
})
