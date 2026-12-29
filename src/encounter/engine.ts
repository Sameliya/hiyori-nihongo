import { readRecord } from '../lib/domains'
import { shuffle } from '../lib/exam'
import type { Profile } from '../lib/profile'
import type { Course } from '../lib/course'
import { resume, sessionKey, type Action, type Session, type Task } from '../adventure/session'
import { taskFor } from '../adventure/scenes'
import { stops, type Stop } from '../adventure/route'
import { parcel, repair } from './clues'
import type { Encounters, Sender, Slip } from './schema'

type Diary = Pick<Profile, 'drafts' | 'encounters' | 'domains'>
type Slot = { slot: string; key: string; slip: Slip | undefined; sender?: Sender }
export type Evidence = Slot & ReturnType<typeof parcel> & { right: number }
export type PaperAction =
  | { type: 'select'; index: number }
  | { type: 'place'; index: number }
  | { type: 'attach' }
  | { type: 'hint' }

export function senderOf(s: Session): Sender | undefined {
  // Never infer a delivery from the current replay. Require the right identity
  // as well as the choice of person in the first, completed registration.
  const original = s.firstRun
  if (!original || original.length !== 4) return
  if (original[1].last === '听林的留言' && original[2].last === '留学生') return 'rin'
  if (original[1].last === '听田中的留言' && original[2].last === '日语老师') return 'tanaka'
}

function delivery(p: Diary) {
  const start = stops[0]
  const saved = readRecord(p, sessionKey(start))
  if (!saved) return
  const hakata = resume(start, saved, 0)
  const sender = senderOf(hakata)
  if (!sender) return
  const key = 'counter-v1/' + sender + '/' + (hakata.firstAt ?? 0)
  const token = p.encounters?.parcel
  const slip = token?.sender === sender && token.receipt.key === key ? token.receipt : undefined
  return { sender, key, slip, slot: 'parcel', seed: hakata.firstAt ?? 0 }
}

function make(slot: Slot, seed: number, card: ReturnType<typeof parcel>): Evidence {
  const order = shuffle(card.fragments.length, seed)
  return { ...slot, ...card, right: order.indexOf(0), fragments: order.map((i) => card.fragments[i]) }
}

function parcelCard(p: Diary) {
  const item = delivery(p)
  if (!item) return
  // A parcel belongs to the sender's original booking. Redoing a station
  // with a different seed cannot shuffle the labels on a resolved parcel.
  return make(item, (item.sender === 'rin' ? 271 : 1019) + item.seed, parcel(item.sender))
}

function stamped(card: Evidence) {
  return card.slip?.found && card.slip.last === card.right
}

export function receivedFrom(p: Diary) {
  const card = parcelCard(p)
  return card && stamped(card) ? card.sender : undefined
}

export function assistedEncounter(p: Diary, day: number) {
  if (day !== 9) return false
  const card = parcelCard(p)
  return (
    !!card?.slip && (card.slip.hint || (card.slip.first !== undefined && card.slip.first !== card.right))
  )
}

export function sceneEvidence(
  p: Diary,
  station: Stop,
  course: Course,
  s: Session,
  task?: Task,
): Evidence | null {
  const day = station.day,
    step = s.history.length
  if (day < 1 || day > 11 || day !== course.day || s.current.solved || step >= station.steps) return null
  const t = task ?? taskFor(station, course, s)
  if (!t || t.branch || (t.lines?.length && !s.current.transcript && !s.current.plays)) return null
  // Only a second genuine error in this step opens the evidence desk.
  // Return early so a first miss can never reopen the day-nine parcel.
  if (s.current.misses === 1) return null
  if (s.current.misses >= 2 && s.current.last) {
    const carried = (day === 10 && step === 0) || (day === 11 && step === 1) ? receivedFrom(p) : undefined
    const card = repair(day, s, carried)
    if (!card) return null
    const slot = day + '.' + step
    const prior = p.encounters?.repairs[slot]
    const wrong = t.choices.length ? t.choices.indexOf(s.current.last) : s.current.last
    const key = ['repair-v1', slot, s.seed, s.firstAt ?? 0, s.current.misses, wrong, carried ?? ''].join(
      '/',
    )
    const slip = prior?.key === key ? prior : undefined
    return make({ slot, key, slip }, s.seed + day * 17 + step * 29 + s.current.misses * 109, card)
  }
  if (day === 9 && !step && !s.firstRun) return parcelCard(p) ?? null
  return null
}

export function encounterFor(
  p: Diary,
  station: Stop,
  course: Course,
  s: Session,
  task?: Task,
): Evidence | null {
  const card = sceneEvidence(p, station, course, s, task)
  return card && !stamped(card) ? card : null
}

// This guard is called inside the same store lock as the original submission.
// Hearing a clue, opening a transcript or asking for help remains possible.
export function allowsEncounter(
  p: Diary,
  station: Stop,
  course: Course,
  s: Session,
  action: Action,
): boolean {
  switch (action.type) {
    case 'answer':
    case 'deliver':
    case 'edit':
    case 'dial':
    case 'tile':
    case 'reset':
      return !encounterFor(p, station, course, s)
    default:
      return true
  }
}

export function paperMove(
  p: Diary,
  station: Stop,
  course: Course,
  seen: string | undefined,
  expected: Pick<Evidence, 'key' | 'slip'>,
  action: PaperAction,
) {
  const raw = readRecord(p, sessionKey(station))
  if (!raw || raw !== seen) return false
  const active = resume(station, raw, 0)
  const card = encounterFor(p, station, course, active)
  if (!card || card.key !== expected.key || card.slip?.version !== expected.slip?.version) return false
  const prior = card.slip
  const slip: Slip = {
    key: card.key,
    tries: 0,
    found: false,
    hint: false,
    ...prior,
    version: ((prior?.version ?? 0) % Number.MAX_SAFE_INTEGER) + 1,
  }
  switch (action.type) {
    case 'select': {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= card.fragments.length)
        return false
      if (slip.picked === action.index) delete slip.picked
      else slip.picked = action.index
      break
    }
    case 'hint':
      if (slip.hint) return false
      slip.hint = true
      break
    case 'place':
    case 'attach':
      if (action.type === 'place') {
        if (!Number.isInteger(action.index) || action.index < 0 || action.index >= card.fragments.length)
          return false
        slip.picked = action.index
      }
      if (slip.picked == null || (slip.last === slip.picked && slip.picked !== card.right)) return false
      slip.first ??= slip.picked
      slip.last = slip.picked
      slip.found = slip.picked === card.right
      slip.tries = Math.min(999, slip.tries + 1)
      break
    default:
      return false
  }
  const book: Encounters = p.encounters ?? (p.encounters = { repairs: {} })
  if (card.sender) book.parcel = { sender: card.sender, receipt: slip }
  else book.repairs[card.slot] = slip
  return true
}
