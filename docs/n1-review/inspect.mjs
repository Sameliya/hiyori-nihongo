// Run from the project root after building. No audio, student files, network or writes.
// node --import tsx docs/n1-review/inspect.mjs
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { bundles } from '../../src/advanced/vocabulary.ts'
import { followups as A } from '../../content/repair/A-language.ts'
import { followups as B } from '../../content/repair/B-language.ts'
import { followups as C } from '../../content/repair/C-language.ts'
import { stationPlans } from '../../content/station/index.ts'
import { lineup } from '../../src/edition/lineup.ts'
import { taskFor } from '../../src/adventure/scenes.ts'
import { start } from '../../src/adventure/session.ts'
import { gradeSections } from '../../src/lib/exam.ts'
import { routes } from '../../src/lib/course.ts'
import { recordingKeys } from '../../src/lib/editions.ts'
import { readSources } from '../../scripts/parse.ts'

const read = (path) => fs.readFileSync('dist/' + path, 'utf8')
const load = (path) => {
  assert.match(path, /^data\/[\w-]+-[a-f0-9]{16}\.json$/)
  return JSON.parse(read(path))
}
const release = read('sw.js').match(/hiyori-[a-f0-9]{16}/)?.[0]
const catalog = load(read('index.html').match(/content="\.\/(data\/catalog-[a-f0-9]+\.json)"/)?.[1])
const lessons = catalog.directory.map((row) => load(row.path).lesson)
assert.deepEqual(
  lessons.map((d) => d.station),
  stationPlans,
  'Rebuild dist before comparing',
)
const manuscripts = readSources().courses
for (const d of lessons) {
  const source = manuscripts[d.day - 1]
  for (const k of ['listen', 'japanese', 'grammar', 'quiz']) assert.deepEqual(d[k], source[k])
}
const edition = catalog.edition.map((d) => load(d.path))
const pairs = catalog.features.map((d) => load(d.path))
const trials = catalog.trials.map((d) => load(d.path))
const count = (a, f) => a.filter(f).length
const unique = (a) => new Set(a).size
const sum = (a) => a.reduce((x, y) => x + y, 0)
function histogram(a) {
  const rows = new Map()
  for (const value of a) rows.set(value, (rows.get(value) ?? 0) + 1)
  return Object.fromEntries(rows)
}
const compact = (s) => s.replace(/\s/gu, '')
const chars = (s) => Array.from(compact(s)).length
const stats = (values) => {
  const a = values.slice().sort((a, b) => a - b)
  if (!a.length) return { n: 0 }
  const m = Math.floor(a.length / 2)
  return { n: a.length, min: a[0], median: a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2, max: a.at(-1) }
}
const lengths = (items) => stats(items.map(chars))
const normalized = (s) => compact(s.normalize('NFKC')).replace(/[~〜]/gu, '')
// Use only the formula and visible choices. Keep the key out of prediction.
function guess(form, options) {
  const target = normalized(form)
  if ([...target].length < 2) return null
  const matches = options.flatMap((s, i) => (normalized(s).includes(target) ? [i] : []))
  return matches.length === 1 ? matches[0] : null
}
function nameProbe(group) {
  const result = { hits: [], misses: [], abstentions: [] }
  for (const d of group) {
    const q = d.station.check[1]
    const prediction = guess(d.grammar.name, q.options)
    result[prediction === null ? 'abstentions' : prediction === q.key ? 'hits' : 'misses'].push(d.day)
  }
  return {
    total: group.length,
    answered: result.hits.length + result.misses.length,
    correct: result.hits.length,
    ...result,
  }
}
// Negative controls. Ties are scored by expected hits under uniform tie-breaking.
function longest(items) {
  const hits = items.map(({ options, key }) => {
    const sizes = options.map(chars),
      max = Math.max(...sizes)
    return sizes[key] === max ? 1 / count(sizes, (n) => n === max) : 0
  })
  return { n: items.length, expectedPercent: Number(((sum(hits) * 100) / hits.length).toFixed(1)) }
}
const groups = Object.fromEntries(
  routes.map((r) => [r.level, lessons.filter((d) => d.day >= r.start && d.day <= r.end)]),
)
const core = Object.fromEntries(
  Object.entries(groups).map(([level, group]) => [
    level,
    {
      lessons: group.length,
      mainText: lengths(group.map((d) => d.japanese)),
      readingCheck: lengths(group.map((d) => d.station.check[0].source)),
      delayed: lengths(group.flatMap((d) => [d.station.tomorrow.source, d.station.week.source])),
      checkAndDelayed: lengths(
        group.flatMap((d) => [
          d.station.check[0].source,
          d.station.tomorrow.source,
          d.station.week.source,
        ]),
      ),
      listeningTranscript: lengths(group.map((d) => d.quiz[2].material)),
      coreWordSlots: sum(group.map((d) => d.station.words.length)),
      grammarCueOnly: nameProbe(group),
    },
  ]),
)
const exercise = lessons.flatMap((d) => [...d.station.check, d.station.tomorrow, d.station.week])
const general = lessons.filter((d) => d.trip)
const firstScene = (d) => d.trip.scenes[0]
const lines = (d) => compact(d.listen.map((x) => x.jp).join(''))
const matchesQuiz = (d) => lines(d) === compact(d.quiz[2].material)
const matchesRecordingText = (d) => lines(d) === compact(recordingKeys(d.quiz[2]).join(''))
// Check every combination of the two seed bits actually used for the umbrella,
// for both carriers, for both speakers. The choices are shuffled on screen.
const umbrella = []
for (let seed = 0; seed < 4; seed++)
  for (const carrier of ['林', '店员']) {
    const s = start(seed)
    const stop = { day: 2, steps: 4 }
    s.history.push(
      { ...s.current, solved: true, last: seed % 2 ? '黑伞' : '白伞' },
      { ...s.current, solved: true, last: carrier },
    )
    const answers = []
    for (let i = 0; i < 2; i++) {
      const task = taskFor(stop, lessons[1], s)
      const valid = task.choices.filter(task.accepts)
      assert.equal(valid.length, 1)
      answers.push(valid[0])
      s.history.push({ ...s.current, solved: true, last: valid[0] })
    }
    umbrella.push(answers.join('→'))
  }
