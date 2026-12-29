import { z } from 'zod'

// The envelope is optional in existing profiles. Overwrite the last repair at
// each station/step instead of retaining a journal of every tap and replay.
const index = z.int().min(0).max(2)
const slip = z
  .strictObject({
    key: z.string().min(1).max(430),
    version: z.int().min(1).safe(),
    picked: index.optional(),
    first: index.optional(),
    last: index.optional(),
    tries: z.int().min(0).max(999),
    found: z.boolean(),
    hint: z.boolean(),
  })
  .refine(
    (s) =>
      (s.tries === 0
        ? s.first === undefined && s.last === undefined && !s.found
        : s.first !== undefined && s.last !== undefined && (s.tries > 1 || s.first === s.last)) &&
      (!s.found || s.picked === s.last),
  )

export const encounterSchema = z.strictObject({
  repairs: z.record(z.string().regex(/^(?:[1-9]|1[01])\.[0-3]$/), slip),
  parcel: z
    .strictObject({
      sender: z.enum(['rin', 'tanaka']),
      receipt: slip,
    })
    .optional(),
})

export type Encounters = z.infer<typeof encounterSchema>
export type Slip = z.infer<typeof slip>
export type Sender = NonNullable<Encounters['parcel']>['sender']
