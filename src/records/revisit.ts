import { z } from 'zod'
const answer = z.int().min(0).max(2)
export const check = z.object({
  first: answer.optional(),
  picked: answer.optional(),
  done: z.boolean(),
  proposed: z.array(z.int().min(0).max(999)).max(4),
  seen: z.boolean(),
  heard: z.boolean(),
  replay: z.boolean(),
})
export type Update = z.infer<typeof check>
