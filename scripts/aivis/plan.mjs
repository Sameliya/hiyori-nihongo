// Private authoring inventory. Only an ID and a choice of take may cross
// the HTTP boundary. No profile, notebook, microphone or free text is read.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { chapterLines, vocabularyLines } from '../vertex-plan.ts'
import { rolloutLines } from '../voice-rollout-order.ts'
import { trialLines } from '../vertex-trial.mjs'
import { examLines } from '../vertex-exams.ts'
import { reservePaper } from '../reserve.ts'
import { fullPapers, recordingKeys } from '../../src/lib/editions.ts'
import { errands } from '../../src/data/errands.ts'
import { kanaExamples } from '../../src/data/kana-scenes.ts'
import { takeKey } from '../../src/lib/speechKeys.ts'
import { papers as issues } from '../../content/press/index.ts'
import { printed } from '../../src/press/desk.ts'
import { society } from '../../content/edition/society.ts'
import { science } from '../../content/edition/science.ts'
import { business } from '../../content/edition/business.ts'
import { debate } from '../../content/edition/debate.ts'
import { clip } from '../../src/edition/engine.ts'
import { speechLibrary } from '../../server/speech-library.mjs'

const file = (name) => readFileSync(name, 'utf8').replace(/^\uFEFF/, '')
const read = (name) => JSON.parse(file(name))
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export const voices = ['nise', 'kohaku', 'mao']
const roles = {
  reporter: 'nise',
  guide: 'nise',
  rin: 'kohaku',
  young: 'kohaku',
  tanaka: 'mao',
  chiyo: 'mao',
  clerk: 'mao',
  elder: 'mao',
}
const rules = read('scripts/aivis/readings.json')
// Numerals may use an internal middle dot. The final dot separates the reading.
const lexical = /^(?:onyomi:)?([^\n]+)・([ぁ-ゖー]+)$/u
const at = (msg, key) => msg + ' (' + digest(key).slice(0, 12) + ')'
function replaceReadings(text, edits) {
  for (const [from, to] of edits) {
    assert(text.includes(from), at('Stale reading', text))
    text = text.replaceAll(from, to)
  }
  return text
}

// Keep the interviewer distinct from the reply, even when the two legacy
// colours map to the same voice. The examiner always uses nise. Bind the
// mapping once for a whole question or phone call, never per sentence.
function casting(parts, exam = false) {
  const result = new Map()
  if (exam) result.set('reporter', 'nise')
  const speakers = [...new Set(parts.map((p) => p.role))]
  for (const role of ['rin', 'tanaka', 'chiyo', 'young', 'clerk', 'elder', 'guide', 'reporter']) {
    if (!speakers.includes(role) || result.has(role)) continue
    const used = new Set(result.values())
    const voice = [roles[role], 'kohaku', 'mao', 'nise'].find((v) => !used.has(v))
    assert(voice, 'Unexpected simultaneous speaker count')
    result.set(role, voice)
  }
  return result
}
function examCasts(papers, scripts, course) {
  const result = new Map()
  const replies = new Map()
  for (const id of fullPapers) {
    const list = id === 'N1' ? papers.N1 : reservePaper(id)
    for (const q of list.filter((q) => q.bank === '听力')) {
      const keys = recordingKeys(q)
      const intro = id === 'N1' && /^N1-10[01]$/.test(q.id)
      const map = casting(
        keys.slice(Number(intro)).flatMap((k) => scripts.get(k).parts),
        true,
      )
      for (const [index, k] of keys.entries()) {
        const voice = intro && !index ? 'nise' : map.get(scripts.get(k).parts[0].role)
        assert(voice && (!result.has(k) || result.get(k) === voice), at('Conflicting N1 cast', k))
        result.set(k, voice)
      }
    }
  }
  for (const level of ['N2', 'N3', 'N4', 'N5']) {
    for (const q of papers[level].filter((q) => q.bank === '听力')) {
      const keys = recordingKeys(q)
      const lines = q.material.split('\n').length
      const reply = q.type === '即时应答'
      // A response can also be a lesson line. Anchor the whole question
      // to its published voice so no single option stands out by speaker.
      const candidates = [
        ['kohaku', 'mao'],
        ['mao', 'kohaku'],
      ]
      const actors = candidates
        .map((pair) => keys.map((_, i) => (i < lines ? pair[i % 2] : reply ? pair[1] : 'nise')))
        .find((order) =>
          keys.every((k, i) => {
            const prior = course.get(k)?.voice ?? result.get(k)
            return !prior || prior === order[i]
          }),
        )
      assert(actors, 'Conflicting speaker assignments in ' + q.id)
      keys.forEach((key, i) => {
        result.set(key, actors[i])
        if (!reply || i < lines) return
        const text = q.answers[i - lines]
        if (key === text) return
        const voice = actors[i]
        assert.equal(key, takeKey(text, 1, voice))
        if (!course.has(text)) result.set(text, voice)
        replies.set(key, { text, voice, level })
      })
    }
  }
  return { cast: result, replies }
}

