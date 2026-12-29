import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { toKatakana } from 'wanakana'
import {
  changeDuty,
  correctProof,
  credit,
  dutyKey,
  noteKey,
  order,
  progress,
  readDuty,
  shiftDue,
  statusOf,
  tapeKey,
  verdict,
  type Assignment,
  type DutyAction,
  type DutyIndex,
  type DutyRecord,
} from '../src/duty/record'
import { normalize } from '../src/lib/japanese'
import { fresh, type Profile } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { chapterFor, chapters, pageArt } from '../src/story/chapters'
import { letterKey, sendMove } from '../src/story/post'
import { sessionKey, start } from '../src/adventure/session'

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const shifts: Assignment[] = chapters.map((c) => read('content/duty/' + c.id + '.json'))
const links = shifts.map(({ id, day, title }) => ({ id, day, title, path: 'duty-' + id }))
const first = shifts[0]
const now = Date.UTC(2026, 5, 1, 23, 57)
const dayMs = 86400000
const begin = { kind: 'begin', seed: 1337 } as const
const close = { kind: 'close' } as const
const submit = { kind: 'submit' } as const
const show = { kind: 'transcript' } as const
const retry = { kind: 'retry' } as const
const choose = (index: number) => ({ kind: 'choose', index }) as const
const clip = (index: number) => ({ kind: 'clip', index }) as const
const write = (text: string) => ({ kind: 'submit', text }) as const

// Read through the same serialized snapshot after every move, including reloads.
function station(p: Profile, q = first) {
  const raw = () => readRecord(p, dutyKey(q.id))
  const record = () => {
    const r = readDuty(raw(), q)
    assert.ok(r, q.id)
    return r
  }
  const send = (i: DutyIndex, at: number, ...moves: DutyAction[]) => {
    for (const move of moves) {
      assert.ok(changeDuty(p, q, i, raw(), move, at), q.id + ' ' + JSON.stringify(move))
      record()
    }
  }
  const reject = (i: DutyIndex, at: number, ...moves: DutyAction[]) => {
    const before = { ...p.drafts }
    for (const move of moves) {
      assert.equal(changeDuty(p, q, i, raw(), move, at), false, q.id + ' ' + JSON.stringify(move))
      assert.deepEqual(p.drafts, before)
    }
  }
  const hear = (i: 0 | 2, at: number, token = q.id + i) =>
    send(i, at, { kind: 'start', token }, { kind: 'end', token })
  const handoff = (at: number) => {
    send(0, at, begin)
    hear(0, at)
    send(0, at, choose(q.call.correct), submit, close)
    send(1, at, ...q.desk.proof.map(clip), choose(q.desk.correct), submit, close)
  }
  return { raw, record, send, reject, hear, handoff }
}

