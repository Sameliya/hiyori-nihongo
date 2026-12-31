// Each entry represents one tested skill. The source files keep the submitted
// answers, points, and story progression. Here we keep only scoring evidence
// and the one schedule shared across activities.
import { current, isDraft } from 'immer'
import { hearingCredit } from './hearing'
import { createEmptyCard, fsrs, type Grade } from 'ts-fsrs'
import type { Flash, Profile } from '../lib/profile'
import { shuffle } from '../lib/exam'
import { bundles } from '../advanced/vocabulary'
import { problem, readings } from '../advanced/practice'
import { quizItem, quizRow, supplementRow } from '../records/answers'
import { readStamps } from '../adventure/memory'
import { chapters } from '../story/chapters'
import { readDuty } from '../duty/record'
import { loadCase } from '../typecase/case'
import { readIssue } from '../press/desk'
import { finished, readOffice } from '../postoffice/game'
import typecases from './typecases.json' with { type: 'json' }
import type { KnowledgeNode, Origin, Outcome, Source, Memory } from './schema'
import {
  articleTopic,
  cardTopic,
  glyphTopic,
  hearingTopic,
  lessonTopic,
  scheduledCard,
  topicKey,
  wordTopic,
  type Topic,
} from './schedule'

const dayMs = 86400000
const lastDate = 253402300799999 - 36500 * dayMs
const engine = fsrs({ enable_fuzz: false, request_retention: 0.9 })
const validTime = (at: number) => Number.isSafeInteger(at) && at >= 0 && at <= lastDate
const isGrade = (value: number): value is Grade => Number.isInteger(value) && value >= 1 && value <= 4

type Score = Topic & {
  at: number
  eventId: string
  rating: Grade
  origin: Origin
  source?: Source
  assisted?: boolean
  result?: Outcome
  memory?: Memory
  legacyDue?: number
  // An early replay after seeing the answer cannot extend a due date.
  rehearsed?: boolean
}
export type KnowledgeEvent = Topic & {
  at: number
  eventId: string
  rating: Grade
  source?: 'edition'
  assisted?: boolean
  route?: string
}

export function advanceKnowledge(memory: Memory | undefined, rating: Grade, at: number): Memory {
  const now = new Date(at)
  const next = engine.next(memory ?? createEmptyCard(now), now, rating).card
  return { ...next, due: next.due.toISOString(), last_review: next.last_review?.toISOString() }
}

function accept(p: Profile, e: Score) {
  if (
    !validTime(e.at) ||
    !isGrade(e.rating) ||
    !e.eventId ||
    e.eventId.length > 420 ||
    !e.label.trim() ||
    e.label.length > 300 ||
    !Number.isInteger(e.day) ||
    e.day < 1 ||
    e.day > 5000
  )
    return false
  const key = topicKey(e)
  if (key.length > 330 || /[\n\r]/.test(key) || key.length <= e.type.length + 1) return false
  const node = p.knowledge?.nodes[key]
  if (node?.recent === e.eventId || node?.receipts?.includes(e.eventId)) return false
  const then = node?.memory.last_review ? Date.parse(node.memory.last_review) : -1
  // Never turn a delayed/conflicting write into an extra same-day review.
  if (e.at < then) return false
  const source = e.source ?? e.origin.source
  const grade = e.assisted && e.rating > 2 ? 2 : e.rating
  const result =
    e.result ?? (grade === 1 ? 'miss' : e.assisted ? 'assisted' : grade === 2 ? 'rated' : 'correct')
  if (e.rehearsed && (result === 'correct' || result === 'rated')) return false
  const memory = e.memory ? { ...e.memory } : advanceKnowledge(node?.memory, grade, e.at)
  if (e.legacyDue !== undefined && validTime(e.legacyDue) && e.legacyDue >= e.at)
    memory.due = new Date(e.legacyDue).toISOString()
  const miss = result === 'miss'
  const assisted = result === 'assisted' || !!e.assisted
  const independent = result === 'correct' && !assisted
  const lapse = miss || assisted || (result === 'rated' && grade === 2)
  const spaced = independent && (node?.lastIndependent == null || e.at - node.lastIndependent >= dayMs)
  const streak = lapse ? 0 : (node?.streak ?? 0) + Number(spaced)
  // Preserve a locally replayable question if another form is self-rated.
  const preserve =
    node &&
    (source === 'card' ||
      source === 'practice' ||
      (source === 'edition' && node.origin.source !== 'edition'))
  const receipts = source === 'edition' ? [...(node?.receipts ?? []), e.eventId] : node?.receipts
  const updated: KnowledgeNode = {
    type: e.type,
    label: preserve ? node.label : e.label,
    day: preserve ? node.day : e.day,
    origin: preserve ? node.origin : e.origin,
    memory,
    first: node?.first ?? result,
    last: result,
    source,
    correct: (node?.correct ?? 0) + Number(independent),
    misses: (node?.misses ?? 0) + Number(miss),
    assisted: (node?.assisted ?? 0) + Number(assisted),
    ratings: (node?.ratings ?? 0) + Number(result === 'rated'),
    ...(result !== 'legacy' ? { lastRating: grade } : {}),
    streak,
    weak: lapse || (!independent && (node?.weak ?? false)),
    recent: e.eventId,
    ...(spaced
      ? { lastIndependent: e.at }
      : !lapse && node?.lastIndependent != null
        ? { lastIndependent: node.lastIndependent }
        : {}),
    ...(receipts ? { receipts } : {}),
  }
  ;(p.knowledge ??= { version: 1 as const, nodes: {} }).nodes[key] = updated
  return true
}

