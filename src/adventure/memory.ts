import { z } from 'zod'
import type { Echo } from '../../content/journey/types'
import { logEvent, type Profile } from '../lib/profile'
import { normalize } from '../lib/japanese'
import { advance, resume, sessionKey, type Action, type Session, type Task } from './session'
import { currentStop, type Stop } from './route'
import { taskFor } from './scenes'
import { echoAnswer } from './readings'
import type { Course } from '../lib/course'

const hour = 3600000
export const memoryKey = (day: number) => 'recall:v1:' + day
const natural = z.int().nonnegative()
const stamp = z.object({
  at: natural,
  count: natural.max(100),
  // First response on a new passage is kept even when a later retry succeeds.
  first: z.string().min(1).max(64),
  firstAt: natural,
  firstHit: z.boolean(),
  last: z.string().min(1).max(64),
  tries: natural.max(999).min(1),
  hit: z.boolean(),
  closed: z.boolean(),
  closedAt: natural.optional(),
  interval: natural.optional(),
  corrected: z.boolean(),
})
export type Stamp = z.infer<typeof stamp>
const record = z.array(stamp).max(2)
export type Recall = {
  day: number
  index: 0 | 1
  stage: 'pending' | 'report' | 'waiting' | 'passed'
  readyAt: number
  stations: number
  earliest: number
  stamps: Stamp[]
  firstAt: number
  missed: boolean
}
export function readStamps(raw: string | undefined): Stamp[] {
  if (!raw) return []
  try {
    const cards = record.parse(JSON.parse(raw))
    if (cards.length === 2 && (!cards[0].hit || !cards[0].closed)) return []
    return cards
  } catch {
    return []
  }
}
type Diary = Pick<Profile, 'drafts'>
export function nowPlaying(day: number, p: Diary) {
  const stop = { day, steps: 4 as const, title: '', task: '' }
  const raw = p.drafts[sessionKey(stop)]
  return raw ? resume(stop, raw, 0) : null
}
export function passport(p: Diary) {
  const all = new Map<number, Session>()
  for (let day = 1; day <= 100; day++) {
    const s = nowPlaying(day, p)
    if (s) all.set(day, s)
  }
  const count = [...all.values()].filter((s) => s.firstRun).length
  return { all, count }
}
export function recallFor(
  p: Diary,
  day: number,
  s: Session,
  count: number,
  now = Date.now(),
): Recall | null {
  if (!s.firstRun) return null
  const stamps = readStamps(p.drafts[memoryKey(day)])
  const prior = stamps.at(-1)
  const firstAt = s.firstAt ?? 0
  const missed = s.firstRun.some((a) => a.misses > 0)
  const assisted = missed || s.firstRun.some((a) => a.hint || a.transcript)
  const completed = stamps.length === 2 && prior?.hit && prior.closed
  const open = prior && !prior.closed
  const index = !open && prior?.hit ? 1 : stamps.length === 2 ? 1 : 0
  // A fast journey can bring a task forward. A same-day response never counts
  // as a delayed observation on the report, no matter how many stops were cleared.
  const hours = prior?.hit ? 144 : 24
  const wait = prior?.hit ? 5 : prior || assisted ? 1 : 2
  const start = Math.max(prior?.closedAt ?? prior?.at ?? 0, s.updated ?? firstAt)
  const earliest = prior ? start + 24 * hour : 0
  const readyAt = start ? start + hours * hour : 0
  const stations = Math.max(0, (prior?.count ?? s.cleared ?? count) + wait - count)
  const stage = completed
    ? 'passed'
    : open
      ? 'report'
      : now >= readyAt || (!stations && now >= earliest)
        ? 'pending'
        : 'waiting'
  return {
    day,
    index,
    stage,
    readyAt: !stations ? earliest : readyAt,
    earliest,
    stations,
    stamps,
    firstAt,
    missed,
  }
}
export function recalls(p: Diary, now = Date.now()) {
  const { all, count } = passport(p)
  const cards: Recall[] = []
  for (const [day, s] of all) {
    const item = recallFor(p, day, s, count, now)
    if (item) cards.push(item)
  }
  const pending = cards
    .filter((c) => c.stage === 'pending' || c.stage === 'report')
    .sort(
      (a, b) =>
        Number(b.stage === 'report') - Number(a.stage === 'report') ||
        Number(b.missed) - Number(a.missed) ||
        a.readyAt - b.readyAt ||
        a.day - b.day,
    )
  const waiting = cards
    .filter((c) => c.stage === 'waiting')
    .sort((a, b) => a.readyAt - b.readyAt || a.day - b.day)
  const completed = cards.filter((c) => c.stage === 'passed').length
  const delayed = cards.flatMap((c) => c.stamps.filter((t) => heardAgain(t, c.firstAt)))
  return { all, count, cards, pending, waiting, completed, delayed }
}

