import { z } from 'zod'

const natural = z.int().nonnegative()
const instant = natural.max(253402300799999)
const pick = natural.max(3)
const line = natural.max(127)
const entryId = z
  .string()
  .regex(
    /^(?:(?:society|debate)-(?:0[1-9]|[123][0-9]|4[0-8])|(?:science|business)-(?:0[1-9]|[12][0-9]|3[0-2]))$/,
  )
const first = z.strictObject({ at: instant, pick, hit: z.boolean() })
const proof = z
  .strictObject({
    first: line,
    firstAlso: line.optional(),
    last: line,
    lastAlso: line.optional(),
    hits: z.boolean(),
    count: natural.positive(),
    shown: z.boolean(),
  })
  .refine(
    (s) =>
      (s.firstAlso === undefined) === (s.lastAlso === undefined) &&
      (s.firstAlso === undefined ||
        (s.firstAlso > s.first && s.lastAlso! > s.last && (s.count !== 1 || s.firstAlso === s.lastAlso))),
  )
const answer = z.strictObject({ at: instant, choice: pick.nullable(), hit: z.boolean() })
const practice = z
  .strictObject({
    first: answer,
    latest: answer.optional(),
    turns: natural.positive(),
  })
  .refine(
    (r) =>
      (r.turns === 1 ? !r.latest : !!r.latest && r.latest.at > r.first.at) &&
      !(r.first.choice === null && r.first.hit) &&
      !(r.latest?.choice === null && r.latest.hit),
  )

// Only authored IDs, indices, and receipts are stored. No copy of a passage,
// answer text, playback position or scratch recording enters the profile.
const row = z
  .strictObject({
    rev: natural,
    started: instant,
    listens: natural,
    heard: natural,
    text: z.boolean(),
    pencil: pick.optional(),
    first: first.optional(),
    proof: proof.optional(),
    revision: pick.optional(),
    corrections: natural.optional(),
    filed: instant.optional(),
    work: z.record(z.string().regex(/^[gw][0-3]$/), practice).optional(),
  })
  .refine((r) => {
    const required =
      r.heard +
      r.listens +
      Number(r.text) +
      (r.first ? 2 : Number(r.pencil !== undefined)) +
      (r.proof?.count ?? 0) +
      (r.corrections ?? 0) +
      Object.values(r.work ?? {}).reduce((n, w) => n + w.turns, 0)
    if (r.heard > r.listens || !required || r.rev < required) return false
    if (!r.first)
      return !r.proof && r.revision === undefined && !r.corrections && r.filed === undefined && !r.work
    if (r.first.at < r.started || r.pencil !== undefined) return false
    if (
      r.proof &&
      ((r.proof.count === 1 && r.proof.first !== r.proof.last) ||
        (r.proof.shown && (!r.proof.hits || r.proof.count < 2)))
    )
      return false
    if (r.revision !== undefined && (!r.proof?.hits || r.first.hit || r.revision === r.first.pick))
      return false
    if ((r.revision !== undefined) !== !!r.corrections) return false
    if (r.filed === undefined) return !r.work && !(r.first.hit && r.proof?.hits)
    if (r.filed < r.first.at || !r.proof?.hits || (!r.first.hit && r.revision === undefined)) return false
    return Object.entries(r.work ?? {}).every(([ref, record]) => {
      const key = Number(ref.slice(1))
      return (
        record.first.at >= r.filed! &&
        record.first.hit === (record.first.choice === key) &&
        (!record.latest || record.latest.hit === (record.latest.choice === key))
      )
    })
  })

export const editionSchema = z
  .strictObject({
    version: z.literal(1),
    last: entryId,
    entries: z.record(entryId, row),
  })
  .refine((book) => {
    if (!Object.hasOwn(book.entries, book.last)) return false
    return Object.entries(book.entries).every(([id, r]) => {
      const audio = Number(id.split('-')[1]) % 4 === 0
      return audio
        ? (!r.first && r.pencil === undefined) || r.text || r.heard > 0
        : !r.listens && !r.heard && !r.text
    })
  })

export type Edition = z.infer<typeof editionSchema>
export type Assignment = z.infer<typeof row>
export type Work = z.infer<typeof practice>
