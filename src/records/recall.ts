import { z } from 'zod'
const natural = z.int().nonnegative()
const stamp = z.object({
  at: natural,
  count: natural.max(100),
  // First response on a new passage is kept even when a later retry succeeds.
  first: z.string().min(1).max(64),
  firstAt: natural,
  firstHit: z.boolean(),
  last: z.string().min(1).max(64),
  tries: natural.max(999).min(1),
  hit: z.boolean(),
  closed: z.boolean(),
  closedAt: natural.optional(),
  interval: natural.optional(),
  corrected: z.boolean(),
})
export type Stamp = z.infer<typeof stamp>
export const record = z.array(stamp).max(2)
