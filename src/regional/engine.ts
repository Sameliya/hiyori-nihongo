import { readRecord } from '../lib/domains'
import { shuffle } from '../lib/exam'
import { resume, sessionKey } from '../adventure/session'
import { district } from './registry'
import {
  type RegionalBook,
  type Turn,
  type Slip,
  type Shift,
  adjacent,
  shape,
  validSession,
} from './schema'
import { puzzle, type Mission, type Branch, type Round } from './types'

export type RegionalLedger = {
  drafts?: Record<string, string>
  domains?: import('../lib/domains').Domains
  regional?: RegionalBook
}
export type Action =
  | { kind: 'listen' | 'read' | 'check' | 'verify' | 'next' | 'replay' }
  | { kind: 'heard'; token: number }
  | { kind: 'arrange'; slots: number[] }
  | { kind: 'quote'; index: number }
export type Send = (action: Action, expected?: number) => Promise<boolean>
const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i])
export const evidenceOrder = (q: Round, stage: number) =>
  shuffle(q.evidence.length, q.day * 583 + stage * 107)
export const proved = (q: Round, ids: number[]) =>
  ids.length === q.proof.length && q.proof.every((i) => ids.includes(i))
export const solved = (q: Round, slots: number[]) => same(slots, q.answer)
export const received = (r: Turn) => r.heard > 0 || r.reads
export const independent = (s: Slip) => !s.reads && !s.misses && s.starts === 1 && s.heard === 1
export const regionPath = (day: number) => 'finale/' + day
export function regionalStatus(p: Pick<RegionalLedger, 'regional'>, day: number) {
  const title = district(day)?.[2] ?? ''
  const s = title ? p.regional?.[day] : undefined
  return {
    started: !!s,
    completed: !!s?.original || s?.slips.length === 3,
    stage: s?.slips.length ?? 0,
    title,
  }
}
export function initial(q: Round) {
  switch (q.kind) {
    case 'walk':
      return [q.start!]
    case 'frame':
      return [-1]
    case 'trim':
      return [0, q.labels.length - 1]
    case 'beads':
      return q.labels.map(() => -1)
  }
}
const prepare = (q: Round): Turn => ({
  slots: initial(q),
  starts: 0,
  heard: 0,
  reads: false,
  misses: 0,
  checking: false,
  proof: [],
  wrong: false,
})
export function memory(m: Mission, p: RegionalLedger): Branch | undefined {
  const board = { day: m.memory.day, steps: 4, title: '', task: '' } as const
  const raw = readRecord(p, sessionKey(board))
  if (!raw) return
  const pick = resume(board, raw, 0).firstRun?.[m.memory.slot]?.last
  if (pick === m.memory.choices[0]) return 0
  if (pick === m.memory.choices[1]) return 1
}
// The first stop choice is captured once. A learner who jumps in directly
// still gets a solvable route. Neither case invents a memory of a visit.
export function begin(m: Mission, p: RegionalLedger): Shift {
  const choice = memory(m, p),
    branch = choice ?? 0
  return {
    branch,
    remembered: choice !== undefined,
    slips: [],
    version: 0,
    current: prepare(puzzle(m, 0, branch)),
  }
}
export function currentRegion(m: Mission, p: RegionalLedger): Shift {
  return p.regional?.[m.day] ?? begin(m, p)
}
export function legal(q: Round, v: number[], finished = false) {
  if (!shape(q.kind, v, finished)) return false
  if (q.kind === 'walk') return v[0] === q.start && v.every((i) => q.labels[i] !== '墙')
  if (q.kind === 'trim') return v[1] < q.labels.length && (!finished || !same(v, initial(q)))
  if (q.kind === 'beads') return v.length === q.labels.length
  return true
}
export function canCheck(q: Round, r: Turn) {
  return (
    received(r) && !r.checking && legal(q, r.slots, true) && (!r.lastError || !same(r.slots, r.lastError))
  )
}
function validSlip(q: Round, r: Slip) {
  return (
    legal(q, r.first, true) &&
    legal(q, r.final, true) &&
    solved(q, r.final) &&
    (r.misses === 0) === solved(q, r.first)
  )
}
// Synchronous import validation can check only the format. The complete
// regional puzzle, including its alternate answer, is loaded on demand.
export function compatible(m: Mission, s: Shift) {
  const ok = (list: Slip[], b: Branch) => list.every((r, i) => validSlip(puzzle(m, i, b), r))
  if (
    !validSession(m.day, s) ||
    !ok(s.slips, s.branch) ||
    (s.original && !ok(s.original.slips, s.original.branch))
  )
    return false
  const r = s.current
  if (!r) return true
  const q = puzzle(m, s.slips.length, s.branch)
  if (!legal(q, r.slots) || (!received(r) && !same(r.slots, initial(q)))) return false
  for (const b of [r.first, r.lastError]) if (b && (!legal(q, b, true) || solved(q, b))) return false
  return (
    r.proof.length <= q.proof.length &&
    r.proof.every((i) => i < q.evidence.length) &&
    (!r.wrong || (r.proof.length === q.proof.length && !proved(q, r.proof)))
  )
}
export function routeStep(path: number[], i: number) {
  const n = path.indexOf(i)
  if (n >= 0) return path.slice(0, n + 1)
  if (!Number.isInteger(i) || i < 0 || i >= 9 || !adjacent(path.at(-1)!, i)) return path
  return [...path, i]
}
export function inFrame(start: number, i: number) {
  return [0, 1, 3, 4].includes(start) && [start, start + 1, start + 3, start + 4].includes(i)
}
export function lowerBead(value: number, index: number) {
  const ticks = Math.max(0, value)
  return (ticks >= 5 ? 5 : 0) + (ticks % 5 === index ? 0 : index)
}
export function describe(q: Round, slots: number[]) {
  if (q.kind === 'walk') return slots.map((i) => q.labels[i]).join(' → ')
  if (q.kind === 'frame') return q.labels.filter((_, i) => inFrame(slots[0], i)).join(' · ')
  if (q.kind === 'trim') return q.labels.slice(slots[0], slots[1] + 1).join(' ／ ')
  return q.labels.map((n, i) => n + ' ' + (slots[i] < 0 ? '—' : slots[i])).join(' · ')
}
export function advance(m: Mission, s: Shift, a: Action, at = Date.now()): Shift {
  const { slips, current: r, branch } = s
  const version = s.version + 1
  if (!Number.isSafeInteger(version)) return s
  if (a.kind === 'replay') {
    if (r || slips.length !== 3) return s
    const other = branch === 1 ? 0 : 1
    return {
      version,
      branch: other,
      remembered: false,
      slips: [],
      current: prepare(puzzle(m, 0, other)),
      original: s.original ?? { branch, slips },
    }
  }
  if (a.kind === 'next') {
    if (r || !slips.length || slips.length >= 3) return s
    return { ...s, version, current: prepare(puzzle(m, slips.length, branch)) }
  }
  if (!r) return s
  const q = puzzle(m, slips.length, branch)
  const edit = (patch: Partial<Turn>): Shift => ({
    ...s,
    version,
    current: { ...r, playing: undefined, ...patch },
  })
  if (r.checking) {
    if (a.kind === 'quote') {
      const i = a.index
      if (!Number.isInteger(i) || i < 0 || i >= q.evidence.length) return s
      const proof = r.proof.includes(i)
        ? r.proof.filter((x) => x !== i)
        : [...r.proof.slice(Math.max(0, r.proof.length + 1 - q.proof.length)), i]
      return edit({ proof, wrong: false })
    }
    if (a.kind !== 'verify' || r.wrong || r.proof.length !== q.proof.length) return s
    if (!proved(q, r.proof)) return edit({ wrong: true })
    return edit({ proof: [], checking: false, wrong: false })
  }
  if (a.kind === 'read') return r.reads ? s : edit({ reads: true })
  if (a.kind === 'listen')
    return r.starts === 65535 ? s : edit({ starts: r.starts + 1, playing: version })
  if (a.kind === 'heard')
    return r.playing === s.version && a.token === s.version && r.heard < r.starts
      ? edit({ heard: r.heard + 1 })
      : s
  if (!received(r)) return s
  if (a.kind === 'arrange')
    return legal(q, a.slots) && !same(r.slots, a.slots) ? edit({ slots: [...a.slots] }) : s
  if (a.kind !== 'check' || !canCheck(q, r) || !Number.isSafeInteger(at) || at < 0) return s
  const first = r.first ?? r.slots
  if (!solved(q, r.slots))
    return edit({ checking: true, lastError: r.slots, first, misses: Math.min(65535, r.misses + 1) })
  const slip: Slip = {
    first,
    final: r.slots,
    starts: r.starts,
    heard: r.heard,
    reads: r.reads,
    misses: r.misses,
    at,
  }
  return { ...s, version, slips: [...slips, slip], current: null }
}

export function commitRegional(
  p: RegionalLedger,
  m: Mission,
  expected: number,
  a: Action,
  at = Date.now(),
) {
  const s = currentRegion(m, p)
  if (s.version !== expected || !compatible(m, s)) return false
  const out = advance(m, s, a, at)
  if (out === s) return false
  const book = p.regional ?? (p.regional = {})
  book[m.day] = out
  return true
}