test('17 班各有一张本章照片、一份来信与两段新录音，台词、原话及音频索引逐条一致', () => {
  assert.equal(shifts.length, 17)
  assert.deepEqual(
    readdirSync('content/duty')
      .filter((n) => n.endsWith('.json'))
      .sort(),
    chapters.map((c) => c.id + '.json').sort(),
  )
  const texts = read('public/duty-voice/texts.json')
  const offsets = read('public/duty-voice/index.json') as Record<string, [number, number]>
  const keys = new Set<string>(),
    tapes = new Set<string>()
  for (const [n, q] of shifts.entries()) {
    assert.equal(q.id, chapters[n].id)
    assert.ok(Number.isInteger(q.day) && q.day >= chapters[n].start && q.day <= chapters[n].end)
    assert.ok(existsSync('public/postcards/' + pageArt(q.day) + '.webp'))
    for (const i of [0, 2] as const) {
      const key = tapeKey(q.id, i)
      const t = i === 0 ? q.call : q.later
      assert.deepEqual(t.script, texts[key], key)
      assert.ok(t.quote && t.script.some((line) => line.includes(t.quote)), key)
      keys.add(key)
      tapes.add(t.script.join(''))
    }
    assert.equal(q.later.line.match(/＿＿/gu)?.length, 1)
    assert.ok(
      q.later.accept.some((a) => /^[ぁ-ゖー]{1,12}$/u.test(a)),
      q.id,
    )
    assert.equal(q.later.script.length, 1)
    assert.ok(q.desk.lines.length >= 4 && q.desk.lines.length <= 32)
    assert.equal(new Set(q.desk.lines).size, q.desk.lines.length)
    assert.ok(q.desk.proof.every((i) => Number.isInteger(i) && i >= 0 && i < q.desk.lines.length))
    for (const item of [q.call, q.desk]) {
      assert.equal(item.options.length, 4)
      assert.equal(new Set(item.options.map(normalize)).size, 4)
      assert.equal(item.consequences.length, 4)
      assert.ok([...item.consequences, ...item.options, item.ask, item.why].every((s) => s.trim().length))
    }
  }
  assert.equal(tapes.size, 34)
  assert.deepEqual(new Set(Object.keys(texts)), keys)
  assert.deepEqual(new Set(Object.keys(offsets)), keys)
  let end = 0
  for (const [at, length] of Object.values(offsets).sort((a, b) => a[0] - b[0])) {
    assert.equal(at, end)
    assert.ok(length > 0)
    end += length
  }
  assert.equal(end, statSync('public/duty-voice/data.pack').size)
})

test('每份留言恰有一个答案，每封信只认做法和两处依据的唯一组合，夹取顺序不限', () => {
  for (const q of shifts) {
    const hits: number[] = [],
      proofs: number[][] = []
    for (const choice of q.call.options.keys()) {
      if (verdict(q, 0, { choice, proof: [], text: '' })) hits.push(choice)
      for (const a of q.desk.lines.keys()) {
        for (const b of q.desk.lines.keys()) {
          if (verdict(q, 1, { choice, proof: [a, b], text: '' })) proofs.push([choice, a, b])
        }
      }
    }
    const [a, b] = q.desk.proof
    assert.deepEqual(hits, [q.call.correct])
    assert.deepEqual(
      proofs,
      [
        [q.desk.correct, a, b],
        [q.desk.correct, b, a],
      ],
      q.id,
    )
    for (const wrong of [[], [a], [a, a], [a, b, b], [a, -1]]) assert.equal(correctProof(q, wrong), false)
    for (const text of q.later.accept) {
      assert.ok(verdict(q, 2, { proof: [], text }), q.id)
      assert.ok(verdict(q, 2, { proof: [], text: '　' + toKatakana(text) + '。' }), q.id)
      assert.equal(verdict(q, 2, { proof: [], text: text + 'ぬ' }), false)
    }
  }
})

test('留言与查证分别审查最短到最长四个长度位次，平长选项均分', () => {
  for (const kind of ['call', 'desk'] as const) {
    const scores = [0, 0, 0, 0]
    for (const q of shifts) {
      const { options, correct } = q[kind]
      const lengths = options.map((v) => [...v.replace(/\s/g, '')].length)
      const size = lengths[correct]
      const first = lengths.filter((v) => v < size).length
      const tied = lengths.filter((v) => v === size).length
      for (let i = first; i < first + tied; i++) scores[i] += 1 / tied
    }
    assert.ok(
      scores.every((s) => Math.abs(s - shifts.length / 4) < 2),
      kind + ' ' + scores.join(','),
    )
  }
})

