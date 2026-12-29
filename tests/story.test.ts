import { readRecord } from '../src/lib/domains'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chapterFor, chapterNumber, chapters, letterPath, pageArt } from '../src/story/chapters'
import {
  changePost,
  fits,
  letterKey,
  memoKey,
  postOrder,
  postState,
  sendMove,
  type Move,
} from '../src/story/post'
import type { Chapter } from '../src/story/types'
import {
  completed,
  currentXp,
  diagnostics,
  enqueue,
  fresh,
  reviewCard,
  stepNames,
  type Profile,
} from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'

function move(p: Profile, ch: Chapter, action: Move) {
  sendMove(p, ch, readRecord(p, letterKey(ch)), action)
}

function pick(p: Profile, ch: Chapter, ...indices: number[]) {
  for (const index of indices) move(p, ch, { kind: 'pick', index })
}

test('从博多到东京，17 封信连续覆盖 100 课，邮戳、逐课故事与模型资源相符', () => {
  const places = [
    '福冈',
    '长崎',
    '冲绳',
    '兵库',
    '奈良',
    '大阪',
    '冈山',
    '德岛',
    '岐阜',
    '石川',
    '富山',
    '神奈川',
    '青森',
    '北海道',
    '群马',
    '东京',
    '东京',
  ]
  assert.deepEqual(
    chapters.map((c) => c.place.split('·')[0]),
    places,
  )
  assert.equal(new Set(chapters.flatMap((c) => [letterKey(c), memoKey(c)])).size, chapters.length * 2)
  assert.equal(new Set(chapters.map((c) => c.item)).size, chapters.length)
  assert.equal(new Set(chapters.flatMap((c) => c.beats)).size, 100)
  let day = 1
  for (const [index, ch] of chapters.entries()) {
    assert.equal(ch.start, day, ch.title)
    assert.equal(chapterNumber(ch), String(index + 1).padStart(2, '0'))
    assert.equal(ch.beats.length, ch.end - ch.start + 1, ch.title)
    assert.ok(ch.beats.length > 0)
    assert.match(ch.letter, /[ぁ-ん]/u)
    for (const text of [
      ch.title,
      ch.sender,
      ch.item,
      ch.intro,
      ch.culture,
      ch.translation,
      ch.reply,
      ...ch.beats,
    ])
      assert.ok(text.trim(), ch.id)
    assert.ok(existsSync('models/letters/' + ch.id + '.blend'), ch.id)
    for (; day <= ch.end; day++) {
      assert.equal(chapterFor(day), ch)
      assert.equal(letterPath(day), 'letters/' + day)
      assert.ok(existsSync('public/postcards/' + pageArt(day) + '.webp'), pageArt(day))
    }
  }
  assert.equal(day, 101)
  assert.equal(pageArt(2), 'letter-rain')
  assert.equal(pageArt(7), 'letter-stall')
})

test('选项乱序后仍按原索引判定，三类委托逐章走通，重复寄信不刷经验', async () => {
  const p = fresh()
  const kinds = new Set<string>()
  for (const ch of chapters) {
    const { choices, kind, answer } = ch.task
    kinds.add(kind)
    const displayed = postOrder(ch)
    assert.deepEqual(
      [...displayed].sort((a, b) => a - b),
      choices.map((_, i) => i),
    )
    assert.deepEqual(postOrder(ch), displayed)
    assert.equal(new Set(choices).size, choices.length)
    assert.ok(answer.length && fits(ch, answer), ch.id)
    if (kind === 'select') assert.equal(answer.length, 1)
    if (kind === 'pack') assert.ok(answer.length < choices.length)
    if (kind === 'order') assert.equal(answer.length, choices.length)
    const expected = kind === 'pack' ? [...answer].reverse() : answer
    const before = currentXp(p)
    for (const index of expected) {
      const position = displayed.indexOf(index)
      pick(p, ch, displayed[position])
    }
    move(p, ch, { kind: 'check' })
    const state = postState(p, ch)
    assert.equal(state.sent, true, ch.id)
    assert.deepEqual(state.first, expected)
    assert.equal(currentXp(p) - before, 10, ch.id)
    move(p, ch, { kind: 'check' })
    move(p, ch, { kind: 'clear' })
    pick(p, ch, 0)
    move(p, ch, { kind: 'translation' })
    move(p, ch, { kind: 'hint' })
    assert.deepEqual(postState(p, ch), state)
  }
  assert.deepEqual(kinds, new Set(['select', 'order', 'pack']))
  assert.equal(p.log.length, chapters.length)
  const saved = await restore(await backup(p, ''), '')
  for (const ch of chapters) {
    assert.equal(postState(saved, ch).sent, true)
    move(saved, ch, { kind: 'check' })
  }
  assert.equal(saved.log.length, chapters.length)
  assert.equal(currentXp(saved), chapters.length * 10)
  assert.deepEqual(completed(saved), [])
  assert.ok(diagnostics(saved).every((skill) => skill.total === 0))
})

