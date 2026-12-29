import { z } from 'zod'
import { shuffle } from '../lib/exam'
import { logEvent, type Profile } from '../lib/profile'
import type { Chapter } from './types'

export const letterKey = (ch: Chapter) => 'letters:v1:' + ch.id
export const memoKey = (ch: Chapter) => 'postscript:' + ch.id
const selection = z.array(z.int().nonnegative()).max(24)
const stateSchema = z.object({
  selection,
  first: selection.optional(),
  checked: z.boolean(),
  failures: z.int().min(0).max(999),
  hint: z.boolean(),
  translation: z.boolean(),
  sent: z.boolean(),
})
export type Post = z.infer<typeof stateSchema>
const blank = (): Post => ({
  selection: [],
  checked: false,
  failures: 0,
  hint: false,
  translation: false,
  sent: false,
})
function valid(ch: Chapter, items: number[]) {
  return (
    items.every((n) => n >= 0 && n < ch.task.choices.length && Number.isInteger(n)) &&
    new Set(items).size === items.length &&
    (ch.task.kind !== 'select' || items.length <= 1)
  )
}
export function fits(ch: Chapter, items: number[]) {
  const { kind, answer } = ch.task
  return (
    valid(ch, items) &&
    items.length === answer.length &&
    answer.every((n, i) => (kind === 'pack' ? items.includes(n) : n === items[i]))
  )
}
export function postState(p: Pick<Profile, 'drafts'>, ch: Chapter) {
  const text = p.drafts[letterKey(ch)]
  if (!text) return blank()
  try {
    const s = stateSchema.parse(JSON.parse(text))
    if (!valid(ch, s.selection) || (s.first && !valid(ch, s.first)) || (s.sent && !fits(ch, s.selection)))
      return blank()
    return s
  } catch {
    return blank()
  }
}

export type Move =
  | { kind: 'pick'; index: number }
  | { kind: 'place'; index: number; slot: number }
  | { kind: 'check' | 'hint' | 'translation' | 'clear' }
export function changePost(ch: Chapter, s: Post, move: Move): Post {
  if (s.sent) return s
  if (move.kind === 'hint' || move.kind === 'translation') return { ...s, [move.kind]: true }
  if (move.kind === 'clear') return { ...s, checked: false, selection: [] }
  if (move.kind === 'place') {
    const { index, slot } = move
    if (!valid(ch, [index]) || !Number.isInteger(slot) || slot < 0 || slot >= ch.task.choices.length)
      return s
    if (ch.task.kind === 'select') {
      if (slot !== 0 || s.selection.includes(index)) return s
      return { ...s, selection: [index], checked: false }
    }
    // Drop on a numbered slot to insert. A tap on the same piece still removes it.
    const current = s.selection.indexOf(index)
    if (ch.task.kind === 'pack' && current >= 0) return s
    const selection = s.selection.filter((x) => x !== index)
    const target = ch.task.kind === 'pack' ? selection.length : Math.min(selection.length, slot)
    if (current === target) return s
    selection.splice(target, 0, index)
    return { ...s, selection, checked: false }
  }
  if (move.kind === 'pick') {
    const n = move.index
    if (!valid(ch, [n])) return s
    const selected = s.selection.includes(n)
      ? s.selection.filter((i) => i !== n)
      : [...(ch.task.kind === 'select' ? [] : s.selection), n]
    return { ...s, selection: selected, checked: false }
  }
  if (
    s.checked ||
    !s.selection.length ||
    (ch.task.kind === 'order' && s.selection.length < ch.task.choices.length)
  )
    return s
  const sent = fits(ch, s.selection)
  return {
    ...s,
    sent,
    checked: true,
    first: s.first ?? s.selection,
    failures: Math.min(999, s.failures + Number(!sent)),
  }
}
// Compare with the visible revision inside the existing cross-tab profile lock.
// A stale submit must never dispatch a different answer from a second tab.
export function sendMove(p: Profile, ch: Chapter, previous: string | undefined, move: Move) {
  const key = letterKey(ch)
  if (p.drafts[key] !== previous) return
  const state = postState(p, ch)
  const next = changePost(ch, state, move)
  if (next === state) return
  p.drafts[key] = JSON.stringify(next)
  if (!state.sent && next.sent) logEvent(p, 'letter:' + ch.id, '阅读', true, 10, ch.end, '过关')
}
export const postOrder = (ch: Chapter, seed = 0) =>
  shuffle(ch.task.choices.length, 773 * ch.start + 401 + seed)