test('全部班次先听再读，满24小时才接回电，导出恢复后逐班保留首答且不生成日课和模考成绩', async () => {
  const p = fresh(),
    baseline = structuredClone(p)
  for (const q of shifts) {
    const s = station(p, q)
    s.handoff(now)
    assert.equal(statusOf(s.record(), now), 'waiting')
    assert.equal(shiftDue(s.record()), now + dayMs)
    const early = now + dayMs - 1
    s.reject(2, early, show, { kind: 'start', token: 'early' }, write(q.later.accept[0]), close)
  }
  const before = progress(p, links, first.day, now + dayMs - 1)
  assert.equal(before.waiting.length, 17)
  assert.equal(before.handoffs, 17)
  assert.equal(before.finished, 0)
  assert.equal(before.next, undefined)
  const restored = await restore(await backup(p, ''), '')
  const due = now + dayMs
  assert.equal(progress(restored, links, 100, due).next?.v.id, 'tokyo')
  for (const q of shifts) {
    const s = station(restored, q)
    assert.equal(statusOf(s.record(), due), 'later')
    s.reject(2, due, write(q.later.accept[0]), choose(0), clip(0))
    s.hear(2, due)
    const text = q.later.accept.find((t) => /^[ぁ-ゖー]+$/u.test(t))!
    restored.drafts[noteKey(q.id)] = text
    s.reject(2, due, write('。'), write(' '), write('あ'.repeat(37)))
    s.send(2, due, write(text), close)
    assert.equal(restored.drafts[noteKey(q.id)], undefined)
    assert.ok(s.record().cards.every(credit))
    assert.equal(statusOf(s.record(), due), 'done')
    s.reject(2, due, show, retry, close, write(text))
  }
  const final = await restore(await backup(restored, ''), '')
  const result = progress(final, links, 1, due)
  assert.equal(result.finished, 17)
  assert.equal(result.next, undefined)
  assert.deepEqual(
    result.scores,
    [0, 1, 2].map(() => ({ first: 17, right: 17 })),
  )
  assert.equal(Object.keys(final.domains!.duty!).length, shifts.length)
  assert.deepEqual(final.drafts, {})
  const { domains, ...rest } = final
  assert.deepEqual(Object.keys(domains!).sort(), ['duty', 'version'])
  assert.deepEqual(rest, baseline)
})

test('中断后恢复仍要听完，旧回调和过期的选择不能改变作答', async () => {
  const p = fresh(),
    s = station(p)
  const listen = { kind: 'start', token: 'before-reload' } as const
  s.reject(0, now, { kind: 'begin', seed: -1 }, { kind: 'begin', seed: 2 ** 31 })
  s.send(0, now, begin, listen)
  s.reject(0, now, choose(first.call.correct), submit, close, { kind: 'end', token: 'other' })
  const restored = await restore(await backup(p, ''), '')
  const t = station(restored)
  assert.deepEqual(order(s.record(), 0), order(t.record(), 0))
  assert.equal(t.record().cards[0].heard, false)
  const stale = t.raw()
  t.send(0, now, { kind: 'start', token: 'fresh' })
  t.reject(0, now, { kind: 'end', token: listen.token }, choose(0))
  // End uses the matching token even though its listener captured the pre-play snapshot.
  assert.equal(changeDuty(restored, first, 0, stale, { kind: 'end', token: 'fresh' }, now), true)
  t.reject(0, now, { kind: 'end', token: 'fresh' }, clip(0), choose(-1), choose(4), choose(2.1))
  t.send(0, now, choose(first.call.correct), submit)
  assert.equal(t.record().cards[0].first?.right, true)
  assert.equal(credit(t.record().cards[0]), false)
  t.reject(0, now, submit, show, retry, choose(0))
  t.send(0, now, close)
  t.reject(0, now, close, { kind: 'end', token: listen.token })
  t.reject(1, now - 1, clip(0), choose(0))
  t.reject(1, now, show, listen, clip(-1), clip(first.desk.lines.length), clip(1.5))
  const old = t.raw()
  t.send(1, now, choose(first.desk.correct))
  const current = t.raw()
  assert.equal(changeDuty(restored, first, 1, old, choose((first.desk.correct + 1) % 4), now), false)
  assert.equal(t.raw(), current)
  const [a, b] = first.desk.proof
  t.send(1, now, clip(a))
  t.reject(1, now, submit)
  t.send(1, now, clip(b))
  t.reject(1, now, clip(first.desk.lines.findIndex((_, j) => j !== a && j !== b)))
  t.send(1, now, clip(a), clip(a), submit, close)
  assert.deepEqual(t.record().cards[1].proof, [b, a])
  const next = now + dayMs
  t.send(2, next, listen, show)
  t.reject(2, next, { kind: 'end', token: listen.token }, show, submit)
  t.send(2, next, write(first.later.accept[0]), close)
  assert.deepEqual(progress(restored, links, 1, next).scores, [
    { first: 1, right: 0 },
    { first: 1, right: 1 },
    { first: 1, right: 0 },
  ])
})