// Edition chapters can re-present the same receipt on resume. Its id is
// unique per question attempt, shared by all concepts that question tests.
export function applyKnowledge(p: Profile, e: KnowledgeEvent) {
  if (e.route !== undefined && (!e.route.length || e.route.length > 300)) return false
  const origin: Origin = { source: 'edition', ...(e.route ? { route: e.route } : {}) }
  return accept(p, { ...e, source: 'edition', origin })
}

// A station question exercises the same grammar as the lesson card.
// A stable per-round receipt prevents a replay from advancing FSRS twice.
export function applyStationKnowledge(
  p: Profile,
  day: number,
  eventId: string,
  rating: 1 | 2 | 3,
  at: number,
) {
  const topic = lessonTopic(day)
  if (!topic || !eventId.startsWith('station:' + day + ':')) return false
  const ok = accept(p, {
    ...topic,
    at,
    eventId,
    rating,
    assisted: rating === 2,
    origin: { source: 'course', day, quiz: true },
  })
  if (!ok) return false
  const node = p.knowledge!.nodes[topicKey(topic)]
  node.receipts = [...(node.receipts ?? []), eventId]
  return true
}

export type PracticeRef = { id: string; reps: number; due: string }
export function reviewKnowledge(
  p: Profile,
  ref: PracticeRef,
  rating: Grade,
  at: number,
  objective = false,
) {
  if (!p.knowledge || !Object.hasOwn(p.knowledge.nodes, ref.id)) return false
  const old = p.knowledge.nodes[ref.id]
  if (!old || old.memory.reps !== ref.reps || old.memory.due !== ref.due || Date.parse(ref.due) > at)
    return false
  const hearing = old.origin.source === 'duty' ? hearingCredit(old) : undefined
  if (hearing === 'waiting' || (hearing && rating > 1 && !objective)) return false
  const assisted = hearing === 'assisted'
  const id = ref.id.slice(ref.id.indexOf(':') + 1)
  return accept(p, {
    type: old.type,
    id,
    label: old.label,
    day: old.day,
    origin: old.origin,
    source: 'practice',
    at,
    rating,
    eventId: 'practice:' + ref.reps + ':' + at,
    assisted,
    result: rating === 1 ? 'miss' : assisted ? 'assisted' : objective && rating > 2 ? 'correct' : 'rated',
  })
}

const dutyChapters = new Map(chapters.map((ch) => [ch.id, ch]))
const glyphOf = (record: string) => [...record][0]
const entryCount = (done: unknown[], current?: unknown) => done.length + Number(!!current)
const steps = <T>(done: T[], current?: T) => (current ? [...done, current] : done)

