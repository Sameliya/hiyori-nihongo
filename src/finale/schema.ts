import { z } from 'zod'
import {
  type End,
  type Kind,
  sequence,
  validBoard,
  filled,
  discrepancy,
  sameBoard,
  proofCount,
} from './rules'

const count = z.int().min(0).max(65535)
const stamp = z.int().min(0)
const board = z
  .array(z.array(z.int().min(0).max(23)).max(8))
  .min(1)
  .max(3)
const attempt = z.strictObject({
  board,
  text: z.boolean(),
  listens: count,
  heard: count,
  playing: stamp.optional(),
  misses: count,
  first: board.optional(),
  rejected: board.optional(),
  checking: z.boolean(),
  wrongLine: z.int().min(0).max(3).optional(),
})
export type Attempt = z.infer<typeof attempt>
const receipt = z.strictObject({
  first: board,
  final: board,
  text: z.boolean(),
  listens: count,
  heard: count,
  misses: count,
  at: stamp,
})
export type Receipt = z.infer<typeof receipt>
const previous = z.strictObject({
  seed: count,
  receipts: z.array(receipt).length(3),
})
const shift = z.strictObject({
  seed: count,
  version: stamp,
  walk: z.enum(['trail', 'direct']).optional(),
  receipts: z.array(receipt).max(3),
  current: attempt.nullable(),
  original: previous.optional(),
})
export type Shift = z.infer<typeof shift>
const eligible = (r: Receipt | Attempt) => r.heard <= r.listens && (r.heard > 0 || r.text)
const solved = (kind: Kind, r: Receipt, seed: number) =>
  eligible(r) &&
  validBoard(kind, r.final) &&
  filled(r.final) &&
  validBoard(kind, r.first) &&
  filled(r.first) &&
  discrepancy(kind, r.final, seed) === null &&
  (r.misses > 0 ? discrepancy(kind, r.first, seed) !== null : sameBoard(r.first, r.final))
function validShift(day: End, state: Shift) {
  const { original, receipts, current: r, seed } = state
  if (state.walk && (day !== 11 || original || seed !== Number(state.walk === 'trail'))) return false
  if (original && !original.receipts.every((v, i) => solved(sequence[day][i], v, original.seed)))
    return false
  if (!receipts.every((v, i) => solved(sequence[day][i], v, seed))) return false
  if (!r) return receipts.length > 0
  if (receipts.length >= 3 || r.heard > r.listens) return false
  if (r.playing !== undefined && (r.playing !== state.version || r.heard >= r.listens || r.checking))
    return false
  const kind = sequence[day][receipts.length]
  if (!validBoard(kind, r.board)) return false
  if (!r.misses) return !r.checking && !r.first && !r.rejected && r.wrongLine === undefined
  if (!r.first || !r.rejected || !eligible(r)) return false
  if (
    ![r.first, r.rejected].every(
      (b) => validBoard(kind, b) && filled(b) && discrepancy(kind, b, seed) !== null,
    )
  )
    return false
  if (r.checking && !sameBoard(r.board, r.rejected)) return false
  if (
    r.wrongLine !== undefined &&
    (!r.checking || r.wrongLine >= proofCount(kind) || r.wrongLine === discrepancy(kind, r.board, seed))
  )
    return false
  return true
}
export const finaleSchema = z.strictObject({
  '7': shift.refine((s) => validShift(7, s)).optional(),
  '11': shift.refine((s) => validShift(11, s)).optional(),
})
export type FinaleBook = z.infer<typeof finaleSchema>
