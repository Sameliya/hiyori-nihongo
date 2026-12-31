// Reconstruct the authored clock from durations only. Keep per-phrase
// positions at sample precision until the last conversion for the worksheet.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sha256 } from './native-review-evidence.mjs'

function distribute(values, budget) {
  const total = values.reduce((a, b) => a + b, 0)
  let running = 0,
    allocated = 0
  return values.map((value) => {
    running += value
    const exact = (running * budget) / total
    // The Python assembler rounds ties to the nearest even integer.
    const next = exact % 1 === 0.5 ? Math.round(exact / 2) * 2 : Math.round(exact)
    const n = next - allocated
    allocated = next
    return n
  })
}

export function trackPlacements(edition, spec, manifest) {
  const root =
    (manifest.provider === 'AivisSpeech' ? 'public/aivis-clock/' : 'public/vertex-clock/') + edition + '/'
  const raw = readFileSync(root + 'timeline.json', 'utf8')
  const time = JSON.parse(raw)
  const audit = JSON.parse(readFileSync(root + 'audit.json', 'utf8'))
  const rate = manifest.rate
  const toFrame = (seconds) => Math.round(seconds * rate)
  const duration = (key) => manifest.clips[key].samples
  assert.equal(audit.paper, edition)
  assert.equal(audit.sampleRate, rate)
  assert.equal(audit.timelineSHA256, sha256(raw))
  assert.equal(time.orderSeed, spec.orderSeed)
  assert.equal(time.check, spec.check)
  assert.equal(time.items.length, spec.items.length)
  const phases = spec.items.flatMap((q) => q.parts)
  const keys = new Set(phases.filter((p) => p.audio).map((p) => p.audio))
  keys.add(spec.check)
  keys.add(spec.closing.audio)
  const inputs = [...keys].sort().map((key) => [key, manifest.clips[key].sha256])
  assert.equal(sha256(JSON.stringify(inputs)), audit.sourceSHA256, '试卷时序未同步 ' + edition)
  assert.equal(inputs.length, audit.keys)
  const reference = JSON.parse(
    readFileSync(
      edition === 'N1'
        ? 'src/data/n1-timeline.json'
        : 'public/reserve-voice/' + edition + '/timeline.json',
      'utf8',
    ),
  )
  const review = Math.min(
    toFrame(reference.review),
    audit.samples - duration(spec.closing.audio) - 90 * rate,
  )
  const fixed = (p) => toFrame(p.fixed)
  const sum = (array) => array.reduce((a, b) => a + b, 0)
  const audioTime = (parts) => sum(parts.filter((p) => p.audio).map((p) => duration(p.audio)))
  const widths = new Map()
  function allocate(parts, field, budget) {
    const lengths = distribute(parts.map(field), budget)
    parts.forEach((p, i) => widths.set(p, lengths[i]))
  }
  if (audit.mode === 'weighted') {
    const gaps = phases.filter((p) => p.fixed)
    const waits = phases.filter((p) => p.reading || p.response)
    const unit = (p) => p.reading ?? p.response
    const free = review - audioTime(phases)
    const wanted = sum(gaps.map(fixed))
    const gapBudget = Math.min(
      wanted,
      Math.max(Math.round(wanted * 0.78), free - sum(waits.map(unit)) * rate),
    )
    allocate(gaps, fixed, gapBudget)
    allocate(waits, unit, free - gapBudget)
  } else {
    assert.equal(audit.mode, 'original')
  }
  const placements = new Map()
  const mark = (at, end) =>
    assert(Math.abs(at - toFrame(end)) <= rate / 2000, '试卷时点与原清单不符 ' + edition)
  function place(key, question, start) {
    if (!placements.has(key)) placements.set(key, [])
    placements.get(key).push({
      paper: edition,
      question,
      track: root + 'listen.mp3',
      trackSha256: audit.trackSHA256,
      timelineSha256: audit.timelineSHA256,
      startSample: start,
    })
  }
  let cursor = 0
  for (const [i, q] of spec.items.entries()) {
    const slot = time.items[i]
    assert.equal(slot.index, q.number - 1)
    assert.deepEqual(slot.order, q.order)
    mark(cursor, slot.begin)
    const id = edition + '-' + q.number
    let from = 0
    for (const [j, phase] of q.parts.entries()) {
      if (!phase.reading && !phase.response) continue
      const pieces = q.parts.slice(from, j)
      const target = phase.reading ? slot.preview : slot.answer
      if (audit.mode === 'original') {
        const gaps = pieces.filter((p) => p.fixed)
        allocate(gaps, fixed, toFrame(target) - cursor - audioTime(pieces))
      }
      for (const p of pieces) {
        if (p.audio) {
          place(p.audio, id, cursor)
          cursor += duration(p.audio)
        } else {
          assert(widths.get(p) > 0, id)
          cursor += widths.get(p)
        }
      }
      mark(cursor, target)
      const end = phase.reading ? slot.resume : slot.end
      if (audit.mode === 'original') cursor = toFrame(end)
      else cursor += widths.get(phase)
      mark(cursor, end)
      from = j + 1
    }
  }
  mark(cursor, time.review)
  place(spec.closing.audio, edition + '-close', cursor)
  assert.equal(sum([...placements.values()].map((p) => p.length)), audit.placements)
  return placements
}
