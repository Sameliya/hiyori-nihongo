import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toKatakana } from 'wanakana'
import { buildMailbags } from '../scripts/mailbags'
import { wordId } from '../src/lib/course'
import { currentXp, enqueue, fresh, profileSchema, reviewCard, wordCue } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import {
  apply,
  blank,
  candidates,
  delivery,
  dueAt,
  finished,
  needsAudio,
  officeKey,
  officePage,
  options,
  post,
  readOffice,
  reading,
  roundSize,
  soundGroup,
  type Ledger,
  type Move,
  type Office,
  type Round,
} from '../src/postoffice/game'
import type { MailWord } from '../src/postoffice/types'

const bags = buildMailbags()
const bag = bags[0]
const key = officeKey(bag.day)
const day = 86400000
const t0 = Date.parse('2026-12-10T23:50:00Z')
const stamp = (at = t0): Ledger => ({ visits: 1, first: true, mistakes: 0, retained: 0, at })
const known = (words: MailWord[], at = t0): Office => ({
  ledger: Object.fromEntries(words.map((w) => [wordId(w), stamp(at)])),
  sets: 1,
})
const begin = (mode: Round['mode'], seed = 42): Move => ({ type: 'begin', mode, seed })
const next = { type: 'next' } as const
const heard = { type: 'heard' } as const
const help = { type: 'help' } as const
const close = { type: 'close' } as const
const queue = { type: 'queue' } as const

function live(s: Office) {
  assert.ok(s.round)
  return s.round
}

function active(s: Office, b = bag) {
  const task = delivery(b, live(s))
  assert.ok(task)
  return task
}

function answer(s: Office, at = t0, b = bag) {
  const { listen, w } = active(s, b)
  if (listen || needsAudio(w)) s = apply(s, b, heard, at)
  const result = apply(
    s,
    b,
    listen ? { type: 'pick', value: wordId(w) } : { type: 'write', value: w.reading },
    at,
  )
  assert.equal(live(result).solved, true, wordId(w))
  return result
}

function finish(s: Office, at = t0, b = bag) {
  const left = live(s).ids.length * 2 - live(s).results.length
  for (let i = 0; i < left; i++) s = apply(answer(s, at, b), b, next, at)
  assert.ok(finished(live(s)))
  return s
}

test('百袋 4290 个词都能独立出三选一，候选不同音、不同形，实际判题接受平片假名', () => {
  assert.equal(bags.length, 100)
  const tested = new Set<string>()
  for (const b of bags)
    for (const w of b.words) {
      const id = wordId(w)
      tested.add(id)
      for (const seed of [0, 0x7fffffff]) {
        const choices = candidates(b, w, seed)
        assert.equal(choices.length, 3, id)
        assert.equal(choices.filter((c) => wordId(c) === id).length, 1, id)
        assert.ok(
          choices.every((c) => b.words.includes(c)),
          id,
        )
        assert.equal(new Set(choices.map((c) => c.term)).size, 3, id)
        assert.equal(new Set(choices.map((c) => reading(c.reading))).size, 3, id)
        assert.equal(new Set(choices.map(soundGroup)).size, 3, id)
      }
      let s = apply(known([w]), b, begin('practice'), t0)
      assert.equal(active(s, b).listen, false)
      if (needsAudio(w)) s = apply(s, b, heard, t0)
      for (const value of [w.reading, toKatakana(w.reading)]) {
        assert.equal(live(apply(s, b, { type: 'write', value }, t0)).solved, true, id)
      }
    }
  assert.equal(tested.size, 4290)
})

test('同音异义和同形异读各有自己的词音键，但不能一起充当听辨选项', () => {
  for (const [n, first, second] of [
    [10, '雨・あめ', '飴・あめ'],
    [18, '行っ・いっ', '行っ・おこなっ'],
    [99, '頂きます・いただきます', 'いただきます・いただきます'],
  ] as const) {
    const b = bags[n - 1]
    for (const [id, other] of [
      [first, second],
      [second, first],
    ]) {
      const w = b.words.find((t) => wordId(t) === id)
      assert.ok(w, id)
      for (let i = 0; i < 12; i++) assert.ok(!candidates(b, w, i).map(wordId).includes(other), id)
      assert.ok(
        options(b, known([w]).ledger, t0)
          .unused.map(wordId)
          .includes(other),
      )
    }
  }
  for (const [a, b] of [
    ['おお', 'おう'],
    ['こう', 'こー'],
    ['えい', 'ええ'],
    ['どお', 'どー'],
    ['じ', 'ぢ'],
    ['ず', 'づ'],
    ['お', 'を'],
  ]) {
    const like = (r: string) => ({ ...bag.words[0], reading: r })
    assert.equal(soundGroup(like(a)), soundGroup(like(b)))
    assert.notEqual(reading(a), reading(b))
  }
})

