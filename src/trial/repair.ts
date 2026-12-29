import { z } from 'zod'
import type { Profile } from '../lib/profile'
import {
  type Document,
  type Round,
  type Trial,
  oneListen,
  readTrial,
  totalCount,
  trialKey,
  writtenCount,
} from './engine'

export const repairPath = (id: string) => 'trial/repair-' + id
export const repairKey = (id: string) => 'trial-repair:v1:' + id
const index = z.int().min(0).lt(totalCount)
const choice = z.int().min(0).max(3)
const answer = z.object({
  index,
  initial: choice,
  last: choice,
  tries: z.int().positive(),
  fixed: z.boolean(),
})
const repair = z
  .object({
    ended: z.int().nonnegative(),
    seed: z.int().nonnegative(),
    total: z.int().min(1).max(totalCount),
    group: z.array(index).min(1).max(3),
    position: z.int().min(0).max(3),
    heard: z.boolean(),
    reveal: z.boolean(),
    answers: z.array(answer).max(totalCount),
  })
  .refine((s) => {
    const i = s.group[s.position]
    const answered = s.answers.map((v) => v.index)
    const done = new Set(s.answers.filter((v) => v.fixed).map((v) => v.index))
    return (
      new Set(s.group).size === s.group.length &&
      new Set(answered).size === answered.length &&
      new Set([...s.group, ...answered]).size <= s.total &&
      s.position <= s.group.length &&
      s.group.slice(0, s.position).every((n) => answered.includes(n)) &&
      s.group.slice(s.position + Number(s.reveal)).every((n) => !done.has(n)) &&
      (!s.reveal || (answered.includes(i) && (i < writtenCount || s.heard))) &&
      (!s.heard || i >= writtenCount)
    )
  })
export type Repair = z.infer<typeof repair>
type Diary = Pick<Profile, 'drafts'>

function initialCount(t: Trial) {
  const stats = t.firstStats
  return stats && totalCount - stats.sections[0] - stats.sections[1] - stats.independent
}
function parse(raw: string, first: Round, total?: number) {
  try {
    const s = repair.parse(JSON.parse(raw))
    if (s.ended === first.ended && s.seed === first.seed && (total === undefined || total === s.total))
      return s
  } catch {
    // Keep a damaged practice record isolated from the submitted paper.
  }
}
export function repairCounts(s: Repair) {
  const fixed = s.answers.filter((v) => v.fixed).length
  return { total: s.total, fixed, pending: s.total - fixed }
}
/** Summary for the journal. Does not load questions, scripts or answer keys. */
export function repairSummary(p: Diary, id: string) {
  const t = readTrial(p.drafts[trialKey(id)])
  if (!t?.first) return
  const total = initialCount(t)
  const raw = p.drafts[repairKey(id)]
  if (raw === undefined) return total === undefined ? undefined : { total, fixed: 0, pending: total }
  const s = parse(raw, t.first, total)
  return s && repairCounts(s)
}

// Take one from each section where possible. Within a section, misses precede
// blanks and assisted hits. Leave previously attempted misses for the next pass.
export function repairTargets(qs: Document[], first: Round) {
  const byPart = new Map<string, number[]>()
  const priority = (i: number) => (first.marks[i] < 0 ? 1 : first.marks[i] !== qs[i].correct ? 0 : 2)
  for (const [i, q] of qs.entries()) {
    if (first.marks[i] === q.correct && (!q.tape || oneListen(first, q.group))) continue
    const indices = byPart.get(q.part) ?? []
    indices.push(i)
    byPart.set(q.part, indices)
  }
  const parts = [...byPart.values()]
  for (const indices of parts) indices.sort((a, b) => priority(a) - priority(b))
  const targets: number[] = []
  while (parts.some((v) => v.length))
    for (const section of parts) if (section.length) targets.push(section.shift()!)
  return targets
}
function groupFor(targets: number[], answers: Repair['answers']) {
  const attempts = new Map(answers.map((a) => [a.index, a]))
  return targets
    .filter((i) => !attempts.get(i)?.fixed)
    .sort((a, b) => (attempts.get(a)?.tries ?? 0) - (attempts.get(b)?.tries ?? 0))
    .slice(0, 3)
}

// undefined means there is no correction to do. null means the draft is unsafe to resume.
export function repairSession(t: Trial, qs: Document[], raw?: string): Repair | null | undefined {
  const first = t.first
  if (!first || t.current.phase !== 'result') return
  const targets = repairTargets(qs, first)
  if (raw === undefined) {
    if (!targets.length) return
    return {
      ended: first.ended!,
      seed: first.seed,
      total: targets.length,
      group: groupFor(targets, []),
      position: 0,
      heard: false,
      reveal: false,
      answers: [],
    }
  }
  const s = parse(raw, first, targets.length)
  if (
    !s ||
    s.group.some((i) => !targets.includes(i)) ||
    s.answers.some(
      (a) =>
        !targets.includes(a.index) ||
        a.fixed !== (a.last === qs[a.index].correct) ||
        (a.tries === 1 ? a.initial !== a.last : a.initial === qs[a.index].correct),
    )
  )
    return null
  return s
}

export type PracticeAction =
  { type: 'heard' | 'retry' | 'next' | 'batch' } | { type: 'pick'; value: number }

/** Call inside confirm(). Both the paper and this drill must still match the visible revision. */
export function changeRepair(
  p: Diary,
  id: string,
  qs: Document[],
  paper: string,
  raw: string | undefined,
  action: PracticeAction,
) {
  const key = repairKey(id)
  if (p.drafts[trialKey(id)] !== paper || p.drafts[key] !== raw) return false
  const t = readTrial(paper)
  if (!t?.first) return false
  const s = repairSession(t, qs, raw)
  if (!s) return false
  const i = s.group[s.position]
  const q = qs[i]
  const prior = s.answers.find((a) => a.index === i)
  if (action.type === 'batch') {
    if (q) return false
    const group = groupFor(repairTargets(qs, t.first), s.answers)
    if (!group.length) return false
    s.group = group
    s.position = 0
  } else if (!q) return false
  else if (action.type === 'heard') {
    if (!q.tape || s.heard || s.reveal) return false
    s.heard = true
  } else if (action.type === 'pick') {
    if (s.reveal || (q.tape && !s.heard) || !choice.safeParse(action.value).success) return false
    const last = action.value
    const next = {
      index: i,
      last,
      initial: prior?.initial ?? last,
      tries: (prior?.tries ?? 0) + 1,
      fixed: last === q.correct,
    }
    s.answers = [...s.answers.filter((a) => a.index !== i), next]
    s.reveal = true
  } else {
    if (!s.reveal || !prior) return false
    if (action.type === 'next') s.position++
    else if (action.type !== 'retry' || prior.fixed) return false
    s.heard = false
    s.reveal = false
  }
  p.drafts[key] = JSON.stringify(s)
  return true
}
