import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { bossDays, bossPaper, routes, wordId } from '../src/lib/course.ts'
import { parseReadings } from '../src/lib/workshops.ts'
import { parseSyntax } from '../src/lib/syntax.ts'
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
    readdirSync('public/art')
      .filter((a) => a.endsWith('.webp'))
      .map((n) => [n.slice(0, -5), hashed('art/' + n, readFileSync('public/art/' + n))]),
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
      wordCount: d.words.length,
      grammar: { name: grammar.name },
      path: data('lesson-' + day, {
        lesson: { ...d, syntax: plans.get(day), paragraphs: paragraphs[day] },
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
  for (const n of bossDays) papers['boss' + n] = bossPaper(n, courses)
  for (const [id, qs] of Object.entries(papers))
    tests[id] = {
      path: data('test-' + id, qs),
      choices: qs.map((q) => q.answers.length),
      banks: qs.map((q) => q.bank),
    }
  const voice = buildVoice({ courses, glossary, hashed, data, files, art, directory })
  const workshops = {
    sound: data('sound-laws', parseReadings(readFileSync('content/sound-laws.txt', 'utf8'))),
    meaning: data('contrast', {
      items: readJSON('content/contrast.json').map((w) => ({ ...w, kind: 'meaning' })),
      ruby: readJSON('content/contrast-ruby.json'),
    }),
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
    directory,
    dictionary,
    handbook,
    tests,
    art,
    voice,
    workshops,
    all,
    printable,
    bundleSize,
  })
  for (const name of ['credits.txt', 'hiyori.svg', 'manifest.webmanifest', 'fonts/OFL.txt']) {
    mkdirSync(dirname(join(target, name)), { recursive: true })
    copyFileSync('public/' + name, join(target, name))
  }
  return catalog
}
function buildVoice({ courses, glossary, hashed, data, files, art, directory }) {
  // Sort by lesson, then by clip size. Small word clips never share a bundle with a long reading.
  const clips = new Map(),
    useBy = new Map()
  for (const d of courses) {
    const keys = stringsIn(d)
    for (const w of d.words) keys.add(wordId(w))
    for (const w of glossary) if (w.day === d.day) keys.add(wordId(w))
    for (const term of keys) {
      if (!useBy.has(term)) useBy.set(term, new Set())
      useBy.get(term).add(d.day)
    }
  }
  const sources = readdirSync('src/data')
    .filter((n) => /^voice-.+\.json$/.test(n))
    .sort()
  for (const source of sources) {
    const pack = source.slice(6, -5)
    const buffer = readFileSync('public/voice/' + pack + '.pack')
    for (const [term, [offset, size]] of Object.entries(readJSON('src/data/' + source))) {
      if (size < 1 || size + offset > buffer.length) throw Error('Invalid audio offsets in ' + source)
      const day = useBy.get(term)?.values().next().value
      const group = day ? 'd' + day : pack
      const small = term.includes('・') || size <= 9500
      clips.set(term, {
        group: group + ':' + (small ? 'word' : 'line'),
        limit: small ? 56000 : 132000,
        pack,
        buf: buffer.subarray(offset, offset + size),
      })
    }
  }
  const groups = new Map()
  for (const [k, clip] of clips) {
    const key = clip.group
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
  const paths = shards.map((shard, i) => data('v' + i, shard))
  const regions = routes.map((r, i) => {
    const group = zoneFiles[i]
    for (let day = r.start; day <= r.end; day++) {
      group.add(directory[day - 1].path)
      for (const file of lessonFiles[day - 1]) group.add(file)
    }
    const area = ['kyushu', 'kansai', 'chubu', 'kanto', 'tokyo'][i]
    for (const key of [area, area + '-square', 'haru']) group.add(art[key])
    const resources = Array.from(group, (k) => (typeof k === 'number' ? paths[k] : k))
    const bytes = resources.reduce((s, k) => s + files.get(k), 0)
    return {
      path: data(
        'region-' + r.level,
        resources.map((k) => [k, files.get(k)]),
      ),
      bytes,
    }
  })
  const timed = hashed('voice/n1-listening.mp3', readFileSync('public/voice/n1-listening.mp3'))
  return { paths, regions, timed }
}
if (process.argv.includes('--dev')) {
  const target = '.scratch/provided'
  const file = createParts(target)
  copyFileSync(join(target, file), join(target, 'catalog.json'))
}
