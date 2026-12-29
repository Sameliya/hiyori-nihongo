import assert from 'node:assert/strict'
import { test } from 'node:test'
import { papers } from '../content/press'
import { readSources } from '../scripts/parse'
import { buildMailbags } from '../scripts/mailbags'
import { buildCabinets } from '../scripts/typecase'
import { wordId } from '../src/lib/course'
import { addCourse, fresh } from '../src/lib/profile'
import { glyphPrompt, cardPrompt } from '../src/knowledge/prompts'
import { articleTopic, flashKey, knowledgeKey, lessonTopic, topicKey } from '../src/knowledge/schedule'
import typecases from '../src/knowledge/typecases.json' with { type: 'json' }

test('100 站日课与 120 份小报校样的知识点可追溯到作者课件', () => {
  const { courses } = readSources()
  assert.equal(courses.length, 100)
  for (const d of courses) {
    assert.equal(d.quiz[1].id, 'd' + d.day + '-1')
    assert.equal(d.quiz[1].bank, '语法')
    const topic = lessonTopic(d.day)!
    assert.equal(topic.label, d.grammar.name)
    const p = fresh()
    addCourse(p, d)
    assert.equal(flashKey(p.cards['grammar:' + d.day]), topicKey(topic))
    const glyph = d.kanji[0]
    const flash = p.cards['kanji:' + glyph + ':' + d.day]
    const prompt = cardPrompt(flash)
    assert.ok(prompt.accepts?.(flash.audio.split('・').at(-1)!))
    assert.equal(prompt.accepts?.(''), false)
    assert.equal(flashKey(p.cards['kanji:' + glyph + ':' + d.day]), knowledgeKey('kanji', glyph))
    for (const w of d.words) {
      const id = wordId(w)
      assert.equal(flashKey(p.cards['word:' + id]), knowledgeKey('word', id))
    }
  }
  assert.equal(papers.flatMap((p) => p.notes).length, 120)
  for (const issue of papers)
    for (const [index, note] of issue.notes.entries()) {
      const topic = articleTopic(issue.day, index)!
      assert.equal(topic.id, note.pattern)
      assert.equal(topicKey(topic), knowledgeKey('grammar', '～' + note.pattern))
    }
})

test('534 盘活字与 2136 个汉字按单个 Unicode 字符映射到原词和读音', () => {
  const cabinets = buildCabinets(buildMailbags())
  const unique = new Set<string>()
  assert.equal(cabinets.flatMap((c) => c.trays).length, 534)
  assert.equal(cabinets.length, typecases.length)
  for (const cabinet of cabinets) {
    const ids = typecases[cabinet.day - 1]
    const sorts = cabinet.trays.flatMap((tray) => tray.sorts)
    assert.equal(ids.length, sorts.length)
    for (const [index, sort] of sorts.entries()) {
      const entry = ids[index]
      const glyph = [...entry][0]
      assert.equal(glyph, sort.glyph)
      const prompt = glyphPrompt(cabinet.trays[Math.floor(index / 4)], glyph)!
      assert.ok(prompt.question.includes('□'))
      assert.equal(prompt.choices?.length, 4)
      assert.deepEqual(prompt.choices?.filter(prompt.accepts!), [glyph])
      assert.equal(entry.slice(glyph.length), wordId(sort.word))
      unique.add(knowledgeKey('kanji', glyph))
    }
  }
  assert.equal(unique.size, 2136)
  assert.ok(unique.has(knowledgeKey('kanji', '𠮟')))
})
