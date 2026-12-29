import { z } from 'zod'
import { totalCount, writtenCount } from './trial'
const index = z.int().min(0).lt(totalCount)
export const choice = z.int().min(0).max(3)
const answer = z.object({
  index,
  initial: choice,
  last: choice,
  tries: z.int().positive(),
  fixed: z.boolean(),
})
export const repair = z
  .object({
    ended: z.int().nonnegative(),
    seed: z.int().nonnegative(),
    total: z.int().min(1).max(totalCount),
    group: z.array(index).min(1).max(3),
    position: z.int().min(0).max(3),
    heard: z.boolean(),
    reveal: z.boolean(),
    answers: z.array(answer).max(totalCount),
  })
  .refine((s) => {
    const i = s.group[s.position]
    const answered = s.answers.map((v) => v.index)
    const done = new Set(s.answers.filter((v) => v.fixed).map((v) => v.index))
    return (
      new Set(s.group).size === s.group.length &&
      new Set(answered).size === answered.length &&
      new Set([...s.group, ...answered]).size <= s.total &&
      s.position <= s.group.length &&
      s.group.slice(0, s.position).every((n) => answered.includes(n)) &&
      s.group.slice(s.position + Number(s.reveal)).every((n) => !done.has(n)) &&
      (!s.reveal || (answered.includes(i) && (i < writtenCount || s.heard))) &&
      (!s.heard || i >= writtenCount)
    )
  })
export type Repair = z.infer<typeof repair>
