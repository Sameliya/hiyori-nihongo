import { shuffle } from '../lib/exam'
import { knowledgeKey, nodeDue } from '../knowledge/schedule'
import { editionRoute } from '../knowledge/mastery'
import type { Knowledge, KnowledgeType } from '../knowledge/schema'
import type { Dispatch } from './types'
import type { Headline } from './lineup'
import type { Assignment, Edition } from './schema'

export type Journal = { edition?: Edition; knowledge?: Knowledge; created: number }
type Feedback = {
  type: KnowledgeType
  id: string
  label: string
  rating: 1 | 2 | 3
  source: 'edition'
  day: 100
  at: number
  eventId: string
  assisted: boolean
  route: string
}
export type Action =
  | { type: 'select'; choice: number }
  | { type: 'text' | 'started' | 'heard' | 'submit' | 'reveal' }
  | { type: 'cite'; line: number; also?: number }
  | { type: 'amend'; choice: number }
  | { type: 'practice'; ref: string; choice: number | null; turns: number; due: number | null }

export type Send = (action: Action, version?: number) => Promise<boolean>
export const route = (id: string, ref?: string) => 'edition/' + id + (ref ? '/' + ref : '')
export function nextReview(journal: Journal, sources: readonly Headline[]) {
  const menu = new Map(sources.map((d) => [d.id, d]))
  let earliest: { path: string; title: string; at: number } | undefined
  for (const node of Object.values(journal.knowledge?.nodes ?? {})) {
    const path = editionRoute(node)
    if (!path || (node.type !== 'word' && node.type !== 'grammar')) continue
    const [, id, ref] = path.split('/')
    const article = menu.get(id)
    if (!article || journal.edition?.entries[id]?.filed === undefined) continue
    if (ref !== undefined && !journal.edition.entries[id].work?.[ref]) continue
    const at = nodeDue(node)
    if (!earliest || at < earliest.at) earliest = { path, title: article.title, at }
  }
  return earliest
}
export const clip = (id: string) => 'edition:' + id
export const issueSeed = (p: Journal, id: string) => {
  let seed = p.created | 0
  for (const char of id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) | 0
  return seed
}

const valid = (value: number, total: number) => Number.isInteger(value) && value >= 0 && value < total
export const canJudge = (item: Dispatch, row?: Assignment) =>
  item.mode === 'read' || !!row?.text || !!row?.heard
export const phase = (r?: Assignment) =>
  !r?.first ? 'pick' : !r.proof?.hits ? 'cite' : r.filed === undefined ? 'amend' : 'filed'

// Preserve full sentences and quoted clauses. Consecutive sentences crossed
// by the editor's marked quotation make up one selectable passage.
export function quotes(d: Dispatch) {
  const text = d.passage
  const spans = [d.proof, ...(d.corroboration ?? [])]
    .map((quote) => {
      const start = text.indexOf(quote)
      if (start < 0 || !quote.trim() || text.indexOf(quote, start + 1) >= 0)
        throw Error('稿件引文无法唯一定位 ' + d.id)
      return { start, end: start + quote.length, quote }
    })
    .sort((a, b) => a.start - b.start)
  if (spans.length > 2 || (spans[1] && spans[0].end > spans[1].start)) throw Error('引文范围重叠 ' + d.id)
  return spans
}
export function fragments(d: Dispatch) {
  const text = d.passage
  const spans = quotes(d)
  const rows: { text: string; proof: boolean }[] = []
  let left = 0,
    depth = 0
  function append(right: number) {
    const content = text.slice(left, right).trim()
    if (content)
      rows.push({ text: content, proof: spans.some((span) => left <= span.start && right >= span.end) })
    left = right
  }
  for (let j = 0; j < text.length; j++) {
    const ch = text[j]
    if ('「『（【'.includes(ch)) depth++
    if ('」』）】'.includes(ch)) depth = Math.max(0, depth - 1)
    if (ch !== '\n' && (depth || !'。！？!?'.includes(ch))) continue
    if (spans.some(({ start, end }) => j + 1 > start && j + 1 < end)) continue
    append(j + 1)
  }
  append(text.length)
  if (rows.length === 1 && d.proof !== text && spans.length === 1) {
    rows.length = 0
    left = 0
    append(spans[0].start)
    append(spans[0].end)
    append(text.length)
  }
  if (rows.filter((r) => r.proof).length !== spans.length) throw Error('两条判据需落在不同原句 ' + d.id)
  return rows
}