// Parse only the changed activity file. The directory keys, not user-entered
// answers, determine the topic so a wrong answer can't create a wrong skill.
function activity(out: Score[], name: string, raw: string, prior: string | undefined, migrate: boolean) {
  const parts = name.split(':')
  if (parts[1] !== 'v1') return
  const key = parts[2]
  if (parts[0] === 'duty') {
    const ch = dutyChapters.get(key)
    if (!ch || parts.length !== 3) return
    const before = readDuty(prior),
      next = readDuty(raw)
    for (const i of [0, 2] as const) {
      const answer = next?.cards[i]?.first
      if (!answer || before?.cards[i]?.first) continue
      const assisted = !answer.alone
      out.push({
        ...hearingTopic('duty:' + key, ch.end, ch.place + ' · 留言听辨'),
        at: answer.at,
        rating: !answer.right ? 1 : assisted ? 2 : 3,
        assisted,
        origin: { source: 'duty', id: key, index: i },
        eventId: name + ':' + i,
      })
    }
    return
  }
  const day = Number(key)
  if (day < 1 || day > 100 || String(day) !== key || !Number.isInteger(day)) return
  if (parts[0] === 'typecase') {
    const index = Number(parts[3])
    if (parts.length !== 4 || !Number.isInteger(index) || index < 0 || index > 5) return
    const tray = typecases[day - 1]?.slice(index * 4, index * 4 + 4)
    const next = loadCase(raw)
    if (!next || !tray || tray.map(glyphOf).join('') !== next.letters) return
    const before = loadCase(prior)
    const count = before ? entryCount(before.completed, before.current) : 0
    const entries = steps(next.completed, next.current)
    for (let i = count; i < entries.length; i++) {
      const a = entries[i]
      const target = tray[shuffle(4, next.seed + (i < 4 ? 153 : 941))[i % 4]]
      const glyph = glyphOf(target)
      const helped = a.assisted
      const right = a.firstHit || (helped && a.tries === 1 && (i < next.completed.length || next.solved))
      const score = {
        at: a.at,
        rating: (!right ? 1 : helped ? 2 : 3) as Grade,
        assisted: helped,
        origin: { source: 'typecase', day, index, glyph } as const,
        eventId: name + ':' + i,
      }
      out.push({ ...glyphTopic(glyph, day), ...score })
      if (i >= 4) out.push({ ...wordTopic(target.slice(glyph.length), day), ...score })
    }
    return
  }
  if (parts.length !== 3) return
  if (parts[0] === 'press') {
    const before = readIssue(prior),
      next = readIssue(raw)
    for (const side of ['proof', 'news'] as const) {
      const start = entryCount(before[side].done, before[side].active)
      const entries = steps(next[side].done, next[side].active)
      for (let i = start; i < entries.length; i++) {
        const topic = articleTopic(day, i)
        const a = entries[i]
        if (topic)
          out.push({
            ...topic,
            at: a.at,
            rating: a.first === 0 ? 3 : 1,
            origin: { source: 'press', day, index: i },
            eventId: name + ':' + side + ':' + i,
          })
      }
    }
    return
  }
  if (parts[0] === 'recall') {
    const topic = lessonTopic(day)
    if (!topic) return
    const before = readStamps(prior)
    for (const [index, a] of readStamps(raw).entries()) {
      if ((before[index]?.tries ?? 0) >= a.tries) continue
      const origin = { source: 'recall', day, index } as const
      const event = name + ':' + index + ':'
      if (!before[index] && a.tries > 1 && a.firstAt < a.at)
        out.push({ ...topic, origin, at: a.firstAt, rating: a.firstHit ? 3 : 1, eventId: event + '1' })
      out.push({ ...topic, origin, at: a.at, rating: a.hit ? 3 : 1, eventId: event + a.tries })
    }
    return
  }
  if (parts[0] !== 'parcel') return
  const next = readOffice(raw)
  if (!next) return
  const r = next.round
  const complete = r && finished(r) ? r : undefined
  if (!migrate && !complete) return
  const before = readOffice(prior)
  if (!migrate && before?.round && finished(before.round) && before.sets === next.sets) return
  for (const id of migrate ? Object.keys(next.ledger) : complete!.ids) {
    const mark = next.ledger[id]
    if (!mark) continue
    const a = complete?.results.filter((t) => t.id === id)
    const topic = wordTopic(id, day)
    const origin = { source: 'office', day } as const
    const eventId = name + ':' + mark.visits + ':' + mark.at
    if (a?.length === 2) {
      const assisted = a.some((t) => t.helped)
      const miss = a.some((t) => t.misses > 0)
      const old = before?.ledger[id]
      const early = old && complete!.began - (old.exposedAt ?? old.at) < dayMs
      out.push({
        ...topic,
        origin,
        eventId,
        assisted,
        rehearsed: !!early || (complete!.mode === 'practice' && mark.checkedAt !== complete!.began),
        at: mark.exposedAt ?? mark.at,
        rating: miss ? 1 : assisted ? 2 : 3,
        ...(migrate ? { legacyDue: mark.at + dayMs * [1, 7, 30][mark.retained] } : {}),
      })
    } else if (migrate) {
      // The old ledger stores an aggregate, not all exposures. Import just
      // the latest attributable observation; never invent a retention streak.
      const hit = mark.visits === 1 ? mark.first : mark.lastHit
      const result: Outcome =
        hit === undefined ? 'legacy' : hit ? 'correct' : mark.mistakes ? 'miss' : 'assisted'
      out.push({
        ...topic,
        origin,
        eventId,
        at: mark.at,
        rating: result === 'miss' ? 1 : hit ? 3 : 2,
        result,
        legacyDue: mark.at + dayMs * [1, 7, 30][mark.retained],
      })
    }
  }
}

