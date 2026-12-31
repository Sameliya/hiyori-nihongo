import { z } from 'zod'
import { task, tickets } from './itinerary'

// Store only the missed glyphs and the position, not copies of lesson copy or
// the full chart. A spelling aid can never become an independent recognition.
const misses = z.array(z.string().min(1).max(2)).max(5)
const laneSchema = z.strictObject({
  version: z.literal(1),
  rev: z.int().positive().max(256),
  seed: z.int().min(0).max(0x7fffffff),
  completed: z.array(misses).max(7),
  turn: z.strictObject({ at: z.int().min(0).max(4), misses, wrong: misses }).optional(),
})

const subset = (list: string[], allowed: string[]) =>
  new Set(list).size === list.length && list.every((c) => allowed.includes(c))

function valid(day: number, lane: z.infer<typeof laneSchema>) {
  const units = tickets[day]
  if (!units || lane.completed.length > units.length) return false
  let min = 0,
    max = 0
  for (const [i, missed] of lane.completed.entries()) {
    const t = units[i]
    if (!subset(missed, t.glyphs)) return false
    min += 1 + t.glyphs.length + missed.length
    max += 1 + t.glyphs.length + missed.length * (t.bank.length - 1)
  }
  const turn = lane.turn
  if (!turn) return lane.completed.length > 0 && lane.rev >= min && lane.rev <= max
  if (lane.completed.length >= units.length) return false
  const { answers, choices } = task(day, lane.completed.length, lane.seed)
  const { at, wrong, misses } = turn
  return (
    at < answers.length &&
    subset(misses, answers.slice(0, at)) &&
    subset(wrong, choices) &&
    !wrong.includes(answers[at]) &&
    lane.rev >= min + 1 + at + misses.length + wrong.length &&
    lane.rev <= max + 1 + at + misses.length * (choices.length - 1) + wrong.length
  )
}

export const starterSchema = z
  .record(z.string().regex(/^(?:[0-9]|10)$/), laneSchema)
  .refine((state) => Object.entries(state).every(([day, lane]) => valid(+day, lane)))
export type StarterLane = z.infer<typeof laneSchema>
