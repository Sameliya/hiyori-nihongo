import { z } from 'zod'

// Mixer state, AudioContext permissions and playback positions are page-local.
export const soundSchema = z.strictObject({
  mode: z.enum(['off', 'place', 'score']),
  level: z.number().finite().min(0).max(1),
  foley: z.boolean(),
  touch: z.boolean(),
  chosen: z.boolean(),
})

export type SoundPreferences = z.infer<typeof soundSchema>

export const quietStart: Readonly<SoundPreferences> = Object.freeze({
  mode: 'off',
  level: 0.38,
  foley: false,
  touch: false,
  chosen: false,
})
