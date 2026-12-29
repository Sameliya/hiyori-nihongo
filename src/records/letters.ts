import { z } from 'zod'
const selection = z.array(z.int().nonnegative()).max(24)
export const stateSchema = z.object({
  selection,
  first: selection.optional(),
  checked: z.boolean(),
  failures: z.int().min(0).max(999),
  hint: z.boolean(),
  translation: z.boolean(),
  sent: z.boolean(),
})
export type Post = z.infer<typeof stateSchema>
