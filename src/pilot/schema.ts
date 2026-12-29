// Only coursework belongs in the learner's backup. Participation and analytics
// live under a different, explicitly enabled storage key.
import { z } from 'zod'

export const transferDay = z.string().regex(/^(?:[1-9]|1[01])$/)
const stamp = z.int().positive().max(8640000000000000)
const pick = z.int().min(0).max(3)
const row = z
  .strictObject({
    shown: stamp,
    hint: z.boolean(),
    first: z.strictObject({ at: stamp, pick }).optional(),
  })
  .refine((r) => !r.first || r.first.at >= r.shown)

export const transferSchema = z.record(transferDay, row)
export type TransferBook = z.infer<typeof transferSchema>
