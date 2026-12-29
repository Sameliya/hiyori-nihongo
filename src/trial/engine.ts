import { z } from 'zod'
import { shuffle } from '../lib/exam'
import type { Profile } from '../lib/profile'
import type { Hearing, Item, Packet } from '../../content/trial/types'
import { logEvent } from '../lib/profile'

export const writtenCount = 14
export const totalCount = 20
export const tapeCount = totalCount - writtenCount
export const duration = 18 * 60_000
export const trialCheck = '私はリンです。'
export const trialKey = (id: string) => 'trial:v1:' + id
export const tapeKey = (id: string, i: number) => 'trial:' + id + ':' + i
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
const history = z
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
export type Document = Item & {
  part: '语言知识' | '阅读' | '听力'
  kind: string
  passage: string
  tape?: Hearing
  group: number
}
export function questions(t: Packet): Document[] {
  return [
    ...t.language.map((v, group) => ({ ...v, part: '语言知识' as const, passage: v.text, group })),
    ...t.reading.flatMap(({ text, items, kind }, group) =>
      items.map((q) => ({ ...q, part: '阅读' as const, passage: text, kind, group })),
    ),
    ...t.listening.map((v, group) => ({ ...v, part: '听力' as const, passage: '', tape: v, group })),
  ]
}
export function order(q: Document, seed: number, position: number) {
  // Response choices in the recording are spoken in authored order.
  return q.kind === '応答' ? [0, 1, 2, 3] : shuffle(4, seed + position * 2071)
}
export function readTrial(raw: string | undefined): Trial | null | undefined {
  if (raw === undefined) return
  try {
    return history.parse(JSON.parse(raw))
  } catch {
    return null
  }
}

function startRound(begin: number, seed: number): Round {
  return {
    phase: 'writing',
    begin,
    seed,
    index: 0,
    marks: Array(totalCount).fill(-1),
    flags: Array(writtenCount).fill(false),
    played: Array(tapeCount).fill(0),
    heard: Array(tapeCount).fill(false),
    shown: Array(tapeCount).fill(false),
    timedOut: false,
  }
}
export type Decision =
  | { type: 'start'; seed: number }
  | { type: 'pick' | 'move'; value: number }
  | { type: 'flag' | 'submit' | 'expire' | 'listen' | 'finish' | 'read' | 'play' | 'ended' }

/** One mutable round and an immutable copy of first exposure. Repeats cannot
 * promote old questions to unseen material or extend the writing timer. */
export function update(h: Trial | undefined, a: Decision, now = Date.now()): Trial | undefined {
  if (!Number.isSafeInteger(now) || now < 0 || now > Number.MAX_SAFE_INTEGER - duration) return h
  if (a.type === 'start') {
    if (
      (h && h.current.phase !== 'result') ||
      !Number.isInteger(a.seed) ||
      a.seed < 0 ||
      a.seed > 0x7fffffff
    )
      return h
    return { ...h, rounds: h?.rounds ?? 0, current: startRound(now, a.seed) }
  }
  if (!h || h.current.phase === 'result') return h
  const r = h.current
  const i = r.index,
    listening = r.phase === 'listening',
    writing = r.phase === 'writing'
  const n = i - writtenCount
  const patch = (s: Partial<Round>) => ({ ...h, current: { ...r, ...s } })
  if (writing && now >= r.begin + duration)
    return patch({ phase: 'pause', writtenAt: r.begin + duration, timedOut: true })
  if (a.type === 'submit' && writing) return patch({ phase: 'pause', writtenAt: Math.max(now, r.begin) })
  if (a.type === 'listen' && r.phase === 'pause')
    return patch({ phase: 'listening', index: writtenCount })
  if (!listening && !writing) return h
  if (a.type === 'pick') {
    if (!Number.isInteger(a.value) || a.value < 0 || a.value > 3 || r.marks[i] === a.value) return h
    if (listening && !r.heard[n] && !r.shown[n]) return h
    return patch({ marks: r.marks.map((v, j) => (j === i ? a.value : v)) })
  }
  if (a.type === 'move') {
    const to = a.value
    if (
      !Number.isInteger(to) ||
      to === i ||
      to < 0 ||
      to >= totalCount ||
      (writing ? to >= writtenCount : to < writtenCount)
    )
      return h
    return patch({ index: to })
  }
  if (a.type === 'flag' && writing) return patch({ flags: r.flags.map((v, j) => (i === j ? !v : v)) })
  if (!listening) return h
  if (a.type === 'play')
    return patch({ played: r.played.map((v, j) => (n === j ? Math.min(999, v + 1) : v)) })
  if (a.type === 'ended' && r.played[n] > 0 && !r.heard[n])
    return patch({ heard: r.heard.map((v, j) => v || n === j) })
  if (a.type === 'read' && !r.shown[n]) return patch({ shown: r.shown.map((v, j) => v || n === j) })
  if (a.type === 'finish') {
    const done: Round = { ...r, phase: 'result', ended: Math.max(now, r.writtenAt!) }
    return { ...h, first: h.first ?? done, current: done, rounds: Math.min(999, h.rounds + 1) }
  }
  return h
}

export function changeTrial(
  p: Profile,
  packet: Packet,
  raw: string | undefined,
  action: Decision,
  now = Date.now(),
) {
  const id = trialKey(packet.id)
  if (p.drafts[id] !== raw) return false
  const prev = readTrial(raw)
  if (prev === null) return false
  const next = update(prev, action, now)
  if (!next || next === prev) return false
  if (!prev?.first && next.first) {
    const { sections, independent, assistedCount, answered } = score(questions(packet), next.first)
    next.firstStats = { sections, independent, assistedCount }
    // Finishing records exposure even on a blank paper. Only correct, unassisted
    // answers on a completed first paper earn any of the available 12 points.
    const credit = Math.floor((12 * (sections[0] + sections[1] + independent)) / totalCount)
    if (answered === totalCount && credit)
      logEvent(p, 'trial:finish:' + packet.id, '阅读', true, credit, 100, '过关', 0, now)
  }
  p.drafts[id] = JSON.stringify(next)
  return true
}
export const assisted = (a: Round, i: number) => a.shown[i] || a.played[i] > 1
export const oneListen = (a: Round, i: number) => a.heard[i] && a.played[i] === 1 && !a.shown[i]

// Each listening item belongs to one group, even if a learner replayed it,
// opened the transcript and ultimately left it blank.
export function listeningCounts(rounds: Round[]) {
  const counts = { once: 0, replay: 0, transcript: 0, blank: 0 }
  for (const r of rounds)
    for (let i = 0; i < tapeCount; i++) {
      if (r.marks[writtenCount + i] < 0) counts.blank++
      else if (r.shown[i]) counts.transcript++
      else if (r.played[i] > 1) counts.replay++
      else counts.once++
    }
  return counts
}

export function score(qs: Document[], a: Round) {
  const checks = qs.map((q, i) => a.marks[i] === q.correct)
  const count = (from: number, to: number) => checks.slice(from, to).filter(Boolean).length
  const assistedCount = a.shown.filter((_, i) => assisted(a, i)).length
  const independent = checks.slice(writtenCount).filter((v, i) => v && oneListen(a, i)).length
  return {
    checks,
    answered: a.marks.filter((v) => v >= 0).length,
    sections: [count(0, 8), count(8, writtenCount), count(writtenCount, totalCount)] as [
      number,
      number,
      number,
    ],
    total: checks.filter(Boolean).length,
    independent,
    assistedCount,
  }
}
