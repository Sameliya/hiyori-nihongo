import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const japanese = /^[\p{Script=Han}ぁ-ゖァ-ヺー々。、！？「」『』・　０-９]+$/u
const hasKana = /[ぁ-ゖァ-ヺ]/u
const headword = /^[\p{Script=Han}ぁ-ゖァ-ヺー々]+$/u
const kana = /^[ぁ-ゖァ-ヶー]+$/u
const hiragana = (value) => value.replace(/[ァ-ヶ]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 96))

// Project the turn order in vertex-plan.ts and voice-rollout-cast.ts onto
// two character voices. Rin keeps kohaku even in scenes where she replies.
// Keep this small table here so plain Node needs neither TS nor a voice SDK.
const partnerFirst = new Set([
  2, 3, 6, 9, 10, 11, 12, 13, 15, 17, 19, 22, 24, 25, 27, 28, 29, 31, 35, 43, 44, 48, 50, 55, 59, 60, 61,
  65, 67, 68, 69, 77, 82, 83, 84, 85, 86, 88, 90, 92, 93, 95, 97,
])
const partnerModel = new Set([
  7, 21, 26, 34, 36, 38, 39, 40, 42, 44, 48, 49, 57, 62, 63, 65, 66, 74, 78, 79, 82, 84, 86, 92, 93, 94,
  99,
])
const narratorModel = new Set([
  12, 14, 20, 28, 35, 46, 50, 52, 60, 61, 64, 68, 69, 70, 71, 72, 76, 80, 83, 85, 88, 89, 90, 91, 95, 96,
  97,
])

// A spelling may be entirely kanji. Always use its own lexical reading.
// Preserve a pronunciation editor's explicit long vowel or other kana fix.
function wordSound(word, corrected) {
  const { term, reading } = word
  if (typeof term !== 'string' || typeof reading !== 'string') return
  if (term.length === 1 && hasKana.test(term)) return
  if (!headword.test(term) || !kana.test(reading) || !hasKana.test(reading)) return
  if (corrected === term) return reading
  if (!kana.test(corrected) || !hasKana.test(corrected)) return
  return hiragana(corrected) === reading ? reading : corrected
}

/**
 * Offline allowlist for the server. The address hashes the exact lookup key
 * used by referenceAudio / wordId, never a normalized string or spoken form.
 * Only the eight named course fields participate. The correction books may
 * refine an existing line but cannot introduce a new one.
 */
export function speechLibrary() {
  const { courses } = read('../public/library.json')
  const substitutions = read('../content/course-pronunciation.json')
  const scripts = new Map()
  const result = new Map()
  for (const course of courses) {
    const { day } = course
    if (!Number.isInteger(day) || day < 1 || day > 100) continue
    const volume = Math.ceil(day / 10)
    if (!scripts.has(volume)) scripts.set(volume, read('../content/voice-day' + volume + '.json'))
    const book = scripts.get(volume)

    function add(kind, key, voice = 'nise', word) {
      if (typeof key !== 'string' || !Object.hasOwn(book, key)) return
      const corrected = book[key]?.text
      if (typeof corrected !== 'string') return
      const text = word ? word.term : key
      let spoken = word ? wordSound(word, corrected) : corrected
      // Preserve the corrections in the course book, then apply the remaining
      // per-station disambiguations from the dialogue editor.
      if (!word) {
        spoken = spoken.replaceAll('１０分', 'じゅっぷん')
        for (const [from, to] of Object.entries(substitutions[day] ?? {}))
          spoken = spoken.replaceAll(from, to)
      }
      // Leave missing or unsupported readings on the existing static track.
      if (!spoken || !japanese.test(text) || !japanese.test(spoken)) return
      if (!word && (!hasKana.test(text) || !hasKana.test(spoken))) return
      const id = createHash('sha256').update(key, 'utf8').digest('hex')
      const previous = result.get(id)
      if (previous && (previous.kind === 'conversation' || kind !== 'conversation')) return
      const entry = { id, key, text, voice, day, kind }
      if (word || spoken !== text) entry.spoken = spoken
      result.set(id, Object.freeze(entry))
    }

    for (const [i, line] of course.listen.entries()) {
      const partner = partnerFirst.has(day) ? i % 2 === 0 : i % 2 === 1
      add('conversation', line.jp, partner ? 'mao' : 'kohaku')
    }
    add('grammar', course.grammar.example)
    add(
      'speech',
      course.speak[1],
      narratorModel.has(day) ? 'nise' : partnerModel.has(day) ? 'mao' : 'kohaku',
    )
    add('reading', course.japanese)
    for (const word of course.words) {
      add('word', word.term + '・' + word.reading, 'nise', word)
      add('example', word.example)
    }
    add('translation', course.translation[1])
    add('essay', course.essay[2])
  }
  return result
}
