import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { digest, inventory, voices } from './plan.mjs'
import { clockTracks } from '../vertex-library.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const hash = /^[a-f0-9]{64}$/
const pitch = { 雨が: 'HLL', 飴が: 'LHH', 箸が: 'HLL', 橋が: 'LHL', 端が: 'LHH' }
const sameKeys = (left, right, label) => {
  const names = new Set(right)
  assert.equal(left.length, names.size, label)
  for (const key of left) assert(names.has(key), label + ' ' + digest(key).slice(0, 12))
}

export function verifyVolume(tapes, meta, offsets, pack) {
  assert.equal(meta.provider, 'AivisSpeech')
  assert.equal(meta.model, 'aivis-ja')
  assert.equal(meta.rate, 24000)
  assert.equal(meta.master, 'aivis-1')
  assert.equal(meta.sha256, digest(pack))
  assert.deepEqual(Object.keys(meta.voices).sort(), [...voices].sort())
  for (const v of Object.values(meta.voices)) {
    assert(Number.isSafeInteger(v.style) && v.style >= 0)
    assert(
      typeof v.engine === 'string' &&
        v.engine.length &&
        typeof v.version === 'string' &&
        v.version.length,
    )
  }
  assert.equal(new Set(Object.values(meta.voices).map((v) => v.style)).size, 3)
  const required = tapes.map((t) => t.key)
  sameKeys(Object.keys(meta.clips), required, 'Voice manifest')
  sameKeys(Object.keys(offsets), required, 'Voice range table')
  const result = new Map(),
    seen = new Map()
  let cursor = 0
  for (const tape of tapes) {
    const { key, kind, day, parts } = tape
    const label = digest(key).slice(0, 12)
    const info = meta.clips[key]
    assert(info && info.day === day && info.group === kind && info.parts.length === parts.length, label)
    const [at, size] = offsets[key]
    assert(
      Number.isSafeInteger(at) &&
        Number.isSafeInteger(size) &&
        at >= 0 &&
        size > 200 &&
        at + size <= pack.length,
      label,
    )
    const data = pack.subarray(at, at + size)
    assert(data[0] === 255 && (data[1] & 224) === 224, label)
    assert.equal(digest(data), info.sha256, label)
    if (seen.has(info.sha256)) assert.deepEqual(seen.get(info.sha256), [at, size], label)
    else {
      assert.equal(at, cursor, label)
      seen.set(info.sha256, [at, size])
      cursor += size
    }
    let samples = (kind === 'trial' ? 145 : 100) * 24
    for (const [i, part] of parts.entries()) {
      const cut = info.parts[i]
      assert.equal(cut.script, digest(part.text + '\n' + (part.spoken ?? part.text)), label)
      assert.equal(cut.speaker, part.role, label)
      assert.equal(cut.voice, part.voice, label)
      assert.equal(cut.speed, part.speed, label)
      assert.equal(cut.pause, part.pause, label)
      assert(hash.test(cut.source) && meta.voices[cut.voice], label)
      assert(Number.isSafeInteger(cut.sentences) && cut.sentences > 0, label)
      assert(Number.isSafeInteger(cut.samples) && cut.samples > 0, label)
      samples += cut.samples + 24 * cut.pause
    }
    assert(
      Number.isSafeInteger(info.samples) && info.samples >= samples && info.samples - samples < 96,
      label,
    )
    assert(info.peak < 0 && info.peak >= -32.05 && info.level >= -42 && info.level <= -14.4, label)
    assert(info.lead >= 12 && info.tail >= 15 && info.active > 0, label)
    if (kind === 'accent') {
      const code = pitch[key]
      assert(code && info.accent?.pattern === code && info.accent.medianHz.length === 3, label)
      const frequencies = (tone) => info.accent.medianHz.filter((_, i) => code[i] === tone)
      assert(Math.min(...frequencies('H')) > 1.22 * Math.max(...frequencies('L')), label)
    }
    result.set(key, data)
  }
  assert.equal(cursor, pack.length)
  return result
}

// Reject a partial render, a stale script or a mixture of model revisions.
// A production build never fills an absent take with an older provider.
export function aivisLibrary(root = 'public/aivis-voice') {
  const plan = inventory()
  const { entries, aliases } = plan
  const volumes = Map.groupBy([...entries.values()], (t) => t.volume)
  const recordings = new Map()
  const names = readdirSync(root, { withFileTypes: true })
    .filter((t) => t.isDirectory())
    .map((t) => t.name)
  sameKeys(names, volumes.keys(), 'Voice volumes')
  let models
  for (const [folder, tapes] of volumes) {
    const dir = join(root, folder)
    const meta = read(join(dir, 'manifest.json'))
    const offsets = read(join(dir, 'index.json'))
    const pack = readFileSync(join(dir, 'data.pack'))
    models ??= meta.voices
    assert.deepEqual(meta.voices, models)
    for (const [key, b] of verifyVolume(tapes, meta, offsets, pack)) recordings.set(key, b)
  }
  assert.equal(recordings.size, entries.size)
  assert.equal(new Set(Object.keys(pitch).map((k) => digest(recordings.get(k)))).size, 5)
  for (const [alias, key] of aliases) {
    assert(!recordings.has(alias) && recordings.has(key))
    recordings.set(alias, recordings.get(key))
  }
  return { ...plan, recordings, models }
}

export function aivisClocks(recordings, root = 'public/aivis-clock') {
  return clockTracks(recordings, root)
}
