import assert from 'node:assert/strict'
import test from 'node:test'
import { produce } from 'immer'
import { society } from '../content/edition/society'
import { science } from '../content/edition/science'
import { business } from '../content/edition/business'
import { debate } from '../content/edition/debate'
import { type Desk, type Dispatch, desks } from '../src/edition/types'
import {
  canJudge,
  cards,
  change,
  drill,
  firstLabel,
  fragments,
  phase,
  nextReview,
  type Journal,
  type Action,
} from '../src/edition/engine'
import { checked, editionPlan, halfway, lineup, type Headline } from '../src/edition/lineup'
import { editionSchema } from '../src/edition/schema'
import { applyKnowledge, reconcileKnowledge } from '../src/knowledge/engine'
import { knowledgeKey, nodeDue } from '../src/knowledge/schedule'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'

const articles: Record<Desk, Dispatch[]> = { society, science, business, debate }
const menu = desks.flatMap((desk) =>
  articles[desk].map(({ id, mode, title }) => ({ desk, id, mode, title })),
)
const start = Date.UTC(2026, 10, 1)
const read = society[0]
const text = society[3]
const entry = (p: Journal, d: Dispatch) => p.edition?.entries[d.id]
const cite = (d: Dispatch): Action => {
  const [line, also] = fragments(d).flatMap((r, i) => (r.proof ? [i] : []))
  return { type: 'cite', line, also }
}
const practice = (
  p: Journal,
  d: Dispatch,
  ref: string,
  at: number,
  answer: 'yes' | 'miss' | 'show' = 'yes',
): Action => {
  const task = drill(
    p,
    d,
    cards(d).find((c) => c.ref === ref)!,
    at,
  )
  return {
    type: 'practice',
    ref,
    turns: task.turns,
    due: task.due,
    choice:
      answer === 'show'
        ? null
        : answer === 'yes'
          ? task.correct
          : (task.correct + 1) % task.choices.length,
  }
}
function press() {
  const p: Profile & Journal = { ...fresh(), created: start }
  function act(d: Dispatch, action: Action, at = start, recorded = false, rev = entry(p, d)?.rev ?? 0) {
    const result = change(p, d, rev, action, at, (e) => applyKnowledge(p, e), recorded)
    if (p.edition) editionSchema.parse(p.edition)
    return result
  }
  function file(d: Dispatch, at = start) {
    if (d.mode === 'listen') assert.ok(act(d, { type: 'text' }, at))
    assert.ok(act(d, { type: 'select', choice: d.key }, at))
    assert.ok(act(d, { type: 'submit' }, at))
    assert.ok(act(d, cite(d), at))
    assert.equal(phase(entry(p, d)), 'filed')
  }
  return { p, act, file }
}

test('每期 20 篇，按社会、科学、商务、评论 6/4/4/6 编排，每四稿有一篇听解稿', () => {
  const all: Headline[] = desks.flatMap((desk) =>
    Array.from({ length: desk === 'society' || desk === 'debate' ? 48 : 32 }, (_, i) => ({
      desk,
      title: '待编',
      id: desk + '-' + String(i + 1).padStart(2, '0'),
      mode: (i + 1) % 4 === 0 ? 'listen' : 'read',
    })),
  )
  assert.equal(menu.length, 160)
  assert.deepEqual(
    menu.map((d) => d.id),
    all.map((d) => d.id),
  )
  const groups = lineup([...all].reverse())
  assert.equal(groups.length, 8)
  assert.equal(new Set(groups.flat().map((d) => d.id)).size, 160)
  for (const issue of groups) {
    assert.equal(issue.length, 20)
    assert.deepEqual(
      desks.map((desk) => issue.filter((d) => d.desk === desk).length),
      [6, 4, 4, 6],
    )
    issue.forEach((d, i) => assert.equal(d.mode, (i + 1) % 4 === 0 ? 'listen' : 'read'))
  }
  assert.deepEqual(groups, lineup(all))
})

