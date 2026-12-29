// The wire format is deliberately smaller than a learner's backup. Keep
// this allowlist independent of client-side parsing. Tests compare both ends.
import { z } from 'zod'
export const areas = [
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
]
const area = z.enum(areas)
const flag = z.boolean()
const count = (max) => z.int().min(0).max(max)
const item = z.string().regex(/^(?:[1-9]|1[01])$/)
const unique = (rows) => new Set(rows).size === rows.length
const first = z
  .strictObject({
    fresh: flag,
    step: count(4),
    heard: flag,
    finished: flag,
    independent: flag,
  })
  .refine(
    (v) =>
      (v.fresh || (!v.step && !v.heard && !v.finished && !v.independent)) &&
      (!v.heard || v.step >= 3) &&
      (!v.finished || v.step === 4) &&
      (!v.independent || (v.finished && v.heard)),
  )
const daily = z
  .strictObject({
    day: count(29),
    active: flag,
    last: area,
    areas: z.array(area).min(1).max(areas.length).refine(unique),
  })
  .refine((v) => v.areas.includes(v.last))
const step = z.strictObject({
  station: z.int().min(1).max(11),
  step: z.int().min(1).max(4),
  seconds: count(1800),
  replays: count(99),
  misses: count(99),
  transcript: flag,
  hint: flag,
  played: flag,
  done: flag,
})
const answer = z.strictObject({ correct: flag, assisted: flag })
const day = 24 * 60
const intervals = [0, 1, 6, 7, 15]
const cutoffs = z
  .array(
    z
      .int()
      .min(1)
      .max(31 * day),
  )
  .length(5)
  .refine((arr) =>
    arr.every((n, i) =>
      i === 0 ? n <= day + 120 : Math.abs(n - arr[i - 1] - intervals[i] * day) <= 120,
    ),
  )
const sameSlot = (a, b) => a.station === b.station && a.step === b.step
export const uploadSchema = z
  .strictObject({
    format: z.literal('hiyori.auto.1'),
    id: z.string().regex(/^[0-9a-f]{64}$/),
    revision: z.int().min(1).max(2_000_000_000),
    elapsed: count(38 * day),
    cutoffs,
    group: z.enum(['beginner', 'advanced', 'other']),
    first,
    days: z
      .array(daily)
      .max(30)
      .refine((rows) => unique(rows.map((row) => row.day))),
    steps: z
      .array(step)
      .max(44)
      .refine((rows) => unique(rows.map((row) => row.station * 10 + row.step))),
    due: z.record(
      item,
      z
        .int()
        .min(7 * day)
        .max(31 * day),
    ),
    responses: z.record(item, answer),
  })
  .refine((r) => {
    if (r.elapsed >= r.cutoffs[4] + 7 * day) return false
    const firstDay = r.days.find((v) => v.day === 0)
    if (
      r.first.step &&
      (!firstDay?.areas.includes('adventure') ||
        !r.steps.some((v) => v.station === 1 && v.step === r.first.step))
    )
      return false
    if (
      r.first.finished &&
      (!firstDay?.active || !r.steps.some((v) => v.station === 1 && v.step === 4 && v.done))
    )
      return false
    if (!r.first.fresh && r.steps.some((v) => v.station === 1)) return false
    // Enrollment may precede the first visit. An empty registration is valid.
    for (const row of r.days) {
      if (row.day === 0) continue
      const lower =
        row.day === 1
          ? r.cutoffs[0]
          : row.day === 2
            ? r.cutoffs[1]
            : row.day === 8
              ? r.cutoffs[2]
              : row.day === 15
                ? r.cutoffs[3]
                : r.cutoffs[0] + (row.day - 1) * day - 120
      if (r.elapsed + 1 < lower) return false
    }
    for (const s of r.steps) {
      if (
        s.step > 1 &&
        !r.steps.some((prev) => prev.station === s.station && prev.step === s.step - 1 && prev.done)
      )
        return false
    }
    for (const [key, due] of Object.entries(r.due)) {
      if (
        due > r.elapsed + 7 * day + 1 ||
        due > r.cutoffs[4] ||
        !r.steps.some((s) => s.station === Number(key) && s.step === 4 && s.done)
      )
        return false
    }
    return Object.keys(r.responses).every(
      (key) => Object.hasOwn(r.due, key) && r.due[key] <= r.elapsed + 1,
    )
  })
export function follows(before, after) {
  if (
    before.group !== after.group ||
    before.first.fresh !== after.first.fresh ||
    before.elapsed > after.elapsed ||
    before.first.step > after.first.step ||
    !before.cutoffs.every((n, i) => after.cutoffs[i] === n)
  )
    return false
  for (const field of ['heard', 'finished', 'independent']) {
    if (before.first[field] && !after.first[field]) return false
  }
  if (before.first.finished && JSON.stringify(before.first) !== JSON.stringify(after.first)) return false
  for (const prev of before.days) {
    const day = after.days.find((d) => d.day === prev.day)
    if (!day || (prev.active && !day.active) || !prev.areas.every((a) => day.areas.includes(a)))
      return false
  }
  for (const prev of before.steps) {
    const next = after.steps.find((s) => sameSlot(prev, s))
    if (
      !next ||
      next.seconds < prev.seconds ||
      next.replays < prev.replays ||
      next.misses < prev.misses ||
      ['played', 'done', 'hint', 'transcript'].some((k) => prev[k] && !next[k])
    )
      return false
    if (prev.done && JSON.stringify(prev) !== JSON.stringify(next)) return false
  }
  for (const [key, value] of Object.entries(before.due)) if (after.due[key] !== value) return false
  return Object.entries(before.responses).every(([key, value]) => {
    const next = after.responses[key]
    return next && next.correct === value.correct && next.assisted === value.assisted
  })
}