test('长音、促音、拗音、小元音及同音异拼仍严格判错，半角、空白与分解浊点可归一化', () => {
  for (const [n, term, wrong, right] of [
    [2, 'コーヒー', 'コヒー', ' ｺｰ ﾋｰ　'],
    [2, 'パーティー', 'パーテイー', 'ﾊﾟｰﾃｨｰ'],
    [5, '学校', 'がこう', 'か\u3099っこう'],
    [3, '写真', 'しやしん', 'シャシン'],
    [3, '地図', 'ちづ', 'チズ'],
    [18, '東京', 'とーきょー', 'トウキョウ'],
    [90, 'ファン', 'ふあん', 'ファン'],
  ] as const) {
    const b = bags[n - 1]
    const w = b.words.find((c) => c.term === term)
    assert.ok(w, term)
    let s = apply(known([w]), b, begin('practice'), t0)
    if (needsAudio(w)) {
      assert.equal(apply(s, b, { type: 'write', value: right }, t0), s)
      s = apply(s, b, heard, t0)
      assert.equal(live(s).helped, false)
    }
    for (const value of ['', '  ', '漢字', 'ABC', 'あ。', 'あ'.repeat(25), ' '.repeat(201) + right]) {
      assert.equal(apply(s, b, { type: 'write', value }, t0), s)
    }
    const miss = apply(s, b, { type: 'write', value: wrong }, t0)
    assert.equal(live(miss).solved, false, term)
    assert.equal(live(miss).misses, 1, term)
    assert.equal(apply(miss, b, next, t0), miss)
    assert.equal(apply(miss, b, { type: 'write', value: reading(wrong) }, t0), miss)
    const fixed = apply(miss, b, { type: 'write', value: right }, t0)
    assert.equal(live(fixed).solved, true, term)
    assert.equal(live(apply(fixed, b, next, t0)).results[0].misses, 1)
  }
})

test('真实尾袋余 1～4 词，初学先听后写，回访和加练先写后听，刷新不变题、不提前结算', () => {
  assert.equal(roundSize, 4)
  for (const size of [1, 2, 3, 4])
    for (const mode of ['new', 'return', 'practice'] as const) {
      const words = bag.words.slice(-size)
      const init = mode === 'new' ? known(bag.words.slice(0, -size)) : known(words)
      const now = mode === 'return' ? t0 + day : t0
      let s = apply(init, bag, begin(mode), now)
      const ids = live(s).ids
      assert.deepEqual(new Set(ids), new Set(words.map(wordId)))
      for (let i = 0; i < size * 2; i++) {
        const task = active(s)
        assert.equal(task.listen, mode === 'new' ? i < size : i >= size)
        assert.equal(wordId(task.w), ids[i % size])
        assert.equal(task.choices.length, task.listen ? 3 : 0)
        const loaded = readOffice(JSON.stringify(s), bag)!
        assert.deepEqual(active(loaded), task)
        assert.equal(apply(loaded, bag, begin('new', 999), now), loaded)
        assert.equal(apply(loaded, bag, close, now), loaded)
        assert.equal(apply(loaded, bag, next, now), loaded)
        const solved = answer(loaded, now)
        assert.equal(apply(solved, bag, help, now), solved)
        assert.deepEqual(solved.ledger, init.ledger)
        assert.equal(solved.sets, init.sets)
        s = apply(readOffice(JSON.stringify(solved), bag)!, bag, next, now)
        assert.equal(live(s).results.length, i + 1)
      }
      assert.ok(finished(live(s)))
      assert.equal(s.sets, init.sets + 1)
      assert.deepEqual(
        live(s).results.map((t) => t.id),
        [...ids, ...ids],
      )
      assert.equal(delivery(bag, live(s)), undefined)
      assert.equal(apply(s, bag, next, now), s)
      assert.equal(apply(s, bag, close, now).round, undefined)
    }
})

