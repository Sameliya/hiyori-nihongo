import { z } from 'zod'
import { transferDay } from './schema'
import { autoSchema, pause, meter, windows, minute, dayMinutes, type Upload } from './records'
import { station, week, type Learner } from './transfer'

export const rooms = [
  'journal',
  'map',
  'adventure',
  'letters',
  'finale',
  'keepsakes',
  'photos',
  'today',
  'transfer',
  'recall',
  'office',
  'press',
  'typecase',
  'duty',
  'lesson',
  'review',
  'kana',
  'practice',
  'departure',
  'advanced',
  'trial',
  'edition',
  'exam',
  'readiness',
  'revisit',
  'subject',
] as const
const room = z.enum(rooms)
export type Room = z.infer<typeof room>
const aliases: Record<string, Room> = {
  postmap: 'map',
  starter: 'kana',
  check: 'lesson',
  result: 'exam',
  contrast: 'subject',
  'sound-laws': 'subject',
}
export function areaOf(route: string): Room | null {
  const slug = route.replace(/^#?\/?/, '').split('/')[0] || 'journal'
  if (Object.hasOwn(aliases, slug)) return aliases[slug]
  return rooms.find((r) => r === slug) ?? null
}

const limit = 30
const count = z.int().nonnegative()
const age = count.max(limit - 1)
const unique = <T>(list: T[]) => new Set(list).size === list.length
const group = z.enum(['beginner', 'advanced', 'other'])
export type Group = z.infer<typeof group>

const visit = z
  .strictObject({
    day: age,
    active: z.boolean(),
    last: room,
    areas: z.array(room).min(1).max(rooms.length).refine(unique),
  })
  .refine((v) => v.areas.includes(v.last))

const firstStation = z
  .strictObject({
    fresh: z.boolean(),
    step: count.max(4),
    heard: z.boolean(),
    finished: z.boolean(),
    independent: z.boolean(),
  })
  .refine(
    (v) =>
      (v.fresh || (!v.step && !v.heard && !v.finished && !v.independent)) &&
      (!v.finished || v.step === 4) &&
      (!v.heard || v.step >= 3) &&
      (!v.independent || (v.finished && v.heard)),
  )

const base = {
  format: z.literal('hiyori.pilot.1'),
  // Newly random on every opt-in, only for deduplicating repeated exports.
  sample: z.uuidv4(),
  group,
  version: count,
  first: firstStation,
  days: z
    .array(visit)
    .max(limit)
    .refine((rows) => unique(rows.map((r) => r.day))),
  responses: z.record(transferDay, z.strictObject({ correct: z.boolean(), assisted: z.boolean() })),
}
const item = z.int().min(1).max(11)
const items = z.array(item).max(11).refine(unique)
const instant = z.int().positive().max(8640000000000000)
const publicReport = z.strictObject({ ...base, closedDays: count.max(limit), available: items })
export const reportSchema = publicReport.refine(
  (r) =>
    r.days.every((day) => day.day <= r.closedDays) &&
    Object.keys(r.responses).every((key) => r.available.includes(Number(key))) &&
    (!r.available.length || r.closedDays >= 6) &&
    (!r.first.finished || r.days.some((d) => d.day === 0 && d.active)),
)
export type Report = z.infer<typeof reportSchema>

// Calendar, exercise times and pre-existing progress never leave local storage.
export const localSchema = z.strictObject({
  ...base,
  joined: instant,
  zone: z.string().min(1).max(80),
  omit: items,
  learnt: z.record(transferDay, instant),
  upload: autoSchema.optional(),
})
export type Pilot = z.infer<typeof localSchema>

const calendars = new Map<string, Intl.DateTimeFormat>()
function dayOf(at: number, zone: string) {
  let fmt = calendars.get(zone)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    calendars.clear()
    calendars.set(zone, fmt)
  }
  const parts = Object.fromEntries(
    fmt.formatToParts(new Date(at)).map(({ type, value }) => [type, Number(value)]),
  )
  return Date.UTC(parts.year, parts.month - 1, parts.day) / 86400000
}

// Stick to the time zone at enrollment even when the user travels. DST may
// change the length of a calendar day, not the 168 h memory interval.
export function since(p: Pilot, now: number) {
  return dayOf(now, p.zone) - dayOf(p.joined, p.zone)
}

export function enroll(p: Learner, group: Group, now: number, zone: string, sample: string): Pilot {
  dayOf(now, zone)
  const omit = Array.from({ length: 11 }, (_, i) => i + 1).filter((d) => station(p, d) || p.transfer?.[d])
  return localSchema.parse({
    format: 'hiyori.pilot.1',
    group,
    joined: now,
    zone,
    sample,
    version: 0,
    days: [],
    responses: {},
    learnt: {},
    omit,
    first: { fresh: !omit.includes(1), step: 0, heard: false, finished: false, independent: false },
  })
}

