import type { StationPlan } from '../../content/station/types'
import { resume, sessionKey } from '../adventure/session'
import { readRecord } from '../lib/domains'
import { shuffle } from '../lib/exam'
import { logEvent, type Profile } from '../lib/profile'
import { applyStationKnowledge } from '../knowledge/engine'
import {
  interval,
  lastTime,
  latest,
  type CheckpointPhase,
  type CheckpointState,
  type Report,
  type Sheet,
  type TransferPhase,
} from './schema'

type RecordBook = Pick<Profile, 'checkpoints'>
type Phase = TransferPhase
export type { CheckpointPhase, TransferPhase }
export type CheckpointStatus = {
  revision: number
  started: boolean
  passed: boolean
  submitted: boolean
  independent: boolean
  assisted: boolean
  mastered: boolean
  answered: number
  correct: number
  passedAt?: number
  masteredAt?: number
  transferred: 0 | 1 | 2
  due?: Phase
  dueId?: string
  nextAt?: number
  nextPhase?: Phase
}
export type CheckAction =
  | { type: 'pick'; index: number; value: number }
  | { type: 'next'; index: number }
  | { type: 'play'; token: string }
  | { type: 'heard'; token: string; verified: boolean }
  | { type: 'show' }
  | { type: 'repair'; index: number; value: number }
  | { type: 'confirm'; index: number }
  | { type: 'again' | 'leave' }
  | { type: 'prepare'; phase: Phase; value: number; dueId: string }
  | { type: 'transfer'; phase: Phase; dueId: string }

export const checkpointPath = (day: number, phase: CheckpointPhase = 'check') =>
  'check/' + day + (phase === 'check' ? '' : '/' + phase)
export function independentHearing(r: Report) {
  return r.heard && r.verified && !r.script && r.plays === 1
}
export function checkpointStatus(p: RecordBook, day: number, now = Date.now()): CheckpointStatus {
  const record = p.checkpoints?.[day]
  const first = record?.first
  const passedAt = record?.passedAt
  const one = latest(record?.tomorrow),
    two = latest(record?.week)
  const mastered = !!two?.hit
  const reported = !!first && independentHearing(first)
  const result: CheckpointStatus = {
    revision: record?.revision ?? 0,
    started: !!record,
    submitted: !!first,
    passed: passedAt !== undefined,
    independent: reported && !!first?.hits.every(Boolean),
    assisted: first ? !reported : !!record?.active?.script || (record?.active?.plays ?? 0) > 1,
    mastered,
    answered: first
      ? 3
      : (record?.active?.locked.length ?? 0) + Number(record?.active?.pencil !== undefined),
    correct: first?.hits.filter(Boolean).length ?? 0,
    transferred: mastered ? 2 : one?.hit ? 1 : 0,
    passedAt,
    masteredAt: mastered ? two.at : undefined,
  }
  if (!record || passedAt === undefined || mastered) return result
  // A late day-one visit can never grant both stamps on the same day.
  const phase: Phase = one?.hit ? 'week' : 'tomorrow'
  const ready = one?.hit
    ? Math.max(passedAt + 7 * interval, (two?.at ?? one.at) + interval)
    : (one?.at ?? passedAt) + interval
  result.nextPhase = phase
  result.nextAt = ready
  if (now >= ready && now >= record.updatedAt) {
    result.due = phase
    result.dueId = [day, passedAt, phase, record[phase]?.attempts ?? 0].join(':')
  }
  return result
}

export function canCheck(p: Pick<Profile, 'steps' | 'domains' | 'drafts'>, day: number) {
  if (!Number.isInteger(day) || day < 1 || day > 100 || !p.steps[day]?.includes('新知')) return false
  const stop = { day, title: '', task: '', steps: 4 as const }
  return !!resume(stop, readRecord(p, sessionKey(stop)), 0).firstRun
}

const seed = (created: number, day: number, round: number) =>
  (created % 100003) + day * 1201 + round * 6151
