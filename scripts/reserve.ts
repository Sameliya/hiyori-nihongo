import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { parseExam } from './parse'
import { recordingKeys, type Reserve } from '../src/lib/editions'
import { shuffle } from '../src/lib/exam'
import type { Question } from '../src/lib/course'
import base from '../src/data/n1-timeline.json' with { type: 'json' }

export function reservePaper(id: Reserve): Question[] {
  return (['language', 'reading', 'listening'] as const)
    .flatMap((section) => parseExam(section, 'content/reserve/' + id))
    .map((q, i) => ({ ...q, id: id + '-' + (i + 1) }))
}
export function readAudio(id: Reserve) {
  const root = 'public/reserve-voice/' + id + '/'
  const json = (file: string) => JSON.parse(readFileSync(root + file + '.json', 'utf8'))
  return {
    index: json('index') as Record<string, [number, number]>,
    pack: readFileSync(root + 'data.pack'),
    texts: json('texts'),
    timeline: json('timeline') as typeof base,
    track: readFileSync(root + 'listen.mp3'),
  }
}
export function verifyEdition(id: Reserve, qs: Question[], sounds: ReturnType<typeof readAudio>) {
  const { timeline, pack, index, texts } = sounds
  const shapes = [6, 7, 6, 6, 10, 5, 5, 4, 9, 4, 3, 4, 2, 5, 6, 5, 11, 3]
  const groups = new Map<string, number>()
  assert.equal(qs.length, 101)
  for (const [i, q] of qs.entries()) {
    assert.equal(q.id, id + '-' + (i + 1))
    assert.equal(q.bank, i < 25 ? '词汇' : i < 45 ? '语法' : i < 71 ? '阅读' : '听力')
    const key = q.bank + q.type
    groups.set(key, (groups.get(key) ?? 0) + 1)
    assert.equal(new Set(q.answers).size, q.answers.length, q.id)
    assert.equal(q.answers.length, q.type === '即时应答' ? 3 : 4)
    assert(q.why.length >= 28, q.id)
  }
  assert.deepEqual([...groups.values()], shapes)
  assert.equal(timeline.items.length, 30)
  assert.equal(timeline.total, 3300)
  assert(timeline.spoken >= 1800 && timeline.review < timeline.total)
  const expected = new Set<string>()
  for (const [n, t] of timeline.items.entries()) {
    const q = qs[n + 71]
    assert.equal(t.index, n + 71)
    assert.equal(t.begin, n === 0 ? 0 : timeline.items[n - 1].end)
    assert(t.begin < t.answer && t.answer < t.end, q.id)
    assert.deepEqual(t.order, shuffle(q.answers.length, timeline.orderSeed + t.index), q.id)
    const { type, material, prompt, answers } = q
    assert.deepEqual(texts[q.id], { type, material, prompt, answers }, 'Stale audio ' + q.id)
    for (const key of recordingKeys(q)) {
      expected.add(key)
      const [at, length] = index[key] ?? []
      assert(Number.isInteger(at) && at >= 0 && length > 0 && at + length <= pack.byteLength, key)
    }
  }
  assert.equal(timeline.items.at(-1)!.end, timeline.review)
  assert.deepEqual(new Set(Object.keys(index)), expected)
}
