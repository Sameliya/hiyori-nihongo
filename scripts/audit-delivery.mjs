import { aivisLibrary, aivisClocks } from './aivis/library.mjs'
import { voices } from './aivis/plan.mjs'
import { takeKey } from '../src/lib/speechKeys.ts'
import { clip as dispatchClip } from '../src/edition/engine.ts'
import { errands } from '../src/data/errands.ts'
// Verify the bytes shipped, not just the unbuilt authoring inputs.
import { reservePaper, readAudio, verifyEdition } from './reserve.ts'
import { reserves, fullPapers, recordingKeys } from '../src/lib/editions.ts'
import { coaching } from '../content/repair/index.ts'
import { society } from '../content/edition/society.ts'
import { business } from '../content/edition/business.ts'
import { science } from '../content/edition/science.ts'
import { debate } from '../content/edition/debate.ts'
import { society as sf } from '../content/features/society.ts'
import { business as bf } from '../content/features/business.ts'
import { science as tf } from '../content/features/science.ts'
import { debate as df } from '../content/features/debate.ts'
import { appIcons } from './app-icons.mjs'
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { buildCabinets } from './typecase.ts'
import { buildMailbags } from './mailbags.ts'
import { packets } from '../content/trial/index.ts'
import { trialCheck } from '../src/trial/engine.ts'
import { tapeKey as dutyTape } from '../src/duty/record.ts'
import { byDay, routeFor } from '../content/journey/index.ts'
import { planFor } from '../content/station/index.ts'
import { chapters, pageArt } from '../src/story/chapters.ts'
import { stationCards } from '../src/departure/cards.ts'
import { papers as issues } from '../content/press/index.ts'
import { printed } from '../src/press/desk.ts'
import { bundles as advancedBundles } from '../src/advanced/vocabulary.ts'
import { cueFor } from '../src/advanced/practice.ts'
import { bucket } from '../src/lib/shards.ts'
import { parseReadings } from '../src/lib/workshops.ts'
import { weeks, weeklyAudioKey } from './weekly.ts'
import { bossDays, weekPin, wordId, routes } from '../src/lib/course.ts'
import { releaseFiles } from './release-files.mjs'
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const stage = process.argv[2] || 'dist'
const delivery = (f) => readFileSync(stage + '/' + f)
const decode = (f) => JSON.parse(delivery(f).toString('utf8'))
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const files = releaseFiles(stage)
const shipped = new Set(files)
const sw = delivery('sw.js').toString('utf8')
const [_, version, table] = sw.split('\n')[0].match(/^const version="(hiyori-\w+)",shell=(\{.+\});$/)
const shell = JSON.parse(table)
const budget = Object.entries(shell).reduce((sum, [file, expected]) => {
  assert(
    appIcons.includes(file) ||
      ['credits.txt', 'licenses/kanjivg/NOTICE.txt', 'licenses/kanjivg/strokes.json'].includes(file) ||
      /^(?:index\.html|hiyori\.svg|manifest\.webmanifest|assets\/[\w.-]+\.(?:js|css|woff2))$/.test(file),
    file,
  )
  const b = delivery(file)
  assert.equal(sha(b), expected)
  return sum + b.length
}, 0)
assert(budget <= 3000000)
for (const path of ['credits.txt', 'licenses/kanjivg/NOTICE.txt', 'licenses/kanjivg/strokes.json'])
  assert(Object.hasOwn(shell, path))
