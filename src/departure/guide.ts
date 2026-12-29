import { writeRecord, removeRecord, readRecord } from '../lib/domains'
import { guide, type Guide } from '../records/guide'
export type { Guide } from '../records/guide'
import { routes } from '../lib/course'
import type { Profile } from '../lib/profile'
import { stationCards } from './cards'

export const guideKey = 'departure:v1'
export const messageKey = (index: number) => 'departure:' + index
export type GuideAction =
  | { type: 'start'; first: Guide['first']; seed: number }
  | { type: 'answer'; value: number }
  | { type: 'heard' | 'show' | 'next' | 'restart' }

// Each round samples reading, listening and reporting in a single situation.
// This locates a useful starting chapter. No exam score or completion is inferred.
export function locate(s: Guide) {
  let lo = 0,
    hi = routes.length - 1,
    tier: number = s.first,
    complete = false
  let hits = 0,
    audible = 0,
    helped = 0,
    skip = 0
  const indices: number[] = []
  for (const a of s.answers) {
    if (complete) return null
    const index = 3 * tier + (indices.length % 3)
    const q = stationCards[index]
    if (q.kind === '听留言') {
      if (!a.heard && !a.shown && a.value !== -1) return null
      if (a.shown) helped++
      else if (a.heard && a.value === q.correct) audible++
    } else if (a.heard || a.shown) return null
    if (a.value === -1) skip++
    indices.push(index)
    if (q.correct === a.value && !a.shown) hits++
    if (indices.length % 3 !== 0) continue
    // Stay with the current chapter if exactly one errand needed help.
    if (hits === 2) complete = true
    else if (hits === 3) lo = tier + 1
    else hi = tier - 1
    if (lo > hi || indices.length >= 9) {
      if (!complete) tier = Math.min(routes.length - 1, lo)
      complete = true
    }
    if (!complete) tier = Math.floor((lo + hi) / 2)
    hits = 0
  }
  const index = 3 * tier + (indices.length % 3)
  const q = stationCards[index]
  if (complete && (s.current.value !== undefined || s.current.shown || s.current.heard)) return null
  if (q.kind !== '听留言' && (s.current.shown || s.current.heard)) return null
  if (q.kind === '听留言' && !s.current.shown && !s.current.heard && (s.current.value ?? -1) >= 0)
    return null
  return { tier, index, indices, complete, route: routes[tier], helped, audible, skip }
}

export function readGuide(raw?: string): Guide | undefined {
  if (!raw) return
  try {
    const s = guide.parse(JSON.parse(raw))
    if (locate(s)) return s
  } catch {
    /* The optional guide must not block the main story. */
  }
}

export function changeGuide(
  p: Pick<Profile, 'drafts' | 'domains'>,
  raw: string | undefined,
  action: GuideAction,
) {
  if (readRecord(p, guideKey) !== raw) return false
  const state = readGuide(raw)
  if (action.type === 'start') {
    if (state) return false
    const fresh = guide.safeParse({
      first: action.first,
      seed: action.seed,
      answers: [],
      current: { shown: false, heard: false },
    })
    if (!fresh.success) return false
    writeRecord(p, guideKey, fresh.data)
    return true
  }
  if (!state) return false
  const position = locate(state)!
  if (action.type === 'restart' && position.complete) {
    removeRecord(p, guideKey)
    return true
  }
  if (position.complete) return false
  const { current } = state
  if (action.type === 'next' && current.value !== undefined) {
    state.answers.push({ ...current, value: current.value })
    state.current = { shown: false, heard: false }
  } else if (current.value === undefined && action.type === 'answer') {
    if (!Number.isInteger(action.value) || action.value < -1 || action.value > 2) return false
    current.value = action.value
  } else if (current.value === undefined && action.type === 'heard' && !current.heard)
    current.heard = true
  else if (current.value === undefined && action.type === 'show' && !current.shown) current.shown = true
  else return false
  if (!locate(state)) return false
  writeRecord(p, guideKey, state)
  return true
}