test('重听或先看稿都能交接，答对只算辅助；选对依据但处理有误时重试只需换便签', () => {
  const p = fresh(),
    s = station(p)
  s.send(0, now, begin)
  s.hear(0, now, 'first')
  s.hear(0, now, 'replay')
  s.send(0, now, choose(first.call.correct), submit, close)
  s.send(1, now, ...first.desk.proof.map(clip), choose((first.desk.correct + 1) % 4), submit, retry)
  assert.deepEqual(s.record().cards[1].proof, first.desk.proof)
  assert.equal(s.record().cards[1].choice, undefined)
  s.send(1, now, choose(first.desk.correct), submit, close)
  s.send(2, now + dayMs, show, write(first.later.accept[0]), close)
  const r = s.record()
  assert.deepEqual(
    r.cards.map((c) => c.plays),
    [2, 0, 0],
  )
  assert.deepEqual(
    r.cards.map((c) => c.first?.right),
    [true, false, true],
  )
  assert.deepEqual(r.cards.map(credit), [false, false, false])
  assert.equal(progress(p, links, 1, now + dayMs).finished, 1)
})

test('首次答错后换提示、修改便签和回电，保存订正同时保留原先的误选与原文', async () => {
  const p = fresh(),
    s = station(p)
  const wrong = (first.call.correct + 1) % 4
  s.send(0, now, begin)
  s.hear(0, now)
  s.send(0, now, choose(wrong), submit)
  s.reject(0, now, close)
  s.send(0, now, retry, show, choose(first.call.correct), submit, close)
  const [a, b] = first.desk.proof
  const unrelated = first.desk.lines.findIndex((_, j) => j !== a && j !== b)
  s.send(1, now, choose(first.desk.correct), clip(unrelated), clip(b), submit)
  s.reject(1, now, close)
  s.send(1, now, retry)
  const revised = s.record().cards[1]
  assert.equal(revised.choice, first.desk.correct)
  assert.deepEqual(revised.proof, [])
  s.send(1, now + 100, clip(a), clip(b), submit, close)
  assert.equal(shiftDue(s.record()), now + 100 + dayMs)
  const next = now + 100 + dayMs
  s.hear(2, next)
  s.send(2, next, write('あかい'))
  s.reject(2, next, close, write(first.later.accept[0]))
  s.send(2, next, retry, write(first.later.accept[0]), close)
  const restored = await restore(await backup(p, ''), '')
  const cards = station(restored).record().cards
  assert.ok(
    cards.every((c) => c.first?.alone && !c.first.right && c.tries === 2 && c.last?.right && c.closed),
  )
  assert.equal(cards[0].first?.choice, wrong)
  assert.deepEqual(cards[1].first?.proof, [unrelated, b])
  assert.equal(cards[2].first?.text, 'あかい')
  assert.deepEqual(
    progress(restored, links, 1, next).scores,
    [0, 1, 2].map(() => ({ first: 1, right: 0 })),
  )
})

