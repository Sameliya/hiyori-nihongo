import { z } from 'zod'

export const interval = 86_400_000
export const lastTime = 253402300799999 - 36500 * interval
export type TransferPhase = 'tomorrow' | 'week'
export type CheckpointPhase = 'check' | TransferPhase

const count = z.int().nonnegative()
const time = count.max(lastTime)
const choice = count.max(2)
const answers = z.tuple([choice, choice, choice])
const flag = z.boolean()
const audio = {
  plays: count.max(9999),
  heard: flag,
  verified: flag,
  script: flag,
}
type Exposure = { plays: number; heard: boolean; verified: boolean; script: boolean }
const validAudio = (a: Exposure) => (!a.heard || a.plays > 0) && (!a.verified || a.heard)

const sheet = z
  .strictObject({
    openedAt: time,
    round: count.positive(),
    // Choices are stored by content index, never by position on the screen.
    locked: z.array(choice).max(2),
    pencil: choice.optional(),
    token: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,80}$/)
      .optional(),
    ...audio,
  })
  .refine((a) => {
    if (!validAudio(a) || (a.token !== undefined && (!a.plays || a.script))) return false
    if (a.locked.length < 2) return !a.plays && !a.script
    if (a.token && a.heard && a.plays === 1) return false
    if (a.plays && !a.token && !a.heard && !a.script) return false
    return a.pencil === undefined || a.heard || a.script
  })
const report = z
  .strictObject({
    at: time,
    round: count.positive(),
    answers,
    hits: z.tuple([flag, flag, flag]),
    ...audio,
  })
  .refine((r) => validAudio(r) && (r.heard || r.script))
const fact = z.strictObject({ at: time, choice, hit: flag })
const transfer = z.strictObject({
  attempts: count.max(100_000),
  pencil: choice.optional(),
  first: fact.optional(),
  latest: fact.optional(),
})
export type Transfer = z.infer<typeof transfer>
export type Sheet = z.infer<typeof sheet>
export type Report = z.infer<typeof report>
export const latest = (test?: Transfer) => test?.latest ?? test?.first
function validTransfer(t: Transfer, from: number, end: number) {
  if (t.attempts === 0) return t.pencil !== undefined && !t.first && !t.latest && end >= from
  if (!t.first || t.first.at < from || t.first.at > end) return false
  if (t.attempts === 1 && t.latest) return false
  if (
    t.attempts > 1 &&
    (!t.latest ||
      t.first.hit ||
      t.latest.at > end ||
      t.latest.at < t.first.at + (t.attempts - 1) * interval)
  )
    return false
  const recent = latest(t)!
  return t.pencil === undefined || (!recent.hit && end >= recent.at + interval)
}

const listenMoves = (a: Exposure) => a.plays + Number(a.script) + Number(a.heard)
const transferMoves = (t?: Transfer) => (t ? 2 * t.attempts + Number(t.pencil !== undefined) : 0)

const state = z
  .strictObject({
    day: count.min(1).max(100),
    revision: count.positive(),
    updatedAt: time,
    active: sheet.optional(),
    first: report.optional(),
    repaired: z.array(choice).max(3),
    repairPick: choice.optional(),
    rejected: choice.optional(),
    passedAt: time.optional(),
    practice: report.optional(),
    tomorrow: transfer.optional(),
    week: transfer.optional(),
  })
  .refine((r) => {
    const { active, first, updatedAt, passedAt, practice, tomorrow, week } = r
    if (active && active.openedAt > updatedAt) return false
    // The shortest legal history has a pick and a confirmation per item.
    // Earlier practice sheets are discarded, but each took at least eight
    // actions (start, six answers/confirmations and a choice of audio mode).
    let minimum = transferMoves(tomorrow) + transferMoves(week)
    if (active)
      minimum +=
        Number(!!first) +
        2 * active.locked.length +
        Number(active.pencil !== undefined) +
        listenMoves(active)
    if (first)
      minimum +=
        6 +
        listenMoves(first) +
        r.repaired.length * 2 +
        Number(r.repairPick !== undefined) +
        2 * Number(r.rejected !== undefined)
    if (practice) minimum += 8 * (practice.round - 2) + 7 + listenMoves(practice)
    if (r.revision < minimum || !minimum || (r.rejected !== undefined && r.rejected === r.repairPick))
      return false
    if (!first)
      return (
        !!active &&
        active.round === 1 &&
        passedAt === undefined &&
        !r.repaired.length &&
        r.repairPick === undefined &&
        r.rejected === undefined &&
        !practice &&
        !tomorrow &&
        !week
      )
    if (first.round !== 1 || first.at > updatedAt || new Set(r.repaired).size !== r.repaired.length)
      return false
    const missed = first.hits.flatMap((hit, i) => (hit ? [] : [i]))
    if (!r.repaired.every((n, i) => missed[i] === n)) return false
    const complete = r.repaired.length === missed.length
    if (!complete) return passedAt === undefined && !active && !practice && !tomorrow && !week
    if (
      r.repairPick !== undefined ||
      r.rejected !== undefined ||
      passedAt === undefined ||
      passedAt < first.at ||
      passedAt > updatedAt ||
      (!missed.length && passedAt !== first.at)
    )
      return false
    if (practice && (practice.at < passedAt || practice.at > updatedAt || practice.round < 2))
      return false
    if (
      active &&
      (active.openedAt < (practice?.at ?? passedAt) || active.round !== (practice?.round ?? 1) + 1)
    )
      return false
    if (tomorrow && !validTransfer(tomorrow, passedAt + interval, updatedAt)) return false
    const d1 = latest(tomorrow)
    return (
      !week ||
      (!!d1?.hit && validTransfer(week, Math.max(passedAt + 7 * interval, d1.at + interval), updatedAt))
    )
  })
export type CheckpointState = z.infer<typeof state>
export const checkpointsSchema = z
  .record(z.string().regex(/^(?:[1-9]\d?|100)$/), state)
  .refine((rows) => Object.entries(rows).every(([day, row]) => row.day === Number(day)))
export type Checkpoints = z.infer<typeof checkpointsSchema>
