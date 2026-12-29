import { z } from 'zod'
const choice = z.int().min(-1).max(3)
const time = z.int().nonnegative().max(253402300799999)
const work = z
  .strictObject({
    rev: z.int().positive(),
    start: time,
    position: z.int().min(0).max(2),
    answers: z.tuple([choice, choice, choice]),
    handed: time.optional(),
    correct: z.tuple([z.boolean(), z.boolean(), z.boolean()]).optional(),
  })
  .refine(
    (r) =>
      (r.handed === undefined) === !r.correct &&
      (r.handed === undefined || (r.handed >= r.start && !r.answers.includes(-1))),
  )
export const featuresSchema = z.record(z.string().regex(/^(?:[1-9]|10)$/), work)
export type Features = z.infer<typeof featuresSchema>
export type PairState = z.infer<typeof work>