const words = edition.flatMap((d) => d.words)
const patterns = edition.flatMap((d) => d.patterns)
const drills = new Set(bundles.flatMap((b) => b.terms.map((w) => w.term)))
const features = {
  groups: pairs.length,
  questions: sum(pairs.map((d) => d.questions.length)),
  singleSource: lengths(pairs.flatMap((d) => d.sources.map((s) => s.text))),
  combinedPerGroup: stats(pairs.map((d) => sum(d.sources.map((s) => chars(s.text))))),
}
const mock = []
for (const [i, id] of ['N1', 'N1B', 'N1C'].entries()) {
  const paper = load(catalog.tests[id].path)
  const uses = new Map()
  for (const q of paper.filter((x) => x.bank === '阅读'))
    uses.set(q.material, 1 + (uses.get(q.material) ?? 0))
  const targets = [A, B, C][i].filter((q) => q.number >= 1 && q.number <= 25)
  assert.equal(
    targets.length,
    count(paper, (q) => q.bank === '词汇'),
  )
  const long = paper.filter((q) => q.type === '长篇理解' || q.type === '论点理解')
  mock.push({
    id,
    questions: paper.length,
    subtypes: histogram(paper.map((q) => q.bank + '·' + q.type)),
    reading: lengths([...uses.keys()]),
    longReading: lengths([...new Set(long.map((q) => q.material))]),
    readingQuestions: sum([...uses.values()]),
    questionsOnSharedTexts: sum([...uses.values()].filter((n) => n > 1)),
    vocabularyTargets: targets.length,
    focusAlsoInAdvanced: count(targets, (x) => drills.has(x.focus)),
  })
}
const byType = {}
for (const t of mock) for (const [name, n] of Object.entries(t.subtypes)) (byType[name] ??= []).push(n)
const mockSummary = mock.map(({ subtypes, ...meta }) => meta)
// Illustrate a possible local exercise score, not an official score prediction.
const categories = ['词汇', '语法', '阅读', '听力'].flatMap((bank, i) =>
  Array([25, 20, 26, 30][i]).fill(bank),
)
const outcomes = [25, 0, 9, 23]
const remaining = Object.fromEntries(['词汇', '语法', '阅读', '听力'].map((key, i) => [key, outcomes[i]]))
const simulated = gradeSections(
  'N1',
  categories,
  categories.map((bank) => (remaining[bank]-- > 0 ? 0 : 1)),
)
console.log(
  JSON.stringify(
    {
      release,
      counts: {
        lessons: lessons.length,
        coreWords: histogram(lessons.map((d) => d.station.words.length)),
        coreWordLabels: unique(lessons.flatMap((d) => d.station.words)),
        allLessonTerms: unique(lessons.flatMap((d) => d.words.map((w) => w.term))),
        stationCheckSizes: histogram(lessons.map((d) => d.station.check.length)),
        options: histogram(exercise.map((q) => q.options.length)),
      },
      core,
      allGrammarCueOnly: nameProbe(lessons),
      longestOption: { station: longest(exercise), edition: longest(edition) },
      gameplay: {
        standardStations: general.length,
        specialDays: lessons.filter((d) => !d.trip).map((d) => d.day),
        distinctDefaultSequences: unique(general.map((d) => d.trip.scenes.map((s) => s.mode).join('-'))),
        defaultActionTypes: histogram(general.flatMap((d) => d.trip.scenes.map((q) => q.mode))),
        branchSlot1based: histogram(general.map((d) => d.trip.fork.at + 1)),
        defaultSteps: histogram(general.map((d) => d.trip.scenes.length)),
        firstStepHasAudio: count(general, (d) => firstScene(d).audio != null),
        firstStepDialogueReusedInCheck: count(
          general,
          (d) => firstScene(d).audio === 'dialogue' && matchesQuiz(d),
        ),
        lessonDialogueEqualsQuizText: count(lessons, matchesQuiz),
        quizKeysEqualDialogue: count(lessons, matchesRecordingText),
        umbrellaTransitions: histogram(umbrella),
      },
      secondSeason: {
        reading: lengths(edition.filter((d) => d.mode === 'read').map((x) => x.passage)),
        listeningScripts: count(edition, (d) => d.mode === 'listen'),
        recordedScripts: count(catalog.edition, (d) => d.mode === 'listen' && d.recorded === true),
        issueReadingMedians: lineup(catalog.edition).map(
          (group) =>
            lengths(group.filter((m) => m.mode === 'read').map((m) => load(m.path).passage)).median,
        ),
        options: histogram(edition.map((d) => d.options.length)),
        requiredProofs: histogram(edition.map((d) => 1 + (d.corroboration?.length ?? 0))),
        patternSlots: patterns.length,
        distinctFormLabels: unique(patterns.map((p) => p.form)),
        wordSlots: words.length,
        distinctWordLabels: unique(words.map((w) => w.term)),
        formEqualsTranslation: count(words, (w) => w.term === w.zh),
        formInTranslation: count(words, (w) => w.zh.includes(w.term)),
        features,
      },
      trials: {
        count: trials.length,
        reading: lengths(trials.flatMap((d) => d.reading.map((p) => p.text))),
        items: trials.map((d) => [
          d.language.length,
          sum(d.reading.map((p) => p.items.length)),
          d.listening.length,
        ]),
      },
      mockSummary,
      questionsPerMockByType: byType,
      advancedWordCount: drills.size,
      localScoreExample: {
        correctBySkill: outcomes,
        points: simulated.parts.map((p) => p.points),
        score: simulated.score,
        meetsPracticeLine: simulated.passed,
      },
    },
    null,
    2,
  ),
)
