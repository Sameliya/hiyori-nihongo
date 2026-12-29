import { readRecord } from '../lib/domains'
import type { Grade } from 'ts-fsrs'
import { dateKey, questionKey, reviewCard, type Flash, type Profile } from '../lib/profile'
import { wordId } from '../lib/course'
import { recalls, type Recall } from '../adventure/memory'
import { chapters } from '../story/chapters'
import { dutyKey, noteKey, readDuty, shiftDue, statusOf } from '../duty/record'
import { caseDay, drawerKey, loadCase, phase } from '../typecase/case'
import { indexOfDay, issueKey, issueState, readIssue } from '../press/desk'
import { dueAt, finished, officeKey, post, readOffice, roundSize } from '../postoffice/game'
import type { Mailbag } from '../postoffice/types'
import type { Ticket } from './schema'
import {
  articleTopic,
  flashKey,
  knowledgeKey,
  lessonTopic,
  nodeDue,
  scheduledCard,
  topicKey,
  type Topic,
} from '../knowledge/schedule'
import type { KnowledgeNode } from '../knowledge/schema'
import { editionRoute } from '../knowledge/mastery'

type Book = Pick<Profile, 'cards' | 'drafts' | 'mistakes' | 'today' | 'knowledge' | 'domains'>
type Pack = Extract<Ticket, { kind: 'cards' }>
type Ref = Pack['cards'][number]
type Letter = Extract<Ticket, { kind: 'office' }>
type Status = 'ready' | 'done' | 'waiting' | 'missing'
export type TodayRow = { task: Ticket; status: Status; card?: Flash; item?: Ref }

// The home page promises a short round, not the entire backlog. The two
// passes over one parcel concern the same set of words.
const limit = 8
const hours24 = 86_400_000
const active = 0,
  call = 1,
  trouble = 2,
  regular = 3,
  fresh = 4

type Candidate = { task: Ticket; rank: number; at: number; size: number; concepts: string[] }
const wordConcepts = (id: string, medium: 'parcel' | 'flash') => {
  const term = id.split('・')[0]
  return [
    'word:' + id,
    ...[...term].filter((g) => /\p{Script=Han}/u.test(g)).map((g) => medium + ':' + g),
  ]
}
const glyphConcepts = (glyph: string) => ['glyph:' + glyph, 'parcel:' + glyph, 'flash:' + glyph]

// Do not show a solution on a card just before testing the same word in a
// parcel, the same grammar in a letter or the same glyph in a tray.
function concepts(c: Flash) {
  const key = flashKey(c)
  return [...(key ? [key] : []), ...cardConcepts(c)]
}
function cardConcepts(c: Flash) {
  if (c.kind === '错题') return ['error:' + questionKey(c.id.slice(4))]
  if (c.kind === '汉字') return glyphConcepts(c.id.split(':')[1])
  if (c.kind === '单词' && c.audio.includes('・')) return wordConcepts(c.audio, 'flash')
  if (c.id.startsWith('press:')) return ['press:' + c.day]
  if (/^(grammar|snapshot|week-pin):/.test(c.id)) return ['lesson:' + c.day]
  return ['card:' + c.id]
}
function priorityCard(c: Flash, p: Book) {
  if (c.kind === '错题' && !p.mistakes[c.id.slice(4)]?.solved) return trouble
  const key = flashKey(c)
  if (key && p.knowledge?.nodes[key]?.weak) return trouble
  return c.memory.state === 3 ? trouble : c.memory.reps ? regular : fresh
}
const ordered = (a: Pick<Candidate, 'rank' | 'at'>, b: Pick<Candidate, 'rank' | 'at'>) =>
  a.rank - b.rank || a.at - b.at

const keysFor = (topics: (Topic | undefined)[]) =>
  topics.flatMap((topic) => (topic ? [topicKey(topic)] : []))
