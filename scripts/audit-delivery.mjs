// Verify the bytes shipped, not just the unbuilt authoring inputs.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { bucket } from '../src/lib/shards.ts'
import { parseReadings } from '../src/lib/workshops.ts'
import { bossDays, bossPaper, wordId, routes } from '../src/lib/course.ts'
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
    /^(?:index\.html|hiyori\.svg|manifest\.webmanifest|assets\/[\w.-]+\.(?:js|css|woff2))$/.test(file),
    file,
  )
  const b = delivery(file)
  assert.equal(sha(b), expected)
  return sum + b.length
}, 0)
assert(budget <= 3000000)
assert(!/cache\s*:\s*['"]reload/.test(sw))
for (const file of ['library.json', 'dictionary.json', 'glossary.json', 'furigana.json'])
  assert(!shipped.has(file))
const html = delivery('index.html').toString()
assert(!/\b(?:href|src)="\//.test(html))
const meta = html.match(/content="\.\/(data\/catalog-[a-z0-9]+\.json)"/)[1]
const app = decode(meta),
  lib = read('public/library.json')
const lengths = Object.fromEntries(decode(app.all))
const signed = files.filter((f) => /^(?:data|art|voice)\//.test(f))
for (const file of signed) {
  const content = delivery(file)
  assert(file.includes('-' + sha(content) + '.'), file)
  if (file in lengths) assert.equal(content.length, lengths[file], file)
}
const textOnly = decode(app.printable.path)
assert(textOnly.every(([file]) => !file.startsWith('voice/')))
const tables = app.voice.paths.map(decode)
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
  if (/^[^・\n]+・[ぁ-ゖー]+$/.test(key)) {
    highest = Math.max(highest, bytes.length)
    words++
    assert(bytes.length <= 56000, 'Oversize word pack: ' + path)
  }
}
assert.equal(packs.size, files.filter((f) => f.endsWith('.pack')).length)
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
const regions = []
for (const [ix, zone] of routes.entries()) {
  const manifest = decode(app.voice.regions[ix].path)
  const stored = new Set(manifest.map(([path]) => path))
  for (const [path, bytes] of manifest) assert.equal(bytes, lengths[path])
  for (const row of app.directory.filter((d) => d.day >= zone.start && d.day <= zone.end)) {
    const data = decode(row.path),
      { syntax, paragraphs, ...course } = data.lesson
    assert.deepEqual(course, lib.courses[row.day - 1])
    assert(syntax?.reading && syntax.depth.length === course.parts.length)
    if (row.day >= 36) assert(paragraphs?.length)
    assert(stored.has(row.path))
    for (const key of [
      course.japanese,
      course.speak[1],
      course.grammar.example,
      ...course.words.flatMap((w) => [wordId(w), w.example]),
      ...course.listen.map((t) => t.jp),
    ]) {
      assert(stored.has(pathFor(key)), 'Missing region clip for ' + zone.zone + ' ' + key.slice(0, 36))
      assert(stored.has(app.voice.paths[bucket(key)]))
    }
  }
  regions.push({ zone: zone.zone, files: stored.size, bytes: manifest.reduce((n, [, b]) => n + b, 0) })
}
for (const d of bossDays) lib.papers['boss' + d] = bossPaper(d, lib.courses)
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
assert(delivery(app.voice.timed).equals(readFileSync('public/voice/n1-listening.mp3')))
const size = (f) => statSync(stage + '/' + f).size
const summary = {
  version,
  releaseBytes: files.reduce((n, f) => n + size(f), 0),
  releaseFiles: files.length,
  verifiedResourceFingerprints: signed.length,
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
