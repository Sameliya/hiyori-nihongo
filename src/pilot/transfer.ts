import { readRecord } from '../lib/domains'
import { resume, sessionKey } from '../adventure/session'
import type { Profile } from '../lib/profile'
import { slips } from './slips'
import { transferDay, type TransferBook } from './schema'

export const week = 7 * 24 * 60 * 60 * 1000
export type Learner = Pick<Profile, 'drafts' | 'domains'> & { transfer?: TransferBook }
export function station(p: Learner, day: number) {
  const stop = { day, steps: 4 as const, title: '', task: '' }
  const raw = readRecord(p, sessionKey(stop))
  if (!raw) return null
  return resume(stop, raw, 0)
}
export function clearedAt(p: Learner, day: number) {
  const session = station(p, day)
  // Legacy clears without a trustworthy time must not appear as delayed tests.
  // The next completed replay supplies a conservative anchor in that case.
  if (!session?.firstRun) return undefined
  const at = session.firstAt || (session.history.length === 4 ? session.updated : undefined)
  return at && Number.isSafeInteger(at) && at <= 8640000000000000 - week ? at : undefined
}
export function transferPlan(p: Learner, now: number) {
  const inbox = slips.map((slip) => {
    const start = clearedAt(p, slip.day)
    const due = start ? start + week : undefined
    const row = p.transfer?.[slip.day]
    return { slip, due, row, open: due !== undefined && due <= now }
  })
  const pending = inbox
    .filter((r) => r.open && !r.row?.first)
    .sort((a, b) => (a.row?.shown ?? Infinity) - (b.row?.shown ?? Infinity) || a.due! - b.due!)
  const done = inbox.filter((r) => r.open && r.row?.first)
  const next = Math.min(...inbox.map((row) => (!row.open && row.due ? row.due : Infinity)))
  return { inbox, pending, done, next }
}
export type TransferAction = { type: 'open' } | { type: 'hint' } | { type: 'submit'; pick: number }
// Invoke only inside the origin-wide profile lock. Opening and assistance are
// stored before they can be shown. A stale tab can never overwrite a first answer.
export function applyTransfer(p: Learner, day: number, action: TransferAction, now = Date.now()) {
  const at = clearedAt(p, day)
  if (
    !at ||
    !transferDay.safeParse(String(day)).success ||
    !Number.isSafeInteger(day) ||
    !Number.isSafeInteger(now) ||
    now > 8640000000000000 ||
    now - at < week
  )
    return false
  const prev = p.transfer?.[day]
  if (action.type === 'open') {
    if (prev) return false
    p.transfer ??= {}
    p.transfer[day] = { shown: now, hint: false }
    return true
  }
  if (!prev || prev.first || prev.shown > now || prev.shown < at + week) return false
  if (action.type === 'hint') {
    if (prev.hint) return false
    prev.hint = true
    return true
  }
  if (!Number.isInteger(action.pick) || action.pick < 0 || action.pick > 3) return false
  prev.first = { at: now, pick: action.pick }
  return true
}
