import { z } from 'zod'
import type { Actor } from '../cast/CastFace'

export const companions = ['rin', 'haru', 'tanaka', 'chiyo'] as const satisfies readonly Actor[]
export type Side = 0 | 1

// The two completed errands for each parcel. Either branch counts. The choice
// changes the memento and later dialogue, never the price of admission.
export const errands: Record<Actor, readonly [number, number]> = {
  rin: [3, 15],
  haru: [4, 13],
  tanaka: [6, 11],
  chiyo: [9, 32],
}
const sources: Record<Actor, readonly number[]> = {
  rin: [1, 2, 3, 15, 46, 62, 74, 100],
  haru: [4, 13, 26, 55, 96],
  tanaka: [1, 6, 11, 23, 83, 94],
  chiyo: [8, 9, 32, 44, 79],
}
const side = z.union([z.literal(0), z.literal(1)])
const timestamp = z.int().nonnegative()
const station = z.int().min(1).max(100)
const memory = z.strictObject({ day: station, side, firstAt: timestamp.optional() })
const gift = z.strictObject({
  station,
  earned: timestamp,
  opened: timestamp.optional(),
  reply: side.optional(),
})
export type Memory = z.infer<typeof memory>
export type Gift = z.infer<typeof gift>

function journey(actor: Actor) {
  const allowed = sources[actor]
  return z
    .strictObject({
      memories: z.array(memory).min(1).max(allowed.length),
      gift: gift.optional(),
    })
    .refine(({ memories, gift }) => {
      const seen = new Set(memories.map((m) => m.day))
      if (seen.size !== memories.length || memories.some((m) => !allowed.includes(m.day))) return false
      const intro = memories.find((m) => m.day === 1)
      if (intro && intro.side !== Number(actor === 'tanaka')) return false
      const pair = errands[actor]
      if (!pair.every((day) => seen.has(day))) return !gift
      return (
        !!gift && pair.includes(gift.station) && (gift.opened !== undefined || gift.reply === undefined)
      )
    })
    .optional()
}
export const bondsSchema = z
  .strictObject({
    version: z.literal(1),
    rin: journey('rin'),
    haru: journey('haru'),
    tanaka: journey('tanaka'),
    chiyo: journey('chiyo'),
  })
  .refine(
    (b) =>
      companions.some((a) => b[a]) &&
      !(b.rin?.memories.some((m) => m.day === 1) && b.tanaka?.memories.some((m) => m.day === 1)),
  )
export type Bonds = z.infer<typeof bondsSchema>
export type Journey = NonNullable<Bonds[Actor]>
