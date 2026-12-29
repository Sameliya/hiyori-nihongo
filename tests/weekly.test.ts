import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readSources } from '../scripts/parse'
import { bossDays, putPaper, questionPool, useLibrary, weekPin } from '../src/lib/course'
import { recordingKeys } from '../src/lib/editions'
import { fresh, profileSchema, diagnostics } from '../src/lib/profile'
import { newSitting, updateExam, weekComplete } from '../src/lib/seats'
import { backup, restore } from '../src/lib/storage'

const lib = readSources()
useLibrary(lib)
test('每周有七个新场景、七道认读，听力只有新材料，原题不混入', () => {
  const seen = new Set<string>(),
    prompts = new Set<string>()
  const voice = JSON.parse(readFileSync('public/weekly-voice/texts.json', 'utf8'))
  const lengths = [0, 0, 0, 0]
  for (const day of bossDays) {
    const id = 'boss' + day
    const qs = questionPool(id),
      old = questionPool(id, true)
    assert.equal(qs.length, 14)
    assert.deepEqual(
      qs.map((q) => q.bank),
      old.map((q) => q.bank),
    )
    assert.equal(new Set(qs.map((t) => t.day)).size, 7)
    assert.equal(qs.filter((q) => q.bank === '听力').length, 2)
    for (const [i, q] of qs.entries()) {
      const d = lib.courses[q.day! - 1]
      if (i % 2) {
        assert.deepEqual(q, old[i])
        continue
      }
      assert.equal(q.id, 'weekly-' + q.day)
      assert(![d.clue.prompt, ...d.quiz.map((t) => t.prompt)].includes(q.prompt))
      assert.notEqual(q.id, old[i].id)
      assert.notEqual(q.prompt, old[i].prompt)
      assert.equal(q.answers.length, 4)
      if (q.material) {
        assert(!seen.has(q.material))
        seen.add(q.material)
      }
      prompts.add(q.prompt)
      if (q.bank === '听力') {
        assert.deepEqual(recordingKeys(q), ['weekly:' + q.day])
        assert.deepEqual(voice[recordingKeys(q)[0]], q.material.split('\n'))
        assert.deepEqual(
          recordingKeys(old[i]),
          d.listen.map((t) => t.jp),
        )
      }
      const n = q.answers.map((v) => [...v.replace(/\s/g, '')].length)
      const smaller = n.filter((v) => v < n[0]).length
      const same = n.filter((v) => v === n[0]).length
      for (let j = 0; j < same; j++) lengths[smaller + j] += 1 / same
    }
  }
  assert.equal(seen.size, 70)
  assert.ok(prompts.size >= 95)
  assert.equal(Object.keys(voice).length, 28)
  for (const n of lengths) assert.ok(Math.abs(n - 24.5) < 4, String(lengths))
})
test('留空或漏听的周测可看练习分，必须完整作答才授予周章，不改任何课内进度', () => {
  for (const day of bossDays) {
    const id = 'boss' + day
    const p = fresh(),
      paper = questionPool(id)
    for (const problem of ['漏听', '留空', '完整']) {
      const a = (p.attempts[id] = newSitting(id, false))
      assert.equal(a.weekly, 2)
      a.answers.fill(0)
      a.played = paper.flatMap((q, i) => (q.bank === '听力' ? [i] : []))
      if (problem === '漏听') a.played.pop()
      if (problem === '留空') a.answers[1] = -1
      assert.equal(weekComplete(a, paper), problem === '完整')
      updateExam(p, id)
      assert.equal(p.scores[0].score, problem === '留空' ? 93 : 100)
      assert.equal(p.scores[0].passed, problem === '完整')
      assert.equal(!!p.awards['pass:' + id], problem === '完整')
      assert.deepEqual(p.steps, {})
      assert.deepEqual(p.drafts, {})
    }
    assert.equal(p.scores.length, 3)
    assert.equal(diagnostics(p).find((s) => s.skill === '听力')?.right, 1)
  }
})
test('旧周测在新题上线后恢复，仍按旧问题结算和订正', async () => {
  const key = 'boss98',
    old = questionPool(key, true),
    current = questionPool(key)
  const p = fresh(),
    a = newSitting(key, false)
  delete a.weekly
  a.answers.fill(0)
  a.answers[0] = 2
  a.index = 7
  p.attempts[key] = a
  const restored = await restore(await backup(p, ''), '')
  putPaper(key, current)
  updateExam(restored, key)
  const score = restored.scores[0]
  assert.equal(score.sitting.weekly, undefined)
  assert.equal(score.passed, true)
  assert.equal(restored.mistakes['exam:' + key + ':' + old[0].id].prompt, old[0].prompt)
  assert.equal(Object.keys(restored.mistakes).length, 1)
  assert.notEqual(old[0].prompt, current[0].prompt)
  restored.attempts[key] = newSitting(key, false)
  assert.equal(restored.attempts[key].weekly, 2)
  assert.equal(profileSchema.safeParse(restored).success, true)
  assert.equal(restored.scores[0], score)
})

test('14 枚周测纪念章各有单独的 Blender 工程和 384 像素透明渲染', () => {
  const designs = new Set<string>()
  const renders = new Set<string>()
  for (const day of bossDays) {
    const name = weekPin(day)
    const model = readFileSync('models/weekpins/' + name + '.blend')
    const badge = readFileSync('public/mementos/' + name + '.webp')
    assert.ok(model.length > 80000)
    assert.equal(badge.toString('ascii', 0, 4), 'RIFF', name)
    assert.equal(badge.toString('ascii', 8, 16), 'WEBPVP8X', name)
    assert.ok(badge[20] & 16, name)
    assert.equal(badge.readUIntLE(24, 3) + 1, 384)
    assert.equal(badge.readUIntLE(27, 3) + 1, 384)
    designs.add(createHash('sha256').update(model).digest('hex'))
    renders.add(createHash('sha256').update(badge).digest('hex'))
  }
  assert.equal(designs.size, 14)
  assert.equal(renders.size, 14)
})

test('每枚章背都用本周的语法另写一句，学习提示不直接显示日文原句', () => {
  const seen = new Set<string>()
  for (const day of bossDays) {
    const { postscript: note, questions } = lib.weekly['boss' + day]
    assert.ok(note.day <= day && note.day > day - 7)
    assert.equal(note.grammar, lib.courses[note.day - 1].grammar.name)
    assert(!note.cue.includes(note.jp))
    assert(!note.intro.includes(note.jp))
    assert(!questions.some((q) => q.material.includes(note.jp) || q.prompt.includes(note.jp)))
    assert(!lib.courses.some((c) => c.grammar.example === note.jp))
    assert(!seen.has(note.jp))
    seen.add(note.jp)
  }
  assert.equal(seen.size, 14)
})
