// Validate the complete authored sequence before any Vertex clip can replace
// its legacy equivalent. Keep course and backup IDs stable across both voices.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chapterLines, vocabularyLines } from './vertex-plan.ts'
import { trialLines } from './vertex-trial.mjs'
import { examLines, examSchedule } from './vertex-exams.ts'
const dir = 'public/vertex-voice/'
const json = (name) => JSON.parse(readFileSync(dir + name + '.json', 'utf8'))
const hash = (v) => createHash('sha256').update(v).digest('hex')
export function vertexVoices() {
  const index = json('index'),
    meta = json('manifest')
  const pack = readFileSync(dir + 'data.pack')
  assert.equal(meta.provider, 'Vertex AI')
  assert.equal(meta.model, 'gemini-2.5-flash-tts')
  assert.equal(meta.rate, 24000)
  assert.equal(meta.sha256, hash(pack))
  const plan = [
    ...chapterLines(),
    ...trialLines().map((t) => ({ ...t, group: 'trial', day: 100 })),
    ...examLines(),
    ...vocabularyLines(),
  ]
  assert.deepEqual(Object.keys(index).sort(), plan.map((t) => t.key).sort())
  assert.deepEqual(Object.keys(meta.clips).sort(), Object.keys(index).sort())
  const result = new Map(),
    layout = new Map()
  let cursor = 0
  for (const tape of plan) {
    const key = tape.key,
      info = meta.clips[key]
    assert(info && info.group === tape.group && info.day === tape.day, key)
    const [start, size] = index[key]
    assert(
      Number.isInteger(start) &&
        start >= 0 &&
        Number.isInteger(size) &&
        size > 200 &&
        start + size <= pack.length,
    )
    const bytes = pack.subarray(start, start + size)
    assert.equal(hash(bytes), info.sha256, key)
    assert.equal(bytes[0], 255)
    if (tape.group === 'accent') {
      const code = { 雨が: 'HLL', 飴が: 'LHH', 箸が: 'HLL', 橋が: 'LHL', 端が: 'LHH' }[key]
      assert(code && info.accent?.pattern === code && info.accent.medianHz.length === 3)
      const values = (tone) => info.accent.medianHz.filter((_, i) => code[i] === tone)
      assert(Math.min(...values('H')) > Math.max(...values('L')) * 1.22)
      assert(!layout.has(info.sha256), 'Pitch exercise must have distinct sound: ' + key)
    }
    if (layout.has(info.sha256)) assert.deepEqual(layout.get(info.sha256), [start, size])
    else {
      assert.equal(start, cursor)
      cursor += size
      layout.set(info.sha256, [start, size])
    }
    assert.equal(tape.parts.length, info.parts.length)
    for (const [i, part] of tape.parts.entries()) {
      const cut = info.parts[i]
      assert.equal(cut.speaker, part.role)
      assert.equal(cut.pause, part.pause)
      assert(meta.voices[part.role] && cut.samples > 0 && Number.isInteger(cut.samples))
      assert.equal(cut.script, hash(part.text + '\n' + (part.spoken ?? part.text)))
    }
    const frames =
      info.parts.reduce((n, v) => n + v.samples + 24 * v.pause, 0) +
      (tape.group === 'trial' ? 145 : 100) * 24
    assert(info.samples >= frames && info.samples - frames < 96)
    assert(!result.has(key))
    result.set(key, bytes)
  }
  assert.equal(cursor, pack.length)
  return result
}

// An exam clock is only valid for the utterances that were actually placed
// on that clock. A retake can move the reading, answer and review windows.
export function vertexClocks(recordings) {
  return clockTracks(recordings, 'public/vertex-clock')
}

export function clockTracks(recordings, directory) {
  const schedule = examSchedule()
  const result = {}
  for (const [id, spec] of Object.entries(schedule)) {
    const root = directory + '/' + id + '/'
    const audit = JSON.parse(readFileSync(root + 'audit.json', 'utf8'))
    const file = readFileSync(root + 'timeline.json')
    const track = readFileSync(root + 'listen.mp3')
    const timeline = JSON.parse(file.toString('utf8'))
    assert.equal(audit.paper, id)
    assert.equal(audit.total, 3300)
    assert.equal(audit.sampleRate, 24000)
    assert.equal(audit.samples, audit.total * audit.sampleRate)
    assert.equal(audit.timelineSHA256, hash(file), id)
    assert.equal(audit.trackSHA256, hash(track), id)
    assert.equal(timeline.total, audit.total)
    assert.equal(timeline.orderSeed, spec.orderSeed)
    assert.equal(timeline.check, spec.check)
    assert.equal(timeline.spoken, audit.spoken)
    assert.equal(timeline.items.length, 30)
    assert.equal(audit.answerCount, timeline.items.length)
    assert.equal(audit.previewCount, 13)
    assert(timeline.review <= timeline.total - 90 && audit.reviewSeconds >= 90)
    let cursor = 0,
      placements = 1
    const keys = new Set([spec.check, spec.closing.audio])
    for (const [i, q] of spec.items.entries()) {
      const slot = timeline.items[i]
      assert.equal(slot.index, q.number - 1)
      assert.equal(slot.begin, cursor)
      assert.deepEqual(slot.order, q.order)
      assert(slot.begin < slot.answer && slot.answer + 9.99 <= slot.end)
      if (q.parts.some((p) => 'reading' in p)) {
        assert(
          slot.begin < slot.preview && slot.preview + 11.99 <= slot.resume && slot.resume < slot.answer,
        )
      } else assert(!('preview' in slot || 'resume' in slot))
      cursor = slot.end
      for (const part of q.parts)
        if ('audio' in part) {
          keys.add(part.audio)
          placements++
        }
    }
    assert.equal(cursor, timeline.review)
    assert.equal(audit.placements, placements)
    assert.equal(keys.size, audit.keys)
    const inputs = [...keys].sort().map((k) => [k, hash(recordings.get(k))])
    assert.equal(
      hash(JSON.stringify(inputs)),
      audit.sourceSHA256,
      'Assemble the current ' + id + ' recordings before publishing',
    )
    result[id] = { timeline, track }
  }
  return result
}