const pressKeys = (day: number) => keysFor([0, 1, 2].map((n) => articleTopic(day, n)))
const trayKeys = (letters: string) => [...letters].map((g) => knowledgeKey('kanji', g))
const lessonKeys = (day: number) => keysFor([lessonTopic(day)])
const hearingKey = (id: string) => knowledgeKey('listening', 'duty:' + id)
function scheduledAt(p: Book, keys: string[], floor: number) {
  return keys.reduce((at, key) => {
    const node = p.knowledge?.nodes[key]
    return node ? Math.max(at, nodeDue(node)) : at
  }, floor)
}
function elsewhere(p: Book, key: string, start: number) {
  const node = p.knowledge?.nodes[key]
  return !!node?.memory.last_review && Date.parse(node.memory.last_review) >= start
}
function archived(p: Book, node: KnowledgeNode, open: Set<string>) {
  const origin = node.origin
  switch (origin.source) {
    case 'office':
      // A parcel has a live return route. Keep its 24-hour floor.
      return !open.has(officeKey(origin.day))
    case 'typecase':
      return !open.has(drawerKey(origin.day, origin.index))
    case 'press':
      return !open.has(issueKey(origin.day))
    case 'duty':
      return !open.has(dutyKey(origin.id))
    case 'recall':
      return !open.has('recall:' + origin.day)
    case 'advanced':
      return true
    case 'course':
      return !open.has('recall:' + origin.day)
    case 'card':
      return Object.hasOwn(p.cards, origin.id)
    case 'edition':
      return node.type !== 'listening' && !!editionRoute(node)
  }
}
function choose(p: Book, now: number) {
  const pool: Candidate[] = []
  const open = new Set<string>()
  let soon = Infinity
  function waitFor(when: number) {
    if (when > now && when <= 8640000000000000) soon = Math.min(soon, when)
  }
  function aged(rank: number, at: number) {
    if (rank === fresh && at + 7 * hours24 <= now) return trouble
    if (rank === regular && at + 3 * hours24 <= now) return trouble
    return rank
  }
  function offer(task: Ticket, at: number, rank: number, size: number, concepts: string[] = []) {
    pool.push({ task, at, rank: aged(rank, at), size, concepts })
  }

  for (const { id } of chapters) {
    const r = readDuty(readRecord(p, dutyKey(id)))
    const due = shiftDue(r)
    const status = statusOf(r, now)
    if (status !== 'done') open.add(dutyKey(id))
    if (due == null) continue
    const c = r!.cards[2]
    const started = c?.tries || c?.plays || c?.shown || p.drafts[noteKey(id)]
    const key = hearingKey(id)
    const at = started ? due : scheduledAt(p, [key], due)
    if (status === 'waiting' || (status === 'later' && at > now)) waitFor(at)
    if (status !== 'later' || at > now) continue
    offer({ kind: 'duty', id, due }, at, started ? active : call, 1, [key])
  }

  const visits = recalls(p, now)
  for (const v of visits.cards) if (v.stage !== 'passed') open.add('recall:' + v.day)
  for (const v of visits.waiting) waitFor(scheduledAt(p, lessonKeys(v.day), v.readyAt))
  for (const v of visits.pending) {
    const last = v.stamps[v.index]
    const tries = Math.min(999, (last?.tries ?? 0) + Number(v.stage === 'pending'))
    const hard = v.missed || v.stamps.some((s) => !s.firstHit)
    const keys = lessonKeys(v.day)
    const at = v.stage === 'report' ? last.at : scheduledAt(p, keys, v.readyAt || v.firstAt)
    if (v.stage !== 'report' && at > now) {
      waitFor(at)
      continue
    }
    offer(
      { kind: 'recall', day: v.day, index: v.index, tries },
      at,
      v.stage === 'report' ? active : hard ? trouble : regular,
      1,
      ['lesson:' + v.day, ...keys],
    )
  }

  for (let day = 1; day <= 100; day++) {
    const article = indexOfDay(day) && readRecord(p, issueKey(day))
    if (article) {
      const r = readIssue(article)
      const s = issueState(r, now)
      if (!s.complete) open.add(issueKey(day))
      const keys = pressKeys(day)
      const started = r.news.active || r.news.done.length
      const at = s.due == null ? undefined : started ? s.due : scheduledAt(p, keys, s.due)
      if (at != null && !s.complete && !started) waitFor(at)
      if (s.available && !s.complete && at != null && (started || at <= now)) {
        const hard = r.proof.done.some((a) => a.first !== 0)
        const rank = started ? active : hard ? trouble : regular
        offer({ kind: 'press', day, published: r.published! }, at, rank, 3 - s.n, [
          'press:' + day,
          ...keys,
        ])
      }
    }

    const drawers = Math.floor((day * 534) / 100) - Math.floor(((day - 1) * 534) / 100)
    for (let index = 0; index < drawers; index++) {
      const raw = readRecord(p, drawerKey(day, index))
      if (!raw) continue
      const r = loadCase(raw)
      if (r && r.completed.length < 8) open.add(drawerKey(day, index))
      if (!r || r.printedAt == null) continue
      const keys = trayKeys(r.letters)
      const started = r.completed.length > 4 || r.help || r.current
      const at = started ? r.printedAt + caseDay : scheduledAt(p, keys, r.printedAt + caseDay)
      const state = phase(r, now)
      if (!started && state !== 'filed') waitFor(at)
      if (state !== 'read' || (!started && at > now)) continue
      const rank =
        r.completed.length > 4 || r.help || r.current
          ? active
          : r.completed.some((a) => !a.firstHit)
            ? trouble
            : regular
      offer({ kind: 'typecase', day, index, printedAt: r.printedAt }, at, rank, 8 - r.completed.length, [
        ...keys,
        ...[...r.letters].flatMap(glyphConcepts),
      ])
    }

    const raw = readRecord(p, officeKey(day))
    if (!raw) continue
    // Each parcel can contain dozens of topics. Serialize its typed
    // ledger only once per plan, even when every topic is overdue.
    open.add(officeKey(day))
    const r = readOffice(raw)
    if (!r) continue
    const round = r.round && !finished(r.round) ? r.round : undefined
    if (round && round.mode !== 'return') continue
    const marks = Object.entries(r.ledger)
    for (const [id, mark] of marks) waitFor(dueAt(mark, p, id))
    const ids =
      round?.ids ??
      marks
        .filter(([id, m]) => dueAt(m, p, id) <= now)
        .sort(([x, a], [y, b]) => dueAt(a, p, x) - dueAt(b, p, y) || b.mistakes - a.mistakes)
        .slice(0, roundSize)
        .map(([id]) => id)
    if (!ids.length || !ids.every((id) => r.ledger[id])) continue
    const words = ids.map((id) => r.ledger[id])
    const hard = words.some((m) => m.lastHit === false || (!m.retained && m.mistakes))
    offer(
      { kind: 'office', day, ids },
      Math.min(...ids.map((id) => dueAt(r.ledger[id], p, id))),
      round ? active : hard ? trouble : regular,
      ids.length,
      ids.flatMap((id) => [knowledgeKey('word', id), ...wordConcepts(id, 'parcel')]),
    )
  }

  const cards = []
  const linked = new Set<string>()
  for (const raw of Object.values(p.cards)) {
    const c = scheduledCard(p, raw)
    const id = flashKey(c)
    if (id) linked.add(id)
    const at = Date.parse(c.memory.due)
    if (at > now) waitFor(at)
    else if (Number.isFinite(at)) cards.push({ card: c, at, rank: aged(priorityCard(c, p), at) })
  }
  cards.sort(ordered)
  // Filed exercises keep a real review route even if the learner never
  // bookmarked a card. Only already-seen content is eligible here.
  for (const [id, node] of Object.entries(p.knowledge?.nodes ?? {})) {
    if (linked.has(id) || !archived(p, node, open)) continue
    const at = nodeDue(node)
    if (at > now) {
      waitFor(at)
      continue
    }
    const extras =
      node.type === 'kanji'
        ? glyphConcepts(node.label)
        : node.type === 'word'
          ? wordConcepts(id.slice(5), 'flash')
          : []
    const src = node.origin
    // Do not test two near-identical prompts from the same document in
    // succession, even when the two nodes have different identifiers.
    if (src.source === 'press') extras.push('press:' + src.day)
    if (src.source === 'typecase') extras.push(drawerKey(src.day, src.index))
    if (src.source === 'edition' && src.route) extras.push(src.route.split('/').slice(0, 2).join('/'))
    offer(
      { kind: 'knowledge', id, reps: node.memory.reps, due: node.memory.due },
      at,
      node.weak ? trouble : regular,
      1,
      [id, ...extras],
    )
  }

  // Only reserve the concepts actually on today's short list. A learner
  // with hundreds of due trays should still be offered unrelated cards.
  pool.sort(ordered)
  const contextual = shortlist(pool).used
  const refs: Ref[] = []
  const keys = new Set<string>()
  let first: Pick<Candidate, 'rank' | 'at'> | undefined
  for (const { card, at, rank } of cards) {
    const terms = concepts(card)
    if (keys.has(terms[0]) || terms.some((k) => contextual.has(k))) continue
    first ??= { at, rank }
    refs.push({ id: card.id, reps: card.memory.reps, due: card.memory.due })
    terms.forEach((k) => keys.add(k))
    if (refs.length === 3) break
  }
  if (first) {
    pool.push({ ...first, task: { kind: 'cards', cards: refs }, size: refs.length, concepts: [...keys] })
    pool.sort(ordered)
  }
  return { tasks: shortlist(pool).tasks, nextAt: Number.isFinite(soon) ? soon : undefined }
}

