import { z } from 'zod'
import type { Issue, PressNote } from '../../content/press/types'
import type { Profile } from '../lib/profile'
import { logEvent } from '../lib/profile'
import { shuffle } from '../lib/exam'

export type Side = 'proof' | 'news'
export const firstDay = 61
export const count = 40
export const hours24 = 86_400_000
export const issueKey = (day: number) => 'press:v1:' + day
export const articleKey = (day: number, n: number) => 'press:' + day + ':' + n
export const lastIssueKey = 'press:desk'
export const printed = (q: PressNote) => q.proof[0].replace('＿＿', q.proof[1])
export const indexOfDay = (day: number) =>
  Number.isInteger(day) && day >= firstDay && day < firstDay + count
export const issuePath = (day?: number) => 'press' + (day ? '/' + day : '')
export const optionsFor = (seed: number, day: number, n: number, side: Side) =>
  shuffle(3, seed + day * 1103 + n * 131 + (side === 'news' ? 7993 : 37))
const choice = z.int().min(0).max(2)
const instant = z
  .int()
  .min(0)
  .max(253402300799999 - hours24)
const result = z
  .object({
    first: choice,
    at: instant,
    last: choice.optional(),
    tries: z.int().min(1).max(999),
  })
  .refine((a) => a.tries !== 1 || a.last === undefined || a.last === a.first)
  .refine((a) => a.first !== 0 || (a.last === 0 && a.tries === 1))
const section = z
  .object({ done: z.array(result).max(3), active: result.optional() })
  .refine((s) => s.done.every((a) => a.last === 0) && (!s.active || s.done.length < 3))
const state = z
  .object({ proof: section, news: section, published: instant.optional() })
  .refine((s) => (s.published !== undefined) === (s.proof.done.length === 3))
  .refine((s) => s.published === undefined || s.proof.done.every((a) => s.published! >= a.at))
  .refine((s) =>
    [...s.news.done, ...(s.news.active ? [s.news.active] : [])].every(
      (a) => s.published !== undefined && a.at >= s.published + hours24,
    ),
  )
export type Edition = z.infer<typeof state>
export const blankIssue = (): Edition => ({ proof: { done: [] }, news: { done: [] } })
export function readIssue(raw?: string): Edition {
  if (raw)
    try {
      return state.parse(JSON.parse(raw))
    } catch {
      /* A broken optional issue cannot affect the main course. */
    }
  return blankIssue()
}
export function issueState(s: Edition, now = Date.now()) {
  const due = s.published === undefined ? undefined : s.published + hours24
  // Once a reader has answered part of the second sheet a clock change must
  // not put the answers back into a locked issue.
  const available = due !== undefined && (due <= now || !!s.news.active || !!s.news.done.length)
  const complete = s.news.done.length === 3
  const mode: Side = available ? 'news' : 'proof'
  const page = s[mode]
  const n = page.done.length
  return {
    mode,
    due,
    available,
    complete,
    n,
    page,
    review: page.active?.last !== undefined,
    collect: n === 3,
  }
}
export function readingOrder(p: Pick<Profile, 'drafts'>, now = Date.now()) {
  const list = Array.from({ length: count }, (_, i) => {
    const day = firstDay + i,
      s = readIssue(p.drafts[issueKey(day)])
    return { day, s, ...issueState(s, now) }
  })
  const due = list.filter((v) => v.available && !v.complete).sort((a, b) => a.due! - b.due!)
  const running = list.find((v) => !v.collect && (v.page.active || v.n > 0))
  const newDay = list.find((v) => !v.collect && !v.available)
  const last = list.find((v) => v.day === Number(p.drafts[lastIssueKey]))
  const suggested =
    (last && !last.collect && (last.page.active || last.n > 0) ? last : null) ??
    running ??
    due[0] ??
    newDay ??
    last ??
    list[0]
  const printed = list.filter((v) => v.s.published !== undefined).length
  const first = list.flatMap((v) => v.s.proof.done)
  const later = list.flatMap((v) => v.s.news.done)
  return {
    list,
    due,
    printed,
    suggested,
    newDay,
    first,
    later,
    answerCount: first.length,
    firstHits: first.filter((a) => a.first === 0).length,
    freshCount: later.length,
    freshHits: later.filter((a) => a.first === 0).length,
  }
}
export type PrintAction = { type: 'answer'; value: number } | { type: 'correct' | 'advance' }
export function editIssue(
  p: Profile,
  issue: Issue,
  raw: string | undefined,
  side: Side,
  n: number,
  action: PrintAction,
  now = Date.now(),
) {
  const { day, notes } = issue
  if (
    !indexOfDay(day) ||
    notes.length !== 3 ||
    !Number.isInteger(n) ||
    !notes[n] ||
    !instant.safeParse(now).success
  )
    return false
  const key = issueKey(day)
  if (p.drafts[key] !== raw) return false
  const s = readIssue(raw)
  const here = issueState(s, now)
  if (here.collect || here.mode !== side || here.n !== n) return false
  const page = s[side]
  const old = page.active
  if (action.type === 'answer') {
    if (old?.last !== undefined || !choice.safeParse(action.value).success) return false
    page.active = {
      first: old?.first ?? action.value,
      at: old?.at ?? Math.max(now, here.due ?? 0),
      last: action.value,
      tries: Math.min(999, (old?.tries ?? 0) + 1),
    }
  } else if (action.type === 'correct' && old && old.last !== undefined && old.last !== 0) {
    delete old.last
  } else if (action.type === 'advance' && old?.last === 0) {
    page.done.push(old)
    delete page.active
    if (side === 'proof' && page.done.length === 3)
      s.published = Math.max(now, ...page.done.map((a) => a.at))
    // Keep editorial drills out of the graded paper and card histories.
    logEvent(
      p,
      articleKey(day, n) + ':' + side,
      side === 'proof' ? '语法' : '阅读',
      true,
      3,
      day,
      '过关',
      0,
      now,
    )
  } else return false
  p.drafts[key] = JSON.stringify(s)
  p.drafts[lastIssueKey] = String(day)
  return true
}
