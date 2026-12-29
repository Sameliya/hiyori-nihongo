import { z } from 'zod'

export const knowledgeTypes = ['word', 'kanji', 'grammar', 'listening', 'reading'] as const
export const knowledgeKinds = [
  'card',
  'office',
  'typecase',
  'press',
  'recall',
  'duty',
  'course',
  'advanced',
  'edition',
  'practice',
] as const
const outcomes = ['correct', 'miss', 'assisted', 'rated', 'legacy'] as const
const count = z.int().nonnegative()
const time = count.max(253402300799999)
const label = z.string().min(1).max(300)
const stamp = z.string().min(1).max(420)
const day = z.int().min(1).max(5000)
const section = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('card'), id: label }),
  z.strictObject({ source: z.literal('office'), day: day.max(100) }),
  z.strictObject({
    source: z.literal('typecase'),
    day: day.max(100),
    index: count.max(5),
    glyph: z.string().min(1).max(2),
  }),
  z.strictObject({ source: z.literal('press'), day: day.min(61).max(100), index: count.max(2) }),
  z.strictObject({ source: z.literal('recall'), day: day.max(100), index: count.max(1) }),
  z.strictObject({
    source: z.literal('duty'),
    id: z.string().regex(/^[a-z]{1,32}$/),
    index: z.union([z.literal(0), z.literal(2)]),
  }),
  z.strictObject({ source: z.literal('course'), day: day.max(100), quiz: z.boolean().optional() }),
  z.strictObject({
    source: z.literal('advanced'),
    day: day.max(100),
    term: z.string().min(1).max(64),
    reading: z.boolean(),
  }),
  z.strictObject({ source: z.literal('edition'), route: label.optional() }),
])
// Keep the same FSRS representation as a saved flashcard without importing
// the profile module while its schema is being constructed.
const memory = z.strictObject({
  due: z.iso.datetime(),
  stability: z.number().finite().nonnegative(),
  difficulty: z.number().finite().min(0).max(10),
  elapsed_days: count,
  scheduled_days: count,
  reps: count,
  lapses: count,
  learning_steps: count,
  state: count.max(3),
  last_review: z.iso.datetime().optional(),
})
const hearing = z
  .strictObject({
    plays: count.max(9999),
    heard: z.boolean(),
    shown: z.boolean(),
    ended: z.boolean(),
    token: z.string().min(1).max(80).optional(),
  })
  .refine((s) => s.plays > 0 === !!s.token && (!s.heard || s.plays > 0) && (!s.ended || s.heard))
const node = z.strictObject({
  type: z.enum(knowledgeTypes),
  label,
  day,
  origin: section,
  memory,
  first: z.enum(outcomes),
  last: z.enum(outcomes),
  source: z.enum(knowledgeKinds),
  correct: count,
  misses: count,
  assisted: count,
  ratings: count,
  streak: count,
  lastRating: z.int().min(1).max(4).optional(),
  hearing: hearing.optional(),
  lastIndependent: time.optional(),
  weak: z.boolean(),
  recent: stamp,
  // Imported chapter receipts can be presented again long after a later
  // review. Keep their stable identifiers, not their text or user answers.
  receipts: z.array(stamp).optional(),
})
export const knowledgeIdSchema = z
  .string()
  .max(330)
  .regex(/^(?:word|kanji|grammar|listening|reading):[^\n\r]+$/u)
export const knowledgeSchema = z
  .strictObject({
    version: z.literal(1),
    nodes: z.record(knowledgeIdSchema, node),
  })
  .refine(({ nodes }) => {
    for (const id of Object.keys(nodes)) {
      const n = nodes[id]
      if (!id.startsWith(n.type + ':') || !n.memory.reps || !n.memory.last_review || n.streak > n.correct)
        return false
      if (n.receipts && new Set(n.receipts).size !== n.receipts.length) return false
      const src = n.origin.source
      if ((src === 'office' || src === 'advanced') && n.type !== 'word') return false
      if ((src === 'course' || src === 'press' || src === 'recall') && n.type !== 'grammar') return false
      if (n.type === 'reading' && (src !== 'edition' || !n.origin.route)) return false
      if (src === 'duty' && n.type !== 'listening') return false
      if (n.hearing && src !== 'duty') return false
      if (src === 'typecase' && n.type !== 'kanji' && n.type !== 'word') return false
    }
    return true
  }, '知识点类别或作答记录不匹配')
export type Knowledge = z.infer<typeof knowledgeSchema>
export type KnowledgeNode = z.infer<typeof node>
export type KnowledgeType = KnowledgeNode['type']
export type Source = KnowledgeNode['source']
export type Origin = KnowledgeNode['origin']
export type Outcome = KnowledgeNode['last']
export type Memory = KnowledgeNode['memory']