export const recallPath = (source?: number) => 'recall' + (source ? '/' + source : '')
export const heardAgain = (t: Stamp, since: number) =>
  (t.interval ?? (since > 0 ? t.firstAt - since : 0)) >= 24 * hour
export const matches = (q: Echo, value: string) => echoAnswer(q, value) !== undefined
export type Mark = { kind: 'respond' | 'fix'; text: string } | { kind: 'close' }
export function assess(
  p: Profile,
  d: Course,
  priorRaw: string | undefined,
  which: number,
  action: Mark,
  at = Date.now(),
) {
  const day = d.day
  if (!Number.isSafeInteger(at) || at < 0 || at > 253402300799999 - 144 * hour) return false
  const key = memoryKey(day)
  if (p.drafts[key] !== priorRaw) return false
  const { all, count } = passport(p)
  const session = all.get(day)
  if (!session) return false
  const card = recallFor(p, day, session, count, at)
  const q = (d.trip?.echoes ?? d.echoes)?.[which]
  if (!card || card.index !== which || !q) return false
  const stamps = card.stamps,
    prior = stamps[which]
  if (action.kind === 'close') {
    if (card.stage !== 'report' || !prior) return false
    stamps[which] = { ...prior, closed: true, closedAt: Math.max(at, prior.at) }
  } else {
    const value = action.text.trim()
    if (
      !normalize(value) ||
      value.length > 64 ||
      (action.kind === 'respond' && q.distractors && ![q.accept[0], ...q.distractors].includes(value))
    )
      return false
    const hit = matches(q, value)
    if (action.kind === 'fix') {
      if (card.stage !== 'report' || !prior || prior.hit || prior.corrected || !hit) return false
      stamps[which] = { ...prior, corrected: true }
    } else {
      if (card.stage !== 'pending') return false
      stamps[which] = {
        first: prior?.first ?? value,
        interval: prior
          ? (prior.interval ?? (card.firstAt > 0 ? Math.max(0, prior.firstAt - card.firstAt) : 0))
          : session.firstAt
            ? Math.max(
                0,
                at -
                  Math.max(
                    session.updated ?? session.firstAt,
                    stamps[which - 1]?.closedAt ?? stamps[which - 1]?.at ?? 0,
                  ),
              )
            : 0,
        firstAt: prior?.firstAt ?? at,
        firstHit: prior?.firstHit ?? hit,
        last: value,
        at,
        count,
        tries: Math.min(999, (prior?.tries ?? 0) + 1),
        hit,
        closed: false,
        corrected: false,
      }
      // The challenge and the FSRS queue are separate. Nothing here grades a saved card.
      logEvent(p, 'recall:' + day + ':' + which, '语法', hit, 4, day, '过关', 0, at)
    }
  }
  p.drafts[key] = JSON.stringify(stamps)
  return true
}

export function perform(
  p: Profile,
  station: Stop,
  course: Course,
  s: Session,
  seen: string | undefined,
  action: Action,
  at = Date.now(),
) {
  const key = sessionKey(station)
  const raw = p.drafts[key]
  const active = resume(station, raw, s.seed)
  // An audio completion may coincide with a hint, but a stale board must never
  // submit a newer set of pieces from a different window.
  if (active.seed !== s.seed || active.history.length !== s.history.length) return false
  if (raw !== seen && action.type !== 'voice' && action.type !== 'heard') return false
  const task: Task | undefined = taskFor(station, course, active)
  const next = advance(station, active, task, action)
  if (next === active) return false
  next.updated = at
  if (next.firstRun && !active.firstRun) {
    next.firstAt = at
    next.cleared = Math.min(100, passport(p).count + 1)
    logEvent(p, 'adventure:' + station.day, '听力', true, 10, station.day, '过关', 0, at)
  }
  p.drafts[key] = JSON.stringify(next)
  p.drafts[currentStop] = String(station.day)
  return true
}