function shortlist(pool: Candidate[]) {
  const tasks: Ticket[] = []
  const used = new Set<string>()
  let load = 0
  for (const item of pool) {
    if (tasks.length === 3 || load === limit) break
    const { task, concepts } = item
    if (concepts.some((k) => used.has(k))) continue
    const existing = tasks.find((t) => t.kind === task.kind)
    if (existing) {
      if (existing.kind !== 'knowledge' || task.kind !== 'knowledge' || (existing.more?.length ?? 0) >= 2)
        continue
      const { id, reps, due } = task
      existing.more = [...(existing.more ?? []), { id, reps, due }]
      load++
    } else if (task.kind === 'knowledge') {
      // shortlist is run twice. Keep the pool immutable between passes.
      tasks.push({ ...task })
      load++
    } else if (task.kind === 'cards') {
      const cards = task.cards.slice(0, limit - load)
      tasks.push({ kind: 'cards', cards })
      load += cards.length
    } else {
      if (load + item.size > limit) continue
      tasks.push(task)
      load += item.size
    }
    concepts.forEach((k) => used.add(k))
  }
  return { tasks, used }
}

function row(p: Book, task: Ticket, start: number, now: number, visits?: Recall[]): TodayRow {
  const result = (status: Status): TodayRow => ({ task, status })
  switch (task.kind) {
    case 'knowledge': {
      let status: Status = 'done'
      for (const ref of [task, ...(task.more ?? [])]) {
        const node = p.knowledge?.nodes[ref.id]
        if (node && node.memory.reps > ref.reps) continue
        if (!node || node.memory.reps !== ref.reps || node.memory.due !== ref.due) status = 'missing'
        else if (nodeDue(node) > now) status = 'waiting'
        else return { task, status: 'ready', item: ref }
      }
      return result(status)
    }
    case 'cards': {
      let status: Status = 'done'
      for (const ref of task.cards) {
        const card = Object.hasOwn(p.cards, ref.id) ? scheduledCard(p, p.cards[ref.id]) : undefined
        if (card && card.memory.reps > ref.reps) continue
        if (!card || card.memory.reps !== ref.reps || card.memory.due !== ref.due) status = 'missing'
        else if (Date.parse(card.memory.due) > now) status = 'waiting'
        else return { task, status: 'ready', card }
      }
      return result(status)
    }
    case 'recall': {
      const v = visits?.find((v) => v.day === task.day)
      if (!v) return result('missing')
      const stamp = v.stamps[task.index]
      if (stamp?.closed && stamp.tries >= task.tries) return result('done')
      if (v.index !== task.index) return result('missing')
      if (v.stage !== 'report' && scheduledAt(p, lessonKeys(task.day), 0) > now)
        return result(lessonKeys(task.day).some((k) => elsewhere(p, k, start)) ? 'done' : 'waiting')
      return result(v.stage === 'pending' || v.stage === 'report' ? 'ready' : 'waiting')
    }
    case 'duty': {
      const r = readDuty(readRecord(p, dutyKey(task.id)))
      if (!r || shiftDue(r) !== task.due || !chapters.some((c) => c.id === task.id))
        return result('missing')
      const status = statusOf(r, now)
      const c = r.cards[2]
      if (
        status === 'later' &&
        !(c?.tries || c?.plays || c?.shown || p.drafts[noteKey(task.id)]) &&
        scheduledAt(p, [hearingKey(task.id)], 0) > now
      )
        return result(elsewhere(p, hearingKey(task.id), start) ? 'done' : 'waiting')
      return result(status === 'done' ? 'done' : status === 'later' ? 'ready' : 'waiting')
    }
    case 'typecase': {
      const r = loadCase(readRecord(p, drawerKey(task.day, task.index)))
      if (!r || r.printedAt !== task.printedAt) return result('missing')
      const state = phase(r, now)
      if (
        state === 'read' &&
        r.completed.length === 4 &&
        !r.help &&
        !r.current &&
        scheduledAt(p, trayKeys(r.letters), 0) > now
      )
        return result(trayKeys(r.letters).every((k) => elsewhere(p, k, start)) ? 'done' : 'waiting')
      return result(state === 'filed' ? 'done' : state === 'read' ? 'ready' : 'waiting')
    }
    case 'press': {
      const r = readIssue(readRecord(p, issueKey(task.day)))
      if (r.published !== task.published) return result('missing')
      const state = issueState(r, now)
      if (
        state.available &&
        !state.complete &&
        !r.news.active &&
        !r.news.done.length &&
        scheduledAt(p, pressKeys(task.day), 0) > now
      )
        return result(pressKeys(task.day).every((k) => elsewhere(p, k, start)) ? 'done' : 'waiting')
      return result(state.complete ? 'done' : state.available ? 'ready' : 'waiting')
    }
    case 'office': {
      const r = readOffice(readRecord(p, officeKey(task.day)))
      if (!r || task.ids.some((id) => !r.ledger[id])) return result('missing')
      const pending = task.ids.filter(
        (id) => r.ledger[id].at < start && !elsewhere(p, knowledgeKey('word', id), start),
      )
      if (!pending.length) return result('done')
      const round = r.round && !finished(r.round) ? r.round : undefined
      if (round)
        return result(
          round.mode === 'return' && round.ids.every((id) => pending.includes(id)) ? 'ready' : 'waiting',
        )
      return result(pending.every((id) => dueAt(r.ledger[id], p, id) <= now) ? 'ready' : 'waiting')
    }
  }
}

