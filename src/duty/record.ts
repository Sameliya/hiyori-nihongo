import { z } from 'zod'
import { shuffle } from '../lib/exam'
import { normalize } from '../lib/japanese'
import type { Profile } from '../lib/profile'
import { chapters, chapterFor } from '../story/chapters'
import { postState } from '../story/post'
import { nowPlaying } from '../adventure/memory'

export type Message = { from: string; script: string[]; quote: string; ask: string; why: string }
type Decision = { options: string[]; correct: number; consequences: string[] }
export type Assignment = {
  id: string
  day: number
  title: string
  lead: string
  call: Message & Decision
  desk: Decision & { heading: string; ask: string; lines: string[]; proof: number[]; why: string }
  later: Message & { line: string; accept: string[] }
  end: string
}
export type DutyLink = Pick<Assignment, 'id' | 'day' | 'title'> & { path: string }
export const dutyPath = (id?: string) => (id ? 'duty/' + id : 'duty')
export const dutyKey = (id: string) => 'duty:v1:' + id
export const noteKey = (id: string) => 'duty-note:v1:' + id
export const tapeKey = (id: string, index: 0 | 2) => 'duty:' + id + (index === 0 ? ':call' : ':later')
const dayMs = 86400000
type Book = Pick<Profile, 'drafts'>
const integer = z.int().nonnegative()
const index = integer.max(3)
const line = integer.max(31)
const response = z.strictObject({
  choice: index.optional(),
  proof: z.array(line).max(2),
  text: z.string().max(36),
})
const result = response.extend({
  at: integer.max(8640000000000000 - dayMs),
  right: z.boolean(),
  alone: z.boolean(),
  sawText: z.boolean().optional(),
})
const slip = z.strictObject({
  choice: index.optional(),
  proof: z.array(line).max(2),
  plays: integer.max(9999),
  heard: z.boolean(),
  shown: z.boolean(),
  playing: z.string().max(80).optional(),
  first: result.optional(),
  last: result.optional(),
  tries: integer.max(9999),
  closed: z.boolean(),
})
const entry = z.strictObject({ seed: integer.max(0x7fffffff), cards: z.array(slip).min(1).max(3) })
export type DutyRecord = z.infer<typeof entry>
export type DutyCard = z.infer<typeof slip>
export type DutyIndex = 0 | 1 | 2
const empty = (): DutyCard => ({
  proof: [],
  plays: 0,
  heard: false,
  shown: false,
  tries: 0,
  closed: false,
})
const distinct = (v: number[]) => new Set(v).size === v.length
const validAnswer = (v: z.infer<typeof response>, i: number) =>
  i === 2
    ? v.choice == null && v.proof.length === 0 && !!normalize(v.text)
    : v.choice != null && !v.text && v.proof.length === (i === 1 ? 2 : 0) && distinct(v.proof)
