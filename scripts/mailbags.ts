import { readFileSync } from 'node:fs'
import { bundles } from '../src/advanced/vocabulary'
import sizes from '../src/data/lexicon-meta.json' with { type: 'json' }
import { type Library, type Word, wordId } from '../src/lib/course'
import type { useDictionary } from '../src/lib/japanese'
import type { Mailbag, MailWord } from '../src/postoffice/types'

function read<T>(name: string): T {
  return JSON.parse(readFileSync('public/' + name + '.json', 'utf8').replace(/^\uFEFF/, ''))
}

export function buildMailbags(): Mailbag[] {
  const { courses } = read<Library>('library')
  const glossary = read<Word[]>('glossary')
  const dictionary = read<Parameters<typeof useDictionary>[0]>('dictionary')
  const bags: Mailbag[] = Array.from({ length: 100 }, (_, i) => ({ day: i + 1, words: [] }))
  const seen = new Set<string>()

  function add(w: Word, origin: MailWord['origin']) {
    const key = wordId(w)
    if (seen.has(key)) return
    const { day, term, reading, pos, zh, accent } = w
    const bag = bags[day - 1]
    if (!bag) throw new Error('词袋课次无效 ' + key + ' ' + day)
    const example = w.example
    bag.words.push({ term, reading, pos, zh, example, accent, day, origin })
    seen.add(key)
  }

  for (const { day, words } of courses) {
    for (const w of words) add({ ...w, day }, '课内')
  }
  for (const { day, terms } of bundles) {
    for (const w of terms) add({ ...w, day, pos: '加练词' }, '加练')
  }
  for (const w of glossary) add(w, '课文')

  // Allocate contiguous bands of the remaining frequency list. The day is a
  // practice schedule, not a JLPT level assigned to a dictionary entry.
  const extra = dictionary
    .slice(0, sizes.core + sizes.usage)
    .filter(([term, reading]) => !seen.has(term + '・' + reading))
  for (const [i, [term, reading, zh, pos, example, pitch]] of extra.entries()) {
    const day = Math.floor((i * bags.length) / extra.length) + 1
    add({ day, term, reading, zh, pos, example, accent: pitch ?? undefined }, '扩充')
  }
  return bags
}
