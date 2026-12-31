import { aivisLibrary, aivisClocks } from './aivis/library.mjs'
import { clip as dispatchClip } from '../src/edition/engine.ts'
import { errands } from '../src/data/errands.ts'
import { reservePaper } from './reserve.ts'
import { reserves, fullPapers, recordingKeys } from '../src/lib/editions.ts'
import { coaching } from '../content/repair/index.ts'
import { appIcons } from './app-icons.mjs'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { zlibSync, strToU8 } from 'fflate'
import { weeks, weeklyAudioKey } from './weekly.ts'
import { bossDays, routes, weekPin, wordId } from '../src/lib/course.ts'
import { bundles as advancedBundles } from '../src/advanced/vocabulary.ts'
import { parseReadings } from '../src/lib/workshops.ts'
import { parseSyntax } from '../src/lib/syntax.ts'
import { buildCabinets } from './typecase.ts'
import { buildMailbags } from './mailbags.ts'
import { packets } from '../content/trial/index.ts'
import { tapeKey as dutyTape } from '../src/duty/record.ts'
import { trialCheck, tapeKey as trialTape } from '../src/trial/engine.ts'
import { byDay, routeFor } from '../content/journey/index.ts'
import { planFor } from '../content/station/index.ts'
import { chapters, pageArt } from '../src/story/chapters.ts'
import { stationCards } from '../src/departure/cards.ts'
import { papers as issues } from '../content/press/index.ts'
import { printed } from '../src/press/desk.ts'
import { society as socialFeatures } from '../content/features/society.ts'
import { science as scienceFeatures } from '../content/features/science.ts'
import { business as businessFeatures } from '../content/features/business.ts'
import { debate as debateFeatures } from '../content/features/debate.ts'
import { society } from '../content/edition/society.ts'
import { science } from '../content/edition/science.ts'
import { business } from '../content/edition/business.ts'
import { debate } from '../content/edition/debate.ts'
import { bucket } from '../src/lib/shards.ts'
const readJSON = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
export const digest = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16)
function stringsIn(obj, set = new Set()) {
  if (typeof obj === 'string') set.add(obj)
  else if (obj && typeof obj === 'object') for (const item of Object.values(obj)) stringsIn(item, set)
  return set
}
// Authoring files stay intact. Only this function determines what is distributed.
export function createParts(target) {
  const files = new Map()
  function write(name, bytes) {
    mkdirSync(dirname(join(target, name)), { recursive: true })
    writeFileSync(join(target, name), bytes)
    files.set(name, Buffer.byteLength(bytes))
    return name
  }
  function hashed(path, bytes) {
    const at = path.lastIndexOf('.')
    return write(path.slice(0, at) + '-' + digest(bytes) + path.slice(at), bytes)
  }
  const data = (key, v) => hashed('data/' + key + '.json', JSON.stringify(v))
  const { courses, papers } = readJSON('public/library.json')
  const plans = parseSyntax(readFileSync('content/syntax.txt', 'utf8'), courses)
  const ruby = readJSON('public/furigana.json')
  const starters = readJSON('content/intro-ruby.json')
  const paragraphs = readJSON('content/paragraphs.json')
  const glossary = readJSON('public/glossary.json')
  const full = readJSON('public/dictionary.json')
  const art = Object.fromEntries(
    ['art', 'postcards', 'mementos'].flatMap((folder) =>
      readdirSync('public/' + folder)
        .filter((a) => a.endsWith('.webp'))
        .map((n) => [n.slice(0, -5), hashed('art/' + n, readFileSync('public/' + folder + '/' + n))]),
    ),
  )
  const words = Array.from(
    new Map(
      courses
        .flatMap((d) => d.words)
        .reverse()
        .map((w) => [wordId(w), w]),
    ).values(),
  ).reverse()
  const textbook = [...words, ...glossary]
  const byTerm = new Map()
  for (const w of textbook) {
    const entries = byTerm.get(w.term) || []
    entries.push(w)
    byTerm.set(w.term, entries)
  }
  function annotations(strings) {
    return Object.fromEntries([...strings].filter((t) => Object.hasOwn(ruby, t)).map((t) => [t, ruby[t]]))
  }
  const directory = courses.map((d) => {
    const { day, title, goal, grammar } = d
    const trip = byDay.get(day)
    const station = planFor(day)
    const notes = { ...(starters[day - 1] || {}), ...annotations(stringsIn(d)) }
    const found = new Set()
    for (const tokens of Object.values(notes))
      for (const [s, , lemma] of tokens) {
        for (const w of byTerm.get(lemma || s) ?? []) if (w.day !== day || w.supplement) found.add(w)
      }
    return {
      day,
      title,
      goal,
      topic: station.topic,
      wordCount: d.words.length,
      stop: trip ? { title: trip.title, task: trip.action } : undefined,
      grammar: { name: grammar.name },
      path: data('lesson-' + day, {
        lesson: { ...d, station, ...routeFor(day), syntax: plans.get(day), paragraphs: paragraphs[day] },
        ruby: notes,
        terms: [...found].map((w) => (w.example.length > 160 ? { ...w, example: '' } : w)),
      }),
    }
  })
  const sizes = readJSON('src/data/lexicon-meta.json')
  const end = sizes.core + sizes.usage
  const dict = []
  for (let i = end; i < full.length; i += 3000)
    dict.push(data('reference-' + dict.length, full.slice(i, i + 3000)))
  const contexts = routes.map((zone) =>
    data(
      'gloss-' + zone.level,
      glossary.filter((w) => w.day >= zone.start && w.day <= zone.end),
    ),
  )
  const expanded = readJSON('content/dictionary-ruby.json')
  const readingGroups = Array.from({ length: 64 }, () => Object.create(null))
  // Dictionary samples get their own index. Opening one entry does not need
  // the complete reading corpus for three thousand examples.
  for (const key of [...textbook.map((w) => w.example), ...full.slice(0, end).map((w) => w[4])]) {
    const segments = ruby[key] || expanded[key]
    if (segments) readingGroups[bucket(key)][key] = segments
  }
  const dictionary = {
    core: data('headwords', words),
    primary: data('teaching', full.slice(0, end)),
    dict,
    contexts,
    readings: readingGroups.map((part, i) => data('sample-' + i, part)),
  }
  const handbook = data(
    'grammar',
    courses.map(({ day, title, grammar }) => ({ day, title, grammar })),
  )
  const tests = {}
  for (const id of reserves) papers[id] = reservePaper(id)
  const weekly = weeks(courses)
  for (const [id, w] of Object.entries(weekly)) papers[id] = w.questions
  for (const [id, qs] of Object.entries(papers))
    tests[id] = {
      path: data('test-' + id, qs),
      title: weekly[id]?.title,
      postscript: weekly[id]?.postscript,
      previous: weekly[id] ? data('legacy-' + id, weekly[id].previous) : undefined,
      coaching: fullPapers.includes(id) ? data('revisit-' + id, coaching[id]) : undefined,
      topics: fullPapers.includes(id) ? qs.map((q) => q.type) : undefined,
      choices: qs.map((q) => q.answers.length),
      banks: qs.map((q) => q.bank),
    }
  const dutyTexts = readJSON('public/duty-voice/texts.json')
  const shifts = chapters.map((ch) => {
    const q = readJSON('content/duty/' + ch.id + '.json')
    if (q.id !== ch.id || q.day < ch.start || q.day > ch.end) throw Error('Wrong duty chapter: ' + ch.id)
    for (const i of [0, 2]) {
      const key = dutyTape(q.id, i)
      if (JSON.stringify(dutyTexts[key]) !== JSON.stringify((i === 0 ? q.call : q.later).script))
        throw Error('Duty audio is outdated: ' + key)
    }
    return { id: ch.id, day: q.day, title: q.title, path: data('duty-' + ch.id, q) }
  })
  const trials = packets.map((packet) => ({
    id: packet.id,
    name: packet.name,
    path: data('trial-' + packet.id, packet),
  }))
  const press = issues.map((issue) => ({ day: issue.day, path: data('press-' + issue.day, issue) }))
  const regional = chapters.slice(2).map((c) => {
    const mission = readJSON('content/regional/' + c.id + '.json')
    if (mission.id !== c.id || mission.day !== c.end) throw Error('章末委托与章节不符 ' + c.id)
    return {
      day: c.end,
      path: data('regional-' + c.id, mission),
      clips: mission.rounds.flatMap((r) => r.clips),
    }
  })
  const features = [...socialFeatures, ...scienceFeatures, ...businessFeatures, ...debateFeatures]
    .sort((a, b) => a.id - b.id)
    .map((article) => {
      const { id, desk, title } = article
      const path = data('feature-' + id, article)
      const bytes = files.get(path)
      return {
        id,
        desk,
        title,
        path,
        download: { path: data('offline-feature-' + id, [[path, bytes]]), bytes },
      }
    })
  const edition = Object.entries({ society, science, business, debate }).flatMap(([desk, entries]) =>
    entries.map((article) => {
      const { id, title, mode } = article
      const path = data('edition-' + id, article)
      return { desk, id, title, mode, path }
    }),
  )
  const bags = buildMailbags()
  const cabinets = buildCabinets(bags)
  const typeface = hashed('art/typeface.woff2', readFileSync('public/fonts/HiyoriType.woff2'))
  const caseIndex = cabinets.map((c) => ({
    day: c.day,
    keys: c.trays.flatMap((t) => t.sorts.map((w) => w.glyph)).join(''),
    path: data('cabinet-' + c.day, c),
  }))
  const newWords = cabinets.flatMap((c) =>
    c.trays.flatMap((t) =>
      t.sorts.filter((w) => w.source === '补充').map((w) => ({ ...w.word, supplement: true })),
    ),
  )
  contexts.push(data('type-words', newWords))
  const voice = buildVoice({
    edition,
    regional,
    weekly,
    shifts,
    bags,
    cabinets,
    caseIndex,
    typeface,
    press,
    courses,
    glossary,
    hashed,
    data,
    files,
    art,
    directory,
    trials,
    tests,
    papers,
  })
  const workshops = {
    sound: data('sound-laws', parseReadings(readFileSync('content/sound-laws.txt', 'utf8'))),
    meaning: data('contrast', {
      items: readJSON('content/contrast.json').map((w) => ({ ...w, kind: 'meaning' })),
      ruby: readJSON('content/contrast-ruby.json'),
    }),
  }
  const soundIndex = readJSON('public/sound/index.json')
  const sounds = Object.fromEntries(
    Object.keys(soundIndex)
      .sort()
      .map((key) => {
        const bytes = readFileSync('public/sound/' + key + '.mp3')
        if (
          digest(bytes) !== soundIndex[key].sha256.slice(0, 16) ||
          bytes.length !== soundIndex[key].bytes
        )
          throw Error('Outdated sound: ' + key)
        return [key, hashed('voice/sound-' + key + '.mp3', bytes)]
      }),
  )
  const soundFiles = Object.values(sounds).map((key) => [key, files.get(key)])
  const sound = {
    files: sounds,
    download: {
      path: data('offline-sounds', soundFiles),
      bytes: soundFiles.reduce((sum, [, n]) => sum + n, 0),
    },
  }
  const bookFiles = Array.from(files).filter(
    ([name]) => !name.startsWith('voice/') && !/^data\/v[0-9]+-/.test(name),
  )
  const printable = {
    path: data('textbook', bookFiles),
    bytes: bookFiles.reduce((n, [, bytes]) => n + bytes, 0),
  }
  const allFiles = Array.from(files)
  const bundleSize = allFiles.reduce((n, [, bytes]) => n + bytes, 0)
  const all = data('downloads', allFiles)
  const catalog = data('catalog', {
    regional: regional.map(({ day, path }) => ({ day, path })),
    edition,
    features,
    cabinets: caseIndex,
    typeface,
    press,
    trials,
    travelRuby: readJSON('public/travel-voice/ruby.json'),
    directory,
    dictionary,
    handbook,
    tests,
    art,
    sound,
    voice,
    workshops,
    all,
    printable,
    bundleSize,
  })
  for (const name of [
    'credits.txt',
    'licenses/kanjivg/NOTICE.txt',
    'hiyori.svg',
    'manifest.webmanifest',
    ...appIcons,
    'fonts/OFL.txt',
    'fonts/Journal-OFL.txt',
  ]) {
    mkdirSync(dirname(join(target, name)), { recursive: true })
    copyFileSync('public/' + name, join(target, name))
  }
  copyFileSync('src/data/strokes.json', join(target, 'licenses/kanjivg/strokes.json'))
  return catalog
}
function buildVoice({
  edition,
  regional,
  weekly,
  shifts,
  bags,
  cabinets,
  caseIndex,
  typeface,
  press,
  courses,
  glossary,
  hashed,
  data,
  files,
  art,
  directory,
  trials,
  tests,
  papers,
}) {
  // Sort by lesson, then by clip size. Small word clips never share a bundle with a long reading.
  const clips = new Map(),
    useBy = new Map()
  const routeKeys = routes.map(() => new Set())
  for (const d of courses) {
    const keys = stringsIn(d)
    for (const w of d.words) keys.add(wordId(w))
    for (const w of glossary) if (w.day === d.day) keys.add(wordId(w))
    const chapter = chapters.find((c) => c.start === d.day)
    if (chapter) keys.add(chapter.letter)
    for (const shift of regional) if (shift.day === d.day) for (const key of shift.clips) keys.add(key)
    const main = routeKeys[routes.findIndex((r) => r.start <= d.day && d.day <= r.end)]
    for (const k of keys) main.add(k)
    // A word may originate in an earlier region and also be used for N1 practice.
    // Register both uses so emit() shares the existing pack and index shard.
    for (const bundle of advancedBundles)
      if (bundle.day === d.day)
        for (const w of bundle.terms) {
          keys.add(wordId(w))
          keys.add(w.example)
        }
    for (const term of keys) {
      if (!useBy.has(term)) useBy.set(term, new Set())
      useBy.get(term).add(d.day)
    }
  }
  for (const shift of shifts)
    for (const index of [0, 2]) useBy.set(dutyTape(shift.id, index), new Set([shift.day]))
  useBy.get(trialCheck)?.add(100)
  for (const p of packets) {
    p.listening.forEach((q, i) => useBy.set(trialTape(p.id, i), new Set([100])))
  }
  for (const issue of issues)
    for (const note of issue.notes) {
      for (const text of [printed(note), note.news[0]]) useBy.set(text, new Set([issue.day]))
    }
  const checkIn = readJSON('public/departure-voice/texts.json')
  for (const [i, q] of stationCards.entries()) {
    if (q.kind !== '听留言') continue
    const key = 'departure:' + i
    if (checkIn[key] !== q.text) throw Error('Missing departure recording: ' + key)
    useBy.set(key, new Set(routes.map((r) => r.start)))
    for (const keys of routeKeys) keys.add(key)
  }
  // A term can be used by a letter, a mailbag, and several regions. Keep
  // one audio range while adding every region that needs the complete phrase.
  for (const c of cabinets) {
    const words = [...bags[c.day - 1].words, ...c.trays.flatMap((t) => t.sorts.map((s) => s.word))]
    for (const w of words)
      for (const key of [wordId(w), w.example]) {
        if (!useBy.has(key)) useBy.set(key, new Set())
        useBy.get(key).add(c.day)
      }
  }
  const messages = readJSON('public/weekly-voice/texts.json')
  for (const [id, w] of Object.entries(weekly))
    for (const q of w.questions.filter((q) => q.bank === '听力')) {
      const key = weeklyAudioKey(q.day)
      if (messages[key]?.join('\n') !== q.material) throw Error('Weekly audio is outdated: ' + key)
      useBy.set(key, new Set([Number(id.slice(4))]))
    }
  const { recordings, entries, aliases, sources } = aivisLibrary()
  const clocks = aivisClocks(recordings)
  const editions = {}
  for (const id of fullPapers) {
    const { track, timeline } = clocks[id]
    editions[id] = {
      timeline,
      path: hashed('voice/' + id.toLowerCase() + '-listening.mp3', track),
    }
  }

  // The light regional download includes the standard cast. Alternate
  // voices live in their own packets in the full regional download.
  for (const [i, trip] of errands.entries()) {
    for (const key of [trip.text, trip.reply]) {
      const day = routes[i].start
      if (!useBy.has(key)) useBy.set(key, new Set())
      useBy.get(key).add(day)
      routeKeys[i].add(key)
    }
  }
  const recorderTakes = new Set(aliases.values())
  for (const [key, tape] of entries) {
    if (!tape.base) continue
    const days = useBy.get(tape.base)
    if (!days?.size) throw Error('Unassigned shadow model')
    useBy.set(key, days)
    if (tape.kind === 'slow' && recorderTakes.has(key))
      for (const keys of routeKeys) if (keys.has(tape.base)) keys.add(key)
  }
  for (const [key, tape] of entries) {
    if (key.startsWith('n1-reserve-cue:')) continue
    const buf = recordings.get(key)
    if (reserves.some((id) => key.startsWith(id + '-101:line:'))) {
      if (!buf.equals(recordings.get(key.replace('-101:line:', '-100:line:'))))
        throw Error('Shared dialogue differs')
      continue
    }
    const pack = sources.get(key)?.group ?? tape.volume
    const day = useBy.get(key)?.values().next().value
    const isolated = ['trial', 'departure', 'duty', 'weekly', 'edition'].includes(pack)
    if (isolated && pack !== 'edition' && !day) throw Error('Unassigned listening task')
    const set = tape.base ? (tape.kind === 'slow' ? 'slow' : 'alternate') : 'day'
    const group = isolated ? key : day ? set + day : pack
    const small = key.includes('・') || buf.length <= 9500
    clips.set(key, {
      group: group + ':' + (small ? 'word' : 'line'),
      limit: small ? 56000 : 132000,
      pack,
      buf,
    })
  }
  const groups = new Map()
  for (const [k, clip] of clips) {
    // A vocabulary example and a sentence from a later exam can share a
    // recorded word. Only co-pack clips with identical journey coverage.
    const membership = routeKeys.reduce((mask, keys, i) => (keys.has(k) ? mask | (1 << i) : mask), 0)
    const key = clip.group + ':routes-' + membership
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push([k, clip])
  }
  const shards = Array.from({ length: 64 }, () => Object.create(null))
  const zoneFiles = routes.map(() => new Set())
  const lessonFiles = Array.from({ length: 100 }, () => new Set())
  function emit(items) {
    if (!items.length) return
    const path = hashed('voice/a.pack', Buffer.concat(items.map(([, v]) => v.buf)))
    const id = path.slice(8, -5)
    let begin = 0
    for (const [term, clip] of items) {
      const i = bucket(term)
      shards[i][term] = [id, begin, clip.buf.length]
      begin += clip.buf.length
      const days = useBy.get(term) || []
      for (const d of days) {
        lessonFiles[d - 1].add(path)
        lessonFiles[d - 1].add(i)
      }
      if (!days.size) {
        const range = clip.pack.match(/^day(\d+)$/)
        if (range) {
          const a = Number(range[1]) * 10
          routes.forEach((r, j) => {
            if (r.start <= a && r.end > a - 10) {
              zoneFiles[j].add(path)
              zoneFiles[j].add(i)
            }
          })
        }
      }
    }
  }
  for (const group of groups.values()) {
    let items = [],
      size = 0
    for (const item of group) {
      const clip = item[1]
      if (size + clip.buf.length > clip.limit) {
        emit(items)
        items = []
        size = 0
      }
      items.push(item)
      size += clip.buf.length
    }
    emit(items)
  }
  for (const id of reserves) {
    const q = papers[id][100]
    for (const key of recordingKeys(q).filter((s) => s.includes(':line:'))) {
      const shared = key.replace('-101:line:', '-100:line:')
      const entry = shards[bucket(shared)][shared]
      if (!entry) throw Error('Missing shared conversation ' + shared)
      shards[bucket(key)][key] = entry
    }
  }
  // Selecting the character's own voice is an alias, never a second range.
  for (const [key, target] of aliases) {
    const item = shards[bucket(target)][target]
    if (!item) throw Error('Missing voice alias')
    const index = bucket(key)
    shards[index][key] = item
    for (const day of useBy.get(target) ?? []) lessonFiles[day - 1].add(index)
  }
  // Every regional download needs all buckets. Compress the exact lookup
  // keys, without truncation or replacing Japanese terms with guesses.
  const paths = shards.map((shard, i) => {
    const original = strToU8(JSON.stringify(shard))
    if (original.length > 65536) throw Error('Voice index too large: ' + i)
    return hashed('data/v' + i + '.pack', zlibSync(original, { level: 9 }))
  })
  for (const entry of edition) {
    const required = [entry.path]
    entry.recorded = entry.mode === 'listen'
    if (entry.recorded) {
      const key = dispatchClip(entry.id)
      const index = bucket(key)
      const item = shards[index][key]
      if (!item) throw Error('Missing editorial recording: ' + entry.id)
      required.push(paths[index], 'voice/a-' + item[0] + '.pack')
    }
    const list = required.map((path) => [path, files.get(path)])
    entry.download = {
      path: data('offline-edition-' + entry.id, list),
      bytes: list.reduce((n, [, size]) => n + size, 0),
    }
  }
  // Keep the per-station games separate from lesson data. Their extended
  // examples share the original audio packs, and can be taken offline by bag.
  const officeArt = ['office-counter', 'office-parcel', 'office-carriage', 'office-departure']
  const mailbags = bags.map((bag) => {
    const path = data('bag-' + bag.day, bag)
    const group = new Set([path, ...officeArt.map((k) => art[k])])
    for (const w of bag.words) {
      for (const term of [wordId(w), w.example]) {
        const idx = bucket(term)
        const entry = shards[idx][term]
        if (!entry) throw Error('No recording for ' + term)
        group.add(paths[idx])
        group.add('voice/a-' + entry[0] + '.pack')
      }
    }
    const entries = Array.from(group, (key) => {
      if (!files.has(key)) throw Error('Invalid mailbag file: ' + key)
      return [key, files.get(key)]
    })
    return {
      path,
      count: bag.words.length,
      download: {
        path: data('offline-bag-' + bag.day, entries),
        bytes: entries.reduce((n, [, v]) => n + v, 0),
      },
    }
  })
  const duties = shifts.map((v) => {
    const saved = new Set([v.path, art[pageArt(v.day)]])
    for (const idx of [0, 2]) {
      const key = dutyTape(v.id, idx)
      const table = bucket(key)
      const clip = shards[table][key]
      if (!clip) throw Error('Missing duty audio ' + key)
      saved.add(paths[table])
      saved.add('voice/a-' + clip[0] + '.pack')
    }
    const items = Array.from(saved, (name) => [name, files.get(name)])
    return {
      ...v,
      download: {
        path: data('offline-duty-' + v.id, items),
        bytes: items.reduce((sum, [, bytes]) => sum + bytes, 0),
      },
    }
  })
  const check = readJSON('src/data/n1-timeline.json').check
  const weeklyFiles = new Map()
  for (const end of bossDays) {
    const id = 'boss' + end
    const w = weekly[id]
    const entry = tests[id]
    const pin = art[weekPin(end)]
    if (!pin) throw Error('Missing weekly pin for ' + id)
    const set = new Set([entry.path, entry.previous, pin])
    const keys = [
      check,
      ...[...w.questions, ...w.previous]
        .filter((q) => q.bank === '听力')
        .flatMap((q) => recordingKeys(q)),
    ]
    for (const key of keys) {
      const i = bucket(key)
      const item = shards[i][key]
      if (!item) throw Error('No weekly recording: ' + key)
      set.add(paths[i])
      set.add('voice/a-' + item[0] + '.pack')
    }
    const list = Array.from(set, (path) => [path, files.get(path)])
    entry.download = {
      path: data('offline-' + id, list),
      bytes: list.reduce((n, [, bytes]) => n + bytes, 0),
    }
    weeklyFiles.set(end, [entry.download.path, ...set])
  }
  // Each trial stays self-contained, even when the learner has never opened
  // the first lesson (the sound check comes from there).
  for (const [i, trial] of trials.entries()) {
    const packet = packets[i]
    if (trial.id !== packet.id) throw Error('Mismatched trial ' + trial.id)
    const selected = new Set([trial.path])
    for (const key of [trialCheck, ...packet.listening.map((_, n) => trialTape(trial.id, n))]) {
      const j = bucket(key)
      const entry = shards[j][key]
      if (!entry) throw Error('Missing short test audio ' + key)
      selected.add(paths[j])
      selected.add('voice/a-' + entry[0] + '.pack')
    }
    const rows = [...selected].map((path) => [path, files.get(path)])
    trial.download = {
      path: data('offline-trial-' + trial.id, rows),
      bytes: rows.reduce((n, [, size]) => n + size, 0),
    }
  }
  const regions = routes.map((r, i) => {
    const group = zoneFiles[i]
    // The map saves only the journey. Expanded word banks can more than
    // double a regional download, even though the recordings share packs.
    const main = new Set()
    for (const shift of regional)
      if (shift.day >= r.start && shift.day <= r.end) {
        main.add(shift.path)
        for (const key of shift.clips)
          if (!shards[bucket(key)][key]) throw Error('缺少章末原声 ' + shift.day + ' ' + key)
      }
    for (const key of routeKeys[i]) {
      const index = bucket(key)
      const entry = shards[index][key]
      if (!entry) continue
      main.add(paths[index])
      main.add('voice/a-' + entry[0] + '.pack')
    }
    for (let day = r.start; day <= r.end; day++) {
      main.add(directory[day - 1].path)
      group.add(mailbags[day - 1].path)
      group.add(mailbags[day - 1].download.path)
      group.add(caseIndex[day - 1].path)
      group.add(typeface)
      for (const file of lessonFiles[day - 1]) group.add(file)
    }
    for (const [day, resources] of weeklyFiles)
      if (day >= r.start && day <= r.end) for (const k of resources) group.add(k)
    for (const v of duties)
      if (v.day >= r.start && v.day <= r.end) {
        main.add(v.path)
        group.add(v.download.path)
      }
    for (const issue of press) if (issue.day >= r.start && issue.day <= r.end) group.add(issue.path)
    if (r.level === 'N1')
      for (const trial of trials) {
        group.add(trial.path)
        group.add(trial.download.path)
      }
    const area = ['kyushu', 'kansai', 'chubu', 'kanto', 'tokyo'][i]
    const postcards = [
      'letter-coast',
      'letter-haru',
      'stamp-haru',
      'stamp-rest',
      'postmap-japan',
      ...Array.from({ length: r.end - r.start + 1 }, (_, n) => pageArt(r.start + n)),
      ...chapters
        .filter((ch) => ch.start <= r.end && ch.end >= r.start)
        .flatMap((ch) => ['letter-' + ch.id, 'token-' + ch.id, 'piece-' + ch.id]),
    ]
    if (r.level === 'N5')
      postcards.push(
        'letter-rain',
        'letter-stall',
        'cast-rin',
        'cast-chiyo',
        'cast-tanaka',
        'cast-haru',
        'counter-pieces',
        'counter-courtyard',
        'handoff-seats',
        'handoff-kitchen',
      )
    for (const key of [area, area + '-square', 'haru', ...postcards]) {
      if (!art[key]) throw Error('Missing artwork: ' + key)
      main.add(art[key])
    }
    for (const key of [
      'type-room',
      'type-block',
      ...officeArt,
      ...(r.end >= 61 ? ['press-sheet', 'press-rest'] : []),
    ]) {
      if (!art[key]) throw Error('Missing artwork: ' + key)
      group.add(art[key])
    }
    const rows = Array.from(main, (key) => [key, files.get(key)])
    const journey = {
      path: data('journey-' + r.level, rows),
      bytes: rows.reduce((n, [, bytes]) => n + bytes, 0),
    }
    group.add(journey.path)
    const resources = [
      ...new Set([...main, ...Array.from(group, (k) => (typeof k === 'number' ? paths[k] : k))]),
    ]
    const bytes = resources.reduce((s, k) => s + files.get(k), 0)
    return {
      journey,
      path: data(
        'region-' + r.level,
        resources.map((k) => [k, files.get(k)]),
      ),
      bytes,
    }
  })
  const timed = editions.N1.path
  const full = fullPapers.map((id) => {
    const entries = new Set([tests[id].path, tests[id].coaching, editions[id]?.path ?? timed])
    for (const key of [
      check,
      ...papers[id].filter((q) => q.bank === '听力').flatMap((q) => recordingKeys(q)),
    ]) {
      const k = bucket(key)
      const v = shards[k][key]
      if (!v) throw Error('Missing full exam audio ' + key)
      entries.add(paths[k])
      entries.add('voice/a-' + v[0] + '.pack')
    }
    const rows = Array.from(entries, (file) => [file, files.get(file)])
    return { path: data('offline-paper-' + id, rows), bytes: rows.reduce((sum, [, n]) => sum + n, 0) }
  })
  return { paths, regions, timed, mailbags, duties, full, editions, takes: true }
}
if (process.argv.includes('--dev')) {
  const target = '.scratch/provided'
  const file = createParts(target)
  copyFileSync(join(target, file), join(target, 'catalog.json'))
}
