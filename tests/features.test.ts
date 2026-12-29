import assert from 'node:assert/strict'
import { test } from 'node:test'
import { produce } from 'immer'
import { society } from '../content/features/society'
import { science } from '../content/features/science'
import { business } from '../content/features/business'
import { debate } from '../content/features/debate'
import { pairKey, workOnPair, featureReport, type PairAction } from '../src/edition/feature'
import { fresh, profileSchema } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { reviewKnowledge } from '../src/knowledge/engine'
import { editionRoute } from '../src/knowledge/mastery'
import { nodeDue } from '../src/knowledge/schedule'
import { sections, reunite, share } from '../src/services/replica'

const features = [...society, ...science, ...business, ...debate].sort((a, b) => a.id - b.id)
test('十组跨文长读须读两份原稿，逐个定位六十处依据，情境题的选项长度相近', () => {
  assert.deepEqual(
    features.map((f) => f.id),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  )
  assert.deepEqual(
    [society, science, business, debate].map((items) => items.length),
    [3, 2, 2, 3],
  )
  const counts = [0, 0, 0, 0]
  const sources = new Set<string>()
  for (const f of features) {
    const sizes = f.sources.map((s) => [...s.text.replace(/\s+/g, '')].length)
    assert.ok(sizes.every((n) => n >= 360 && n <= 540) && sizes[0] + sizes[1] >= 800, f.title)
    for (const s of f.sources) {
      assert.ok(s.label && s.text.split('\n').filter(Boolean).length >= 2, f.title)
      sources.add(s.text)
    }
    for (const [i, q] of f.questions.entries()) {
      const item = f.title + ' ' + (i + 1)
      assert.equal(q.options.length, 4, item)
      assert.equal(new Set(q.options).size, 4, item)
      assert.ok(q.key >= 0 && q.key <= 3 && q.ask.length > 12 && q.why.length > 25, item)
      counts[q.key]++
      const lengths = q.options.map((v) => v.length)
      assert.ok(Math.max(...lengths) - Math.min(...lengths) <= 15, item)
      for (const [j, quote] of q.quotes.entries()) {
        assert.ok(quote.length >= 12 && quote.length <= 55, item + ' ' + quote.length)
        assert.equal(f.sources[j].text.split(quote).length, 2, item)
        assert.equal(f.sources[1 - j].text.includes(quote), false, item)
      }
    }
  }
  assert.equal(sources.size, 20)
  assert.ok(counts.every((n) => n >= 7 && n <= 8))
})
test('整组提交前无判断反馈，错题单独回到阅读题，跨设备保留首次证据及延迟补答', async () => {
  let p = fresh(),
    now = Date.UTC(2026, 11, 10)
  for (const f of features) {
    function submit(act: PairAction, success = true, revision = p.features?.[f.id]?.rev ?? 0) {
      const next = produce(p, (s) => {
        assert.equal(workOnPair(s, f, revision, act, now++), success)
      })
      if (!success) assert.equal(next, p)
      p = next
    }
    submit({ type: 'file' }, false)
    submit({ type: 'pick', value: 4 }, false)
    for (const [i, q] of f.questions.entries()) {
      if (i > 0) submit({ type: 'turn', position: i })
      submit({ type: 'pick', value: i === 2 ? (q.key + 1) % 4 : q.key })
      submit({ type: 'turn', position: (i + 1) % 3 }, false, 0)
      assert.equal(p.features?.[f.id]?.correct, undefined)
      assert.equal(p.knowledge?.nodes[pairKey(f.id, i)], undefined)
      if (i < 2) submit({ type: 'file' }, false)
    }
    submit({ type: 'file' })
    assert.deepEqual(p.features?.[f.id]?.correct, [true, true, false])
    submit({ type: 'file' }, false)
    submit({ type: 'pick', value: 0 }, false)
  }
  assert.equal(featureReport(p).right, 20)
  assert.deepEqual(
    featureReport(p).totals.map((row) => row.right),
    [10, 10, 0],
  )
  assert.deepEqual([p.awards, p.log, p.steps, p.scores, p.cards], [{}, [], {}, [], {}])
  const copy = await restore(await backup(p, ''), '')
  assert.deepEqual(share(copy), reunite(sections(share(p))))
  assert.equal(Object.keys(copy.knowledge!.nodes).length, 30)
  const id = pairKey(1, 2),
    n = copy.knowledge!.nodes[id]
  assert.ok(n.weak)
  assert.equal(editionRoute(n), 'edition/file-1/q2')
  const ref = { id, reps: 1, due: n.memory.due }
  assert.equal(reviewKnowledge(copy, ref, 3, nodeDue(n) - 1, true), false)
  assert.ok(reviewKnowledge(copy, ref, 3, nodeDue(n), true))
  assert.equal(reviewKnowledge(copy, ref, 3, nodeDue(n), true), false)
  assert.equal(copy.knowledge!.nodes[id].weak, false)
  assert.equal(featureReport(copy).right, 20)
  assert.ok(profileSchema.safeParse(copy).success)
})