test('误选、求助和汉字读音提示均留下首过证据，重复点错不累加，订正后仍可正常投递', () => {
  let s = apply(blank(), bag, begin('new'), t0)
  assert.deepEqual(new Set(live(s).ids), new Set(bag.words.slice(0, 4).map(wordId)))
  const { w, choices } = active(s)
  const correct = { type: 'pick', value: wordId(w) } as const
  const wrong = { type: 'pick', value: wordId(choices.find((c) => c !== w)!) } as const
  assert.equal(apply(s, bag, correct, t0), s)
  s = apply(s, bag, heard, t0)
  assert.equal(apply(s, bag, heard, t0), s)
  assert.equal(apply(s, bag, { type: 'write', value: w.reading }, t0), s)
  assert.equal(apply(s, bag, { type: 'pick', value: '别课・べつ' }, t0), s)
  s = apply(s, bag, wrong, t0)
  assert.equal(apply(s, bag, wrong, t0), s)
  assert.equal(apply(s, bag, next, t0), s)
  s = apply(apply(s, bag, correct, t0), bag, next, t0)
  const helped = active(s).w
  s = apply(s, bag, help, t0)
  assert.equal(apply(s, bag, help, t0), s)
  s = finish(s)
  assert.equal(s.ledger[wordId(w)].mistakes, 1)
  for (const id of live(s).ids) {
    assert.equal(s.ledger[id].first, id !== wordId(w) && id !== wordId(helped))
    assert.equal(s.ledger[id].retained, 0)
    assert.equal(s.ledger[id].checkedAt, undefined)
  }
  const marked = structuredClone(s.ledger)
  s = finish(apply(s, bag, begin('practice'), t0 + 1), t0 + 1)
  for (const id of live(s).ids) assert.equal(s.ledger[id].first, marked[id].first)
  const kanji = bag.words.find((t) => t.term === '私')!
  const replay = apply(known([kanji]), bag, begin('return'), t0 + day)
  const withHint = apply(replay, bag, heard, t0 + day)
  assert.equal(live(withHint).helped, true)
  const mark = finish(withHint, t0 + day).ledger[wordId(kanji)]
  assert.equal(mark.lastHit, false)
  assert.equal(mark.retained, 0)
})

test('隔日从精确 24 小时开始，第二次延迟为 7 天，30 天档封顶，听选失误不冒充整轮掌握', () => {
  const one = bag.words[2],
    id = wordId(one)
  let s = known([one])
  for (const [wait, retained] of [
    [1, 1],
    [7, 2],
    [30, 2],
  ]) {
    const due = s.ledger[id].at + wait * day
    assert.equal(dueAt(s.ledger[id]), due)
    assert.deepEqual(options(bag, s.ledger, due - 1).due, [])
    assert.equal(apply(s, bag, begin('return'), due - 1), s)
    assert.deepEqual(options(bag, s.ledger, due).due, [one])
    s = finish(apply(s, bag, begin('return'), due), due)
    assert.equal(s.ledger[id].retained, retained)
    assert.equal(s.ledger[id].lastHit, true)
    assert.equal(s.ledger[id].checkedAt, due)
    assert.equal(s.ledger[id].at, due)
  }
  const now = dueAt(s.ledger[id])
  let r = apply(s, bag, begin('return'), now)
  r = apply(answer(r, now), bag, next, now)
  assert.ok(active(r).listen)
  const miss = active(r).choices.find((w) => wordId(w) !== id)!
  r = apply(apply(r, bag, heard, now), bag, { type: 'pick', value: wordId(miss) }, now)
  const reset = finish(r, now).ledger[id]
  assert.equal(reset.retained, 0)
  assert.equal(reset.mistakes, 1)
  assert.equal(reset.lastHit, true)
  assert.equal(dueAt(reset), now + day)
})

