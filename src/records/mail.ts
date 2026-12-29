import { z } from 'zod'
export const roundSize = 4
export const dayMs = 86400000
// Keep Date.toISOString inside the four-digit year format used by the saved cards.
export const lastDate = 253402300799999 - 31 * dayMs
const count = z.int().nonnegative()
const mark = z.object({
  visits: count.min(1).max(9999),
  at: count.max(lastDate),
  first: z.boolean(),
  mistakes: count.max(9999),
  // Only a first try with no support on a later day counts as a cold recall.
  checkedAt: count.optional(),
  exposedAt: count.max(lastDate).optional(),
  lastHit: z.boolean().optional(),
  retained: count.max(2),
})
const wordIdSchema = z.string().min(3).max(200).includes('・')
const ticket = z.object({
  id: wordIdSchema,
  misses: count.max(99),
  helped: z.boolean(),
  heard: z.boolean(),
})
const roundSchema = z
  .object({
    mode: z.enum(['new', 'return', 'practice']),
    seed: count.max(0x7fffffff),
    began: count,
    ids: z.array(wordIdSchema).min(1).max(roundSize),
    results: z.array(ticket).max(roundSize * 2),
    misses: count.max(99),
    helped: z.boolean(),
    heard: z.boolean(),
    last: z.string().max(200).optional(),
    repeated: z.boolean().optional(),
    solved: z.boolean(),
  })
  .refine(
    (s) =>
      s.ids.length === new Set(s.ids).size &&
      s.results.length <= s.ids.length * 2 &&
      s.results.every((q, i) => q.id === s.ids[i % s.ids.length]) &&
      (s.results.length < s.ids.length * 2 || !s.solved),
  )
export const file = z.object({
  ledger: z.record(wordIdSchema, mark),
  round: roundSchema.optional(),
  sets: count.max(9999),
})
export type Ledger = z.infer<typeof mark>
export type Round = z.infer<typeof roundSchema>
export type Office = z.infer<typeof file>
