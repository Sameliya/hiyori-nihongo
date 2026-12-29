import { z } from 'zod'
export const dayMs = 86400000
export const integer = z.int().nonnegative()
export const index = integer.max(3)
export const line = integer.max(31)
export const response = z.strictObject({
  choice: index.optional(),
  proof: z.array(line).max(2),
  text: z.string().max(36),
})
export const result = response.extend({
  at: integer.max(8640000000000000 - dayMs),
  right: z.boolean(),
  alone: z.boolean(),
  sawText: z.boolean().optional(),
})
const slip = z.strictObject({
  choice: index.optional(),
  proof: z.array(line).max(2),
  plays: integer.max(9999),
  heard: z.boolean(),
  shown: z.boolean(),
  playing: z.string().max(80).optional(),
  first: result.optional(),
  last: result.optional(),
  tries: integer.max(9999),
  closed: z.boolean(),
})
export const entry = z.strictObject({ seed: integer.max(0x7fffffff), cards: z.array(slip).min(1).max(3) })
export type DutyRecord = z.infer<typeof entry>
export type DutyCard = z.infer<typeof slip>
