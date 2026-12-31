import { choiceCounts, spokenOptions, type Question } from './course'
import type { Profile, Sitting } from './profile'
import { takeKey } from './speechKeys'

export const reserves = ['N1B', 'N1C'] as const
export type Reserve = (typeof reserves)[number]
export const fullPapers = ['N1', ...reserves] as const
export const isFull = (id: string): id is (typeof fullPapers)[number] => id === 'N1' || isReserve(id)
export const isReserve = (id: string): id is Reserve => id === 'N1B' || id === 'N1C'
export const formName = (id: string) => 'N1 ' + (id === 'N1' ? 'A' : id.slice(-1)) + ' 卷'
// Index and answers can change in the same block. A new sitting, a break,
// or a new deadline must invalidate callbacks queued by another tab.
export function blockKey(s: Sitting | undefined) {
  if (!s) return null
  const id = [s.id, s.start, s.seed, s.stage, s.break, s.deadline, s.track ?? ''].join('/')
  return s.weekly ? id + '/' + s.weekly : id
}
export function matchesPaper(id: string, sitting: Sitting) {
  const counts = choiceCounts[id]
  const size = isFull(id) ? 101 : counts?.length
  return (
    sitting.id === id &&
    sitting.answers.length === size &&
    sitting.seconds.length === size &&
    sitting.answers.every((n, i) => Number.isInteger(n) && n >= -1 && n < (counts?.[i] ?? 4)) &&
    sitting.seconds.every((n) => Number.isFinite(n) && n >= 0)
  )
}
export function firstPaper(s: Pick<Profile, 'scores'>, id: string) {
  // Never promote a retry to an unseen sitting if the original was damaged.
  const first = s.scores.findLast((c) => c.id === id)
  return first && matchesPaper(id, first.sitting) ? first : undefined
}
export function playedThrough(s: Sitting) {
  if (!isFull(s.id)) return 0
  return new Set(s.played.filter((i) => i >= 71 && i < 101)).size
}
// The new clock contains the same questions but its playback windows moved.
// Only apply this check to open seats. Keep past scores as originally recorded.
export function changedClock(s: Sitting, track: string | undefined) {
  return isFull(s.id) && s.timed && !s.break && s.stage === 1 && !!track && s.track !== track
}
export function independentPaper(s: Sitting) {
  return (
    isFull(s.id) &&
    s.timed &&
    s.stage === 1 &&
    !s.trackChanged &&
    !s.break &&
    matchesPaper(s.id, s) &&
    s.answers.every((n) => n >= 0) &&
    playedThrough(s) === 30
  )
}
export function recordingKeys(q: Question, order = q.answers.map((_, i) => i)): string[] {
  if (q.bank === '听力' && q.id === 'weekly-' + q.day) return ['weekly:' + q.day]
  // A lesson question is printed on the screen and can be in Chinese.
  // Its audio consists of the original dialogue, without a spoken prompt.
  if (q.day && q.bank === '听力') return q.material.split('\n')
  const specific = /^N1[BC]-\d+$/.test(q.id)
  const script = q.material.split('\n').map((text, i) => (specific ? q.id + ':line:' + i : text))
  if (q.type !== '即时应答') script.push(specific ? q.id + ':prompt' : q.prompt)
  if (spokenOptions(q)) {
    // A reply also occurs in the third lesson. All responses to this
    // prompt use mao, including the shared line, in any shuffled order.
    const response = (i: number) => {
      if (specific) return q.id + ':choice:' + i
      if (q.id === 'N5-67') return takeKey(q.answers[i], 1, 'mao')
      return q.answers[i]
    }
    script.push(...order.map(response))
  }
  return script
}

// Device playback ranges are evidence of playback, not proof of attention.
// Allow only the short sampling gap at each edge of a continuous recording.
export type PlaybackSlot = {
  index: number
  begin: number
  answer: number
  end: number
  preview?: number
  resume?: number
}
export function coveredSlots(
  slots: PlaybackSlot[],
  played: Pick<TimeRanges, 'length' | 'start' | 'end'>,
  credited: number[],
) {
  const known = new Set(credited)
  const fresh: number[] = []
  for (const slot of slots) {
    if (known.has(slot.index)) continue
    if (slot.index === 100 && !known.has(99)) continue
    const start = slot.resume ?? slot.begin
    const length = slot.answer - start
    if (length <= 0) continue
    const tolerance = Math.min(0.45, 0.04 * length)
    for (let i = 0; i < played.length; i++) {
      const gap = Math.max(0, played.start(i) - start) + Math.max(0, slot.answer - played.end(i))
      if (gap > tolerance) continue
      known.add(slot.index)
      fresh.push(slot.index)
      break
    }
  }
  return fresh
}
