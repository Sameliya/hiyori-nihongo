import { z } from 'zod'
export const writtenCount = 14
export const totalCount = 20
export const tapeCount = totalCount - writtenCount
export const duration = 18 * 60_000
const number = z.int().nonnegative()
const flags = (size: number) => z.array(z.boolean()).length(size)
const attempt = z
  .object({
    phase: z.enum(['writing', 'pause', 'listening', 'result']),
    begin: number,
    seed: number.max(0x7fffffff),
    index: number.lt(totalCount),
    marks: z.array(z.int().min(-1).max(3)).length(totalCount),
    flags: flags(writtenCount),
    played: z.array(number.max(999)).length(tapeCount),
    heard: flags(tapeCount),
    shown: flags(tapeCount),
    writtenAt: number.optional(),
    timedOut: z.boolean(),
    ended: number.optional(),
  })
  .refine((r) => {
    const a = r.phase === 'writing'
    if ((a || r.phase === 'pause') !== r.index < writtenCount) return false
    if (r.timedOut !== (r.writtenAt === r.begin + duration)) return false
    if ((r.ended != null) !== (r.phase === 'result') || (r.writtenAt != null) === a) return false
    if (r.writtenAt != null && (r.writtenAt < r.begin || r.writtenAt > r.begin + duration)) return false
    if (r.ended != null && r.ended < r.writtenAt!) return false
    if (
      (a || r.phase === 'pause') &&
      (r.marks.slice(writtenCount).some((v) => v !== -1) ||
        r.played.some(Boolean) ||
        r.shown.some(Boolean))
    )
      return false
    return r.heard.every(
      (v, i) => (!v || r.played[i] > 0) && (r.marks[i + writtenCount] === -1 || r.shown[i] || v),
    )
  })
export const history = z
  .object({
    current: attempt,
    first: attempt.optional(),
    rounds: number.max(999),
    firstStats: z
      .object({
        sections: z.tuple([number.max(8), number.max(6), number.max(6)]),
        independent: number.max(tapeCount),
        assistedCount: number.max(tapeCount),
      })
      .optional(),
  })
  .refine(
    (h) =>
      !!h.first === h.rounds > 0 &&
      (!h.first || h.first.phase === 'result') &&
      (h.current.phase !== 'result' || !!h.first),
  )
  .refine(({ first, firstStats: stats }) => {
    if (!stats) return true
    if (!first || stats.independent > stats.sections[2]) return false
    const eligible = first.heard.filter(
      (heard, i) =>
        heard && first.marks[writtenCount + i] >= 0 && first.played[i] === 1 && !first.shown[i],
    ).length
    if (stats.independent > eligible) return false
    const count = first.shown.filter((shown, i) => shown || first.played[i] > 1).length
    if (stats.assistedCount !== count || stats.independent + count > tapeCount) return false
    const aidedAnswers = first.shown.filter(
      (shown, i) => first.marks[writtenCount + i] >= 0 && (shown || first.played[i] > 1),
    ).length
    if (stats.sections[2] - stats.independent > aidedAnswers) return false
    const boundaries = [0, 8, writtenCount, totalCount]
    return stats.sections.every(
      (n, i) => n <= first.marks.slice(boundaries[i], boundaries[i + 1]).filter((v) => v >= 0).length,
    )
  })
export type Round = z.infer<typeof attempt>
export type Trial = z.infer<typeof history>
