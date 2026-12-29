import { z } from 'zod'
import { district } from './registry'

const natural = z.int().min(0)
const count = natural.max(65535)
const cell = z.int().min(-1).max(9)
const selection = z.array(cell).max(9)
const indices = z
  .array(z.int().min(0).max(5))
  .max(2)
  .refine((a) => new Set(a).size === a.length)
const common = {
  reads: z.boolean(),
  starts: count,
  heard: count,
  misses: count,
}
const live = z.strictObject({
  ...common,
  slots: selection,
  first: selection.optional(),
  lastError: selection.optional(),
  playing: natural.optional(),
  checking: z.boolean(),
  proof: indices,
  wrong: z.boolean(),
})
const slip = z.strictObject({
  ...common,
  first: selection,
  final: selection,
  at: natural,
})
const branch = z.union([z.literal(0), z.literal(1)])
const original = z.strictObject({ branch, slips: z.array(slip).length(3) })
const session = z.strictObject({
  version: natural,
  branch,
  remembered: z.boolean(),
  current: live.nullable(),
  slips: z.array(slip).max(3),
  original: original.optional(),
})
export type Shift = z.infer<typeof session>
export type Slip = z.infer<typeof slip>
export type Turn = z.infer<typeof live>
const completedInput = (r: Slip | Turn) => r.heard <= r.starts && (r.reads || r.heard > 0)
export const adjacent = (a: number, b: number) =>
  Math.abs(a - b) === 3 || (Math.abs(a - b) === 1 && Math.floor(a / 3) === Math.floor(b / 3))
export function shape(kind: string, s: number[], complete = false) {
  if (!kind || !s.every(Number.isInteger)) return false
  switch (kind[0]) {
    case 'w':
      return (
        s.length >= (complete ? 2 : 1) &&
        s.length <= 9 &&
        new Set(s).size === s.length &&
        s.every((n, i) => n >= 0 && n < 9 && (!i || adjacent(n, s[i - 1])))
      )
    case 'f':
      return s.length === 1 && ([0, 1, 3, 4].includes(s[0]) || (!complete && s[0] === -1))
    case 't':
      return s.length === 2 && s.every((n) => n >= 0 && n < 8) && s[0] <= s[1]
    case 'b':
      return [2, 3].includes(s.length) && s.every((n) => n >= (complete ? 0 : -1) && n <= 9)
    default:
      return false
  }
}
function validStrip(kinds: string, list: Slip[]) {
  return list.every(
    (r, i) =>
      completedInput(r) &&
      shape(kinds[i], r.first, true) &&
      shape(kinds[i], r.final, true) &&
      (r.first.join() === r.final.join()) === (r.misses === 0),
  )
}
export function validSession(end: number, s: Shift) {
  const region = district(end)
  if (!region) return false
  const kinds = region[3]
  if (
    s.original &&
    (s.original.slips.length !== 3 || !validStrip(kinds, s.original.slips) || s.remembered)
  )
    return false
  if (s.slips.length > 3 || !validStrip(kinds, s.slips)) return false
  const a = s.current,
    i = s.slips.length
  if (!a) return i > 0
  if (i >= 3 || a.heard > a.starts || !shape(kinds[i], a.slots)) return false
  if (a.playing !== undefined && (a.playing !== s.version || a.heard === a.starts || a.checking))
    return false
  if (!a.checking && (a.proof.length > 0 || a.wrong)) return false
  if (!a.misses) return !a.first && !a.lastError && !a.checking
  if (
    !completedInput(a) ||
    !a.first ||
    !a.lastError ||
    !shape(kinds[i], a.first, true) ||
    !shape(kinds[i], a.lastError, true)
  )
    return false
  if (a.wrong && a.proof.length === 0) return false
  return !a.checking || a.slots.join() === a.lastError.join()
}
export const regionalSchema = z
  .record(z.string().regex(/^[1-9]\d?$|^100$/), session)
  .refine((book) => Object.entries(book).every(([day, state]) => validSession(Number(day), state)))
export type RegionalBook = z.infer<typeof regionalSchema>
