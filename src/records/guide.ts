import { z } from 'zod'
const answer = z.object({
  value: z.int().min(-1).max(2),
  heard: z.boolean(),
  shown: z.boolean(),
})
export const guide = z.object({
  first: z.union([z.literal(0), z.literal(2), z.literal(4)]),
  seed: z.int().min(0).max(0x7fffffff),
  answers: z.array(answer).max(9),
  current: answer.partial({ value: true }),
})
export type Guide = z.infer<typeof guide>