test('每一份实稿均可完成从首答到举证，引用可唯一定位，词句题有独立选项', () => {
  const { p, file } = press()
  const ids = new Set<string>()
  const forms = new Set<string>()
  const words = new Set<string>()
  const passages = new Set<string>()
  for (const desk of desks) {
    for (const [i, d] of articles[desk].entries()) {
      assert.equal(d.id, desk + '-' + String(i + 1).padStart(2, '0'))
      assert.equal(d.mode, (i + 1) % 4 === 0 ? 'listen' : 'read', d.id)
      assert.ok(!passages.has(d.passage) && !ids.has(d.id), d.id)
      ids.add(d.id)
      passages.add(d.passage)
      assert.ok(
        d.title.trim() && d.scene.trim() && d.passage.trim() && d.ask.trim() && d.why.trim(),
        d.id,
      )
      assert.equal(new Set(d.options).size, 4, d.id)
      const lines = fragments(d)
      assert.ok(lines.length >= 2 && lines.length <= 128, d.id)
      assert.equal(lines.filter((line) => line.proof).length, 1 + (d.corroboration?.length ?? 0), d.id)
      for (const quote of [d.proof, ...(d.corroboration ?? [])])
        assert.equal(lines.filter((l) => l.proof && l.text.includes(quote)).length, 1, d.id)
      assert.equal(
        lines
          .map((line) => line.text)
          .join('')
          .replace(/\s/g, ''),
        d.passage.replace(/\s/g, ''),
        d.id,
      )
      assert.ok([3, 4].includes(d.patterns.length) && [3, 4].includes(d.words.length), d.id)
      assert.ok(
        d.patterns.some((g) => d.passage.includes(g.example)),
        d.id + ' 需要一句原文例句',
      )
      for (const w of d.words)
        assert.ok(d.passage.includes(w.term) && w.reading.trim() && w.zh.trim(), d.id)
      for (const g of d.patterns) assert.ok(g.example.trim() && g.form.trim() && g.gloss.trim(), d.id)
      for (const card of cards(d)) {
        const group = card.type === 'grammar' ? forms : words
        group.add(knowledgeKey(card.type, card.id))
        const item = drill(p, d, card, start)
        assert.equal(item.choices[item.correct].ref, card.ref)
        assert.equal(new Set(item.choices.map((c) => c.meaning)).size, item.choices.length, d.id)
        assert.equal(new Set(item.choices.map((c) => c.label)).size, item.choices.length, d.id)
      }
      file(d)
      assert.equal(checked(entry(p, d)), d.mode === 'read', d.id)
    }
  }
  assert.ok(forms.size >= 400, '语法去重后只有 ' + forms.size + ' 个表记')
  assert.ok(words.size >= 500, '词语去重后只有 ' + words.size + ' 个词条')
  assert.deepEqual(profileSchema.parse(JSON.parse(JSON.stringify(p))).edition, p.edition)
  const plan = editionPlan(menu, p.edition)
  assert.equal(plan.done, menu.length)
  assert.equal(plan.current, undefined)
  assert.equal(
    Object.values(p.knowledge!.nodes).filter((n) => n.type === 'reading' && n.first === 'correct').length,
    120,
  )
  assert.deepEqual([p.scores, p.attempts, p.awards, p.drafts, p.cards, p.steps], [[], {}, {}, {}, {}, {}])
})

test('无法靠刷新、改稿、主编提示或过期界面覆盖首答和第一次引文', () => {
  const { p, act } = press()
  const pick = (read.key + 1) % 4
  const wrong = fragments(read).findIndex((line) => !line.proof)
  assert.equal(act(read, { type: 'submit' }), false)
  assert.equal(act(read, { type: 'select', choice: 4 }), false)
  assert.ok(act(read, { type: 'select', choice: read.key }))
  assert.ok(act(read, { type: 'select', choice: pick }))
  assert.equal(act(read, { type: 'submit' }, start, false, 1), false)
  assert.equal(entry(p, read)?.pencil, pick)
  assert.ok(act(read, { type: 'submit' }))
  assert.equal(phase(entry(p, read)), 'cite')
  assert.equal(act(read, { type: 'select', choice: read.key }), false)
  assert.equal(act(read, { type: 'amend', choice: read.key }), false)
  assert.equal(act(read, { type: 'reveal' }), false)
  assert.equal(act(read, { type: 'cite', line: -1 }), false)
  assert.ok(act(read, { type: 'cite', line: wrong }))
  assert.equal(act(read, { type: 'cite', line: wrong }), false)
  assert.ok(act(read, { type: 'reveal' }))
  assert.equal(phase(entry(p, read)), 'amend')
  assert.equal(act(read, { type: 'amend', choice: pick }), false)
  assert.ok(act(read, { type: 'amend', choice: (pick + 1) % 4 }))
  assert.ok(act(read, { type: 'amend', choice: read.key }))
  assert.equal(act(read, { type: 'submit' }), false)
  assert.equal(act(read, { type: 'amend', choice: read.key }), false)
  const result = editionSchema.parse(JSON.parse(JSON.stringify(p.edition))).entries[read.id]
  assert.equal(result.proof?.first, wrong)
  assert.equal(result.proof?.shown, true)
  assert.equal(result.corrections, 2)
  assert.equal(result.first?.pick, pick)
  assert.equal(result.first?.hit, false)
  assert.equal(checked(result), false)
  assert.equal(p.knowledge!.nodes['reading:edition:' + read.id].first, 'miss')
})