export function todayPlan(p: Book, now: number) {
  const date = dateKey(now)
  const old = p.today?.date === date ? p.today : undefined
  const selection = old ? { tasks: old.tasks, nextAt: undefined } : choose(p, now)
  const visits = selection.tasks.some((t) => t.kind === 'recall') ? recalls(p, now).cards : undefined
  const tasks = selection.tasks.map((t) => row(p, t, old?.startedAt ?? now, now, visits))
  const done = tasks.filter((t) => t.status === 'done').length
  return {
    date,
    started: !!old,
    tasks,
    done,
    nextAt: selection.nextAt,
    complete: tasks.length > 0 && done === tasks.length,
    next:
      tasks.find((t) => t.task.kind === old?.focus && t.status === 'ready') ??
      tasks.find((t) => t.status === 'ready'),
  }
}
export type TodayPlan = ReturnType<typeof todayPlan>

export function beginToday(p: Book, now: number) {
  const plan = todayPlan(p, now)
  if (plan.started || !plan.next) return false
  p.today = { date: plan.date, startedAt: now, tasks: plan.tasks.map((row) => row.task) }
  return true
}

export function resumeToday(p: Book, kind: Ticket['kind'], startedAt: number, now: number) {
  if (!p.today || p.today.startedAt !== startedAt || p.today.date !== dateKey(now)) return false
  if (!todayPlan(p, now).tasks.some((t) => t.status === 'ready' && t.task.kind === kind)) return false
  p.today.focus = kind
  return true
}