// A cloud download or JSON import is not a local first encounter. Keep
// enrollment and already observed evidence, including the original denominator.
// Suppress inherited stations and their delayed follow-up on this installation.
export function excludeImported(p: Pilot, before: Learner, after: Learner) {
  for (let day = 1; day <= 11; day++) {
    if (p.omit.includes(day) || p.learnt[day]) continue
    const trip = station(after, day)
    if (
      (trip && JSON.stringify(trip) !== JSON.stringify(station(before, day))) ||
      (after.transfer?.[day] && !before.transfer?.[day])
    )
      p.omit.push(day)
  }
}
function touch(p: Pilot, day: number, area: Room, active: boolean) {
  let v = p.days.find((d) => d.day === day)
  if (!v) {
    v = { day, areas: [area], last: area, active }
    p.days.push(v)
  }
  if (!v.areas.includes(area)) v.areas.push(area)
  if (active) v.active = true
  v.last = area
}

// Only typed counters, booleans and fixed enum codes survive. Never persist a
// URL, a content string, a learner's answer, a name or the learner's profile.
export function observe(p: Pilot, learner: Learner, route: string, active: boolean, now: number) {
  const n = since(p, now)
  const area = areaOf(route)
  if (!area || n < 0 || n >= limit || now < p.joined) return
  if (p.upload) pause(p.upload, now)
  touch(p, n, area, active)
  if (area !== 'adventure') return
  const match = /^#?\/?adventure\/([1-9]|1[01])$/.exec(route)
  const day = Number(match?.[1])
  if (!match || p.omit.includes(day)) return
  const trip = station(learner, day)
  if (p.upload) meter(p.upload, day, trip, now)
  if (trip?.firstRun && trip.firstAt && trip.firstAt >= p.joined && trip.firstAt <= now) {
    p.learnt[day] ??= trip.firstAt
  }
  if (n !== 0 || day !== 1 || !p.first.fresh || p.first.finished) return
  const sequence = trip?.firstRun ?? [...(trip?.history ?? []), trip?.current]
  const step = Math.min(4, sequence.length)
  p.first.step = Math.max(p.first.step, step)
  const heard = !!sequence[0]?.voices?.every((count) => count > 0) && !!sequence[2]?.plays
  p.first.heard ||= heard
  if (trip?.firstRun && p.learnt[1]) {
    p.first.finished = true
    p.first.independent = heard && trip.firstRun.every((a) => !a.hint && !a.misses && !a.transcript)
    touch(p, 0, area, true)
  }
}

export function eligible(p: Pilot, key: string, at: number) {
  const anchor = p.learnt[key]
  return (
    transferDay.safeParse(key).success &&
    Number.isSafeInteger(anchor) &&
    anchor >= p.joined &&
    at - anchor >= week &&
    since(p, at) < limit &&
    !p.omit.includes(Number(key))
  )
}
export function markTransfer(
  p: Pilot,
  key: string,
  correct: boolean,
  assisted: boolean,
  now: number,
  shown = now,
) {
  if (!eligible(p, key, now) || !eligible(p, key, shown) || shown > now || p.responses[key]) return false
  p.responses[key] = { correct, assisted }
  touch(p, since(p, now), 'transfer', true)
  return true
}

export function exportReport(p: Pilot, now: number): Report {
  const closedDays = Math.min(limit, Math.max(0, since(p, now)))
  // Freeze eligibility at the end of D29. A late export cannot add extra
  // weeks of unanswered items after the consent window closed.
  const available = Object.entries(p.learnt)
    .filter(([key, at]) => at + week <= now && eligible(p, key, at + week))
    .map(([key]) => Number(key))
    .sort((a, b) => a - b)
  return reportSchema.parse({
    format: p.format,
    sample: p.sample,
    version: p.version,
    group: p.group,
    closedDays,
    first: p.first,
    days: p.days,
    available,
    responses: p.responses,
  })
}

// Determine the next local midnights once at enrollment. Only relative
// minutes go on the wire. No time zone identifier or absolute timestamp does.
export function optIn(p: Pilot, credentials: Pick<Upload, 'id' | 'write' | 'erase'>) {
  if (p.upload || p.version || p.days.length || Object.keys(p.learnt).length)
    throw Error('需要全新的自动回传记录。')
  const cutoffs = windows.map((index) => {
    let low = 0,
      high = (index + 1) * dayMinutes
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2)
      if (since(p, p.joined + mid * minute) < index) low = mid
      else high = mid
    }
    return high
  })
  p.upload = autoSchema.parse({ ...credentials, cutoffs, steps: [], ack: 0, failures: 0, retryAt: 0 })
}

export function expiresAt(p: Pilot, grace: number) {
  return p.upload ? p.joined + (p.upload.cutoffs[4] + grace * dayMinutes) * minute : Infinity
}

export function wireReport(p: Pilot, now: number) {
  const u = p.upload
  if (!u || p.version < 1 || now < p.joined || now >= expiresAt(p, 7)) return
  const report = exportReport(p, now)
  const due = Object.fromEntries(
    Object.entries(p.learnt)
      .filter(([key, at]) => eligible(p, key, at + week))
      .map(([key, at]) => [key, Math.ceil((at + week - p.joined) / minute)]),
  )
  return {
    format: 'hiyori.auto.1',
    id: u.id,
    revision: report.version,
    elapsed: Math.floor((now - p.joined) / minute),
    cutoffs: u.cutoffs,
    group: report.group,
    first: report.first,
    days: report.days,
    due,
    steps: u.steps.map(({ elapsed, ...fields }) => ({ ...fields, seconds: Math.round(elapsed / 1000) })),
    responses: report.responses,
  }
}
export type WireReport = NonNullable<ReturnType<typeof wireReport>>
