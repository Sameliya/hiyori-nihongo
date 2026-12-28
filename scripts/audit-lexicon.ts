/** Offline checks for the ordered teaching lexicon, kana scenes and packed audio. */
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { kana, kanaByGlyph } from '../src/data/kana'
import { kanaExamples } from '../src/data/kana-scenes'
import sizes from '../src/data/lexicon-meta.json'
import { useLibrary, wordId, type Library, type Level } from '../src/lib/course'
import { mora, searchWords, useDictionary, useRuby } from '../src/lib/japanese'

const read = (name: string) => readFileSync(name, 'utf8').replace(/^\uFEFF/, '')
const json = (name: string) => JSON.parse(read(name))
const sha = (name: string) => createHash('sha256').update(readFileSync(name)).digest('hex')
const lines = (name: string) =>
  read('content/lexicon/' + name + '.tsv')
    .trimEnd()
    .split(/\r?\n/)
const dict: Parameters<typeof useDictionary>[0] = json('public/dictionary.json')
const library: Library = json('public/library.json')
useLibrary(library)
useDictionary(dict, json('public/glossary.json'))
useRuby(json('public/furigana.json'))

const meta = json('content/lexicon/frequency-source.json')
const rank = new Map<string, number>()
const external = new Set<string>(),
  course = new Set<string>()
assert.equal(sha('content/lexicon/frequency.tsv'), meta.snapshotSha256)
for (const line of lines('frequency')) {
  const [word, , t, c] = line.split('\t')
  if (+t) external.add(word)
  if (+c) course.add(word)
  rank.set(word, (rank.get(word) ?? 0) + Number(t) + 20 * Number(c))
}
const rows = lines('core').map((line) => line.split('|'))
const primary = dict.slice(0, sizes.core)
assert.equal(primary.length, 3000)
assert.equal(rows.length, primary.length)
assert.equal(new Set(primary.map((row) => row[0])).size, 3000)
assert.equal(new Set(primary.map((row) => row[4])).size, 3000)
assert.equal(new Set(dict.map((row) => row[0] + '・' + row[1])).size, dict.length)
assert.equal(lines('additional').length, sizes.usage)

const audio: Map<string, string[]> = new Map()
const explicit = new Map<string, number>()
const teaching = new Set<string>()
for (const file of readdirSync('src/data').filter((f) => /^voice-.*\.json$/.test(f))) {
  const group = file.slice(6, -5)
  const bytes = statSync('public/voice/' + group + '.pack').size
  const source = json('content/' + file)
  const manifest: Record<string, [number, number]> = json('src/data/' + file)
  for (const [id, [start, size]] of Object.entries(manifest)) {
    assert(start >= 0 && size > 0 && start + size <= bytes, group + ' ' + id)
    audio.set(id, [...(audio.get(id) ?? []), group])
    if (group === 'teaching') teaching.add(id)
    const accent = source[id]?.accent
    if (accent != null) {
      if (explicit.has(id)) assert.equal(explicit.get(id), accent, id)
      explicit.set(id, accent)
    }
  }
}
const coreKeys = new Set(primary.map(([w, r]) => w + '・' + r))
for (const key of teaching) {
  assert(coreKeys.has(key), key)
  assert.equal(audio.get(key)?.length, 1, 'duplicate teaching audio ' + key)
}
let authored = 0,
  inCourse = 0,
  inExams = 0,
  annotated = 0
const pitch: Record<string, number> = {}
const score = (w: string) => rank.get(w) ?? 0
rows.sort(([a], [b]) => score(b) - score(a) || (a < b ? -1 : a > b ? 1 : 0))
const days = library.courses.map((c) => JSON.stringify(c))
for (const [i, [term, r, p, z, ex, a, method, gloss, origin]] of rows.entries()) {
  assert.deepEqual(primary[i], [term, r, z, p, ex, +a])
  const key = term + '・' + r
  assert(score(term) > 0 && /^[ぁ-ゖー]+$/u.test(r) && z && p && gloss, key)
  assert(ex.includes(term) && ex.length >= 6 && /[。？！]$/.test(ex), key)
  assert(Number.isInteger(+a) && +a >= 0 && +a <= mora(r).length, key)
  assert(audio.has(key), 'missing audio ' + key)
  if (explicit.has(key)) {
    assert.equal(explicit.get(key), +a, key)
    annotated++
  }
  pitch[method] = (pitch[method] ?? 0) + 1
  if (origin === 'editor') authored++
  else if (/^D\d+[WGRLPTE]$/.test(origin)) {
    assert(days[Number(origin.slice(1, -1)) - 1]?.includes(ex), origin + ' ' + key)
    inCourse++
  } else {
    const m = origin.match(/^(N[1-5])-(\d+)$/)
    assert(m, origin)
    assert(
      JSON.stringify(library.papers[m[1] as Level][Number(m[2]) - 1]).includes(ex),
      origin + ' ' + key,
    )
    inExams++
  }
}
assert(!dict.some(([w, r]) => (w === '三' && r !== 'さん') || (w === '手紙' && r !== 'てがみ')))
assert(!dict.some(([, , z, , s]) => /粗俗|旧字体形式|方言中|脏话/.test(z + s)))