// A shuffled pair of written questions, then the audio. A transcript cannot
// help with a written answer because those choices are already locked.
export const questionOrder = (created: number, day: number, round: number) => [
  ...shuffle(2, seed(created, day, round)),
  2,
]
export const choices = (created: number, day: number, round: number, index: number) =>
  shuffle(3, seed(created, day, round) + (index + 1) * 271)
const validChoice = (n: number) => Number.isInteger(n) && n >= 0 && n <= 2
export const blank = (openedAt: number, round = 1): Sheet => ({
  openedAt,
  round,
  locked: [],
  plays: 0,
  heard: false,
  verified: false,
  script: false,
})
export function pendingRepair(r: CheckpointState) {
  return r.first?.hits.findIndex((hit, i) => !hit && !r.repaired.includes(i)) ?? -1
}

const factMatches = (r: Report | undefined, plan: StationPlan) =>
  !r || r.answers.every((n, i) => r.hits[i] === (plan.check[i].key === n))
export function compatible(r: CheckpointState, plan: StationPlan) {
  if (r.day !== plan.day || !factMatches(r.first, plan) || !factMatches(r.practice, plan)) return false
  if (r.rejected !== undefined && r.rejected === plan.check[pendingRepair(r)]?.key) return false
  return (['tomorrow', 'week'] as const).every((phase) => {
    const t = r[phase]
    return [t?.first, t?.latest].every((a) => !a || a.hit === (plan[phase].key === a.choice))
  })
}
function mark(p: Profile, row: CheckpointState, at: number, grant: boolean) {
  if (grant) logEvent(p, 'station:clear:' + row.day, '语法', true, 0, row.day, '过关', 0, at)
  ;(p.checkpoints ??= {})[row.day] = { ...row, revision: row.revision + 1, updatedAt: at }
  return true
}
function submit(p: Profile, row: CheckpointState, plan: StationPlan, at: number, active: Sheet) {
  if (active.locked.length !== 2 || active.pencil === undefined || (!active.heard && !active.script))
    return false
  const answers: Report['answers'] = [0, 0, active.pencil]
  const order = questionOrder(p.created, plan.day, active.round)
  for (const [k, n] of active.locked.entries()) answers[order[k]] = n
  const hits = answers.map((value, i) => value === plan.check[i].key) as Report['hits']
  const { plays, heard, verified, script } = active
  const report: Report = { answers, hits, at, plays, heard, verified, script, round: active.round }
  delete row.active
  if (row.first) {
    row.practice = report
    return mark(p, row, at, false)
  }
  const day = plan.day
  const id = 'station:' + day + ':check'
  // Only item 1 is a direct probe of the grammar. Item 0 may instead test
  // inference, and item 2 might have been answered without verified audio.
  if (!applyStationKnowledge(p, day, id, hits[1] ? 3 : 1, at)) return false
  row.first = report
  const passed = hits.every(Boolean)
  if (passed) row.passedAt = at
  for (const [index, skill] of (['阅读', '语法', '听力'] as const).entries()) {
    if (index === 2 && !independentHearing(report)) continue
    logEvent(p, id + ':' + index, skill, hits[index], 0, day, '练习', 0, at)
  }
  return mark(p, row, at, passed)
}

function answer(p: Profile, row: CheckpointState, plan: StationPlan, a: CheckAction, at: number) {
  const sheet = row.active
  if (!sheet) return false
  const pos = sheet.locked.length
  const index = questionOrder(p.created, plan.day, sheet.round)[pos]
  const listening = pos === 2
  if (a.type === 'play') {
    if (
      !listening ||
      sheet.script ||
      sheet.token === a.token ||
      sheet.plays >= 9999 ||
      typeof a.token !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(a.token)
    )
      return false
    row.active = { ...sheet, plays: sheet.plays + 1, token: a.token }
  } else if (a.type === 'heard') {
    if (
      !listening ||
      typeof a.verified !== 'boolean' ||
      !sheet.token ||
      sheet.token !== a.token ||
      sheet.script
    )
      return false
    row.active = { ...sheet, heard: true, verified: sheet.verified || a.verified }
    delete row.active.token
  } else if (a.type === 'show') {
    if (!listening || sheet.script) return false
    row.active = { ...sheet, script: true }
    delete row.active.token
  } else if (a.type === 'pick' || a.type === 'next') {
    if (a.index !== index || (listening && !sheet.script && !sheet.heard)) return false
    if (a.type === 'pick') {
      if (!validChoice(a.value) || sheet.pencil === a.value) return false
      row.active = { ...sheet, pencil: a.value }
    } else {
      if (sheet.pencil === undefined) return false
      if (listening) return submit(p, row, plan, at, sheet)
      row.active = { ...sheet, locked: [...sheet.locked, sheet.pencil] }
      delete row.active.pencil
    }
  } else return false
  return mark(p, row, at, false)
}