test('同日重练不能冒充延迟回忆，出错订正也不会把已经排好的隔日复习向后推', () => {
  const one = bag.words[2],
    id = wordId(one),
    start = known([one])
  const now = t0 + day - 1
  const s = apply(start, bag, begin('practice'), now)
  const passing = finish(s, now).ledger[id]
  assert.equal(passing.checkedAt, undefined)
  assert.equal(passing.retained, 0)
  assert.equal(dueAt(passing), t0 + day)
  const wrong = apply(s, bag, { type: 'write', value: 'あいう' }, now)
  const fixed = finish(wrong, now).ledger[id]
  assert.equal(fixed.mistakes, 1)
  assert.equal(fixed.checkedAt, undefined)
  assert.equal(dueAt(fixed), t0 + day)
})

test('七日档未到期的独立加练不能提前升级，也不能用今天的正确覆盖上次回访的首答', () => {
  const one = bag.words[2],
    id = wordId(one)
  const due = t0 + day
  const s = finish(apply(known([one]), bag, begin('return'), due), due)
  const early = due + 7 * day - 1
  const replay = apply(s, bag, begin('practice'), early)
  const trained = finish(replay, early).ledger[id]
  assert.equal(trained.checkedAt, due)
  assert.equal(trained.retained, 1)
  assert.equal(dueAt(trained), due + 7 * day)
  const failed = finish(apply(replay, bag, help, early), early).ledger[id]
  assert.equal(failed.checkedAt, due)
  assert.equal(failed.lastHit, true)
  assert.equal(failed.retained, 0)
  assert.equal(dueAt(failed), due + 7 * day)
})

test('提前加练的独立书写已经完成，即使跨过到期时间才点下一步也不能补记延迟命中', () => {
  const one = bag.words[2],
    id = wordId(one),
    start = known([one])
  const now = t0 + day - 1000
  let s = apply(start, bag, begin('practice'), now)
  s = apply(answer(s, now), bag, next, now)
  s = answer(s, now)
  s = apply(readOffice(JSON.stringify(s), bag)!, bag, next, t0 + day)
  assert.equal(s.ledger[id].checkedAt, undefined)
  assert.equal(s.ledger[id].lastHit, undefined)
  assert.equal(s.ledger[id].retained, 0)
  assert.deepEqual(options(bag, s.ledger, t0 + day).due, [one])
})

test('回访优先选最早到期的四词，同一时刻优先错得较多的词', () => {
  const words = bag.words.slice(0, 6)
  const s = known(words)
  s.ledger[wordId(words[5])].at -= 100
  s.ledger[wordId(words[4])].mistakes = 2
  s.ledger[wordId(words[3])].mistakes = 5
  s.ledger[wordId(words[2])].mistakes = 1
  s.ledger[wordId(words[1])].at += 1
  const r = apply(s, bag, begin('return'), t0 + day)
  assert.deepEqual(new Set(live(r).ids), new Set(words.slice(2).map(wordId)))
})