const checks: Record<string, string> = {
  三: '三・さん',
  手紙: '手紙・てがみ',
  い: 'い・い',
  わ: 'わ・わ',
  はし: '橋・はし',
  hashi: '橋・はし',
  かわ: '川・かわ',
  kawa: '川・かわ',
  今日: '今日・きょう',
  何: '何・なに',
  開く: '開く・あく',
  市場: '市場・いちば',
  ひらがな: '平仮名・ひらがな',
  カタカナ: '片仮名・かたかな',
  しょうがっこう: '小学校・しょうがっこう',
}
for (const [q, expected] of Object.entries(checks)) assert.equal(wordId(searchWords(q)[0]), expected, q)
for (const [q, expected] of Object.entries({
  喫茶店: 0,
  おっしゃる: 3,
  結婚式: 3,
  何: 1,
  雨: 1,
  飴: 0,
  箸: 1,
  端: 0,
  橋: 2,
})) {
  const head = searchWords(q)[0]
  assert.equal(head.accent, expected, q)
}
assert.equal(searchWords('何', library.courses[33], '先生は何とおっしゃいましたか。')[0]?.reading, 'なん')
assert.equal(kana.length, 219)
assert.equal(kanaExamples.size, kana.length)
assert.equal(kanaByGlyph.size, kana.length)
assert.equal(new Set([...kanaExamples.values()].map((x) => x.word)).size, kana.length)
assert.equal(new Set([...kanaExamples.values()].map((x) => x.sentence)).size, kana.length)
let katakana = 0
for (const k of kana) {
  const scene = kanaExamples.get(k.glyph)
  assert(scene, k.glyph)
  const { word, sentence, meaning, gloss } = scene
  const kat = /^[ァ-ヺー]/.test(k.glyph)
  if (kat) katakana++
  assert((kat ? /^[ァ-ヺー]+$/ : /^[ぁ-ゖー]+$/).test(word), word)
  assert(word.includes(k.glyph) && sentence.includes(word) && k.use.startsWith(sentence + '｜'), k.glyph)
  assert(
    meaning &&
      gloss &&
      k.near &&
      k.mouth &&
      k.tip &&
      k.source &&
      k.strokes.length &&
      k.strokes.every((s) => s.length),
    k.glyph,
  )
  for (const key of [k.sound, sentence]) assert(audio.get(key)?.includes('kana'), key)
}
assert.equal(kanaByGlyph.get('ッ')?.sound, 'カップ')
assert.equal(kanaByGlyph.get('っ')?.sound, 'きって')
assert(kanaExamples.get('ヂュ')?.gloss.includes('セカイジュウ'))
const result = {
  dictionary: dict.length,
  core: primary.length,
  usage: sizes.usage,
  supplement: dict.length - sizes.core - sizes.usage,
  dictionarySha256: sha('public/dictionary.json'),
  frequencySha256: meta.snapshotSha256,
  courseFields: meta.courseFields,
  publicSentences: meta.publicSentences,
  termsInPublic: primary.filter(([w]) => external.has(w)).length,
  termsInCourse: primary.filter(([w]) => course.has(w)).length,
  lowestWeightedCount: score(primary.at(-1)![0]),
  pitch,
  examples: { authored, inCourse, inExams },
  headwords: {
    audioAvailable: coreKeys.size,
    explicitAccent: annotated,
    synthesizerDefault: coreKeys.size - annotated,
    newAudio: teaching.size,
    reusedAudio: coreKeys.size - teaching.size,
  },
  kana: { hiragana: kana.length - katakana, katakanaAndLongMark: katakana },
  rankingChecks: checks,
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(result, null, 2) + '\n')
console.log(result)
