import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSources } from '../scripts/parse'
import { fresh, profileSchema, enqueue, reviewCard, due } from '../src/lib/profile'
import { bundles } from '../src/advanced/vocabulary'
import {
  cueFor,
  groups,
  kana,
  locate,
  options,
  problem,
  progress,
  readings,
  record,
} from '../src/advanced/practice'

const targets =
  '障壁 切望 辛うじて 補う 和らぐ 是非 全貌 傾ける 根本 専念 ずばり 戻す 支障 いささか 差し支えない 口ごもる 覆す 心細い 織り込む かばう もっぱら 打ち切る 大幅 あっけない 踏まえる'.split(
    ' ',
  )
test('N1 加练的 25 个目标词有独立搭配、例句和迁移题，练习材料没有复用卷面', () => {
  const { courses, papers } = readSources()
  const words = bundles.flatMap((b) => b.terms)
  const raw = JSON.stringify(papers.N1)
  assert.equal(words.length, 25)
  assert.equal(readings.length, 6)
  assert.deepEqual(words.map((w) => w.term).sort(), targets.sort())
  assert.equal(new Set(words.map((w) => w.prompt)).size, words.length)
  for (const b of bundles) {
    assert.equal(b.terms.length, 5)
    assert.equal(courses[b.day - 1]?.day, b.day)
    for (const w of b.terms) {
      assert.match(w.reading, /^[ぁ-ん]+$/)
      assert.ok(w.phrase.includes(w.term))
      assert.ok(w.note && w.zh && w.example)
      assert.equal(w.prompt.split('（　）').length, 2)
      const list = options(w, 999)
      assert.deepEqual(options(w, 999), list)
      assert.equal(new Set(list).size, 3)
      assert.ok(list.includes(w.term))
      for (const sentence of [
        w.example,
        w.prompt,
        ...(readings.includes(w) ? [problem(w, true).sentence] : []),
      ]) {
        assert.ok(!raw.includes(sentence))
      }
    }
  }
})
test('首次出错、刷新、再答与重复订正均保留第一次选择，读音与语境互不抵消', () => {
  const p = fresh(),
    w = readings[0]
  const q = problem(w, false)
  const sound = problem(w, true)
  record(p, q, '')
  assert.equal(progress(p, q).solved, false)
  record(p, q, w.alternatives[0])
  const saved = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  record(saved, q, w.alternatives[1])
  assert.equal(progress(saved, q).first, w.alternatives[0])
  assert.equal(progress(saved, sound).first, undefined)
  record(saved, q, w.term)
  record(saved, q, w.alternatives[1])
  assert.deepEqual(progress(saved, q), {
    first: w.alternatives[0],
    correct: false,
    repaired: true,
    solved: true,
  })
  record(saved, sound, kana(' ショウヘキ '))
  assert.equal(progress(saved, sound).correct, true)
  const { domains, ...other } = saved
  assert.deepEqual(domains, {
    version: 1,
    supplement: {
      ['context:' + w.term]: { first: w.alternatives[0], fixed: w.term },
      ['sound:' + w.term]: { first: w.reading },
    },
  })
  assert.deepEqual(other, freshFor(saved.created))
  function freshFor(created: number) {
    return { ...fresh(), created }
  }
})
test('主动收藏采用原词卡键，已有卡不重排，损坏游标可回到起点', () => {
  const p = fresh()
  for (const w of bundles.flatMap((b) => b.terms)) enqueue(p, cueFor(w))
  assert.equal(due(p).length, 25)
  const cue = cueFor(readings[0])
  reviewCard(p, cue.id, 3, 1)
  const old = p.cards[cue.id].memory
  enqueue(p, cueFor(readings[0]))
  assert.equal(p.cards[cue.id].memory, old)
  assert.equal(profileSchema.safeParse(p).success, true)
  assert.deepEqual(locate('5/5'), { group: groups.length - 1, index: 5 })
  for (const bad of ['9/0', '5/-1', '2/7', 'x', 'NaN', '__proto__'])
    assert.deepEqual(locate(bad), { group: 0, index: 0 })
})