test('暂停配音时，必须主动开原文，只计辅助，听力和关联词一律无分', () => {
  const { p, act, file } = press()
  assert.equal(canJudge(text), false)
  assert.equal(act(text, { type: 'select', choice: text.key }), false)
  assert.equal(act(text, { type: 'started' }), false)
  assert.equal(act(text, { type: 'heard' }), false)
  file(text)
  const row = entry(p, text)!
  assert.equal(firstLabel(text, row), '看稿辅助 · 首答正确')
  assert.equal(row.heard, 0)
  assert.equal(checked(row), false)
  assert.equal(p.knowledge, undefined)
  assert.equal(act(text, { type: 'started' }, start, true), false)
})

test('纯状态测试区分首次听完、重听、看稿和中断回调，不依赖播放器', () => {
  for (const mode of ['once', 'again', 'script', 'wrong']) {
    const { p, act } = press()
    const heard = (a: Action, rev?: number) => act(text, a, start, true, rev)
    assert.equal(heard({ type: 'heard' }), false)
    assert.ok(heard({ type: 'started' }))
    assert.equal(heard({ type: 'select', choice: 0 }), false)
    if (mode === 'again') {
      assert.ok(heard({ type: 'started' }))
      assert.equal(heard({ type: 'heard' }, 1), false)
    }
    assert.ok(heard({ type: 'heard' }))
    if (mode === 'script') assert.ok(heard({ type: 'text' }))
    assert.ok(heard({ type: 'select', choice: mode === 'wrong' ? (text.key + 1) % 4 : text.key }))
    assert.ok(heard({ type: 'submit' }))
    assert.equal(heard({ type: 'submit' }), false)
    assert.ok(heard(cite(text)))
    const nodes = Object.values(p.knowledge!.nodes)
    assert.equal(nodes.length, 1)
    assert.equal(nodes[0].type, 'listening')
    assert.equal(nodes[0].memory.reps, 1)
    assert.equal(nodes[0].first, mode === 'once' ? 'correct' : mode === 'wrong' ? 'miss' : 'assisted')
    assert.equal(checked(entry(p, text)), mode === 'once')
  }
})

test('只登记亲自作过的知识点，未到期的重做无效，到期反向测验保留首次表现', () => {
  const { p, act, file } = press()
  const target = cards(read)[0]
  const key = knowledgeKey('grammar', read.patterns[0].form)
  const attempt = practice(p, read, target.ref, start, 'miss')
  assert.equal(act(read, attempt), false)
  file(read)
  assert.deepEqual(Object.keys(p.knowledge!.nodes), ['reading:edition:' + read.id])
  assert.ok(act(read, attempt))
  assert.deepEqual(Object.keys(p.knowledge!.nodes), ['reading:edition:' + read.id, key])
  const node = p.knowledge!.nodes[key]
  assert.equal(node.first, 'miss')
  assert.equal(node.weak, true)
  const due = nodeDue(node)
  assert.ok(due > start)
  assert.equal(drill(p, read, target, due - 1).ready, false)
  assert.equal(drill(p, read, target, due).reverse, true)
  assert.equal(act(read, practice(p, read, target.ref, due - 1), due - 1), false)
  assert.equal(act(read, attempt, due), false)
  const retry = practice(p, read, target.ref, due)
  assert.ok(act(read, retry, due))
  assert.equal(act(read, retry, due), false)
  const updated = p.knowledge!.nodes[key]
  assert.equal(updated.memory.reps, 2)
  assert.equal(updated.correct, 1)
  assert.equal(updated.misses, 1)
  assert.deepEqual(updated.receipts, ['edition:' + read.id + ':g0:1', 'edition:' + read.id + ':g0:2'])
  const receipt = entry(p, read)!.work!.g0
  assert.equal(receipt.turns, 2)
  assert.equal(receipt.first.hit, false)
  assert.equal(receipt.latest?.hit, true)
  assert.ok(act(read, practice(p, read, 'w0', due, 'show'), due))
  const word = read.words[0]
  const other = p.knowledge!.nodes[knowledgeKey('word', word.term + '・' + word.reading)]
  assert.equal(other.assisted, 1)
  assert.equal(other.correct, 0)
  assert.equal(other.first, 'assisted')
  assert.equal(Object.keys(p.knowledge!.nodes).length, 3)
})