export const listeningType = (d: Dispatch) =>
  d.skill === '课题理解' ? '任务理解' : (d.skill ?? '要点理解')

export type Card = {
  ref: string
  type: 'word' | 'grammar'
  id: string
  label: string
  meaning: string
  example: string
  reading?: string
}
export function cards(d: Dispatch): Card[] {
  const lines = fragments(d).map((part) => part.text)
  return [
    ...d.patterns.map((g, i) => ({
      ref: 'g' + i,
      type: 'grammar' as const,
      id: g.form.replace(/^[~〜～]+/u, ''),
      label: g.form,
      meaning: g.gloss,
      example: g.example,
    })),
    ...d.words.map((w, i) => ({
      ref: 'w' + i,
      type: 'word' as const,
      id: w.term + '・' + w.reading,
      label: w.term,
      meaning: w.zh,
      reading: w.reading,
      example: lines.find((line) => line.includes(w.term)) ?? '',
    })),
  ]
}

// The same word or construction may also occur on a trip or in another
// article. The common knowledge clock decides when it can be scored again.
export function drill(journal: Journal, d: Dispatch, card: Card, now: number, bank = cards(d)) {
  const topic = knowledgeKey(card.type, card.id)
  const common = journal.knowledge?.nodes[topic]
  const stamp = journal.edition?.entries[d.id]?.work?.[card.ref]
  const due = common ? nodeDue(common) : null
  const turns = stamp?.turns ?? 0
  const previous = stamp?.latest ?? stamp?.first
  const ready = due === null ? !stamp : due <= now && (!previous || due > previous.at)
  const reverse = !!(turns % 2)
  const choices = bank.filter((c) => c.type === card.type)
  const correct = choices.findIndex((c) => c.ref === card.ref)
  const seed = issueSeed(journal, d.id + card.ref + ':' + turns)
  const order = shuffle(choices.length, seed)
  return { due, turns, ready, stamp, reverse, correct, order, choices }
}

function commit(journal: Journal, d: Dispatch, r: Assignment) {
  if (!journal.edition) journal.edition = { version: 1, last: d.id, entries: {} }
  journal.edition.entries[d.id] = r
  journal.edition.last = d.id
  return true
}
function empty(at: number): Assignment {
  return { rev: 0, started: at, text: false, listens: 0, heard: 0 }
}