test('推荐先回到未读回执，再接隔日电话和未交班的便签，最后选离当前站最近的已回信章节', () => {
  const p = fresh()
  const [a, b, c] = shifts
  const pick = (at: number) => progress(p, links, b.day, at).next?.v.id
  const ch = chapterFor(b.day)
  for (const index of ch.task.answer)
    sendMove(p, ch, readRecord(p, letterKey(ch)), { kind: 'pick', index })
  sendMove(p, ch, readRecord(p, letterKey(ch)), { kind: 'check' })
  assert.equal(pick(now), undefined)
  // Only chapter visitation matters for this recommendation. Supply an existing four-step receipt.
  const visit = { day: ch.end, title: '', task: '', steps: 4 as const }
  const journey = start(42)
  journey.firstRun = Array.from({ length: 4 }, () => ({ ...journey.current, solved: true, last: '済' }))
  p.drafts[sessionKey(visit)] = JSON.stringify(journey)
  assert.equal(pick(now), b.id)
  station(p, a).handoff(now)
  const active = station(p, c)
  active.send(0, now, begin)
  assert.equal(pick(now), c.id)
  const next = now + dayMs
  assert.equal(pick(next), a.id)
  active.send(0, next, show, choose(c.call.correct), submit)
  assert.equal(pick(next), c.id)
  active.send(0, next, close)
  assert.equal(pick(next), a.id)
})

test('损坏的值班记录不跳关，不凭错误答案的成功标志或越界的纸夹得分', () => {
  const p = fresh(),
    s = station(p)
  s.handoff(now)
  const due = now + dayMs
  s.hear(2, due)
  s.send(2, due, write(first.later.accept[0]), close)
  for (const malformed of ['{', 'null', '{"seed":0,"cards":[]}', undefined])
    assert.equal(readDuty(malformed, first), undefined)
  const corrupt = (change: (r: DutyRecord) => void) => {
    const r = s.record()
    change(r)
    assert.equal(readDuty(JSON.stringify(r), first), undefined)
  }
  corrupt((r) => {
    r.cards[0].closed = false
  })
  corrupt((r) => {
    r.cards[0].plays = 0
  })
  corrupt((r) => {
    r.cards[0].shown = true
  })
  corrupt((r) => {
    r.cards[2].first!.at = r.cards[2].last!.at = due - 1
  })
  corrupt((r) => {
    r.cards[1].first!.at = r.cards[1].last!.at = now - 1
  })
  corrupt((r) => {
    r.cards[0].choice = r.cards[0].last!.choice = r.cards[0].first!.choice = (first.call.correct + 1) % 4
  })
  corrupt((r) => {
    r.cards[1].proof = r.cards[1].first!.proof = r.cards[1].last!.proof = [0, 0]
  })
  corrupt((r) => {
    r.cards[1].proof = r.cards[1].first!.proof = r.cards[1].last!.proof = [30, 31]
  })
  corrupt((r) => {
    r.cards[1].proof =
      r.cards[1].first!.proof =
      r.cards[1].last!.proof =
        [first.desk.proof[0], first.desk.lines.findIndex((_, j) => !first.desk.proof.includes(j))]
  })
  corrupt((r) => {
    r.cards[2].first!.text = r.cards[2].last!.text = 'あかい'
  })
  const another = station(p, shifts[1])
  another.send(0, now, begin)
  another.reject(
    0,
    now,
    { kind: 'start', token: '' },
    { kind: 'start', token: '   ' },
    { kind: 'start', token: 'x'.repeat(81) },
    { kind: 'start', token: 12 } as unknown as DutyAction,
    { kind: 'unknown' } as unknown as DutyAction,
  )
  another.send(0, now, show, choose(shifts[1].call.correct), submit, close)
  const broken = another.record()
  broken.cards[1].proof = [30, 31]
  p.drafts[dutyKey(shifts[1].id)] = JSON.stringify(broken)
  assert.equal(readDuty(another.raw(), shifts[1]), undefined)
  another.send(0, now, begin)
  assert.equal(statusOf(another.record(), now), 'call')
  assert.equal(statusOf(s.record(), due), 'done')
})