test('同词跨稿共享一个到期时刻，其他入口已答过时拒绝旧快照', () => {
  const { p, act, file } = press()
  const d = { ...science[0], words: read.words }
  file(read)
  file(d)
  const card = cards(d).find((c) => c.ref === 'w0')!
  const current = practice(p, d, card.ref, start)
  assert.ok(act(read, practice(p, read, card.ref, start)))
  const item = drill(p, d, card, start)
  assert.equal(item.ready, false)
  assert.equal(item.stamp, undefined)
  assert.equal(act(d, current, item.due!), false)
  assert.ok(act(d, practice(p, d, card.ref, item.due!), item.due!))
  const node = Object.values(p.knowledge!.nodes).find((n) => n.type === 'word')!
  assert.equal(node.memory.reps, 2)
  assert.equal(Object.values(p.knowledge!.nodes).filter((n) => n.type === 'word').length, 1)
  assert.equal(Object.values(p.knowledge!.nodes).filter((n) => n.type === 'reading').length, 2)
  const next = nodeDue(node)
  const original = JSON.stringify(p)
  assert.equal(
    change(p, d, entry(p, d)!.rev, practice(p, d, card.ref, next), next, () => false),
    false,
  )
  assert.equal(JSON.stringify(p), original)
})

test('仅保留结构化进度，拒绝伪造时序、破损稿号和无引文签发', () => {
  const { p, file, act } = press()
  file(read)
  assert.ok(act(read, practice(p, read, 'g0', start)))
  const r = entry(p, read)!
  assert.equal(editionSchema.safeParse({ ...p.edition, last: 'society-99' }).success, false)
  for (const patch of [
    { first: undefined },
    { proof: undefined },
    { filed: start - 1 },
    { listens: 1 },
    { text: true },
    { passage: read.passage },
    { heard: 2 },
    { work: { x0: r.work?.g0 } },
  ]) {
    assert.equal(
      editionSchema.safeParse({ ...p.edition, entries: { [read.id]: { ...r, ...patch } } }).success,
      false,
    )
  }
  assert.equal(JSON.stringify(p.edition).includes(read.passage), false)
  assert.equal(JSON.stringify(p.edition).includes(read.options[read.key]), false)
})

test('按最后一次作答续编，签发后优先回到未完稿', () => {
  const { p, act } = press()
  const later = debate[20]
  assert.ok(act(later, { type: 'select', choice: later.key }))
  assert.equal(editionPlan(menu, p.edition).current?.id, later.id)
  assert.ok(act(read, { type: 'select', choice: read.key }))
  assert.equal(editionPlan(menu, p.edition).current?.id, read.id)
  assert.ok(act(read, { type: 'submit' }))
  assert.ok(act(read, cite(read)))
  const next = editionPlan(menu, p.edition)
  assert.equal(next.current?.id, later.id)
  assert.equal(next.done, 1)
  assert.ok(next.groups[next.number].some((d) => d.id === later.id))
})

