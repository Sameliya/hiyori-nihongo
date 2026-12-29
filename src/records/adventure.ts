import { z } from 'zod'
const counter = z.int().min(0).max(999)
const recordSchema = z.object({
  ink: z.array(z.int().min(-1).max(20)).max(10).optional(),
  plays: counter,
  voices: z.tuple([counter, counter]).optional(),
  transcript: z.boolean(),
  hint: z.boolean(),
  first: z.string().max(180).optional(),
  last: z.string().max(180).optional(),
  misses: counter,
  solved: z.boolean(),
  parts: z.array(z.string().max(32)).max(4).optional(),
})
export type Attempt = z.infer<typeof recordSchema>
export const schema = z.object({
  seed: z.int().min(0).max(0x7fffffff),
  firstAt: z.int().nonnegative().optional(),
  updated: z.int().nonnegative().optional(),
  cleared: z.int().nonnegative().optional(),
  history: z.array(recordSchema).max(4),
  current: recordSchema,
  firstRun: z.array(recordSchema).max(4).optional(),
})
export type Session = z.infer<typeof schema>
