import { z } from 'zod'
import type { Session } from '../adventure/session'

export const minute = 60_000
export const dayMinutes = 24 * 60
export const resendLimit = 5
export const windows = [1, 2, 8, 15, 30] as const
const token = z.string().regex(/^[a-f0-9]{64}$/)
const natural = z.int().nonnegative()
const position = { station: z.int().min(1).max(11), step: z.int().min(1).max(4) }
const attempt = z.strictObject({
  ...position,
  elapsed: natural.max(1_800_000),
  replays: natural.max(99),
  misses: natural.max(99),
  transcript: z.boolean(),
  hint: z.boolean(),
  played: z.boolean(),
  done: z.boolean(),
})
const retry = { failures: natural.max(resendLimit), retryAt: natural }
export const deleteSchema = z.strictObject({ erase: token, expires: natural, ...retry })
export type PendingDelete = z.infer<typeof deleteSchema>

export const autoSchema = z.strictObject({
  id: token,
  write: token,
  erase: token,
  cutoffs: z.array(natural.max(31 * dayMinutes)).length(windows.length),
  ack: natural,
  ...retry,
  steps: z.array(attempt).max(44),
  clock: z.strictObject({ ...position, at: natural }).optional(),
})
export type Upload = z.infer<typeof autoSchema>

function randomSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
}
export async function issue() {
  const erase = randomSecret()
  // Registrations are addressed by the digest of their erasure capability.
  // Retaining only the erasure secret can never authorize another update.
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(erase))
  const id = Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
  return { id, erase, write: randomSecret() }
}

// Charge only consecutive visible intervals; do not count time spent with the
// lid closed, stale tabs, or time after the learner has finished this step.
export function pause(u: Upload, now: number) {
  const before = u.clock
  if (!before) return
  delete u.clock
  const delta = now - before.at
  if (delta < 0 || delta > 30000) return
  const row = u.steps.find((s) => s.station === before.station && s.step === before.step)
  if (row && !row.done) row.elapsed = Math.min(1_800_000, row.elapsed + delta)
}
export function meter(u: Upload, day: number, s: Session | null, now: number) {
  const attempts = s?.firstRun ?? [...(s?.history ?? []), s?.current]
  for (const [i, a] of attempts.entries()) {
    if (i >= 4) break
    const step = i + 1
    let row = u.steps.find((r) => r.station === day && r.step === step)
    if (!row) {
      row = {
        station: day,
        step,
        elapsed: 0,
        replays: 0,
        misses: 0,
        transcript: false,
        hint: false,
        played: false,
        done: false,
      }
      u.steps.push(row)
    }
    if (row.done) continue
    if (a) {
      const repeats = a.voices
        ? a.voices.reduce((total, n) => total + Math.max(0, n - 1), 0)
        : Math.max(0, a.plays - 1)
      row.replays = Math.min(99, Math.max(row.replays, repeats))
      row.misses = Math.min(99, Math.max(row.misses, a.misses))
      row.transcript ||= a.transcript
      row.hint ||= a.hint
      row.played ||= a.plays > 0
      row.done ||= !!s?.firstRun || i < (s?.history.length ?? 0)
    }
    if (!row.done && row.elapsed < 1_800_000) u.clock = { station: day, step, at: now }
  }
}