function fromCards(out: Score[], p: Profile, old?: Profile) {
  if (p.cards === old?.cards) return
  for (const c of Object.values(p.cards)) {
    const prev = old?.cards[c.id]
    if (
      c === prev ||
      !c.memory.reps ||
      !c.memory.last_review ||
      (prev && prev.memory.reps >= c.memory.reps)
    )
      continue
    const topic = cardTopic(c)
    if (!topic) continue
    const at = Date.parse(c.memory.last_review)
    if (!validTime(at)) continue
    const origin = { source: 'card', id: c.id } as const
    const eventId = 'card:' + c.id + ':' + c.memory.reps + ':' + at
    if (!old) {
      out.push({ ...topic, origin, eventId, at, memory: c.memory, result: 'legacy', rating: 3 })
      continue
    }
    // A correction may create an error card graded Again. Only a real
    // explicit card rating should count here, not the remedial write.
    if (c.kind === '错题' && !hasReview(p, old, c)) continue
    const base = scheduledCard(old, prev ?? c)
    const memory = prev ? base.memory : undefined
    const matches = (rating: Grade) => {
      const rated = advanceKnowledge(memory, rating, at)
      return (
        rated.state === c.memory.state &&
        rated.stability === c.memory.stability &&
        rated.difficulty === c.memory.difficulty &&
        rated.due === c.memory.due
      )
    }
    const rating: Grade = matches(1) ? 1 : matches(2) ? 2 : matches(3) ? 3 : 4
    out.push({
      ...topic,
      origin,
      eventId,
      at,
      memory: c.memory,
      result: rating === 1 ? 'miss' : 'rated',
      rating,
    })
  }
}
function hasReview(p: Profile, old: Profile, c: Flash) {
  for (let i = old.log.length; i < p.log.length; i++) {
    const entry = p.log[i]
    if (entry.kind === '温习' && entry.id.startsWith('review:' + c.id + ':')) return true
  }
  return false
}

function fromLesson(out: Score[], p: Profile, old?: Profile) {
  // For legacy quizzes the stored answer is often a correction. Use the
  // first attributable submission in the immutable event log, only once.
  const seen = new Set<string>()
  for (let i = old?.log.length ?? 0; i < p.log.length; i++) {
    const entry = p.log[i]
    // A repaired choice may be the only log event after an old save was
    // imported. Keep the earned XP, but never turn that repair into a hit.
    if (entry.correction) continue
    const quiz = entry.id === 'daily:d' + entry.day + '-1' && entry.skill === '语法'
    if (!quiz && entry.id !== 'contrast:' + entry.day) continue
    if (seen.has(entry.id)) continue
    seen.add(entry.id)
    if (quiz) {
      const id = quizItem(entry.day, 1)
      // A version that deleted the selected option on retry can have a
      // previous submission only in its log. It still owns the first result.
      if (!quizRow(p, id) || (old && (quizRow(old, id) || old.log.some((e) => e.id === entry.id))))
        continue
    }
    // Immediate repair is still part of the incorrect first submission.
    if (!quiz && old?.mistakes[entry.id]?.solved === false) continue
    const topic = lessonTopic(entry.day)
    if (topic)
      out.push({
        ...topic,
        origin: { source: 'course', day: entry.day, ...(quiz ? { quiz: true } : {}) },
        at: entry.at,
        rating: entry.good ? 3 : 1,
        eventId: entry.id + ':' + entry.at,
      })
  }
}