assert.deepEqual(delivery('licenses/kanjivg/strokes.json'), readFileSync('src/data/strokes.json'))
assert.match(
  delivery('licenses/kanjivg/NOTICE.txt').toString(),
  /creativecommons.org\/licenses\/by-sa\/3\.0/,
)
const install = decode('manifest.webmanifest')
for (const [i, path] of appIcons.entries()) {
  assert(Object.hasOwn(shell, path))
  const icon = delivery(path)
  const side = [192, 512, 512, 180][i]
  assert.equal(icon.readUInt32BE(16), side)
  assert.equal(icon.readUInt32BE(20), side)
  if (i < 3) assert(install.icons.some((v) => v.src === './' + path && v.sizes === side + 'x' + side))
}
assert(install.icons.some((v) => v.purpose === 'maskable'))
assert(!/cache\s*:\s*['"]reload/.test(sw))
for (const file of ['library.json', 'dictionary.json', 'glossary.json', 'furigana.json'])
  assert(!shipped.has(file))
const html = delivery('index.html').toString()
assert(!/\b(?:href|src)="\//.test(html))
const meta = html.match(/content="\.\/(data\/catalog-[a-z0-9]+\.json)"/)[1]
const app = decode(meta),
  lib = read('public/library.json')
const lengths = Object.fromEntries(decode(app.all))
const regional = chapters.slice(2)
assert.equal(app.regional.length, regional.length)
for (const chapter of regional) {
  const file = app.regional.find((r) => r.day === chapter.end)
  assert.deepEqual(decode(file.path), read('content/regional/' + chapter.id + '.json'))
}
const dispatches = [...society, ...science, ...business, ...debate]
const features = [...sf, ...bf, ...tf, ...df]
assert.equal(app.edition.length, 160)
assert.equal(app.features.length, 10)
assert.equal(app.edition.filter((e) => e.mode === 'listen').length, 40)
for (const [entries, source] of [
  [app.edition, dispatches],
  [app.features, features],
]) {
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length)
  for (const entry of entries) {
    const row = source.find((s) => s.id === entry.id)
    assert.deepEqual(row, decode(entry.path))
    assert.equal(row.title, entry.title)
    assert.equal(entry.desk, typeof row.id === 'string' ? row.id.split('-')[0] : row.desk)
    if (typeof row.id === 'string') assert.equal(entry.recorded, row.mode === 'listen')
    const bytes = delivery(entry.path).length
    if (!entry.recorded) {
      assert.equal(entry.download.bytes, bytes)
      assert.deepEqual(decode(entry.download.path), [[entry.path, bytes]])
    }
    assert.equal(lengths[entry.path], bytes)
    assert(lengths[entry.download.path])
    assert(!JSON.stringify(entry).includes('passage'))
    assert(!JSON.stringify(entry).includes('questions'))
  }
}
const signed = files.filter((f) => /^(?:data|art|voice)\//.test(f))
for (const file of signed) {
  const content = delivery(file)
  assert(file.includes('-' + sha(content) + '.'), file)
  if (file in lengths) assert.equal(content.length, lengths[file], file)
}
const soundTracks = read('public/sound/index.json')
const soundtrack = decode(app.sound.download.path)
assert.deepEqual(Object.keys(app.sound.files).sort(), [
  'arrival',
  'check',
  'erase',
  'hakata',
  'paper',
  'postcard',
  'stamp',
  'unzen',
])
assert.equal(soundtrack.length, 8)
assert.equal(
  app.sound.download.bytes,
  soundtrack.reduce((s, [, b]) => s + b, 0),
)
for (const [id, path] of Object.entries(app.sound.files)) {
  const bytes = delivery(path)
  assert(bytes.equals(readFileSync('public/sound/' + id + '.mp3')))
  assert.equal(soundTracks[id].sha256, createHash('sha256').update(bytes).digest('hex'))
  assert(soundtrack.some(([key, n]) => key === path && n === bytes.length))
}
const textOnly = decode(app.printable.path)
assert(textOnly.every(([file]) => !file.startsWith('voice/')))
const tables = app.voice.paths.map((path) => {
  assert.match(path, /^data\/v\d+-[a-f0-9]{16}\.pack$/)
  return JSON.parse(inflateSync(delivery(path), { maxOutputLength: 65536 }).toString('utf8'))
})
const rawClips = new Map()
let duplicateKeys = 0
for (const source of readdirSync('src/data')
  .filter((n) => /^voice-.+\.json$/.test(n))
  .sort()) {
  const body = readFileSync('public/voice/' + source.slice(6, -5) + '.pack')
  for (const [key, [start, len]] of Object.entries(read('src/data/' + source))) {
    if (rawClips.has(key)) duplicateKeys++
    rawClips.set(key, sha(body.subarray(start, start + len)))
  }
}
const weekly = weeks(lib.courses)
const weeklyTexts = read('public/weekly-voice/texts.json')
const weeklyIndex = read('public/weekly-voice/index.json')
const weeklyPack = readFileSync('public/weekly-voice/data.pack')
assert.equal(Object.keys(weeklyIndex).length, 28)
assert.deepEqual(Object.keys(weeklyTexts).sort(), Object.keys(weeklyIndex).sort())
let weeklyOffset = 0
for (const [key, [offset, size]] of Object.entries(weeklyIndex)) {
  assert(!rawClips.has(key) && size > 0 && offset === weeklyOffset && offset + size <= weeklyPack.length)
  rawClips.set(key, sha(weeklyPack.subarray(offset, offset + size)))
  weeklyOffset += size
}
assert.equal(weeklyOffset, weeklyPack.length)
const blocks = readFileSync('public/typecase-voice/data.pack')
for (const [key, [offset, size]] of Object.entries(read('public/typecase-voice/index.json'))) {
  assert(!rawClips.has(key) && size > 0 && offset >= 0 && offset + size <= blocks.byteLength)
  rawClips.set(key, sha(blocks.subarray(offset, offset + size)))
}
const newsroom = readFileSync('public/press-voice/data.pack')
const authored = issues.flatMap((issue) => issue.notes.flatMap((q) => [printed(q), q.news[0]]))
assert.equal(new Set(authored).size, 240)
const pressIndex = read('public/press-voice/index.json')
assert.deepEqual(Object.keys(pressIndex).sort(), authored.toSorted())
for (const [k, [offset, size]] of Object.entries(pressIndex)) {
  assert(!rawClips.has(k) && size > 0 && offset >= 0 && offset + size <= newsroom.length)
  rawClips.set(k, sha(newsroom.subarray(offset, offset + size)))
}
assert.equal(app.press.length, 40)
const checkIn = readFileSync('public/departure-voice/data.pack')
const messages = read('public/departure-voice/texts.json')
for (const [key, [offset, size]] of Object.entries(read('public/departure-voice/index.json'))) {
  assert(!rawClips.has(key))
  const card = stationCards[Number(key.split(':')[1])]
  assert.equal(card.kind, '听留言')
  assert.equal(card.text, messages[key])
  rawClips.set(key, sha(checkIn.subarray(offset, offset + size)))
}
const tapes = readFileSync('public/trial-voice/data.pack')
const shifts = read('public/duty-voice/texts.json')
const dutyPack = readFileSync('public/duty-voice/data.pack')
const dutyIndex = read('public/duty-voice/index.json')
assert.equal(Object.keys(dutyIndex).length, 2 * chapters.length)
assert.deepEqual(Object.keys(shifts).sort(), Object.keys(dutyIndex).sort())
let offsetDuty = 0
for (const [key, [offset, size]] of Object.entries(dutyIndex).sort((a, b) => a[1][0] - b[1][0])) {
  assert(!rawClips.has(key) && size > 0 && offset === offsetDuty && offset + size <= dutyPack.length)
  rawClips.set(key, sha(dutyPack.subarray(offset, offset + size)))
  offsetDuty += size
}
assert.equal(offsetDuty, dutyPack.length)
const texts = read('public/trial-voice/texts.json')
for (const [key, [offset, size]] of Object.entries(read('public/trial-voice/index.json'))) {
  assert(!rawClips.has(key))
  rawClips.set(key, sha(tapes.subarray(offset, offset + size)))
}
for (const id of reserves) {
  const audio = readAudio(id)
  const paper = decode(app.tests[id].path)
  assert.deepEqual(paper, reservePaper(id))
  verifyEdition(id, paper, audio)
  for (const [key, [offset, size]] of Object.entries(audio.index)) {
    assert(!rawClips.has(key))
    rawClips.set(key, sha(audio.pack.subarray(offset, offset + size)))
  }
}
const travel = readFileSync('public/travel-voice/data.pack')
for (const [key, [offset, size]] of Object.entries(read('public/travel-voice/index.json'))) {
  assert(!rawClips.has(key))
  rawClips.set(key, sha(travel.subarray(offset, offset + size)))
}
const {
  recordings: replacements,
  entries: takes,
  aliases,
  original,
  core: courseCount,
  shadow,
  side,
} = aivisLibrary()
const newTracks = aivisClocks(replacements)
assert.equal(app.voice.takes, true)
assert.equal(rawClips.size, original)
for (const [key, old] of rawClips) {
  assert(replacements.has(key), 'Missing Aivis recording')
  assert.notEqual(sha(replacements.get(key)), old, 'Legacy audio still selected')
}
for (const id of fullPapers) {
  assert.deepEqual(app.voice.editions[id].timeline, newTracks[id].timeline)
  assert(delivery(app.voice.editions[id].path).equals(newTracks[id].track))
}
for (const [key, buf] of replacements) {
  if (key.startsWith('n1-reserve-cue:')) continue
  assert(
    rawClips.has(key) || key.startsWith('edition:') || key.startsWith('take:'),
    'Unplanned recording',
  )
  rawClips.set(key, sha(buf))
}
assert.equal(
  rawClips.size,
  tables.reduce((n, t) => n + Object.keys(t).length, 0),
)
const packs = new Map()
let words = 0,
  highest = 0
function pathFor(key) {
  const entry = tables[bucket(key)][key]
  assert(entry, 'Missing audio ' + key.slice(0, 50))
  return 'voice/a-' + entry[0] + '.pack'
}
for (const [key, hash] of rawClips) {
  const [, start, len] = tables[bucket(key)][key]
  const path = pathFor(key)
  if (!packs.has(path)) packs.set(path, delivery(path))
  const bytes = packs.get(path)
  assert.equal(sha(bytes.subarray(start, start + len)), hash, key.slice(0, 70))
  if (/^[^\n]+・[ぁ-ゖー]+$/.test(key)) {
    highest = Math.max(highest, bytes.length)
    words++
    assert(bytes.length <= 56000, 'Oversize word pack: ' + path)
  }
}
for (const [alias, key] of aliases) {
  assert.deepEqual(tables[bucket(alias)][alias], tables[bucket(key)][key])
}
for (const entry of app.edition.filter((r) => r.recorded)) {
  const key = dispatchClip(entry.id)
  const required = [entry.path, app.voice.paths[bucket(key)], pathFor(key)]
  assert.deepEqual(
    decode(entry.download.path),
    required.map((path) => [path, lengths[path]]),
  )
  assert.equal(
    entry.download.bytes,
    required.reduce((total, path) => total + lengths[path], 0),
  )
}
assert.equal(packs.size, files.filter((f) => /^voice\/.*\.pack$/.test(f)).length)
assert.equal(packs.size + tables.length, files.filter((f) => f.endsWith('.pack')).length)
const dict = read('public/dictionary.json')
const restored = [decode(app.dictionary.primary), ...app.dictionary.dict.map(decode)].flat()
assert.deepEqual(restored, dict)
const samples = app.dictionary.readings.map(decode)
const { core, usage } = read('src/data/lexicon-meta.json')
for (const [term, reading, , , example] of dict.slice(0, core + usage)) {
  for (const key of [term + '・' + reading, example]) assert(rawClips.has(key), term)
  const parts = samples[bucket(example)][example]
  assert.equal(parts.map(([s]) => s).join(''), example)
}
assert.deepEqual(
  decode(app.workshops.sound),
  parseReadings(readFileSync('content/sound-laws.txt', 'utf8')),
)
const contrasts = decode(app.workshops.meaning)
for (const v of contrasts.items) {
  assert(rawClips.has(v.example) && rawClips.has(wordId(v)))
  assert.equal(contrasts.ruby[v.example].map(([s]) => s).join(''), v.example)
}
for (const v of decode(app.workshops.sound).items) assert(rawClips.has('onyomi:' + wordId(v)))
for (const [i, id] of fullPapers.entries()) {
  const group = app.voice.full[i]
  assert.deepEqual(decode(app.tests[id].coaching), coaching[id])
  assert.equal(coaching[id].length, 101)
  const entries = decode(group.path)
  const files = new Set(entries.map(([k]) => k))
  assert.equal(
    group.bytes,
    entries.reduce((n, [k, s]) => {
      assert.equal(s, lengths[k])
      return n + s
    }, 0),
  )
  assert(files.has(app.tests[id].path) && files.has(app.voice.editions[id]?.path ?? app.voice.timed))
  const paper = decode(app.tests[id].path)
  assert.deepEqual(
    app.tests[id].topics,
    paper.map((q) => q.type),
  )
  assert(files.has(app.tests[id].coaching))
  for (const key of [
    read('src/data/n1-timeline.json').check,
    ...paper.filter((q) => q.bank === '听力').flatMap((q) => recordingKeys(q)),
  ]) {
    assert(files.has(pathFor(key)) && files.has(app.voice.paths[bucket(key)]), id + ' missing ' + key)
  }
}
const bags = buildMailbags()
assert.equal(bags.length, app.voice.mailbags.length)
for (const bag of bags) {
  const meta = app.voice.mailbags[bag.day - 1]
  const bytes = decode(meta.download.path)
  const local = new Set(bytes.map(([k]) => k))
  assert.equal(
    meta.download.bytes,
    bytes.reduce((n, [key, b]) => {
      assert.equal(b, lengths[key])
      return n + b
    }, 0),
  )
  assert.deepEqual(decode(meta.path), JSON.parse(JSON.stringify(bag)))
  assert.equal(meta.count, bag.words.length)
  assert(local.has(meta.path))
  for (const key of ['office-counter', 'office-parcel', 'office-carriage', 'office-departure'])
    assert(local.has(app.art[key]))
  for (const w of bag.words)
    for (const text of [wordId(w), w.example]) {
      assert(local.has(pathFor(text)), 'Bag #' + bag.day + ' is missing ' + text)
      assert(local.has(app.voice.paths[bucket(text)]))
    }
}
const cabinets = buildCabinets(bags)
assert.equal(app.voice.duties.length, chapters.length)
for (const [i, chapter] of chapters.entries()) {
  const link = app.voice.duties[i]
  const q = decode(link.path)
  assert.equal(link.id, chapter.id)
  assert.equal(link.title, q.title)
  assert.equal(link.day, q.day)
  assert.deepEqual(q, read('content/duty/' + chapter.id + '.json'))
  const resources = decode(link.download.path)
  assert.equal(
    link.download.bytes,
    resources.reduce((s, [file, b]) => {
      assert.equal(b, lengths[file])
      return s + b
    }, 0),
  )
  const local = new Set(resources.map(([path]) => path))
  assert(local.has(link.path) && local.has(app.art[pageArt(q.day)]))
  for (const idx of [0, 2]) {
    const key = dutyTape(q.id, idx)
    assert.deepEqual(shifts[key], (idx === 0 ? q.call : q.later).script)
    assert(local.has(pathFor(key)) && local.has(app.voice.paths[bucket(key)]))
  }
}
assert.equal(app.cabinets.length, 100)
assert.deepEqual(delivery(app.typeface), readFileSync('public/fonts/HiyoriType.woff2'))
assert.equal(new Set(app.cabinets.flatMap((c) => [...c.keys])).size, 2136)
const regions = []
for (const [ix, zone] of routes.entries()) {
  const area = app.voice.regions[ix]
  const manifest = decode(area.path)
  const stored = new Set(manifest.map(([path]) => path))
  const journey = decode(area.journey.path)
  const main = new Set(journey.map(([path]) => path))
  for (const item of app.regional.filter((c) => c.day >= zone.start && c.day <= zone.end)) {
    assert(main.has(item.path) && stored.has(item.path))
    const mission = decode(item.path)
    for (const round of mission.rounds)
      for (const key of round.clips) {
        assert(
          main.has(pathFor(key)) && main.has(app.voice.paths[bucket(key)]),
          'Missing offline chapter clip ' + mission.id,
        )
      }
  }
  assert.equal(main.size, journey.length)
  assert.equal(stored.size, manifest.length)
  assert(stored.has(area.journey.path))
  assert.equal(
    area.bytes,
    manifest.reduce((n, [, b]) => n + b, 0),
  )
  assert.equal(
    area.journey.bytes,
    journey.reduce((n, [path, b]) => {
      assert.equal(b, lengths[path])
      assert(stored.has(path), 'Missing main route file ' + path)
      return n + b
    }, 0),
  )
  assert(area.journey.bytes < area.bytes && !main.has(app.typeface))
  if (zone.level === 'N5') {
    for (const role of ['rin', 'tanaka', 'chiyo', 'haru']) assert(main.has(app.art['cast-' + role]))
    for (const prop of ['counter-pieces', 'counter-courtyard', 'handoff-seats', 'handoff-kitchen']) {
      assert(main.has(app.art[prop]))
      assert(delivery(app.art[prop]).equals(readFileSync('public/mementos/' + prop + '.webp')))
    }
    assert(area.journey.bytes < 13000000)
  }
  for (const end of bossDays.filter((n) => n >= zone.start && n <= zone.end)) {
    const id = 'boss' + end
    const entry = app.tests[id]
    const packet = decode(entry.download.path)
    assert(stored.has(entry.download.path) && !main.has(entry.path))
    assert.equal(
      entry.download.bytes,
      packet.reduce((n, [key, length]) => {
        assert(stored.has(key) && lengths[key] === length)
        return n + length
      }, 0),
    )
    const saved = new Set(packet.map(([k]) => k))
    const pin = app.art[weekPin(end)]
    assert(saved.has(entry.path) && saved.has(entry.previous) && saved.has(pin))
    assert.deepEqual(delivery(pin), readFileSync('public/mementos/' + weekPin(end) + '.webp'))
    const w = weekly[id]
    assert.equal(w.title, entry.title)
    assert.deepEqual(w.postscript, entry.postscript)
    assert.deepEqual(decode(entry.previous), w.previous)
    for (const q of w.questions.filter((q) => q.bank === '听力'))
      assert.deepEqual(weeklyTexts[weeklyAudioKey(q.day)], q.material.split('\n'))
    const keys = [
      read('src/data/n1-timeline.json').check,
      ...[...w.questions, ...w.previous]
        .filter((q) => q.bank === '听力')
        .flatMap((q) => recordingKeys(q)),
    ]
    for (const key of keys) assert(saved.has(pathFor(key)) && saved.has(app.voice.paths[bucket(key)]))
  }
  for (const link of app.voice.duties.filter((t) => t.day >= zone.start && t.day <= zone.end)) {
    assert(main.has(link.path))
    assert(stored.has(link.download.path))
    for (const [file] of decode(link.download.path))
      assert(stored.has(file), link.id + ' missing ' + file)
    for (const idx of [0, 2]) assert(!main.has(pathFor(dutyTape(link.id, idx))))
  }
  for (const key of ['type-room', 'type-block']) assert(stored.has(app.art[key]))
  assert(stored.has(app.typeface))
  for (const c of cabinets.filter((c) => zone.start <= c.day && c.day <= zone.end)) {
    const entry = app.cabinets[c.day - 1]
    assert.equal(entry.day, c.day)
    assert(stored.has(entry.path))
    assert.equal(entry.keys, c.trays.flatMap((t) => t.sorts.map((i) => i.glyph)).join(''))
    assert.deepEqual(decode(entry.path), JSON.parse(JSON.stringify(c)))
    for (const w of [...bags[c.day - 1].words, ...c.trays.flatMap((t) => t.sorts.map((i) => i.word))])
      for (const text of [wordId(w), w.example]) {
        assert(
          stored.has(pathFor(text)) && stored.has(app.voice.paths[bucket(text)]),
          'No regional recording: ' + text,
        )
      }
  }
  if (zone.level === 'N1') {
    assert(stored.has(pathFor(trialCheck)) && stored.has(app.voice.paths[bucket(trialCheck)]))
    assert.equal(app.trials.length, packets.length)
    for (const [index, packet] of packets.entries()) {
      const row = app.trials[index]
      assert.equal(row.id, packet.id)
      assert.deepEqual(decode(row.path), packet)
      assert(stored.has(row.path))
      const entries = decode(row.download.path)
      assert(stored.has(row.download.path))
      const expected = new Set([row.path, pathFor(trialCheck), app.voice.paths[bucket(trialCheck)]])
      assert.equal(
        row.download.bytes,
        entries.reduce((sum, [file, n]) => {
          assert(stored.has(file) && lengths[file] === n)
          return sum + n
        }, 0),
      )
      for (const [i, q] of packet.listening.entries()) {
        const key = 'trial:' + packet.id + ':' + i
        expected.add(pathFor(key))
        expected.add(app.voice.paths[bucket(key)])
        const text = { ask: q.ask, script: q.script }
        if (q.kind === '応答') text.options = q.options
        assert.deepEqual(texts[key], text)
        assert(stored.has(pathFor(key)))
        assert(stored.has(app.voice.paths[bucket(key)]))
      }
      assert.equal(entries.length, expected.size)
      assert.deepEqual(new Set(entries.map(([path]) => path)), expected)
    }
    for (const { terms } of advancedBundles) {
      for (const w of terms) {
        const key = wordId(w)
        const recorded = rawClips.has(key)
        assert.equal(cueFor(w).audio, recorded ? key : '', 'N1 playback mismatch: ' + key)
        assert(recorded)
        assert(stored.has(pathFor(w.example)))
        assert(stored.has(app.voice.paths[bucket(w.example)]))
        assert.equal(app.travelRuby[w.example].map((v) => v[0]).join(''), w.example)
        assert(stored.has(pathFor(key)), 'Missing N1 practice clip: ' + key)
        assert(stored.has(app.voice.paths[bucket(key)]), 'Missing N1 practice index: ' + key)
      }
    }
  }
  for (const [i, q] of stationCards.entries())
    if (q.kind === '听留言') {
      const key = 'departure:' + i
      assert(main.has(pathFor(key)) && main.has(app.voice.paths[bucket(key)]))
    }
  for (const issue of issues.filter((e) => e.day >= zone.start && e.day <= zone.end)) {
    const info = app.press.find((a) => a.day === issue.day)
    assert(
      stored.has(info.path) && stored.has(app.art['press-sheet']) && stored.has(app.art['press-rest']),
    )
    assert.deepEqual(decode(info.path), issue)
    for (const note of issue.notes)
      for (const text of [printed(note), note.news[0]]) {
        assert(stored.has(pathFor(text)) && stored.has(app.voice.paths[bucket(text)]))
      }
  }
  for (const chapter of chapters.filter((ch) => ch.start <= zone.end && ch.end >= zone.start)) {
    assert(main.has(app.art['letter-' + chapter.id]), 'Missing postcard: ' + chapter.id)
    assert(main.has(app.art['piece-' + chapter.id]), 'Missing reply objects: ' + chapter.id)
    assert(main.has(app.art['token-' + chapter.id]), 'Missing token: ' + chapter.id)
    assert(main.has(pathFor(chapter.letter)), 'Missing audio: ' + chapter.id)
    assert(main.has(app.voice.paths[bucket(chapter.letter)]))
    assert.equal(app.travelRuby[chapter.letter].map((v) => v[0]).join(''), chapter.letter)
  }
  for (const key of ['stamp-rest', 'stamp-haru', 'postmap-japan']) assert(main.has(app.art[key]))
  for (const key of ['coast', 'haru', ...(zone.level === 'N5' ? ['rain', 'stall'] : [])])
    assert(main.has(app.art['letter-' + key]))
  for (const [path, bytes] of manifest) assert.equal(bytes, lengths[path])
  for (const row of app.directory.filter((d) => d.day >= zone.start && d.day <= zone.end)) {
    const data = decode(row.path),
      { syntax, paragraphs, station, ...course } = data.lesson
    assert.deepEqual(station, planFor(row.day))
    assert.equal(row.topic, station.topic)
    assert.deepEqual(course, { ...lib.courses[row.day - 1], ...routeFor(row.day) })
    assert.equal(row.stop?.task, byDay.get(row.day)?.action)
    assert.equal(row.stop?.title, byDay.get(row.day)?.title)
    assert(syntax?.reading && syntax.depth.length === course.parts.length)
    if (row.day >= 36) assert(paragraphs?.length)
    assert(main.has(row.path))
    assert(main.has(app.art[pageArt(row.day)]), 'Missing station ' + row.day)
    assert(stored.has(app.voice.mailbags[row.day - 1].path))
    assert(stored.has(app.voice.mailbags[row.day - 1].download.path))
    for (const key of [
      course.japanese,
      course.speak[1],
      course.grammar.example,
      ...course.words.flatMap((w) => [wordId(w), w.example]),
      ...course.listen.map((t) => t.jp),
    ]) {
      assert(main.has(pathFor(key)), 'Missing region clip for ' + zone.zone + ' ' + key.slice(0, 36))
      assert(main.has(app.voice.paths[bucket(key)]))
    }
  }
  const standards = lib.courses
    .filter((c) => c.day >= zone.start && c.day <= zone.end)
    .flatMap((c) => [c.speak[1], c.grammar.example, c.listen[0].jp])
  standards.push(errands[ix].reply)
  for (const text of standards) {
    const fingerprints = new Set()
    for (const voice of [undefined, ...voices])
      for (const rate of [1, 0.8]) {
        const key = takeKey(text, rate, voice)
        if (voice) fingerprints.add(rawClips.get(key))
        const requested = voice ? stored : main
        assert(
          requested.has(pathFor(key)) && requested.has(app.voice.paths[bucket(key)]),
          'Incomplete offline shadowing',
        )
      }
    assert.equal(fingerprints.size, voices.length * 2, 'Every named model needs six distinct recordings')
  }
  regions.push({
    zone: zone.zone,
    files: stored.size,
    bytes: area.bytes,
    journeyBytes: area.journey.bytes,
    journeyFiles: main.size,
  })
}
for (const id of reserves) lib.papers[id] = reservePaper(id)
for (const d of bossDays) lib.papers['boss' + d] = weekly['boss' + d].questions
for (const [name, test] of Object.entries(app.tests)) {
  const qs = decode(test.path)
  assert.deepEqual(qs, lib.papers[name])
  assert.deepEqual(
    qs.map((q) => q.bank),
    test.banks,
  )
  assert.deepEqual(
    qs.map((q) => q.answers.length),
    test.choices,
  )
}
assert.equal(app.voice.timed, app.voice.editions.N1.path)
const size = (f) => statSync(stage + '/' + f).size
const summary = {
  version,
  releaseBytes: files.reduce((n, f) => n + size(f), 0),
  releaseFiles: files.length,
  verifiedResourceFingerprints: signed.length,
  journeys: {
    regional: app.regional.length,
    rounds: app.regional.length * 3,
    dispatches: app.edition.length,
    readingPairs: app.features.length,
  },
  shellBytes: budget,
  shell: Object.keys(shell).map((path) => ({ path, bytes: size(path) })),
  catalogBytes: size(meta),
  data: {
    firstLessonBytes: size(app.directory[0].path),
    biggestLessonBytes: Math.max(...app.directory.map((x) => size(x.path))),
    dictionary: dict.length,
    recordedWordsAndExamples: core + usage,
    readingShards: samples.length,
    allTextDownloadBytes: app.printable.bytes,
  },
  audio: {
    shards: tables.length,
    byteIdenticalClips: rawClips.size,
    originalKeys: original,
    aivisClips: takes.size,
    aivisTracks: Object.keys(newTracks).length,
    alternateVoiceAliases: aliases.size,
    courseKeys: courseCount,
    shadowModels: shadow + side,
    newDispatches: app.edition.filter((e) => e.recorded).length,
    voiceIndexBytes: app.voice.paths.reduce((n, path) => n + size(path), 0),
    duplicateSourceKeys: duplicateKeys,
    packedFiles: packs.size,
    wordKeys: words,
    maxWordPackBytes: highest,
    largestIndividualPack: Math.max(...[...packs.values()].map((b) => b.length)),
    n1AudioBytes: size(app.voice.timed),
  },
  regions,
  passed: true,
}
mkdirSync('docs/rework', { recursive: true })
writeFileSync('docs/rework/delivery.json', JSON.stringify(summary, null, 2) + '\n')
console.log('Verified distribution', summary.version, 'shell', budget, 'bytes', summary.audio)
