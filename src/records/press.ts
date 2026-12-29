import { z } from 'zod'
export const hours24 = 86_400_000
export const choice = z.int().min(0).max(2)
export const instant = z
  .int()
  .min(0)
  .max(253402300799999 - hours24)
const result = z
  .object({
    first: choice,
    at: instant,
    last: choice.optional(),
    tries: z.int().min(1).max(999),
  })
  .refine((a) => a.tries !== 1 || a.last === undefined || a.last === a.first)
  .refine((a) => a.first !== 0 || (a.last === 0 && a.tries === 1))
const section = z
  .object({ done: z.array(result).max(3), active: result.optional() })
  .refine((s) => s.done.every((a) => a.last === 0) && (!s.active || s.done.length < 3))
export const state = z
  .object({ proof: section, news: section, published: instant.optional() })
  .refine((s) => (s.published !== undefined) === (s.proof.done.length === 3))
  .refine((s) => s.published === undefined || s.proof.done.every((a) => s.published! >= a.at))
  .refine((s) =>
    [...s.news.done, ...(s.news.active ? [s.news.active] : [])].every(
      (a) => s.published !== undefined && a.at >= s.published + hours24,
    ),
  )
export type Edition = z.infer<typeof state>