test('译文和提示随未完成的来信保存，改正一处保留其他选择及首次错误', async () => {
  for (const kind of ['select', 'pack', 'order']) {
    const ch = chapters.find((c) => c.task.kind === kind)!
    const p = fresh()
    const { answer } = ch.task
    const prefix = answer.slice(0, -1)
    const missing = answer.at(-1)!
    const wrong =
      kind === 'order'
        ? [...answer.slice(0, -2), missing, answer.at(-2)!]
        : [...prefix, postOrder(ch).find((n) => !answer.includes(n))!]
    const empty = postState(p, ch)
    assert.equal(changePost(ch, empty, { kind: 'check' }), empty)
    move(p, ch, { kind: 'translation' })
    move(p, ch, { kind: 'hint' })
    pick(p, ch, ...wrong)
    move(p, ch, { kind: 'check' })
    move(p, ch, { kind: 'check' })
    assert.equal(currentXp(p), 0)
    const restored = await restore(await backup(p, ''), '')
    assert.deepEqual(postState(restored, ch), {
      selection: wrong,
      checked: true,
      sent: false,
      first: wrong,
      failures: 1,
      hint: true,
      translation: true,
    })
    if (kind === 'order') {
      pick(restored, ch, missing)
      move(restored, ch, { kind: 'check' })
      assert.equal(postState(restored, ch).failures, 1)
    } else if (kind === 'pack') {
      pick(restored, ch, wrong.at(-1)!)
      assert.deepEqual(postState(restored, ch).selection, prefix)
    }
    pick(restored, ch, missing)
    assert.deepEqual(postState(restored, ch).selection, answer)
    move(restored, ch, { kind: 'check' })
    const corrected = postState(restored, ch)
    assert.ok(corrected.sent)
    assert.deepEqual(corrected.first, wrong)
    assert.equal(corrected.failures, 1)
    assert.equal(currentXp(restored), 10)
  }
})

test('双标签页中，过期的提交不能替另一页寄出新选项', () => {
  const p = fresh(),
    ch = chapters.find((c) => c.task.kind === 'select')!
  const answer = ch.task.answer[0]
  pick(
    p,
    ch,
    postOrder(ch).find((k) => k !== answer)!,
  )
  const previous = readRecord(p, letterKey(ch))
  pick(p, ch, answer)
  sendMove(p, ch, previous, { kind: 'check' })
  assert.equal(postState(p, ch).sent, false)
  assert.equal(p.log.length, 0)
  const selected = readRecord(p, letterKey(ch))
  move(p, ch, { kind: 'check' })
  sendMove(p, ch, selected, { kind: 'check' })
  assert.equal(p.log.length, 1)
  assert.equal(currentXp(p), 10)
})

test('旧档保留六环节、笔记、写作草稿及复习排期，跨章回查的物件与留言可恢复', async () => {
  const legacy = fresh()
  legacy.day = 37
  legacy.steps[2] = [...stepNames]
  legacy.drafts['note:2'] = '雨の日'
  legacy.drafts['position:37:writing'] = '2'
  enqueue(
    legacy,
    {
      id: 'word:傘・かさ',
      kind: '单词',
      day: 2,
      front: '傘',
      back: '伞',
      audio: '傘・かさ',
      skill: '词汇',
    },
    1000,
  )
  reviewCard(legacy, 'word:傘・かさ', 3, 2, 9000)
  const p = await restore(await backup(legacy, ''), '')
  assert.deepEqual(p, legacy)
  const referenced = new Set<Chapter>()
  for (const c of chapters) {
    if (c.callback == null) continue
    const earlier = chapterFor(c.callback)
    assert.ok(c.callback >= 1 && c.callback < c.start)
    assert.ok(earlier.beats[c.callback - earlier.start])
    referenced.add(earlier)
  }
  assert.ok(referenced.size > 0)
  for (const c of referenced) {
    pick(p, c, ...c.task.answer)
    move(p, c, { kind: 'check' })
    p.drafts[memoKey(c)] = c.item + '，留给下一位。'
  }
  const reopened = await restore(await backup(p, ''), '')
  for (const c of referenced) {
    assert.equal(postState(reopened, c).sent, true)
    assert.equal(reopened.drafts[memoKey(c)], c.item + '，留给下一位。')
  }
  assert.deepEqual(reopened.cards, legacy.cards)
  assert.deepEqual(reopened.steps, legacy.steps)
  assert.equal(reopened.day, legacy.day)
  for (const [key, value] of Object.entries(legacy.drafts)) assert.equal(readRecord(reopened, key), value)
})

test('损坏的来信草稿、伪造的已寄标记和非法索引只影响该封信', () => {
  const p = fresh(),
    [ch, other] = chapters
  const empty = postState(p, ch)
  pick(p, other, ...other.task.answer)
  const saved = postState(p, other)
  for (const index of [-1, 0.5, ch.task.choices.length, NaN]) {
    assert.equal(changePost(ch, empty, { kind: 'pick', index }), empty)
  }
  const bad = [
    { selection: [-1] },
    { selection: [ch.task.choices.length] },
    { selection: [0, 0] },
    { first: [99] },
    { sent: true, selection: [] },
  ]
  for (const value of ['{', 'null', ...bad.map((fields) => JSON.stringify({ ...empty, ...fields }))]) {
    p.drafts[letterKey(ch)] = value
    assert.deepEqual(postState(p, ch), empty)
    assert.deepEqual(postState(p, other), saved)
    assert.equal(currentXp(p), 0)
  }
})

test('一百站的手帐照片与可编辑模型按站点一一对应', () => {
  const names = Array.from({ length: 100 }, (_, i) => pageArt(i + 1))
  assert.equal(new Set(names).size, 100)
  const rows = names.filter((name) => name.startsWith('station-'))
  assert.equal(rows.length, 81)
  for (const n of rows) assert.ok(existsSync('models/waypoints/' + n + '.blend'), n)
  for (const n of names.filter((n) => n.startsWith('letter-')))
    assert.ok(existsSync('models/letters/' + n.slice(7) + '.blend'), n)
})
