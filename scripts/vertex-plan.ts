// Render from the published lesson keys. Only authored Japanese is eligible
// for export. No learner state, microphone input or free-form notes are read.
import { readFileSync } from 'node:fs'
import { chapters } from '../src/story/chapters'
import { wordId, type Course } from '../src/lib/course'
export type Role = 'rin' | 'tanaka' | 'chiyo' | 'young' | 'guide' | 'clerk' | 'elder' | 'reporter'
type Line = { role: Role; text: string; spoken?: string; pause: number }
export type Tape = { key: string; parts: Line[]; group: string; day: number }
const pair: Record<number, [Role, Role]> = {
  1: ['rin', 'tanaka'],
  2: ['guide', 'rin'],
  3: ['young', 'rin'],
  4: ['rin', 'guide'],
  5: ['rin', 'clerk'],
  6: ['tanaka', 'rin'],
  7: ['rin', 'elder'],
  8: ['rin', 'young'],
  9: ['chiyo', 'rin'],
  10: ['chiyo', 'rin'],
  11: ['young', 'rin'],
}
export function chapterLines(): Tape[] {
  const read = (name: string) => JSON.parse(readFileSync(name, 'utf8'))
  const courses: Course[] = read('public/library.json').courses
  const tapes = new Map<string, Tape>()
  for (const c of courses.slice(0, 11)) {
    const day = c.day
    function add(key: string, role: Role, group: string) {
      if (!key || !/[ぁ-んァ-ヺ]/u.test(key)) throw Error('Missing Japanese for ' + day)
      if (!tapes.has(key)) tapes.set(key, { key, day, group, parts: [{ role, text: key, pause: 0 }] })
    }
    for (const [i, line] of c.listen.entries()) add(line.jp, pair[day][i % 2], 'conversation')
    add(c.japanese, [2, 4, 7].includes(day) ? 'young' : 'rin', 'reading')
    add(c.speak[1], day === 7 ? 'clerk' : 'rin', 'speech')
    add(c.grammar.example, day === 8 ? 'young' : 'rin', 'grammar')
    add(c.translation[1], day % 2 ? 'guide' : 'clerk', 'translation')
  }
  for (const c of chapters.slice(0, 2)) {
    const letterRole: Role = c.id === 'hakata' ? 'young' : 'chiyo'
    tapes.set(c.letter, {
      day: c.start,
      key: c.letter,
      group: 'letter',
      parts: [{ role: letterRole, text: c.letter, pause: 0 }],
    })
    const q = read('content/duty/' + c.id + '.json')
    for (const kind of ['call', 'later']) {
      const key = 'duty:' + c.id + ':' + kind
      const lines: string[] = q[kind].script
      tapes.set(key, {
        key,
        day: q.day,
        group: 'duty',
        parts: lines.map((text, i) => ({
          text,
          role: c.id === 'hakata' ? 'tanaka' : kind === 'later' || i % 2 ? 'chiyo' : 'rin',
          pause: i === lines.length - 1 ? 0 : 430,
        })),
      })
    }
  }
  for (const [d, voices] of [
    [3, ['guide', 'young']],
    [6, ['elder', 'young']],
    [10, ['young', 'rin']],
    [13, ['guide', 'clerk']],
  ] as const) {
    const key = 'weekly:' + d
    const lines: string[] = read('public/weekly-voice/texts.json')[key]
    tapes.set(key, {
      key,
      day: d,
      group: 'weekly',
      parts: lines.map((text, i) => ({
        role: voices[i % 2],
        text,
        pause: i === lines.length - 1 ? 0 : 470,
      })),
    })
  }
  return [...tapes.values()]
}

// The first eleven lessons also have flashcards. Anchor each headword to
// its reading and use the exact same example key as the lesson and review UI.
export function vocabularyLines(): Tape[] {
  const courses: Course[] = JSON.parse(readFileSync('public/library.json', 'utf8')).courses
  const covered = new Set(chapterLines().map((t) => t.key))
  const tapes: Tape[] = []
  const add = (key: string, day: number, group: string, line: Line) => {
    if (covered.has(key)) return
    covered.add(key)
    tapes.push({ key, day, group, parts: [line] })
  }
  for (const { day, words } of courses.slice(0, 11)) {
    for (const w of words) {
      if (!w.reading || !w.example) throw Error('Missing pronunciation: ' + w.term)
      add(wordId(w), day, 'word', { role: 'guide', text: w.term, spoken: w.reading, pause: 0 })
      add(w.example, day, 'example', { role: day % 2 ? 'rin' : 'young', text: w.example, pause: 0 })
    }
  }
  for (const key of ['雨が', '飴が', '箸が', '橋が', '端が']) {
    add(key, 10, 'accent', { role: 'guide', text: key, pause: 0 })
  }
  return tapes
}
if (process.argv[1]?.endsWith('vertex-plan.ts')) {
  const plans = chapterLines()
  if (process.argv.includes('--trials')) {
    const mod = await import('./' + 'vertex-trial.mjs')
    for (const o of mod.trialLines()) plans.push({ ...o, group: 'trial', day: 100 })
  }
  if (process.argv.includes('--exams')) {
    const mod = await import('./' + 'vertex-exams.ts')
    for (const o of mod.examLines()) plans.push(o)
  }
  if (process.argv.includes('--vocabulary')) plans.push(...vocabularyLines())
  console.log(JSON.stringify(plans))
}
