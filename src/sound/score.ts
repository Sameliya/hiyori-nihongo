export const effects = ['paper', 'stamp', 'check', 'erase', 'arrival'] as const
export const beds = ['postcard', 'hakata', 'unzen'] as const
export type Effect = (typeof effects)[number]
export type Bed = (typeof beds)[number]
export type Track = Effect | Bed
export type SoundMode = 'off' | 'place' | 'score'
export type Rule = { page: string; day: number; blocked: boolean }
export const initialScene: Rule = { page: '', day: 1, blocked: true }
export const allowed = (scene: Rule) =>
  !scene.blocked &&
  ['journal', 'adventure', 'letters', 'keepsakes', 'photos', 'map', 'postmap', 'finale'].includes(
    scene.page,
  )
export function bedFor(mode: SoundMode, scene: Rule): Bed | null {
  if (!allowed(scene) || mode === 'off') return null
  if (mode === 'score') return 'postcard'
  if (scene.day <= 7) return 'hakata'
  if (scene.day <= 11) return 'unzen'
  return null
}
