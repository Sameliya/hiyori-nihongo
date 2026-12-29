import { z } from 'zod'
import { knowledgeIdSchema } from '../knowledge/schema'

// References only. Each source keeps its own history and eligibility rules.
// The queue never copies the exercise text, choice order, or an answer.
const day = z.int().min(1).max(100)
const time = z.int().min(0).max(8640000000000000)
const flash = z.strictObject({
  id: z.string().min(1).max(300),
  reps: z.int().nonnegative(),
  due: z.iso.datetime(),
})
const drill = flash.extend({ id: knowledgeIdSchema })
const ticket = z.discriminatedUnion('kind', [
  drill
    .extend({
      kind: z.literal('knowledge'),
      more: z.array(drill).min(1).max(2).optional(),
    })
    .refine(
      (t) => new Set([t.id, ...(t.more ?? []).map((r) => r.id)]).size === 1 + (t.more?.length ?? 0),
    ),
  z.strictObject({
    kind: z.literal('cards'),
    cards: z
      .array(flash)
      .min(1)
      .max(3)
      .refine((arr) => new Set(arr.map((c) => c.id)).size === arr.length),
  }),
  z.strictObject({
    kind: z.literal('recall'),
    day,
    index: z.union([z.literal(0), z.literal(1)]),
    tries: z.int().min(1).max(999),
  }),
  z.strictObject({ kind: z.literal('duty'), id: z.string().regex(/^[a-z]{1,32}$/), due: time }),
  z.strictObject({ kind: z.literal('press'), day: day.min(61), published: time }),
  z.strictObject({ kind: z.literal('typecase'), day, index: z.int().min(0).max(5), printedAt: time }),
  z.strictObject({
    kind: z.literal('office'),
    day,
    ids: z
      .array(z.string().min(3).max(200).includes('・'))
      .min(1)
      .max(4)
      .refine((arr) => new Set(arr).size === arr.length),
  }),
])
export const todaySchema = z
  .strictObject({
    date: z.iso.date(),
    startedAt: time,
    tasks: z.array(ticket).min(1).max(3),
    focus: z.enum(['cards', 'duty', 'office', 'typecase', 'press', 'recall', 'knowledge']).optional(),
  })
  .refine((s) => new Set(s.tasks.map((t) => t.kind)).size === s.tasks.length)
  .refine((s) => s.focus == null || s.tasks.some((t) => t.kind === s.focus))
export type Ticket = z.infer<typeof ticket>
export type Today = z.infer<typeof todaySchema>