test('旧版档案、课程草稿、复习评级可往返备份。仅手动加入错词去重，不触发代评级', async () => {
  let p = fresh()
  p.day = 71
  p.drafts['note:5'] = '駅の前'
  p.steps['5'] = ['听力']
  const existing = wordCue(bag.words[0], bag.day)
  enqueue(p, existing, t0 - day)
  reviewCard(p, existing.id, 3, 10, t0 - day)
  p = await restore(await backup(p, ''), '')
  assert.deepEqual(readOffice(readRecord(p, key), bag), blank())
  assert.equal(readRecord(p, key), undefined)
  const before = structuredClone(p)
  const send = (m: Move) => post(p, bag, readRecord(p, key), m, t0)
  assert.ok(send(begin('new')))
  assert.equal(send(queue), false)
  let newId = ''
  for (let i = 0; i < 8; i++) {
    const s = readOffice(readRecord(p, key), bag)!
    const task = active(s)
    const id = wordId(task.w)
    if (task.listen || needsAudio(task.w)) assert.ok(send(heard))
    if (task.w === bag.words[0] || task.w === bag.words[1]) assert.ok(send(help))
    if (task.w === bag.words[2]) {
      newId = 'word:' + id
      assert.ok(
        send(
          task.listen
            ? { type: 'pick', value: wordId(task.choices.find((w) => w !== task.w)!) }
            : { type: 'write', value: 'ちがう' },
        ),
      )
    }
    assert.ok(send(task.listen ? { type: 'pick', value: id } : { type: 'write', value: task.w.reading }))
    assert.ok(send(next))
    if (i === 2) p = await restore(await backup(p, ''), '')
  }
  assert.equal(p.drafts[officePage], String(bag.day))
  assert.deepEqual(p.cards, before.cards)
  assert.equal(p.day, 71)
  assert.equal(p.drafts['note:5'], '駅の前')
  assert.deepEqual(p.steps, before.steps)
  assert.deepEqual(p.mistakes, before.mistakes)
  assert.equal(p.log.length, before.log.length + 1)
  assert.equal(currentXp(p), currentXp(before) + 4)
  const log = structuredClone(p.log)
  const latest = readRecord(p, key)
  assert.equal(post(p, bag, latest, queue, Number.MAX_SAFE_INTEGER), false)
  assert.deepEqual(p.cards, before.cards)
  assert.ok(send(queue))
  assert.equal(send(queue), false)
  assert.equal(readRecord(p, key), latest)
  assert.deepEqual(p.log, log)
  assert.deepEqual(p.cards[existing.id], before.cards[existing.id])
  assert.deepEqual(Object.keys(p.cards).sort(), [existing.id, wordCue(bag.words[1], 1).id, newId].sort())
  for (const id of Object.keys(p.cards).filter((k) => k !== existing.id)) {
    assert.equal(p.cards[id].memory.reps, 0)
    assert.equal(p.cards[id].memory.last_review, undefined)
    assert.equal(p.cards[id].memory.due, new Date(t0).toISOString())
  }
  assert.deepEqual(
    await restore(await backup(p, ''), ''),
    profileSchema.parse(JSON.parse(JSON.stringify(p))),
  )
  assert.ok(send(close))
  assert.equal(post(p, bag, latest, queue, t0), false)
  assert.ok(send(begin('practice', 55)))
  assert.equal(live(readOffice(readRecord(p, key), bag)!).mode, 'practice')
})

test('无可选词时无副作用，整袋收齐后可重练但不再加经验，满计数仍可保存', () => {
  const empty = blank()
  for (const mode of ['practice', 'return'] as const)
    assert.equal(apply(empty, bag, begin(mode), t0), empty)
  let s = empty
  for (let i = 0; i < bag.words.length; i += roundSize) {
    s = finish(apply(s, bag, begin('new', i), t0))
    assert.equal(Object.keys(s.ledger).length, Math.min(i + roundSize, bag.words.length))
  }
  assert.equal(apply(s, bag, begin('new'), t0), s)
  assert.deepEqual(options(bag, s.ledger, t0).unused, [])
  const p = fresh()
  s.sets = 9999
  for (const entry of Object.values(s.ledger)) {
    entry.visits = 9999
    entry.mistakes = 9999
  }
  s = apply(s, bag, begin('practice'), t0)
  const first = wordId(active(s).w)
  s = apply(s, bag, heard, t0)
  for (let i = 0; i < 110; i++)
    s = apply(s, bag, { type: 'write', value: i % 2 ? 'あいう' : 'かきく' }, t0)
  assert.equal(live(s).misses, 99)
  for (let i = 0; i < 7; i++) s = apply(answer(s), bag, next, t0)
  p.drafts[key] = JSON.stringify(answer(s))
  assert.ok(post(p, bag, readRecord(p, key), next, t0))
  const saved = readOffice(readRecord(p, key), bag)!
  assert.equal(saved.sets, 9999)
  assert.equal(saved.ledger[first].mistakes, 9999)
  assert.equal(saved.ledger[first].visits, 9999)
  assert.equal(currentXp(p), 0)
  assert.deepEqual(p.cards, {})
  assert.equal(profileSchema.safeParse(p).success, true)
})