function advanced(out: Score[], key: string, raw: string, at: number) {
  const match = /^advanced:v1:(context|sound):([^:]+)$/.exec(key)
  if (!match || !raw || raw.length > 64) return
  const reading = match[1] === 'sound'
  for (const { day, terms } of bundles) {
    const word = terms.find((w) => w.term === match[2])
    if (!word || (reading && !readings.includes(word))) continue
    const q = problem(word, reading)
    if (!reading && raw !== q.answer && !word.alternatives.includes(raw)) return
    out.push({
      ...wordTopic(word.term + '・' + word.reading, day),
      at,
      rating: raw === q.answer ? 3 : 1,
      origin: { source: 'advanced', day, term: word.term, reading },
      eventId: key,
    })
    return
  }
}

import { readRecord, storageKey } from '../lib/domains'
function collect(p: Profile, before?: Profile, at?: number) {
  const scores: Score[] = []
  fromCards(scores, p, before)
  if (
    before ||
    p.domains?.quiz ||
    Object.keys(p.drafts).some((k) => k.startsWith('quiz:')) ||
    Object.keys(p.cards).some((k) => k.startsWith('grammar:'))
  )
    fromLesson(scores, p, before)
  // Compare individual typed ledgers by identity. Unrelated notes, rewards
  // and dashboard navigation are never interpreted as practice attempts.
  for (const area of ['parcel', 'press', 'duty', 'recall', 'typecase'] as const) {
    const rows = p.domains?.[area],
      previous = before?.domains?.[area]
    if (!rows || rows === previous) continue
    for (const [id, record] of Object.entries(rows)) {
      if (record === previous?.[id]) continue
      const key = storageKey(area, id)
      const prior = before && readRecord(before, key)
      const raw = JSON.stringify(record)
      if (raw !== prior) activity(scores, key, raw, prior, !before)
    }
  }
  if (at != null && before && p.domains?.supplement !== before.domains?.supplement) {
    for (const [id, record] of Object.entries(p.domains?.supplement ?? {})) {
      const key = 'advanced:v1:' + id
      if (!supplementRow(before, key)) advanced(scores, key, record.first, at)
    }
  }
  if (p.drafts !== before?.drafts)
    for (const [key, raw] of Object.entries(p.drafts)) {
      const prior = before?.drafts[key]
      if (prior === raw) continue
      if (/^(parcel|press|duty|recall|typecase):v1:/.test(key)) activity(scores, key, raw, prior, !before)
      // Advanced first answers have no persisted timestamp. They can be
      // scored on arrival, never backdated during an old import.
      else if (at != null && prior === undefined && key.startsWith('advanced:v1:'))
        advanced(scores, key, raw, at)
    }
  return scores.sort((a, b) => a.at - b.at)
}

export function migrateKnowledge(p: Profile): void {
  if (p.knowledge) return
  for (const score of collect(p)) accept(p, score)
  // A frozen pre-upgrade card reference knows only the flashcard's own
  // grade count. Older evidence from a parcel must not count as a task
  // completed today. Preserve the cohort and refresh just its schedule.
  if (!p.today) return
  for (const task of p.today.tasks) {
    if (task.kind !== 'cards') continue
    for (const ref of task.cards) {
      if (!Object.hasOwn(p.cards, ref.id)) continue
      const card = p.cards[ref.id]
      if (card.memory.reps !== ref.reps || card.memory.due !== ref.due) continue
      const shared = scheduledCard(p, card)
      const last = shared.memory.last_review
      if (shared === card || !last || Date.parse(last) >= p.today.startedAt) continue
      ref.reps = shared.memory.reps
      ref.due = shared.memory.due
    }
  }
}

export function reconcileKnowledge(before: Profile, after: Profile, at: number): void {
  if (!validTime(at)) return
  const next = isDraft(after) ? current(after) : after
  const scores = collect(next, before, at)
  if (!scores.length) return
  if (before.knowledge && before.knowledge === after.knowledge && before !== after)
    after.knowledge = { version: 1, nodes: { ...before.knowledge.nodes } }
  // A single atomic write can include two answers on the same concept
  // with equal timestamps. If that transaction is replayed, skip through
  // the receipt we already committed, not just its final entry.
  const appliedThrough = new Map<string, number>()
  if (scores.length > 1)
    for (const [index, score] of scores.entries()) {
      const key = topicKey(score)
      if (after.knowledge?.nodes[key]?.recent === score.eventId) appliedThrough.set(key, index)
    }
  for (const [index, score] of scores.entries()) {
    if ((appliedThrough.get(topicKey(score)) ?? -1) < index) accept(after, score)
  }
}
