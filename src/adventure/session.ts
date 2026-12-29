import { z } from 'zod'
import { arrangement, changeBoard, legalBoard, entryValue, type Beat, type MovePiece } from './boards'
import type { Stop } from './route'

// Keep these small, resumable activities in the same backup as existing exercise
// drafts. They do not award course completion, change exam results or grade cards.
export const sessionKey = (stop: Stop) => 'adventure:v1:' + stop.day

export const newSeed = () => Math.floor(Math.random() * 0x80000000)
const counter = z.int().min(0).max(999)
const recordSchema = z.object({
  ink: z.array(z.int().min(-1).max(20)).max(10).optional(),
  plays: counter,
  voices: z.tuple([counter, counter]).optional(),
  transcript: z.boolean(),
  hint: z.boolean(),
  first: z.string().max(180).optional(),
  last: z.string().max(180).optional(),
  misses: counter,
  solved: z.boolean(),
  parts: z.array(z.string().max(32)).max(4).optional(),
})
type Attempt = z.infer<typeof recordSchema>
const schema = z.object({
  seed: z.int().min(0).max(0x7fffffff),
  firstAt: z.int().nonnegative().optional(),
  updated: z.int().nonnegative().optional(),
  cleared: z.int().nonnegative().optional(),
  history: z.array(recordSchema).max(4),
  current: recordSchema,
  firstRun: z.array(recordSchema).max(4).optional(),
})
export type Session = z.infer<typeof schema>
const blank = (): Attempt => ({ plays: 0, transcript: false, hint: false, misses: 0, solved: false })
export const start = (seed: number): Session => ({ seed, history: [], current: blank() })
export function resume(stop: Stop, raw: string | undefined, seed: number): Session {
  if (raw) {
    try {
      const value = schema.safeParse(JSON.parse(raw))
      if (value.success) {
        const { history, firstRun } = value.data
        if (
          history.length <= stop.steps &&
          (!firstRun || firstRun.length === stop.steps) &&
          (!value.data.current.solved || !!value.data.current.last) &&
          [...history, ...(firstRun || [])].every((a) => a.solved && a.last) &&
          (stop.day !== 1 ||
            history.length < 2 ||
            ['听林的留言', '听田中的留言'].includes(history[1].last!)) &&
          (stop.day !== 2 || history.length < 2 || ['林', '店员'].includes(history[1].last!))
        )
          return value.data
      }
    } catch {
      // Invalid optional activity data should never lock a user's profile.
    }
  }
  return start(seed)
}

export type Task = {
  beat?: Beat
  prompt: string
  hint: string
  success: string
  lines?: string[]
  seats?: readonly [string, string]
  choices: readonly string[]
  fields?: { label: string; options: string[] }[]
  join?: string
  accepts: (choice: string) => boolean
  feedback: (choice: string) => string
  // A route decision changes the next scene but is not a graded answer.
  branch?: boolean
}
export type Action =
  | MovePiece
  | { type: 'deliver' }
  | { type: 'heard' | 'showText' | 'help' | 'next' }
  | { type: 'voice'; side: 0 | 1 }
  | { type: 'replay'; seed: number }
  | { type: 'answer'; value: string }
  | { type: 'edit'; field: number; value: string }

export function selectedParts(task: Task, session: Session) {
  return (
    task.fields?.map(({ options }, i) => {
      const saved = session.current.parts?.[i]
      return saved && options.includes(saved) ? saved : ''
    }) ?? []
  )
}

export function advance(stop: Stop, state: Session, task: Task | undefined, action: Action): Session {
  const { current, history } = state
  if (history.length === stop.steps) {
    if (
      action.type !== 'replay' ||
      action.seed === state.seed ||
      !Number.isInteger(action.seed) ||
      action.seed < 0 ||
      action.seed > 0x7fffffff
    )
      return state
    return {
      ...start(action.seed),
      firstRun: state.firstRun ?? history,
      firstAt: state.firstAt,
      cleared: state.cleared,
    }
  }
  if (!task) return state
  if (current.solved) {
    if (action.type !== 'next') return state
    const past = [...history, current]
    const next = { ...state, history: past, current: blank() }
    if (past.length === stop.steps && !next.firstRun) next.firstRun = past
    return next
  }
  const patch = (change: Partial<Attempt>): Session => ({ ...state, current: { ...current, ...change } })
  switch (action.type) {
    case 'voice': {
      if (!task.seats || !task.lines?.[action.side]) return state
      const voices: [number, number] = [...(current.voices ?? ([0, 0] as const))]
      voices[action.side] = Math.min(999, voices[action.side] + 1)
      return patch({ voices, plays: Math.min(...voices) })
    }
    case 'heard':
      return !task.seats && task.lines?.length
        ? patch({ plays: Math.min(999, current.plays + 1) })
        : state
    case 'showText':
      return task.lines?.length && !current.transcript ? patch({ transcript: true }) : state
    case 'help':
      return current.hint ? state : patch({ hint: true })
    case 'edit': {
      if (task.lines?.length && !current.plays && !current.transcript) return state
      const field = task.fields?.[action.field]
      if (!field || (action.value && !field.options.includes(action.value))) return state
      const parts = selectedParts(task, state)
      if (parts[action.field] === action.value) return state
      parts[action.field] = action.value
      return patch({ parts })
    }
    case 'dial':
    case 'tile':
    case 'reset': {
      if (
        !task.beat ||
        task.choices.length ||
        (task.lines?.length && !current.plays && !current.transcript)
      )
        return state
      const ink = changeBoard(task.beat, current.ink, action)
      return ink ? patch({ ink }) : state
    }
    case 'answer':
    case 'deliver': {
      if (task.lines?.length && !current.plays && !current.transcript) return state
      let value: string
      if (action.type === 'deliver') {
        if (!task.beat || task.choices.length) return state
        const ink = arrangement(task.beat, current.ink)
        if (!legalBoard(task.beat, ink, true)) return state
        value = entryValue(task.beat, ink)
      } else {
        value = action.value
        if (!task.choices.includes(value)) return state
      }
      if (
        value === current.last ||
        (current.parts && selectedParts(task, state).join(task.join ?? '') !== value)
      )
        return state
      const solved = task.accepts(value)
      return patch({
        first: current.first ?? value,
        last: value,
        solved,
        misses: Math.min(999, current.misses + Number(!solved)),
      })
    }
    default:
      return state
  }
}