function extraReadings() {
  const fixes = new Map()
  // Retain the lesson's spelling and the teaching glyph on the screen.
  // Only the private input to the speech engine needs these substitutions.
  for (const [glyph, edits] of [
    ['り', [['りんご', 'リンゴ']]],
    ['ぶ', [['一房', 'ひとふさ']]],
    ['ゔ', [['「ゔぁいおりん」', 'ヴァイオリン']]],
  ]) {
    const raw = kanaExamples.get(glyph).sentence
    fixes.set(raw, replaceReadings(raw, edits))
  }
  for (const [i, issue] of issues.entries()) {
    for (const [n, note] of issue.notes.entries()) {
      const key = String(3 * i + n + 1)
      for (const [suffix, raw] of [
        ['a', printed(note)],
        ['b', note.news[0]],
      ])
        fixes.set(raw, replaceReadings(raw, rules.press[key + suffix] || []))
    }
  }
  for (let volume = 1; volume <= 12; volume++) {
    const rows = file('content/typecase/case' + String(volume).padStart(2, '0') + '.tsv')
      .trimEnd()
      .split(/\r?\n/)
    for (const row of rows) {
      const [glyph, term, kana, , raw] = row.split('|')
      const pair = rules.typecase[glyph]
      const word = rules.long[term] ?? kana
      const sent = replaceReadings(raw, pair ? [pair] : [])
      fixes.set(term + '・' + kana, word)
      fixes.set(raw, sent.replace(term, word))
    }
  }
  for (const [key, v] of Object.entries(read('content/glossary-examples.json')))
    if (v.spoken && key) fixes.set(v.example, v.spoken)
  for (const [key, text] of Object.entries(read('public/departure-voice/texts.json')))
    fixes.set(key, replaceReadings(text, Object.entries(rules.departure[key.split(':')[1]])))
  return fixes
}

function registry() {
  const table = new Map()
  for (const name of readdirSync('src/data')
    .filter((n) => /^voice-.+\.json$/.test(n))
    .sort()) {
    const group = name.slice(6, -5)
    const source = read('content/' + name)
    const keys = Object.keys(read('src/data/' + name))
    assert.deepEqual(new Set(Object.keys(source)), new Set(keys), 'Authoring key mismatch in ' + group)
    for (const key of keys) {
      const row = source[key]
      table.set(key, { group, spoken: row.text ?? row, pitch: row.pitch })
    }
  }
  for (const group of [
    'travel',
    'trial',
    'departure',
    'press',
    'typecase',
    'duty',
    'weekly',
    'N1B',
    'N1C',
  ]) {
    const root = group.startsWith('N1') ? 'reserve-voice/' + group : group + '-voice'
    for (const key of Object.keys(read('public/' + root + '/index.json'))) {
      assert(!table.has(key), at('Duplicate source', key))
      table.set(key, { group })
    }
  }
  return table
}

