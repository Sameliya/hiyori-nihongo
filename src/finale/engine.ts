import { readRecord } from '../lib/domains'
import { resume, sessionKey } from '../adventure/session'
import type { Attempt, FinaleBook, Receipt, Shift } from './schema'
import {
  type Board,
  type End,
  type Kind,
  chapterKey,
  isEnd,
  sequence,
  table,
  blankBoard,
  filled,
  validBoard,
  sameBoard,
  proofCount,
  discrepancy,
} from './rules'

export type Ledger = {
  created: number
  finale?: FinaleBook
  drafts?: Record<string, string>
  domains?: import('../lib/domains').Domains
}

function arrival(kind: Kind): Attempt {
  return { board: blankBoard(kind), listens: 0, heard: 0, text: false, misses: 0, checking: false }
}
export function start(day: End, seed: number): Shift {
  return { seed: seed & 1, version: 0, receipts: [], current: arrival(sequence[day][0]) }
}
// The morning walk is chosen on the first visit to the inn. Freeze it when
// the player picks up this shift. Replays of the station cannot change either bell.
const inn = { day: 9, steps: 4, title: '今晚能睡个好觉吗', task: '挑房间' } as const
export function currentShift(p: Ledger, day: End): Shift {
  const saved = p.finale?.[chapterKey(day)]
  if (saved) return saved
  if (day === 11) {
    const raw = readRecord(p, sessionKey(inn))
    const route = raw && resume(inn, raw, 0).firstRun?.[2].last
    if (route === '替林圈条小路') return { ...start(day, 1), walk: 'trail' }
    if (route === '给照片印题签') return { ...start(day, 0), walk: 'direct' }
  }
  return start(day, Math.floor(p.created / 10) + day)
}
export const independent = (r: Receipt) => !r.text && !r.misses && r.listens === 1 && r.heard === 1

export function finaleStatus(p: Pick<Ledger, 'finale'>, day: number) {
  const state = isEnd(day) ? p.finale?.[chapterKey(day)] : undefined
  const history = state?.original?.receipts ?? state?.receipts ?? []
  const cleared = history.filter(independent).length
  return {
    started: !!state,
    completed: history.length === 3,
    stage: state?.receipts.length ?? 0,
    independent: cleared === 3,
    cleared,
  }
}

export type Move =
  | { kind: 'put'; piece: number; target: number; source?: number }
  | { kind: 'remove'; target: number; piece: number }
  | { kind: 'time'; target: number; tick: number }
export type Action =
  | Move
  | { kind: 'text' | 'listen' | 'check' | 'next' | 'retry' }
  | { kind: 'heard'; token: number }
  | { kind: 'proof'; index: number }

export const canWork = (r: Attempt) => r.text || r.heard > 0
export const canCheck = (r: Attempt) =>
  canWork(r) && !r.checking && filled(r.board) && (!r.rejected || !sameBoard(r.rejected, r.board))
const inc = (x: number) => Math.min(65535, x + 1)

export function rearrange(kind: Kind, base: Board, m: Move): Board {
  const inRange = (index: number) => Number.isInteger(index) && index >= 0 && index < base.length
  if (!inRange(m.target)) return base
  const next = base.map((row) => [...row])
  if (m.kind === 'time') {
    if (kind !== 'time') return base
    next[m.target] = [m.tick]
  } else {
    if (
      kind === 'time' ||
      !Number.isInteger(m.piece) ||
      m.piece < 0 ||
      m.piece >= table[kind].pieces.length
    )
      return base
    if (m.kind === 'remove') {
      const i = next[m.target].indexOf(m.piece)
      if (i === -1) return base
      next[m.target].splice(i, 1)
    } else {
      const unique = kind === 'sort' || kind === 'print'
      const source = m.source ?? (unique ? next.findIndex((row) => row.includes(m.piece)) : -1)
      if (m.source !== undefined && !inRange(m.source)) return base
      if (source !== -1) {
        const i = next[source].indexOf(m.piece)
        if (i === -1 || source === m.target) return base
        next[source].splice(i, 1)
      }
      if (unique) {
        const previous = next[m.target]
        next[m.target] = [m.piece]
        if (source !== -1) next[source] = previous
      } else next[m.target].push(m.piece)
    }
  }
  return validBoard(kind, next) && !sameBoard(next, base) ? next : base
}

export function advance(day: End, s: Shift, action: Action, at = Date.now()): Shift {
  const { receipts, current: r, seed } = s
  const version = s.version + 1
  if (action.kind === 'retry') {
    if (receipts.length !== 3 || r) return s
    return { ...start(day, seed ^ 1), version, original: s.original ?? { seed, receipts } }
  }
  if (action.kind === 'next') {
    if (r || !receipts.length || receipts.length >= 3) return s
    return { ...s, version, current: arrival(sequence[day][receipts.length]) }
  }
  if (!r) return s
  const kind = sequence[day][receipts.length]
  const edit = (patch: Partial<Attempt>): Shift => ({
    ...s,
    version,
    current: { ...r, playing: undefined, ...patch },
  })
  if (r.checking) {
    if (
      action.kind !== 'proof' ||
      !Number.isInteger(action.index) ||
      action.index < 0 ||
      action.index >= proofCount(kind)
    )
      return s
    if (action.index !== discrepancy(kind, r.board, seed))
      return r.wrongLine === action.index ? s : edit({ wrongLine: action.index })
    return edit({ checking: false, wrongLine: undefined })
  }
  if (action.kind === 'text') return r.text ? s : edit({ text: true })
  if (action.kind === 'listen')
    return r.listens >= 65535 ? s : edit({ listens: r.listens + 1, playing: version })
  if (action.kind === 'heard')
    return action.token === s.version && r.playing === action.token && r.heard < r.listens
      ? edit({ heard: r.heard + 1 })
      : s
  if (!canWork(r) || action.kind === 'proof') return s
  if (action.kind === 'put' || action.kind === 'remove' || action.kind === 'time') {
    const board = rearrange(kind, r.board, action)
    return board === r.board ? s : edit({ board })
  }
  if (action.kind !== 'check' || !canCheck(r) || !Number.isSafeInteger(at) || at < 0) return s
  const first = r.first ?? r.board
  if (discrepancy(kind, r.board, seed) !== null)
    return edit({ first, misses: inc(r.misses), rejected: r.board, checking: true })
  const mark: Receipt = {
    first,
    final: r.board,
    text: r.text,
    listens: r.listens,
    heard: r.heard,
    misses: r.misses,
    at,
  }
  return { ...s, version, current: null, receipts: [...receipts, mark] }
}

// Called from useApp().confirm. A late playback event, an old gesture or a
// double submit can never complete the round now being edited in another tab.
export function commitFinale(p: Ledger, day: End, expected: number, action: Action, at = Date.now()) {
  const current = currentShift(p, day)
  if (current.version !== expected) return false
  const next = advance(day, current, action, at)
  if (next === current) return false
  const book = p.finale ?? (p.finale = {})
  book[chapterKey(day)] = next
  return true
}