function correct(p: Profile, row: CheckpointState, plan: StationPlan, a: CheckAction, at: number) {
  if (!row.first || row.passedAt !== undefined || (a.type !== 'repair' && a.type !== 'confirm'))
    return false
  const index = pendingRepair(row)
  if (index < 0 || index !== a.index) return false
  if (a.type === 'repair') {
    if (!validChoice(a.value) || a.value === row.repairPick || a.value === row.rejected) return false
    row.repairPick = a.value
  } else {
    if (row.repairPick === undefined) return false
    if (row.repairPick === plan.check[index].key) {
      row.repaired = [...row.repaired, index]
      delete row.rejected
      if (pendingRepair(row) < 0) row.passedAt = at
    } else row.rejected = row.repairPick
    delete row.repairPick
  }
  return mark(p, row, at, row.passedAt !== undefined)
}
function transfer(
  p: Profile,
  row: CheckpointState,
  plan: StationPlan,
  a: Extract<CheckAction, { phase: Phase }>,
  at: number,
) {
  const phase = a.phase
  const status = checkpointStatus(p, plan.day, at)
  if (!status.dueId || status.due !== phase || status.dueId !== a.dueId) return false
  const prior = row[phase] ?? { attempts: 0 }
  if (a.type === 'prepare') {
    if (!validChoice(a.value) || prior.pencil === a.value) return false
    row[phase] = { ...prior, pencil: a.value }
  } else {
    if (prior.pencil === undefined || prior.attempts >= 100000) return false
    const hit = prior.pencil === plan[phase].key
    const fact = { at, choice: prior.pencil, hit }
    if (!applyStationKnowledge(p, plan.day, 'station:' + a.dueId, hit ? 3 : 1, at)) return false
    row[phase] = prior.first
      ? { attempts: prior.attempts + 1, first: prior.first, latest: fact }
      : { attempts: 1, first: fact }
    logEvent(
      p,
      'station:' + plan.day + ':' + phase,
      '语法',
      hit,
      0,
      plan.day,
      '练习',
      0,
      at,
      prior.first ? 'retry' : 'first',
    )
  }
  return mark(p, row, at, false)
}

// Call while holding the profile's existing cross-tab lock. Every edit checks
// the visible revision. Waiting, reopening or showing a report is read-only.
export function changeCheckpoint(
  p: Profile,
  plan: StationPlan,
  expected: number,
  a: CheckAction,
  at = Date.now(),
) {
  if (!Number.isSafeInteger(at) || at < 0 || at > lastTime || !canCheck(p, plan.day)) return false
  const prior = p.checkpoints?.[plan.day]
  if (
    expected >= Number.MAX_SAFE_INTEGER ||
    expected !== (prior?.revision ?? 0) ||
    (prior && (!compatible(prior, plan) || prior.updatedAt > at))
  )
    return false
  const row: CheckpointState = prior
    ? { ...prior }
    : { day: plan.day, updatedAt: at, revision: 0, active: blank(at), repaired: [] }
  if (a.type === 'prepare' || a.type === 'transfer') return transfer(p, row, plan, a, at)
  if (a.type === 'again') {
    if (row.passedAt === undefined || row.active) return false
    row.active = blank(at, (row.practice?.round ?? 1) + 1)
    return mark(p, row, at, false)
  }
  if (a.type === 'leave') {
    if (row.passedAt === undefined || !row.active) return false
    delete row.active
    return mark(p, row, at, false)
  }
  return row.active ? answer(p, row, plan, a, at) : correct(p, row, plan, a, at)
}