export function inventory() {
  const entries = new Map(),
    aliases = new Map()
  const { courses, papers } = read('public/library.json')
  const existing = registry()
  const course = new Map([...speechLibrary().values()].map((v) => [v.key, v]))
  const scripted = [
    ...examLines('aivis'),
    ...trialLines().map((t) => ({ ...t, day: 100, group: 'trial' })),
    ...chapterLines(),
    ...vocabularyLines(),
    ...rolloutLines(),
  ]
  const scripts = new Map(scripted.map((t) => [t.key, t]))
  assert.equal(scripts.size, scripted.length)
  const { cast: exam, replies } = examCasts(papers, scripts, course)
  const extras = extraReadings()
  const duties = new Map()
  const shadow = new Set(courses.flatMap((d) => [d.speak[1], d.grammar.example, d.listen[0].jp]))
  const models = new Set(
    courses.flatMap((d) => [d.speak[1], d.grammar.example, ...d.listen.map((l) => l.jp)]),
  )
  for (const t of scripted.filter((x) => x.group === 'duty')) {
    const k = t.key.split(':')[1]
    if (!duties.has(k)) duties.set(k, [])
    duties.get(k).push(...t.parts)
  }

  function add(key, volume, kind, parts, day = 0, base = key) {
    assert(!entries.has(key) && !aliases.has(key) && parts.length, at('Invalid tape', key))
    const single = parts.length === 1
    const item = {
      key,
      volume,
      kind,
      day,
      parts: parts.map((p, i) => {
        const voice = p.voice,
          speed = p.speed ?? 1
        const id = single ? digest(base) : digest('part/' + i + '/' + base)
        assert(voices.includes(voice) && (speed === 1 || speed === 0.8), at('Invalid cast', key))
        const input = p.spoken ?? p.text
        assert(
          typeof input === 'string' && input.trim() && input.length <= 4096 && p.text?.trim(),
          at('Missing script', key),
        )
        return {
          id,
          voice,
          speed,
          role: p.role ?? 'guide',
          pause: p.pause ?? 0,
          text: p.text,
          ...(input !== p.text ? { spoken: input } : {}),
        }
      }),
    }
    if (base !== key) item.base = base
    entries.set(key, item)
  }
  for (const t of scripted) {
    const { key, day, group, parts } = t
    if (course.has(key)) continue
    if (group === 'accent') {
      const sound = ['雨が', '飴が'].includes(key) ? 'あめが' : 'はしが'
      // Each set deliberately reuses one unpitched waveform for all its targets.
      add(key, 'basic', group, [{ text: sound, voice: 'nise' }], day)
    } else if (group === 'exam') {
      const voice = exam.get(key) ?? 'nise'
      add(
        key,
        'exam',
        group,
        parts.map((p) => ({ ...p, voice })),
        day,
      )
    } else {
      const cast = casting(group === 'duty' ? duties.get(key.split(':')[1]) : parts, group === 'trial')
      add(
        key,
        'journey',
        group,
        parts.map((p) => ({ ...p, voice: cast.get(p.role) })),
        day,
      )
    }
  }
  function takes(row, role, selectable) {
    const { key, day } = row
    const slow = takeKey(key, 0.8)
    add(slow, 'shadow', 'slow', [{ ...row, role, speed: 0.8 }], day, key)
    if (!selectable) return
    for (const voice of voices)
      for (const speed of [1, 0.8]) {
        const name = takeKey(key, speed, voice)
        if (voice === row.voice) aliases.set(name, speed === 1 ? key : slow)
        else add(name, 'shadow', 'shadow', [{ ...row, role, voice, speed }], day, key)
      }
  }
  for (const row of course.values()) {
    const { key, day, kind } = row
    const role = scripts.get(key)?.parts[0].role ?? 'guide'
    add(key, 'course' + Math.ceil(day / 25), kind, [{ ...row, role }], day)
    if (models.has(key)) takes(row, role, shadow.has(key))
  }
  for (const key of [...models, ...shadow]) assert(course.has(key), at('Shadow model missing', key))

  for (const [key, row] of existing) {
    if (entries.has(key)) continue
    const { group } = row
    assert(!scripts.has(key), at('Unassigned dialogue', key))
    const word = key.match(lexical)
    let text = word ? word[1] : key,
      spoken = extras.get(key) ?? row.spoken,
      voice = 'nise'
    let volume = 'basic'
    if (group === 'departure') {
      text = read('public/departure-voice/texts.json')[key]
      voice = ['departure:7', 'departure:13'].includes(key) ? 'kohaku' : 'mao'
    } else if (group === 'kana' && key === kanaExamples.get('ぶ').sentence) {
      voice = 'mao'
    } else if (group === 'talk') {
      voice = [-1, 0].includes(row.pitch) ? 'kohaku' : 'mao'
    } else if (/^examN[2-5]$/.test(group)) {
      volume = 'levels'
      voice = exam.get(key)
      // Ten minutes per speaker and the walk from a station. Leave the
      // adjective 十分 and compound numerals in other passages untouched.
      spoken = spoken
        .replace('人に十分ほど', '人にじゅっぷんほど')
        .replace('駅から十分ぐらい', '駅からじゅっぷんぐらい')
    } else if (group === 'travel') {
      spoken ??= word?.[2] ?? key
    } else if (['examples', 'gloss', 'teaching', 'typecase', 'press'].includes(group)) {
      volume = group
    }
    if (word && (!spoken || spoken === text)) spoken = word[2]
    if (group === 'teaching' && text === 'パーティー') spoken = text
    if (group === 'teaching' && text === 'スペイン語') spoken = text + '。'
    assert(voice && spoken, at('Missing reading in ' + group, key))
    add(key, volume, group, [{ text, spoken, voice }])
  }
  // Only record a new take where the lesson uses a different speaker.
  for (const [key, { text, voice, level }] of replies) {
    const base = entries.get(text)
    assert(base?.parts.length === 1)
    if (base.parts[0].voice === voice) aliases.set(key, text)
    else {
      // Give the exam its own cache ID. A request for a different voice
      // on the lesson must not replace this context-specific pronunciation.
      const original = base.parts[0]
      const spoken = (original.spoken ?? original.text).replace('兄の', 'あにの')
      add(key, 'levels', 'exam' + level, [{ ...original, role: 'respondent', voice, spoken }], base.day)
    }
  }
  // Five side trips have their own authored reply in the recorder.
  for (const { reply: key } of errands) {
    const item = entries.get(key)
    assert(item && item.parts.length === 1 && !models.has(key))
    takes({ key, day: item.day, ...item.parts[0] }, item.parts[0].role, true)
  }
  for (const d of [...society, ...science, ...business, ...debate]) {
    if (d.mode !== 'listen') continue
    const voice = voices[(Number(d.id.split('-')[1]) / 4 - 1) % voices.length]
    add(clip(d.id), 'edition', 'edition', [{ text: d.passage, voice }])
  }
  for (const key of existing.keys()) assert(entries.has(key), at('Omitted source', key))
  for (const key of entries.keys())
    assert(
      existing.has(key) || /^(?:take:|edition:|n1-reserve-cue:)/.test(key),
      at('Key not in published set', key),
    )
  return {
    entries,
    aliases,
    sources: existing,
    original: existing.size,
    core: course.size,
    shadow: shadow.size,
    side: errands.length,
  }
}

export function summary({ entries, aliases, original, core, shadow, side }) {
  const counts = {},
    tasks = new Map()
  for (const t of entries.values()) {
    const row = (counts[t.volume] ??= { clips: 0, parts: 0, chars: 0 })
    row.clips++
    for (const p of t.parts) {
      row.parts++
      row.chars += (p.spoken ?? p.text).length
      const k = [p.id, p.voice, p.speed].join('/')
      assert(!tasks.has(k), 'Repeated job ' + p.id)
      tasks.set(k, p)
    }
  }
  return {
    original,
    core,
    shadow,
    side,
    clips: entries.size,
    aliases: aliases.size,
    jobs: tasks.size,
    volumes: counts,
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plan = inventory()
  const totals = summary(plan)
  if (process.argv[2] === '--pipe') {
    if (process.stdout.isTTY) throw Error('Use the batch worker to inspect scripts')
    process.stdout.write(JSON.stringify([...plan.entries.values()]))
  } else console.log(JSON.stringify(totals, null, 2))
}
