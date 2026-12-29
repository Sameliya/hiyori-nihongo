import { z } from 'zod'
import type { Book } from '../lib/domains'

// The former quiz:<day>:<index> field held only the latest choice. In an old
// backup a zero can also mean a repair. Do not reconstruct a first choice.
const index = z.int().min(0).max(3)
export const quizEntry = z
  .strictObject({
    first: index.nullable(),
    answer: index,
    retrying: z.literal(true).optional(),
  })
  .refine((row) => (!row.retrying || row.answer !== 0) && (row.first !== 0 || row.answer === 0))
export const quizId = z.string().regex(/^(?:(?:[1-9]\d?|100):[0-2]|side:[0-4])$/)
const response = z
  .string()
  .max(64)
  .refine((value) => !!value.trim())
export const supplementEntry = z.strictObject({ first: response, fixed: response.optional() })
export const supplementId = z.string().regex(/^(?:context|sound):[\p{Script=Han}ぁ-ゖァ-ヶー々]{1,40}$/u)
type Choice = z.infer<typeof quizEntry>
type Vocabulary = z.infer<typeof supplementEntry>

export const quizItem = (day: number, index: number) => day + ':' + index
const legacyQuiz = (id: string) => (id.startsWith('side:') ? id : 'quiz:' + id)
const vocabularyPrefix = 'advanced:v1:'
const conflict = () => {
  throw Error('旧版和新版记录不一致，请保留两份进度后再合并。')
}

function scalar(id: string, raw?: string) {
  return raw && (id.startsWith('side:') ? /^[0-2]$/ : /^[0-3]$/).test(raw) ? Number(raw) : undefined
}
export function quizRow(p: Book, id: string): Choice | undefined {
  const row = p.domains?.quiz?.[id]
  if (row) return row
  const answer = scalar(id, p.drafts[legacyQuiz(id)])
  return answer === undefined ? undefined : { first: null, answer }
}
export function selection(p: Book, id: string) {
  const data = quizRow(p, id)
  return !data || data.retrying ? -1 : data.answer
}
function storeChoice(p: Book, id: string, value: Choice) {
  const data = (p.domains ??= { version: 1 })
  ;(data.quiz ??= {})[id] = value
  delete p.drafts[legacyQuiz(id)]
}
export function selectAnswer(p: Book & { log?: readonly { id: string }[] }, id: string, answer: number) {
  const row = quizRow(p, id)
  if (row && !row.retrying) return false
  if (!quizId.safeParse(id).success || scalar(id, String(answer)) === undefined) return false
  const legacyEvent = eventId(id)
  // A pre-upgrade retry could leave a log entry but no selected option.
  const first = row ? row.first : p.log?.some((event) => event.id === legacyEvent) ? null : answer
  storeChoice(p, id, { first, answer })
  return row || first === null ? ('retry' as const) : ('first' as const)
}
const eventId = (id: string) => (id.startsWith('side:') ? id : 'daily:d' + id.replace(':', '-'))
export function wasCorrected(
  p: Book & { log: readonly { id: string; correction?: boolean; good: boolean }[] },
  id: string,
) {
  const row = quizRow(p, id)
  if (!row || row.answer !== 0) return false
  if (row.first !== null) return row.first !== 0
  const key = eventId(id)
  return p.log.some((e) => e.id === key && (e.correction || !e.good))
}
export function retryAnswer(p: Book, id: string) {
  const row = quizRow(p, id)
  if (!row || !row.answer || row.retrying) return false
  storeChoice(p, id, { ...row, retrying: true })
  return true
}
export function repairAnswer(p: Book, id: string) {
  const row = quizRow(p, id)
  if (!row) return false
  if (row.answer !== 0) storeChoice(p, id, { first: row.first, answer: 0 })
  return true
}

export function supplementRow(p: Book, key: string): Vocabulary | undefined {
  const id = key.slice(vocabularyPrefix.length)
  const typed = p.domains?.supplement?.[id]
  if (typed) return typed
  const first = p.drafts[key]
  if (!first) return
  const fixed = p.drafts[key + ':fixed']
  return fixed ? { first, fixed } : { first }
}
export function saveSupplement(p: Book, key: string, value: Vocabulary) {
  const id = key.slice(vocabularyPrefix.length)
  if (
    !key.startsWith(vocabularyPrefix) ||
    !supplementId.safeParse(id).success ||
    !supplementEntry.safeParse(value).success
  )
    return
  const data = (p.domains ??= { version: 1 })
  ;(data.supplement ??= {})[id] = value
  delete p.drafts[key]
  delete p.drafts[key + ':fixed']
}

// Legacy optimistic operations may still be waiting behind another tab.
// Replaying a removal meant "try again", never "forget that I saw the key".
export function legacySelection(key: string) {
  if (key.startsWith('quiz:') || key.startsWith('side:')) {
    const id = key.startsWith('side:') ? key : key.slice(5)
    if (quizId.safeParse(id).success && legacyQuiz(id) === key) return { type: 'quiz', id } as const
  }
  if (key.startsWith(vocabularyPrefix)) {
    const id = key.slice(vocabularyPrefix.length).replace(/:fixed$/, '')
    if (supplementId.safeParse(id).success) return { type: 'supplement', id } as const
  }
}
export function priorSelection(p: Book, key: string) {
  const target = legacySelection(key)
  if (!target) return
  if (target.type === 'quiz') {
    const choice = selection(p, target.id)
    return choice < 0 ? undefined : String(choice)
  }
  const value = p.domains?.supplement?.[target.id]
  return key.endsWith(':fixed') ? value?.fixed : value?.first
}
export function liftSelection(p: Book, key: string, replay = false) {
  const target = legacySelection(key)
  if (!target) return
  const id = target.id
  if (target.type === 'quiz') {
    const old = p.domains?.quiz?.[id]
    const raw = p.drafts[key]
    if (raw === undefined) {
      if (replay) retryAnswer(p, id)
      return
    }
    const answer = scalar(id, raw)
    if (answer === undefined) return
    if (old && !replay) {
      if (old.answer !== answer || old.retrying) conflict()
      delete p.drafts[key]
      return
    }
    if (old?.answer === 0 && answer !== 0) conflict()
    storeChoice(p, id, { first: old?.first ?? null, answer })
    return
  }
  const base = vocabularyPrefix + id
  const previous = p.domains?.supplement?.[id]
  const first = p.drafts[base] ?? previous?.first
  const fixed = p.drafts[base + ':fixed'] ?? previous?.fixed
  const value = supplementEntry.safeParse(fixed === undefined ? { first } : { first, fixed })
  if (!value.success) return
  if (
    previous &&
    (previous.first !== value.data.first || (previous.fixed !== undefined && previous.fixed !== fixed))
  )
    conflict()
  saveSupplement(p, base, value.data)
}
