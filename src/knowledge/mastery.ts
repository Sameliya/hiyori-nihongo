import {
  knowledgeTypes,
  type KnowledgeNode,
  type KnowledgeType,
  type Outcome,
  type Source,
} from './schema'
import { nodeDue, type KnowledgeSource } from './schedule'

export const types: Record<KnowledgeType, string> = {
  word: '词汇',
  kanji: '汉字',
  grammar: '语法',
  listening: '听力',
  reading: '阅读',
}
export const outcomes: Record<Outcome, string> = {
  correct: '独立答对',
  miss: '答错',
  assisted: '借助提示',
  rated: '翻卡自评',
  legacy: '旧记录',
}
export const lastOutcome = (node: KnowledgeNode) =>
  node.last === 'rated' && node.lastRating === 2 ? '自评困难' : outcomes[node.last]
export const sources: Record<Source, string> = {
  card: '复习卡',
  office: '邮局',
  typecase: '活字房',
  press: '旅行小报',
  recall: '旅途回访',
  duty: '值班',
  course: '日课',
  advanced: 'N1 加练',
  edition: '第二季',
  practice: '回想',
}
export type MasteryState = 'weak' | 'stable' | 'learning'
export function masteryState(n: KnowledgeNode, now: number): MasteryState {
  if (n.weak) return 'weak'
  return n.streak >= 2 && n.memory.state === 2 && n.memory.stability >= 7 && nodeDue(n) > now
    ? 'stable'
    : 'learning'
}

type Totals = { studied: number; weak: number; stable: number; due: number }
const empty = (): Totals => ({ studied: 0, weak: 0, stable: 0, due: 0 })
export type MasteryRow = { key: string; node: KnowledgeNode; state: MasteryState; due: number }
function count(total: Totals, item: MasteryRow, now: number) {
  total.studied++
  if (item.state === 'weak') total.weak++
  if (item.state === 'stable') total.stable++
  if (item.due <= now) total.due++
}
export function mastery(p: KnowledgeSource, now: number) {
  const rows: MasteryRow[] = []
  const all = empty()
  const byType = Object.fromEntries(knowledgeTypes.map((type) => [type, empty()])) as Record<
    KnowledgeType,
    Totals
  >
  for (const [key, node] of Object.entries(p.knowledge?.nodes ?? {})) {
    if (!node.memory.reps) continue
    const item = { key, node, state: masteryState(node, now), due: nodeDue(node) }
    rows.push(item)
    count(all, item, now)
    count(byType[node.type], item, now)
  }
  rows.sort(
    (a, b) =>
      Number(b.state === 'weak') - Number(a.state === 'weak') ||
      a.due - b.due ||
      b.node.misses - a.node.misses ||
      a.node.day - b.node.day ||
      a.key.localeCompare(b.key),
  )
  return { all, byType, rows }
}
export const formatDue = (at: number, now = Date.now()) =>
  at <= now
    ? '可回想'
    : new Date(at).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
export const knowledgePath = (key: string) => 'today/knowledge/' + encodeURIComponent(key)
export function editionRoute(node: KnowledgeNode) {
  const src = node.origin
  if (
    src.source === 'edition' &&
    src.route &&
    /^edition\/(?:[a-zA-Z0-9_-]+(?:\/(?:[gw][0-3]|read))?|file-(?:[1-9]|10)\/q[0-2])$/.test(src.route)
  )
    return src.route
}

function normalizeQuery(text: string) {
  return text
    .trim()
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/gu, (k) => String.fromCharCode(k.charCodeAt(0) - 96))
}
export function searchKnowledge(rows: MasteryRow[], query: string) {
  const term = normalizeQuery(query)
  if (!term) return rows
  return rows.filter(({ key, node }) =>
    normalizeQuery(
      key.slice(key.indexOf(':') + 1) + ' ' + node.label + ' ' + sources[node.source],
    ).includes(term),
  )
}