const independent = (s: DutyCard, i: number) => i === 1 || (s.heard && s.plays === 1 && !s.shown)
function coherent(s: DutyCard, i: number) {
  if (!distinct(s.proof) || (i !== 1 && s.proof.length) || (i === 2 && s.choice != null)) return false
  if (i === 1 && (s.shown || s.plays || s.heard || s.playing)) return false
  if (!s.plays && (s.heard || s.playing)) return false
  if ((s.closed && !s.last?.right) || (s.last && !s.first) || Boolean(s.first) !== Boolean(s.tries))
    return false
  if (!s.first) return true
  if (s.first.sawText && (s.first.alone || !s.shown)) return false
  if (!validAnswer(s.first, i) || (i !== 1 && !s.heard && !s.shown)) return false
  if (s.first.alone !== independent(s, i) && (s.first.right || (s.tries === 1 && s.last))) return false
  if (s.first.right && (s.tries !== 1 || !s.last?.right)) return false
  if (s.last) {
    if (!validAnswer(s.last, i) || s.last.at < s.first.at || s.last.alone !== independent(s, i))
      return false
    if (s.last.sawText != null && s.last.sawText !== s.shown) return false
    if (s.last.choice !== s.choice || s.last.proof.join() !== s.proof.join()) return false
    if (s.tries === 1 && JSON.stringify(s.first) !== JSON.stringify(s.last)) return false
  }
  return true
}
export function readDuty(raw?: string, q?: Assignment): DutyRecord | undefined {
  if (!raw) return
  try {
    const r = entry.parse(JSON.parse(raw))
    if (r.cards.length < 3 && r.cards.at(-1)?.closed) return
    for (const [i, s] of r.cards.entries()) {
      if (!coherent(s, i) || (i < r.cards.length - 1 && !s.closed)) return
      if (i && s.first && s.first.at < r.cards[i - 1].last!.at + (i === 2 ? dayMs : 0)) return
      if (q) {
        if (s.proof.some((n) => n >= q.desk.lines.length)) return
        for (const answer of [s.first, s.last])
          if (answer) {
            if (answer.proof.some((n) => n >= q.desk.lines.length)) return
            if (answer.right !== verdict(q, i as DutyIndex, answer)) return
          }
      }
    }
    return r
  } catch {
    return
  }
}
export const shiftDue = (r?: DutyRecord) =>
  r?.cards[1]?.closed ? r.cards[1].last!.at + dayMs : undefined
export type Status = 'new' | 'call' | 'desk' | 'waiting' | 'later' | 'done'
export function statusOf(r: DutyRecord | undefined, now = Date.now()): Status {
  if (!r) return 'new'
  if (!r.cards[0].closed) return 'call'
  if (!r.cards[1]?.closed) return 'desk'
  if (r.cards[2]?.closed) return 'done'
  return now >= shiftDue(r)! ? 'later' : 'waiting'
}
export function credit(c?: DutyCard) {
  return !!(c?.first?.right && c.first.alone)
}
export function progress(book: Book, links: DutyLink[], source: number, now = Date.now()) {
  const current = chapterFor(source)
  const rows = links.map((v, i) => {
    const record = readDuty(book.drafts[dutyKey(v.id)])
    const status = statusOf(record, now)
    const ch = chapters[i]
    const sent = postState(book, ch).sent
    const visited = !!nowPlaying(ch.end, book)?.firstRun
    return { v, record, ch, status, sent, visited, due: shiftDue(record) }
  })
  const waiting = rows.filter((c) => c.status === 'waiting').sort((a, b) => a.due! - b.due!)
  const byPlace = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    Number(b.ch === current) - Number(a.ch === current) ||
    Math.abs(source - a.ch.end) - Math.abs(source - b.ch.end)
  const next =
    rows
      .filter((c) => ['call', 'desk', 'later'].includes(c.status))
      .sort(
        (a, b) =>
          Number(!!b.record?.cards.at(-1)?.last) - Number(!!a.record?.cards.at(-1)?.last) ||
          Number(b.status === 'later') - Number(a.status === 'later') ||
          byPlace(a, b),
      )[0] ?? rows.filter((c) => c.status === 'new' && c.sent && c.visited).sort(byPlace)[0]
  const scores = [0, 1, 2].map((i) => ({
    first: rows.filter((c) => !!c.record?.cards[i]?.first).length,
    right: rows.filter((c) => credit(c.record?.cards[i])).length,
  }))
  return {
    rows,
    scores,
    next,
    waiting,
    handoffs: rows.filter((c) => c.record?.cards[1]?.closed).length,
    finished: rows.filter((c) => c.status === 'done').length,
  }
}
export function order(r: DutyRecord, i: 0 | 1) {
  return shuffle(4, r.seed + i * 3989)
}
export function correctProof(q: Assignment, ids: number[]) {
  return ids.length === 2 && distinct(ids) && ids.every((i) => q.desk.proof.includes(i))
}
export function verdict(q: Assignment, i: DutyIndex, v: z.infer<typeof response>) {
  if (i === 0) return v.choice === q.call.correct
  if (i === 1) return v.choice === q.desk.correct && correctProof(q, v.proof)
  return !!normalize(v.text) && q.later.accept.some((t) => normalize(t) === normalize(v.text))
}
export type DutyAction =
  | { kind: 'begin'; seed: number }
  | { kind: 'start' | 'end'; token: string }
  | { kind: 'transcript' | 'retry' | 'close' }
  | { kind: 'choose' | 'clip'; index: number }
  | { kind: 'submit'; text?: string }