// Resolve the current revision and knowledge-node deadline inside the same
// transaction. In particular, a late end callback cannot mark a new playback.
export function change(
  journal: Journal,
  d: Dispatch,
  expected: number,
  action: Action,
  at: number,
  feedback: (event: Feedback) => boolean,
  recorded = false,
) {
  const row = journal.edition?.entries[d.id] ?? empty(at)
  if (row.rev !== expected || !Number.isSafeInteger(at) || at < row.started || at > 253402300799999)
    return false
  const current = phase(row)
  const next = (patch: Partial<Assignment>) => {
    const updated = { ...row, ...patch, rev: row.rev + 1 }
    if (d.mode === 'read' && updated.filed !== undefined && row.filed === undefined) {
      const hit = updated.first?.hit && updated.proof?.count === 1 && !updated.proof.shown
      if (
        !feedback({
          type: 'reading',
          id: 'edition:' + d.id,
          label: d.title,
          source: 'edition',
          day: 100,
          at,
          route: route(d.id, 'read'),
          eventId: 'edition:' + d.id + ':claim',
          rating: hit ? 3 : 1,
          assisted: !!updated.proof?.shown,
        })
      )
        return false
    }
    return commit(journal, d, updated)
  }
  if (action.type === 'practice') {
    if (current !== 'filed' || at < row.filed!) return false
    const bank = cards(d)
    const card = bank.find((c) => c.ref === action.ref)
    if (!card) return false
    const drillNow = drill(journal, d, card, at, bank)
    if (!drillNow.ready || action.turns !== drillNow.turns || action.due !== drillNow.due) return false
    if (action.choice !== null && !valid(action.choice, drillNow.choices.length)) return false
    const first = drillNow.stamp?.first
    const hit = action.choice === drillNow.correct
    const result = { at, choice: action.choice, hit }
    const turns = drillNow.turns + 1
    const work = {
      ...row.work,
      [card.ref]: first ? { first, latest: result, turns } : { first: result, turns },
    }
    if (
      !feedback({
        source: 'edition',
        day: 100,
        at,
        eventId: 'edition:' + d.id + ':' + card.ref + ':' + turns,
        type: card.type,
        id: card.id,
        label: card.label,
        route: route(d.id, card.ref),
        rating: hit ? 3 : action.choice === null ? 2 : 1,
        assisted: action.choice === null,
      })
    )
      return false
    return next({ work })
  }
  if (current === 'filed') return false
  if (current === 'pick') {
    if (action.type === 'started' && d.mode === 'listen' && recorded)
      return next({ listens: row.listens + 1 })
    if (action.type === 'heard' && d.mode === 'listen' && recorded && row.heard < row.listens)
      return next({ heard: row.heard + 1 })
    if (action.type === 'text' && d.mode === 'listen' && !row.text) return next({ text: true })
    if (!canJudge(d, row)) return false
    if (action.type === 'select' && valid(action.choice, 4) && action.choice !== row.pencil)
      return next({ pencil: action.choice })
    if (action.type !== 'submit' || row.pencil === undefined) return false
    const first = { at, pick: row.pencil, hit: row.pencil === d.key }
    if (d.mode === 'listen' && row.heard > 0) {
      const skill = listeningType(d)
      const assisted = row.text || row.listens !== 1
      if (
        !feedback({
          type: 'listening',
          id: 'edition:' + d.id,
          label: skill + ' · ' + d.title,
          day: 100,
          at,
          source: 'edition',
          route: route(d.id),
          eventId: 'edition:' + d.id + ':heard',
          rating: first.hit ? (assisted ? 2 : 3) : 1,
          assisted,
        })
      )
        return false
    }
    const picked = { ...row, first, rev: row.rev + 1 }
    delete picked.pencil
    return commit(journal, d, picked)
  }
  if (!row.first || at < row.first.at) return false
  if (current === 'cite') {
    if (action.type !== 'cite' && action.type !== 'reveal') return false
    const evidence = fragments(d)
    const shown = action.type === 'reveal'
    if (shown && !row.proof) return false
    const expected = evidence.flatMap((item, i) => (item.proof ? [i] : []))
    const picks =
      action.type === 'cite'
        ? [action.line, ...(action.also === undefined ? [] : [action.also])].sort((a, b) => a - b)
        : expected
    if (
      picks.length !== expected.length ||
      new Set(picks).size !== picks.length ||
      picks.some((i) => !valid(i, evidence.length))
    )
      return false
    const [line, also] = picks
    if (line === row.proof?.last && also === row.proof.lastAlso) return false
    const hits = picks.every((i, j) => i === expected[j])
    const proof = {
      first: row.proof?.first ?? line,
      last: line,
      ...(also === undefined ? {} : { lastAlso: also, firstAlso: row.proof?.firstAlso ?? also }),
      hits,
      shown,
      count: (row.proof?.count ?? 0) + 1,
    }
    return next(hits && row.first.hit ? { proof, filed: at } : { proof })
  }
  if (
    action.type !== 'amend' ||
    !valid(action.choice, 4) ||
    row.first.hit ||
    action.choice === row.first.pick ||
    action.choice === row.revision
  )
    return false
  return next({
    revision: action.choice,
    corrections: (row.corrections ?? 0) + 1,
    ...(action.choice === d.key ? { filed: at } : {}),
  })
}

export function firstLabel(d: Dispatch, row: Assignment) {
  if (!row.first) return ''
  const label =
    d.mode === 'read' ? '阅读' : row.text ? '看稿辅助' : row.listens > 1 ? '重听辅助' : '只听一遍'
  return label + ' · ' + (row.first.hit ? '首答正确' : '首答有误')
}
