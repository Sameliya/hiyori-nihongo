import { z } from 'zod'
export const caseDay = 86_400_000
export const clock = z
  .int()
  .min(0)
  .max(253402300799999 - caseDay)
const entry = z
  .object({
    first: z.string().min(1).max(24),
    last: z.string().min(1).max(24),
    tries: z.int().min(1).max(999),
    assisted: z.boolean(),
    firstHit: z.boolean(),
    at: clock,
  })
  .refine((r) => r.tries !== 1 || r.first === r.last)
export const record = z
  .object({
    letters: z.string().refine((s) => [...s].length === 4 && new Set(s).size === 4),
    printedAt: clock.optional(),
    seed: z.int().nonnegative().max(0x7fffffff),
    completed: z.array(entry).max(8),
    current: entry.optional(),
    help: z.boolean(),
    solved: z.boolean(),
  })
  .refine((s) => {
    if (s.completed.length >= 4 !== (s.printedAt != null)) return false
    if (s.completed.length === 8 && (s.current || s.solved || s.help)) return false
    if (s.solved && !s.current) return false
    if (s.completed.length < 4 && s.help) return false
    if (s.current && s.current.assisted !== s.help) return false
    if (s.completed.slice(0, 4).some((r) => r.assisted)) return false
    if (s.completed.some((r) => r.firstHit && (r.tries !== 1 || r.assisted))) return false
    if (s.printedAt != null) {
      if (s.completed.slice(0, 4).some((r) => r.at > s.printedAt!)) return false
      if (s.completed.slice(4).some((r) => r.at < s.printedAt! + caseDay)) return false
      if (s.current && s.current.at < s.printedAt + caseDay) return false
    }
    return true
  })
export type TypeRecord = z.infer<typeof record>