test('换行、句中引号和跨句引文都能夹取，拒绝歧义引文', () => {
  const d = {
    ...read,
    passage: '前置き。\n「一。二。」と彼は言う。次頁へ。\n結論。',
    proof: '二。」と彼は言う。次頁へ。',
  }
  assert.deepEqual(fragments(d), [
    { text: '前置き。', proof: false },
    { text: '「一。二。」と彼は言う。次頁へ。', proof: true },
    { text: '結論。', proof: false },
  ])
  assert.throws(() => fragments({ ...d, proof: '。' }), /唯一定位/)
  assert.throws(() => fragments({ ...d, proof: '後書き' }), /唯一定位/)
})

test('过半的回信优先指出实际改过的稿，续编保留跳期进度', () => {
  const { p, act, file } = press()
  const group = lineup(menu)[3]
  const jobs = group.map((row) => articles[row.desk].find((item) => item.id === row.id)!)
  const chosen = jobs[2]
  assert.ok(act(chosen, { type: 'select', choice: (chosen.key + 1) % 4 }))
  assert.ok(act(chosen, { type: 'submit' }))
  assert.ok(act(chosen, cite(chosen)))
  assert.ok(act(chosen, { type: 'amend', choice: chosen.key }))
  assert.equal(editionPlan(menu, p.edition).number, 3)
  for (const d of jobs.slice(0, 9)) if (d !== chosen) file(d)
  assert.equal(halfway(3, group, p.edition!.entries), undefined)
  file(jobs[9])
  const note = halfway(3, group, p.edition!.entries)
  assert.equal(note?.id, chosen.id)
  assert.ok(note?.text.includes(chosen.title))
  for (const d of jobs.slice(10)) file(d)
  assert.equal(halfway(3, group, p.edition!.entries), undefined)
  assert.equal(editionPlan(menu, p.edition).number, 0)
})

test('到期词句可直达，合并存档后不信任错稿和畸形来源', () => {
  const { p, file, act } = press()
  file(read)
  assert.ok(act(read, practice(p, read, 'w0', start)))
  assert.ok(act(read, practice(p, read, 'g1', start, 'miss')))
  const first = nextReview(p, menu)
  assert.equal(first?.path, 'edition/' + read.id + '/g1')
  assert.equal(first?.title, read.title)
  const restored = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(nextReview(restored, menu), first)
  const notes = Object.entries(restored.knowledge!.nodes)
  for (const [key, n] of notes) {
    if (key.startsWith('grammar:')) n.origin = { source: 'edition', route: 'edition/' + read.id + '/g3' }
    else n.origin = { source: 'edition', route: 'edition/' + read.id + '/w0/extra' }
  }
  assert.equal(nextReview(restored, menu), undefined)
  assert.ok(act(read, practice(p, read, 'g1', first!.at), first!.at))
  assert.equal(p.knowledge!.nodes[knowledgeKey('grammar', read.patterns[1].form)].correct, 1)
})

test('全季词句逐题提交并恢复，重复表记只生成一份进度，回访沿用原有节点', () => {
  const p = { ...fresh(), created: start }
  const conceptKeys = new Set<string>()
  const take = (d: Dispatch, action: Action, at = start) => {
    const rev = entry(p, d)?.rev ?? 0
    assert.ok(
      change(p, d, rev, action, at, (event) => applyKnowledge(p, event)),
      d.id + ' ' + action.type,
    )
  }
  for (const row of lineup(menu).flat()) {
    const d = articles[row.desk].find((a) => a.id === row.id)!
    if (d.mode === 'listen') take(d, { type: 'text' })
    take(d, { type: 'select', choice: d.key })
    take(d, { type: 'submit' })
    take(d, cite(d))
    for (const card of cards(d)) {
      const key = knowledgeKey(card.type, card.id)
      const item = drill(p, d, card, start)
      if (conceptKeys.has(key)) {
        assert.equal(item.ready, false, key)
        continue
      }
      conceptKeys.add(key)
      assert.equal(item.ready, true, key)
      take(d, practice(p, d, card.ref, start))
    }
  }
  const saved = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  const nodes = Object.fromEntries(
    Object.entries(saved.knowledge!.nodes).filter(([, n]) => n.type !== 'reading'),
  )
  assert.equal(Object.values(saved.knowledge!.nodes).filter((n) => n.type === 'reading').length, 120)
  assert.deepEqual(new Set(Object.keys(nodes)), conceptKeys)
  assert.ok(
    Object.values(nodes).every(
      (node) => node.correct === 1 && node.memory.reps === 1 && node.receipts?.length === 1,
    ),
  )
  const jobs = Object.values(nodes)
    .map((node) => {
      if (node.origin.source !== 'edition' || !node.origin.route) throw Error('缺少可回访来源')
      const [, id, ref] = node.origin.route.split('/')
      const d = articles[id.split('-')[0] as Desk].find((a) => a.id === id)!
      return { d, ref, at: nodeDue(node) }
    })
    .sort((a, b) => a.at - b.at)
  for (const job of jobs) {
    const { d, ref, at } = job
    const card = cards(d).find((c) => c.ref === ref)!
    const task = drill(saved, d, card, at)
    assert.ok(task.ready && task.reverse)
    assert.ok(
      change(saved, d, entry(saved, d)!.rev, practice(saved, d, ref, at), at, (e) =>
        applyKnowledge(saved, e),
      ),
    )
  }
  const restored = profileSchema.parse(JSON.parse(JSON.stringify(saved)))
  const reviews = Object.values(restored.knowledge!.nodes).filter((n) => n.type !== 'reading')
  assert.equal(reviews.length, conceptKeys.size)
  assert.ok(
    reviews.every((node) => node.correct === 2 && node.memory.reps === 2 && node.receipts?.length === 2),
  )
  assert.equal(editionPlan(menu, restored.edition).done, 160)
  assert.deepEqual(
    [restored.awards, restored.drafts, restored.attempts, restored.cards, restored.scores],
    [{}, {}, {}, {}, []],
  )
})