test('旧页面的播放和结算事件过期后不修改新进度，各课独立保存', () => {
  const p = fresh()
  assert.ok(post(p, bag, undefined, begin('new'), t0))
  const old = readRecord(p, key)
  assert.ok(post(p, bag, old, heard, t0))
  const snapshot = structuredClone(p)
  assert.equal(post(p, bag, old, help, t0), false)
  assert.equal(post(p, bag, undefined, begin('new', 1), t0), false)
  for (const wrong of [-1, NaN, Infinity, 1.5])
    assert.equal(post(p, bag, readRecord(p, key), help, wrong), false)
  assert.deepEqual(p, snapshot)
  assert.ok(post(p, bags[1], undefined, begin('new', 88), t0))
  assert.equal(readRecord(p, key), readRecord(snapshot, key))
  assert.equal(p.drafts[officePage], '2')
  const newSave = readRecord(p, officeKey(2))
  // Submit actual actions against the profile, then replay the obsolete finish event.
  let s = readOffice(readRecord(p, key), bag)!
  for (let i = 0; i < 7; i++) s = apply(answer(s), bag, next, t0)
  const beforeFinish = JSON.stringify(answer(s))
  p.drafts[key] = beforeFinish
  assert.ok(post(p, bag, beforeFinish, next, t0))
  assert.equal(readOffice(readRecord(p, key), bag)?.sets, 1)
  assert.equal(p.log.length, 1)
  assert.equal(currentXp(p), 4)
  const saved = structuredClone(p)
  assert.equal(post(p, bag, beforeFinish, next, t0 + 600), false)
  assert.equal(post(p, bag, readRecord(p, key), next, t0 + 600), false)
  assert.deepEqual(p, saved)
  assert.equal(readRecord(p, officeKey(2)), newSave)
})

test('损坏 JSON、非法键、负数、重复进度和错序结果不能推进或覆盖现有存档', () => {
  const p = fresh()
  const start = apply(blank(), bag, begin('new'), t0)
  const r = live(start)
  const first = live(apply(answer(start), bag, next, t0)).results[0]
  for (const seed of [-1, NaN, 1.1, 0x80000000])
    assert.equal(post(p, bag, undefined, begin('new', seed), t0), false)
  const broken = [
    '',
    'null',
    '{}',
    '{"sets":',
    '[]',
    '{"ledger":{"__proto__":{}},"sets":0}',
    JSON.stringify({ ...blank(), sets: 10000 }),
    JSON.stringify({ ...blank(), ledger: { [r.ids[0]]: { ...stamp(), visits: 0 } } }),
    JSON.stringify({ ...blank(), ledger: { [r.ids[0]]: { ...stamp(), retained: 3 } } }),
    ...[
      { ids: [] },
      { ids: [r.ids[0], r.ids[0]] },
      { mode: 'skip' },
      { seed: -1 },
      { began: -1 },
      { misses: 100 },
      { ids: bag.words.slice(0, 5).map(wordId) },
      { results: [{ ...first, id: r.ids[1] }] },
      { results: [{ ...first, misses: -1 }] },
      { results: Array(9).fill(first) },
    ].map((bad) => JSON.stringify({ ...start, round: { ...r, ...bad } })),
  ]
  for (const raw of broken) {
    p.drafts[key] = raw
    assert.equal(readOffice(raw, bag), null, raw)
    assert.equal(post(p, bag, raw, begin('new'), t0), false, raw)
    assert.equal(readRecord(p, key), raw)
  }
  const moved = JSON.stringify({ ...start, round: { ...r, ids: ['旧版・きゅうはん'] } })
  assert.deepEqual(readOffice(moved, bag), blank())
  assert.deepEqual(p.cards, {})
  assert.equal(p.log.length, 0)
})

test('伪造已答对、跳过听音或把错答标为已解决，不能凭下一步推进，仍保留已学记录', () => {
  const basic = known([bag.words.at(-1)!])
  const s = apply(basic, bag, begin('new'), t0)
  const r = live(s)
  for (const invalid of [
    { solved: true },
    { solved: true, last: r.ids[0], heard: false },
    { solved: true, last: r.ids[1], heard: true },
    { results: [{ id: r.ids[0], misses: 0, helped: false, heard: false }] },
  ]) {
    const p = fresh()
    const tampered = { ...s, round: { ...r, ...invalid } }
    const raw = JSON.stringify(tampered)
    p.drafts[key] = raw
    const restored = readOffice(raw, bag)
    assert.deepEqual(restored, basic, raw)
    assert.equal(apply(tampered, bag, next, t0), tampered)
    assert.equal(post(p, bag, raw, next, t0), false)
    assert.equal(p.log.length, 0)
    assert.deepEqual(p.cards, {})
  }
})
