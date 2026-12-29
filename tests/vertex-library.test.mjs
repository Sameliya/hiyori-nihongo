// Read-only quality checks on the stored product. Never synthesize or play audio in CI.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { wordId } from '../src/lib/course.ts'
import { chapters } from '../src/story/chapters.ts'
import { story as counter } from '../src/finale/story.ts'
import { vertexClocks, vertexVoices } from '../scripts/vertex-library.mjs'

const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const library = read('public/library.json')
const manifest = read('public/vertex-voice/manifest.json')
const recordings = vertexVoices()

test('博多与云仙 11 站的台词、课内词、例句、章末交接和回电采用已装配的角色录音', () => {
  const voices = new Set()
  for (const lesson of library.courses.slice(0, 11)) {
    const lines = new Set(lesson.listen.map((line) => line.jp))
    assert(lines.size > 1)
    const actors = new Set()
    for (const line of lines) {
      const cut = manifest.clips[line]
      assert.equal(cut.group, 'conversation')
      actors.add(cut.parts[0].speaker)
    }
    assert.equal(actors.size, 2)
    for (const role of actors) voices.add(manifest.voices[role])
    for (const w of lesson.words) {
      const key = wordId(w)
      assert.equal(manifest.clips[key].group, 'word')
      assert.ok(recordings.has(w.example), w.example)
    }
    for (const line of [
      lesson.japanese,
      lesson.grammar.example,
      lesson.speak[1],
      lesson.translation[1],
    ]) {
      assert(recordings.has(line), line)
    }
  }
  assert(voices.size >= 6)
  for (const chapter of chapters.slice(0, 2)) {
    assert(recordings.has(chapter.letter))
    for (const turn of ['call', 'later']) assert(recordings.has('duty:' + chapter.id + ':' + turn))
  }
  for (const round of Object.values(counter)) {
    for (const { jp } of round.clips) assert(recordings.has(jp), jp)
  }
})
test('五个三拍例词使用相同底音做最小对比，调型与编码后的片段必须不同', () => {
  const contrast = ['雨が', '飴が', '箸が', '橋が', '端が'].map((s) => manifest.clips[s])
  assert.deepEqual(
    contrast.map((c) => c.accent.pattern),
    ['HLL', 'LHH', 'HLL', 'LHL', 'LHH'],
  )
  assert.equal(new Set(contrast.map((c) => c.sha256)).size, 5)
  for (const group of [contrast.slice(0, 2), contrast.slice(2)]) {
    assert.equal(new Set(group.map((c) => c.samples)).size, 1)
    assert.equal(new Set(group.map((c) => c.parts[0].input)).size, 1)
  }
})
test('新配音重排三套时轴，题号、时间、声源、版本与作答窗口同时校验', () => {
  const clocks = vertexClocks(recordings)
  for (const id of ['N1', 'N1B', 'N1C']) {
    const { timeline, track } = clocks[id]
    const check = read('public/vertex-clock/' + id + '/audit.json')
    const legacy = read(
      id === 'N1' ? 'src/data/n1-timeline.json' : 'public/reserve-voice/' + id + '/timeline.json',
    )
    assert.equal(timeline.total, 3300)
    assert.equal(timeline.orderSeed, legacy.orderSeed)
    assert.equal(timeline.check, legacy.check)
    assert.equal(check.trackSHA256, createHash('sha256').update(track).digest('hex'))
    assert.deepEqual(
      timeline.items.map((v) => [v.index, v.order]),
      legacy.items.map((v) => [v.index, v.order]),
    )
    assert.equal(timeline.items.filter((item) => item.preview != null).length, 13)
    assert(timeline.items.every((item) => item.end - item.answer >= 10))
  }
  const altered = new Map(recordings)
  const key = clocks.N1.timeline.check
  altered.set(key, Buffer.from('changed'))
  assert.throws(() => vertexClocks(altered), /recordings/)
})