test('和正式存档一致的不可变更新能原子提交动作与知识记录，过期动作保持原快照', () => {
  let saved = fresh()
  const run = (action: Action, at = start, expected = entry(saved, read)?.rev ?? 0) => {
    const previous = saved
    saved = produce(previous, (draft) => {
      change(draft, read, expected, action, at, (event) => applyKnowledge(draft, event))
    })
    if (previous !== saved)
      saved = produce(saved, (draft) => {
        reconcileKnowledge(previous, draft, at)
      })
    return previous !== saved
  }
  assert.ok(run({ type: 'select', choice: read.key }))
  assert.ok(run({ type: 'submit' }))
  assert.ok(run(cite(read)))
  const first = practice(saved, read, 'g0', start)
  const rev = entry(saved, read)!.rev
  assert.ok(run(first))
  assert.equal(run(first, start, rev), false)
  const due = nextReview(saved, menu)!.at
  const before = saved
  assert.ok(run(practice(saved, read, 'g0', due, 'miss'), due))
  const key = knowledgeKey('grammar', read.patterns[0].form)
  assert.equal(before.knowledge!.nodes[key].memory.reps, 1)
  assert.equal(saved.knowledge!.nodes[key].memory.reps, 2)
  assert.equal(entry(before, read)!.work?.g0.turns, 1)
  assert.equal(entry(saved, read)!.work?.g0.turns, 2)
  assert.deepEqual(profileSchema.parse(JSON.parse(JSON.stringify(saved))), saved)
})

test('商务核稿要找全两处独立依据，同一句重复或把次序颠倒不能算作新一轮', () => {
  const d = business[12]
  const { p, act } = press()
  const lines = fragments(d)
  const [a, b] = lines.flatMap((line, i) => (line.proof ? [i] : []))
  const wrong = lines.findIndex((line) => !line.proof)
  assert.ok(b !== undefined)
  assert.ok(act(d, { type: 'select', choice: d.key }))
  assert.ok(act(d, { type: 'submit' }))
  assert.equal(act(d, { type: 'cite', line: a }), false)
  assert.equal(act(d, { type: 'cite', line: b, also: b }), false)
  assert.ok(act(d, { type: 'cite', line: wrong, also: b }))
  assert.equal(act(d, { type: 'cite', line: b, also: wrong }), false)
  assert.equal(phase(entry(p, d)), 'cite')
  assert.ok(act(d, { type: 'cite', line: b, also: a }))
  const record = profileSchema.parse(p).edition!.entries[d.id]
  assert.equal(phase(record), 'filed')
  assert.equal(record.proof?.count, 2)
  assert.equal(record.proof?.lastAlso, b)
  assert.equal(checked(record), false)
})
