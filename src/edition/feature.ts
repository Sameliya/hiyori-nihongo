import type { PairState } from './feature-schema'
import type { Feature } from '../../content/features/types'
import { applyKnowledge } from '../knowledge/engine'
import type { Profile } from '../lib/profile'

export const skills = ['限定条件', '跨文对照', '情境推断'] as const
export type PairAction =
  { type: 'turn'; position: number } | { type: 'pick'; value: number } | { type: 'file' }
export const pairPath = (id: number) => 'edition/file-' + id
export const pairId = (id: number, i: number) => 'pair-' + id + '-' + i
export const pairKey = (id: number, i: number) => 'reading:' + pairId(id, i)
export function workOnPair(p: Profile, d: Feature, revision: number, act: PairAction, now = Date.now()) {
  const last = p.features?.[d.id]
  if (
    (last?.rev ?? 0) !== revision ||
    last?.handed !== undefined ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    now < (last?.start ?? 0) ||
    now > 253402300799999
  )
    return false
  const row: PairState = last
    ? { ...last, answers: [...last.answers] }
    : { position: 0, rev: 0, answers: [-1, -1, -1], start: now }
  switch (act.type) {
    case 'pick':
      if (
        !Number.isInteger(act.value) ||
        act.value < 0 ||
        act.value > 3 ||
        row.answers[row.position] === act.value
      )
        return false
      row.answers[row.position] = act.value
      break
    case 'turn':
      if (
        !Number.isInteger(act.position) ||
        act.position < 0 ||
        act.position > 2 ||
        act.position === row.position
      )
        return false
      row.position = act.position
      break
    case 'file': {
      if (row.answers.includes(-1)) return false
      row.handed = now
      row.correct = [false, false, false]
      // No reveal or individual grading before submission. Build all three
      // reading records in one transaction, or keep the whole earlier sheet.
      const next = { ...p, knowledge: p.knowledge && { ...p.knowledge, nodes: { ...p.knowledge.nodes } } }
      for (const [i, q] of d.questions.entries()) {
        const hit = row.answers[i] === q.key
        row.correct[i] = hit
        if (
          !applyKnowledge(next, {
            source: 'edition',
            day: 100,
            id: pairId(d.id, i),
            type: 'reading',
            label: skills[i] + ' · ' + d.title,
            at: now,
            route: pairPath(d.id) + '/q' + i,
            eventId: 'pair:' + d.id + ':' + i,
            rating: hit ? 3 : 1,
          })
        )
          return false
      }
      p.knowledge = next.knowledge
      break
    }
    default:
      return false
  }
  row.rev++
  ;(p.features ??= {})[d.id] = row
  return true
}
export function featureReport(p: Pick<Profile, 'features'>) {
  const sheets = Object.values(p.features ?? {}).filter((s) => s.correct)
  const totals = skills.map((label, i) => ({
    label,
    right: sheets.filter((sheet) => sheet.correct![i]).length,
    total: sheets.length,
  }))
  return { done: sheets.length, right: totals.reduce((a, v) => a + v.right, 0), totals }
}
