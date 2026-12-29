import { chapterFor } from '../story/chapters'
import type { Recall } from './memory'
import type { Session } from './session'

// Keep a group small enough for the trip home. Start with any unclosed
// feedback. Mix recall without options, a local difficulty, and the oldest
// overdue stop so a long journey never buries an early question.
export function visitPlan(pending: Recall[], all: Map<number, Session>, origin: number) {
  if (pending.length <= 3) return pending
  const here = chapterFor(origin)
  const need = (c: Recall) => {
    if (c.missed || c.stamps.some((s) => !s.firstHit)) return 2
    return all.get(c.day)?.firstRun?.some((a) => a.transcript || a.hint) ? 1 : 0
  }
  const near = (a: Recall, b: Recall) =>
    Number(chapterFor(b.day) === here) - Number(chapterFor(a.day) === here) ||
    need(b) - need(a) ||
    Math.abs(a.day - origin) - Math.abs(b.day - origin) ||
    a.readyAt - b.readyAt
  const group: Recall[] = []
  const take = (one?: Recall) => {
    if (one && !group.includes(one) && group.length < 3) group.push(one)
  }
  const open = pending.filter((c) => c.stage === 'report')
  for (const c of open) take(c)
  const ranked = [...pending].sort(near)
  const free = (c: Recall) => !group.includes(c)
  take(ranked.find((c) => free(c) && c.index === 1))
  take(ranked.find((c) => free(c) && need(c) > 0) ?? ranked.find(free))
  take(pending.filter(free).sort((a, b) => a.readyAt - b.readyAt || a.day - b.day)[0])
  for (const c of ranked) take(c)
  return group
}
export function firstTripNote(s?: Session) {
  const run = s?.firstRun
  if (!run) return ''
  const plays = run.reduce((n, a) => n + a.plays, 0)
  const wrong = run.reduce((n, a) => n + a.misses, 0)
  return [
    plays ? '听过 ' + plays + ' 次' : '',
    run.some((a) => a.transcript) ? '看过原文' : '',
    run.some((a) => a.hint) ? '用过提示' : '',
    wrong ? '改过 ' + wrong + ' 次' : '一次完成',
  ]
    .filter(Boolean)
    .join(' · ')
}