export function gradeToday(p: Profile, ref: Ref, rating: Grade, seconds: number, now: number) {
  const plan = todayPlan(p, now)
  if (!plan.started || !Number.isInteger(rating) || rating < 1 || rating > 4 || !Number.isFinite(seconds))
    return false
  const row = plan.tasks.find((r) => r.task.kind === 'cards')
  if (
    !row?.card ||
    row.card.id !== ref.id ||
    row.card.memory.reps !== ref.reps ||
    row.card.memory.due !== ref.due
  )
    return false
  reviewCard(p, ref.id, rating, Math.max(0, seconds), now)
  return true
}

export function openParcel(p: Profile, bag: Mailbag, task: Letter, seed: number, now: number) {
  const plan = todayPlan(p, now)
  const ref = plan.tasks.find((r) => r.task.kind === 'office' && r.status === 'ready')?.task
  if (
    !plan.started ||
    ref?.kind !== 'office' ||
    ref.day !== task.day ||
    ref.day !== bag.day ||
    ref.ids.join('\n') !== task.ids.join('\n')
  )
    return false
  const raw = readRecord(p, officeKey(task.day))
  const r = readOffice(raw, bag)
  if (!r || (r.round && !finished(r.round))) return false
  const words = bag.words.filter((w) => task.ids.includes(wordId(w)))
  if (words.length !== task.ids.length) return false
  // Freeze the selected cohort, even if more words became due since opening.
  // The real mailbag is used for every prompt and distractor after this step.
  return post(p, { day: bag.day, words }, raw, { type: 'begin', mode: 'return', seed }, now)
}
