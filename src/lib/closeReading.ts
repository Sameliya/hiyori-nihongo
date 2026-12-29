import { writeRecord, readRecord } from './domains'
import { type Course } from './course'
import { fix, finishStep, logEvent, mistake, type Profile } from './profile'
import { paragraphStarts } from './typesetting'

// Earlier versions repeated the first quiz question under "read:DAY".
// Those attempts stay in history. The new exercise owns a different ID.
export const clueKey = (day: number) => 'clue:v1:' + day
type Choice = { selected?: number; first?: number; marked: boolean }
const inRange = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 4
export function readClue(p: Pick<Profile, 'drafts' | 'domains'>, d: Course): Choice {
  const raw = readRecord(p, clueKey(d.day))
  const empty = { marked: false }
  if (!raw) return empty
  try {
    const v: Choice = JSON.parse(raw)
    if (!v || typeof v.marked !== 'boolean' || (v.marked && !inRange(v.selected))) return empty
    if (v.first != null && !inRange(v.first)) return empty
    if (v.selected != null && !inRange(v.selected)) return empty
    if (v.marked && v.first == null) return empty
    return v
  } catch {
    return empty
  }
}
export function submitted(p: Pick<Profile, 'drafts' | 'domains'>, d: Course) {
  const v = readClue(p, d)
  return v.marked && v.selected === d.clue.correct
}
type Action = { type: 'select'; n: number } | { type: 'grade' | 'retry' }
export function clip(p: Profile, d: Course, before: string | undefined, action: Action) {
  const key = clueKey(d.day)
  if (readRecord(p, key) !== before) return false
  const v = readClue(p, d)
  const { correct, choices, prompt, why } = d.clue
  switch (action.type) {
    case 'select':
      if (!inRange(action.n) || v.marked) return false
      v.selected = action.n
      break
    case 'grade': {
      if (v.marked || !inRange(v.selected)) return false
      v.first ??= v.selected
      v.marked = true
      const right = v.selected === correct
      logEvent(p, key, '阅读', right, 10, d.day)
      if (right) {
        fix(p, key)
        finishStep(p, d, '精读')
      } else
        mistake(p, {
          id: key,
          day: d.day,
          skill: '阅读',
          prompt,
          material: d.japanese,
          answer: choices[correct],
          given: choices[v.selected],
          options: [...choices],
          why,
        })
      break
    }
    case 'retry':
      if (!v.marked || v.selected === correct) return false
      delete v.selected
      v.marked = false
      break
    default:
      return false
  }
  writeRecord(p, key, v)
  return true
}
export function repairedClue(p: Profile, d: Course, id: string) {
  if (id !== clueKey(d.day)) return
  const v = readClue(p, d)
  if (v.first == null) return
  writeRecord(p, id, { ...v, marked: true, selected: d.clue.correct })
  finishStep(p, d, '精读')
}

export type Segment = { phrase: string; pick?: number; paragraph: boolean }
// Keep exact offsets in the source, including quoted speech and punctuation.
// A paragraph boundary is visual only. None of the text is synthesized.
export function clueText(d: Course): Segment[] {
  const source = d.japanese
  const segments: Segment[] = []
  const starts = paragraphStarts(source, d.paragraphs)
  let offset = 0
  function until(end: number) {
    for (const at of starts)
      if (offset < at && at < end) {
        segments.push({ phrase: source.slice(offset, at), paragraph: starts.has(offset) })
        offset = at
      }
    if (offset < end) segments.push({ phrase: source.slice(offset, end), paragraph: starts.has(offset) })
    offset = end
  }
  for (const [pick, phrase] of d.clue.choices.entries()) {
    const start = source.indexOf(phrase, offset)
    if (start < 0) throw Error('精读片段和原文不符')
    until(start)
    segments.push({ phrase, pick, paragraph: starts.has(start) })
    offset += phrase.length
  }
  until(source.length)
  return segments
}
