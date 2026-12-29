import type { Profile } from '../lib/profile'
import type { PracticeRef } from './engine'
import type { KnowledgeNode } from './schema'

export type HearingStep = { kind: 'transcript' } | { kind: 'start' | 'end'; token: string }

export function hearingCredit(node: KnowledgeNode) {
  const s = node.hearing
  if (s?.shown) return 'assisted'
  if (!s?.heard) return 'waiting'
  return s.plays === 1 ? 'independent' : 'assisted'
}

// Store just exposure to the already answered recording. A refresh, a
// second tab, and a stopped playback cannot turn a replay into a blind hit.
export function recordHearing(p: Profile, ref: PracticeRef, step: HearingStep, at: number) {
  if (!p.knowledge || !Object.hasOwn(p.knowledge.nodes, ref.id) || !Number.isSafeInteger(at)) return false
  const node = p.knowledge.nodes[ref.id]
  if (
    node.origin.source !== 'duty' ||
    node.type !== 'listening' ||
    node.memory.reps !== ref.reps ||
    node.memory.due !== ref.due ||
    Date.parse(ref.due) > at
  )
    return false
  const s = node.hearing ?? { plays: 0, heard: false, shown: false, ended: false }
  if (step.kind === 'transcript') {
    if (s.shown) return false
    node.hearing = { ...s, shown: true }
    return true
  }
  if (!step.token || step.token.length > 80) return false
  if (step.kind === 'start') {
    if (s.token === step.token) return false
    node.hearing = { ...s, plays: Math.min(9999, s.plays + 1), token: step.token, ended: false }
    return true
  }
  if (!s.plays || s.ended || s.token !== step.token) return false
  node.hearing = { ...s, heard: true, ended: true }
  return true
}
