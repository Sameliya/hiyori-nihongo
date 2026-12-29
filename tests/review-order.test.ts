import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shuffle } from '../src/lib/exam'
import { fresh, mistake, profileSchema } from '../src/lib/profile'
import { nextReviewSeed, reviewSeed } from '../src/lib/reviewOrder'
import { questionError } from '../src/lib/seats'
import { readSources } from '../scripts/parse'

const when = Date.UTC(2026, 3, 5, 12)
const paper = readSources().papers.N1

test('同场交卷的错题按卷号、题号、记录时间和错次区分，四个位置都有答案', () => {
  for (const name of ['N1', 'N1B', 'N1C']) {
    const group = Array.from({ length: 71 }, (_, i) => ({
      id: 'exam:' + name + ':' + name + '-' + (i + 1),
      count: 1,
      at: when,
    }))
    for (const rows of [
      group,
      group.map((v, i) => ({ ...v, at: when + i })),
      group.map((_, i) => ({ ...group[0], count: i + 1 })),
      group.map((_, i) => ({ ...group[0], at: when + i })),
    ]) {
      const seeds = rows.map((item) => reviewSeed(item, {}))
      assert.equal(new Set(seeds).size, rows.length)
      const positions = seeds.map((s) => shuffle(4, s).indexOf(0))
      assert.equal(new Set(positions.slice(0, 25)).size, 4)
      for (let j = 0; j < 4; j++) assert.ok(positions.filter((n) => n === j).length < rows.length / 2)
    }
  }
})

test('看过解析再重答可以换序，读档后能恢复，不改原错题、首答或复习排期', () => {
  const p = fresh()
  for (const q of paper) mistake(p, questionError(q, -1, 'exam:N1:' + q.id, 100), when)
  const before = structuredClone(p)
  for (const item of Object.values(p.mistakes)) {
    const size = item.options!.length
    let previous = reviewSeed(item, p.drafts)
    for (let turn = 0; turn < 10; turn++) {
      const seed = nextReviewSeed(item, p.drafts, previous)
      assert.equal(seed, reviewSeed(item, p.drafts))
      assert.notDeepEqual(shuffle(size, seed), shuffle(size, previous))
      previous = seed
    }
  }
  const restored = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  for (const [id, item] of Object.entries(p.mistakes)) {
    const original = reviewSeed(item, p.drafts)
    assert.equal(reviewSeed(restored.mistakes[id], restored.drafts), original)
    assert.notEqual(reviewSeed(item, p.drafts, 1), original)
  }
  assert.deepEqual({ ...p, drafts: {} }, before)
})

test('旧档的长题号可以重排，不超过草稿键长度', () => {
  const p = fresh()
  for (const tail of ['甲', '乙']) {
    const item = { id: '题'.repeat(299) + tail, count: 1, at: when, options: ['一', '二', '三'] }
    nextReviewSeed(item, p.drafts, reviewSeed(item, p.drafts))
  }
  assert.equal(Object.keys(p.drafts).length, 2)
  assert.deepEqual(profileSchema.parse(p).drafts, p.drafts)
})