// A recording callback can arrive after a navigation or a commit in a different tab.
// Only the matching playback can complete. All other moves compare the rendered
// snapshot inside the profile lock before changing a decision.
export function changeDuty(
  p: Book,
  q: Assignment,
  i: DutyIndex,
  raw: string | undefined,
  action: DutyAction,
  now = Date.now(),
) {
  const key = dutyKey(q.id)
  const prior = p.drafts[key]
  if (action.kind !== 'end' && prior !== raw) return false
  const r = readDuty(prior, q)
  if (!r) {
    if (action.kind !== 'begin' || i !== 0 || !integer.max(0x7fffffff).safeParse(action.seed).success)
      return false
    p.drafts[key] = JSON.stringify({ seed: action.seed, cards: [empty()] })
    return true
  }
  if (statusOf(r, now) !== (['call', 'desk', 'later'] as const)[i]) return false
  const c = r.cards[i]
  if (!c || c.closed || !integer.safeParse(now).success || (i > 0 && now < r.cards[i - 1].last!.at))
    return false
  switch (action.kind) {
    case 'begin':
      return false
    case 'start':
      if (
        i === 1 ||
        c.last ||
        typeof action.token !== 'string' ||
        !action.token.trim() ||
        action.token.length > 80
      )
        return false
      c.plays = Math.min(c.plays + 1, 9999)
      c.playing = action.token
      break
    case 'end':
      if (!c.playing || c.playing !== action.token || c.last) return false
      c.heard = true
      delete c.playing
      break
    case 'transcript':
      if (i === 1 || c.shown || c.last) return false
      c.shown = true
      delete c.playing
      break
    case 'choose':
      if (
        i === 2 ||
        c.last ||
        !index.safeParse(action.index).success ||
        (i === 0 && !c.heard && !c.shown)
      )
        return false
      c.choice = action.index
      break
    case 'clip':
      if (
        i !== 1 ||
        c.last ||
        !line.safeParse(action.index).success ||
        action.index >= q.desk.lines.length
      )
        return false
      if (c.proof.includes(action.index)) c.proof = c.proof.filter((n) => n !== action.index)
      else if (c.proof.length < 2) c.proof.push(action.index)
      else return false
      break
    case 'submit': {
      if (c.last || (i !== 1 && !c.heard && !c.shown) || (i === 2 && typeof action.text !== 'string'))
        return false
      const answer = {
        choice: c.choice,
        proof: c.proof.slice(),
        text: i === 2 ? (action.text ?? '').trim() : '',
      }
      if (!response.safeParse(answer).success || !validAnswer(answer, i)) return false
      if (i === 1 && answer.proof.some((n) => n >= q.desk.lines.length)) return false
      const mark = {
        ...answer,
        right: verdict(q, i, answer),
        at: Math.max(now, c.first?.at ?? 0),
        alone: independent(c, i),
        sawText: c.shown,
      }
      if (!result.safeParse(mark).success) return false
      delete c.playing
      c.last = mark
      c.first ??= mark
      c.tries = Math.min(9999, c.tries + 1)
      if (i === 2) delete p.drafts[noteKey(q.id)]
      break
    }
    case 'retry':
      if (!c.last || c.last.right) return false
      if (i === 1 && !correctProof(q, c.proof)) c.proof = []
      if (i === 0 || c.choice !== q.desk.correct) delete c.choice
      delete c.last
      break
    case 'close':
      if (!c.last?.right) return false
      c.closed = true
      if (i < 2) r.cards.push(empty())
      break
    default:
      return false
  }
  if (!coherent(c, i)) return false
  p.drafts[key] = JSON.stringify(r)
  return true
}
