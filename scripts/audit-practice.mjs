// Compare what a learner sees in the shipped course with the held-out papers.
// This flags textual reuse. No sound, external services or learner data.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const site = join(process.cwd(), 'dist')
function data(path) {
  assert.match(path, /^data\/[\w-]+-[a-f0-9]{16}\.json$/)
  return JSON.parse(readFileSync(join(site, path), 'utf8'))
}
const catalog = data(
  readFileSync(join(site, 'index.html'), 'utf8').match(
    /content="\.\/(data\/catalog-[a-f0-9]+\.json)"/,
  )?.[1],
)
const normalize = (text) =>
  (text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const size = 20
function* windows(text) {
  const chars = Array.from(normalize(text))
  for (let i = size; i <= chars.length; i++) yield chars.slice(i - size, i).join('')
}
const options = (a) => a.map(normalize).sort().join('|')
const locked = new Map(),
  sets = new Map()
const remember = (map, k, value) => {
  if (!map.has(k)) map.set(k, new Set())
  map.get(k).add(value)
}
function reserve(id, passage, prompt, choices) {
  assert(Array.isArray(choices) && choices.length >= 3, id)
  for (const text of [passage, prompt, ...choices]) {
    for (const fragment of windows(text)) remember(locked, fragment, id)
  }
  remember(sets, options(choices), id)
}
let exams = 0,
  short = 0
for (const key of ['N1', 'N1B', 'N1C']) {
  const paper = data(catalog.tests[key].path)
  assert.equal(paper.length, 101)
  for (const row of paper) {
    reserve(row.id, row.material, row.prompt, row.answers)
    exams++
  }
}
for (const meta of catalog.trials) {
  const packet = data(meta.path)
  let i = 0
  for (const q of packet.language) reserve(packet.id + '-' + ++i, q.text, q.ask, q.options)
  for (const unit of packet.reading)
    for (const q of unit.items) reserve(packet.id + '-' + ++i, unit.text, q.ask, q.options)
  for (const q of packet.listening)
    reserve(packet.id + '-' + ++i, q.script.map(([, line]) => line).join(''), q.ask, q.options)
  assert.equal(i, 20)
  short += i
}
const shared = new Map(),
  reusedChoices = new Map()
let scanned = 0,
  questionSets = 0
function scan(id, texts) {
  for (const text of texts) {
    if (!text) continue
    assert.equal(typeof text, 'string', id)
    scanned++
    for (const fragment of windows(text))
      for (const question of locked.get(fragment) ?? []) {
        const key = id + ' ↔ ' + question
        if (!shared.has(key)) shared.set(key, fragment)
      }
  }
}
function check(id, prompt, choices) {
  scan(id, [prompt, ...choices])
  for (const question of sets.get(options(choices)) ?? []) reusedChoices.set(id + ' ↔ ' + question, true)
  questionSets++
}
for (const meta of catalog.directory) {
  const d = data(meta.path).lesson
  const id = 'lesson-' + d.day
  scan(id, [d.japanese, d.grammar.example, ...d.words.map((w) => w.example)])
  const { check: quiz, tomorrow, week } = d.station
  for (const [i, item] of [...quiz, tomorrow, week].entries()) {
    const testId = id + '-station-' + i
    scan(testId, [item.source])
    check(testId, item.ask, item.options)
  }
  for (const q of d.quiz) {
    scan(q.id, [q.material])
    check(q.id, q.prompt, q.answers)
  }
}
let readings = 0,
  scripts = 0,
  sentenceExamples = 0
for (const meta of catalog.edition) {
  const d = data(meta.path)
  if (d.mode === 'read') readings++
  else scripts++
  scan(d.id, [d.passage, d.evidenceAsk, ...d.patterns.map((p) => p.example)])
  sentenceExamples += d.patterns.length
  check(d.id, d.ask, d.options)
}
let sources = 0,
  pairs = 0
for (const meta of catalog.features) {
  const row = data(meta.path)
  scan(
    'feature-' + row.id,
    row.sources.map((s) => s.text),
  )
  sources += row.sources.length
  for (const [i, q] of row.questions.entries()) {
    check('feature-' + row.id + '-' + (i + 1), q.ask, q.options)
    pairs++
  }
}
const totals = {
  examItems: exams,
  shortItems: short,
  lessons: catalog.directory.length,
  readings,
  scripts,
  sentenceExamples,
  sources,
  pairedQuestions: pairs,
  questionSets,
}
assert.deepEqual(totals, {
  examItems: 303,
  shortItems: 120,
  lessons: 100,
  readings: 120,
  scripts: 40,
  sentenceExamples: 480,
  sources: 20,
  pairedQuestions: 30,
  questionSets: 990,
})
console.log(
  JSON.stringify({
    ...totals,
    strings: scanned,
    span: size,
    sharedTextPairs: shared.size,
    identicalOptionSets: reusedChoices.size,
  }),
)
if (shared.size || reusedChoices.size) {
  console.error([...shared].slice(0, 16), [...reusedChoices.keys()].slice(0, 16))
  process.exitCode = 1
}
