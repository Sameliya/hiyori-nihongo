import { readRecord } from '../lib/domains'
import { canCheck, checkpointStatus } from '../checkpoint/engine'
import { latest } from '../checkpoint/schema'
import typecases from '../knowledge/typecases.json' with { type: 'json' }
import { transferPlan } from '../pilot/transfer'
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

type Book = Pick<
  Profile,
  | 'cards'
  | 'drafts'
  | 'mistakes'
  | 'today'
  | 'knowledge'
  | 'domains'
  | 'checkpoints'
  | 'transfer'
  | 'steps'
>
type Pack = Extract<Ticket, { kind: 'cards' }>
type Ref = Pack['cards'][number]
type Letter = Extract<Ticket, { kind: 'office' }>
type Status = 'ready' | 'done' | 'waiting' | 'missing'
// A transfer check can mature while a saved review pack is in progress.
// It belongs to the station, so it never occupies a permanent slot in the
// three-task snapshot. The station stores its own draft and first attempt.
export type CheckTask = {
  kind: 'checkpoint'
  day: number
  phase: 'tomorrow' | 'week'
  dueId: string
  at: number
}
export type TodayTask = Ticket | CheckTask
export type TodayRow = { task: TodayTask; status: Status; card?: Flash; item?: Ref; arrival?: boolean }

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
  if (c.kind === '错题') {
    const question = questionKey(c.id.slice(4))
    const quiz = /^d(\d+)-1$/.exec(question)
    return ['error:' + question, ...(quiz && c.skill === '语法' ? lessonKeys(+quiz[1]) : [])]
  }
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
function trayWords(day: number, index: number, letters: string) {
  const entries = typecases[day - 1]?.slice(index * 4, index * 4 + 4)
  if (!entries || entries.map((entry) => [...entry][0]).join('') !== letters) return []
  return entries.map((entry) => knowledgeKey('word', [...entry].slice(1).join('')))
}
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
function choose(p: Book, now: number, reserved: Set<string>, after?: number) {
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
    if (concepts.some((key) => reserved.has(key)) || (after != null && at <= after)) return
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
  for (const v of visits.waiting)
    if (!reserved.has('lesson:' + v.day)) waitFor(scheduledAt(p, lessonKeys(v.day), v.readyAt))
  for (const v of visits.pending) {
    if (reserved.has('lesson:' + v.day)) continue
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
      // Finished typed trays are immutable. Avoid serializing and reparsing up
      // to 534 finished games on every navigation badge refresh.
      const saved = p.domains?.typecase?.[day + ':' + index]
      if (saved?.completed.length === 8 && !p.drafts[drawerKey(day, index)]) continue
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
        ...trayWords(day, index, r.letters),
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

  const reviewedToday = (last: string | undefined) => !!last && dateKey(Date.parse(last)) === dateKey(now)
  const cards = []
  const linked = new Set<string>()
  for (const raw of Object.values(p.cards)) {
    const c = scheduledCard(p, raw)
    const id = flashKey(c)
    if (id) linked.add(id)
    const at = Date.parse(c.memory.due)
    if (after != null && (at <= after || reviewedToday(c.memory.last_review))) continue
    if (id && reserved.has(id) && Number.isFinite(at) && dateKey(at) === dateKey(now)) continue
    if (at > now) waitFor(at)
    else if (Number.isFinite(at)) cards.push({ card: c, at, rank: aged(priorityCard(c, p), at) })
  }
  cards.sort(ordered)
  // Filed exercises keep a real review route even if the learner never
  // bookmarked a card. Only already-seen content is eligible here.
  for (const [id, node] of Object.entries(p.knowledge?.nodes ?? {})) {
    if (linked.has(id) || !archived(p, node, open)) continue
    const at = nodeDue(node)
    if (reserved.has(id) && Number.isFinite(at) && dateKey(at) === dateKey(now)) continue
    if (at > now) {
      waitFor(at)
      continue
    }
    if (after != null && reviewedToday(node.memory.last_review)) continue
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
    // Distinct words can share a kanji. Reserve glyph aliases across
    // formats but only true topic/answer aliases inside a card pack.
    if (
      terms.some((k) => (keys.has(k) && !k.startsWith('flash:')) || contextual.has(k) || reserved.has(k))
    )
      continue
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

// Reserve only the actual concepts of a due transfer. The date is always
// derived from the original pass, never from opening or resuming this queue.
export function priorityChecks(
  p: Pick<Book, 'steps' | 'domains' | 'drafts' | 'checkpoints'>,
  now: number,
) {
  const pending = new Map<string, CheckTask>()
  const reserved = new Set<string>()
  const tasks: CheckTask[] = []
  const scheduled = new Set<number>()
  let checked = false
  let next = Infinity
  for (const [id, record] of Object.entries(p.checkpoints ?? {})) {
    const day = Number(id)
    if (!Number.isInteger(day) || day < 1 || day > 100 || record.day !== day) continue
    const status = checkpointStatus(p, day, now)
    if (!status.passed || !canCheck(p, day)) continue
    scheduled.add(day)
    if (status.nextAt != null && !status.due)
      next = Math.min(next, Math.max(record.updatedAt, status.nextAt))
    const last = latest(record.week) ?? latest(record.tomorrow)
    const justAnswered = last && last.at <= now && dateKey(last.at) === dateKey(now)
    if (justAnswered) checked = true
    if (!status.due && !justAnswered) continue
    const keys = lessonKeys(day)
    if (!keys.some((key) => reserved.has(key)) && status.due && status.dueId) {
      const task: CheckTask = {
        kind: 'checkpoint',
        day,
        phase: status.due,
        dueId: status.dueId,
        at: status.nextAt ?? now,
      }
      tasks.push(task)
      pending.set('lesson:' + day, task)
      for (const k of keys) pending.set(k, task)
    }
    reserved.add('lesson:' + day)
    for (const key of keys) reserved.add(key)
  }
  tasks.sort((a, b) => a.at - b.at || a.day - b.day)
  return { pending, tasks, scheduled, reserved, next, checked }
}

// Preserve free browsing for other concepts, but never reveal or rate this
// answer while its independent transfer question is waiting in another view.
export function checkForCard(pending: ReadonlyMap<string, CheckTask>, card: Flash) {
  if (!pending.size) return
  for (const key of concepts(card)) {
    const task = pending.get(key)
    if (task) return task
  }
}

function windows(p: Book, now: number) {
  const { tasks, reserved, scheduled, checked, next: deadline } = priorityChecks(p, now)
  let next = deadline
  const letters = transferPlan(p, now)
  // The first eleven stations also have earlier pilot notes. They remain
  // available via the archive. A new station check owns the due prompt;
  // don't prime its answer with a parallel notification for the same day.
  const legacy = letters.inbox.filter((r) => !scheduled.has(r.slip.day) || r.row?.shown !== undefined)
  const pending = letters.pending.filter(
    (r) => legacy.includes(r) && !reserved.has('lesson:' + r.slip.day),
  )
  for (const item of legacy) if (!item.open && item.due) next = Math.min(next, item.due)
  return { tasks, checked, reserved, next, letters: { ...letters, pending } }
}

// A pack may already be frozen when a check opens. Keep every unaffected
// card in exactly the saved order. Never mutate the historical snapshot.
function unblocked(p: Book, task: Ticket, keys: Set<string>): Ticket | undefined {
  if (!keys.size) return task
  switch (task.kind) {
    case 'cards': {
      const cards = task.cards.filter((ref) => {
        const c = p.cards[ref.id]
        return !c || !concepts(c).some((key) => keys.has(key))
      })
      return cards.length === 0
        ? undefined
        : cards.length === task.cards.length
          ? task
          : { kind: 'cards', cards }
    }
    case 'knowledge': {
      const [first, ...more] = [task, ...(task.more ?? [])].filter((item) => !keys.has(item.id))
      if (!first) return
      return {
        kind: 'knowledge',
        id: first.id,
        reps: first.reps,
        due: first.due,
        ...(more.length ? { more } : {}),
      }
    }
    case 'recall':
      if (keys.has('lesson:' + task.day) || lessonKeys(task.day).some((key) => keys.has(key))) return
      break
    case 'press':
      if (pressKeys(task.day).some((key) => keys.has(key))) return
      break
  }
  return task
}

// A second source can mature later the same day, for example, a callback
// while a card group is still open. Do not discard, expand or reorder a
// saved group. A preview fills only spare slots and is persisted on tap.
function footprint(p: Book, task: Ticket): [number, string[]] {
  switch (task.kind) {
    case 'cards':
      return [
        task.cards.length,
        task.cards.flatMap((r) => (p.cards[r.id] ? concepts(p.cards[r.id]) : [])),
      ]
    case 'recall':
      return [1, ['lesson:' + task.day, ...lessonKeys(task.day)]]
    case 'duty':
      return [1, [hearingKey(task.id)]]
    case 'knowledge':
      return [1 + (task.more?.length ?? 0), [task.id, ...(task.more ?? []).map((x) => x.id)]]
    case 'press':
      return [3, ['press:' + task.day, ...pressKeys(task.day)]]
    case 'office':
      return [
        task.ids.length,
        task.ids.flatMap((id) => [knowledgeKey('word', id), ...wordConcepts(id, 'parcel')]),
      ]
    case 'typecase': {
      const letters = loadCase(readRecord(p, drawerKey(task.day, task.index)))?.letters ?? ''
      return [
        4,
        [
          ...trayKeys(letters),
          ...trayWords(task.day, task.index, letters),
          ...[...letters].flatMap(glyphConcepts),
        ],
      ]
    }
  }
}
function additions(p: Book, previous: Ticket[], arrivals: Ticket[]) {
  if (!arrivals.length || previous.length >= 3) return []
  const previousKeys = new Set<string>()
  const kinds = new Set(previous.map((t) => t.kind))
  let capacity = limit
  for (const task of previous) {
    const [size, keys] = footprint(p, task)
    capacity -= size
    for (const k of keys) previousKeys.add(k)
  }
  return arrivals.filter((task) => {
    if (kinds.size >= 3 || kinds.has(task.kind)) return false
    const [size, keys] = footprint(p, task)
    if (size > capacity || keys.some((k) => previousKeys.has(k))) return false
    kinds.add(task.kind)
    capacity -= size
    return true
  })
}

export function todayPlan(p: Book, now: number) {
  const date = dateKey(now)
  const old = p.today?.date === date ? p.today : undefined
  const live = windows(p, now)
  const base: TodayRow[] = live.tasks.map((task) => ({ task, status: 'ready' }))
  // One chosen group per source. Re-scan on a new deadline even while
  // a saved pack exists. Finish the current pack before offering fresh
  // groups. An overdue backlog alone never starts an endless new pack.
  const selection = choose(p, now, live.reserved, old?.startedAt)
  const previous = old?.tasks.flatMap((task) => {
    const open = unblocked(p, task, live.reserved)
    return open ? [open] : []
  })
  const visits =
    previous?.some((t) => t.kind === 'recall') || selection.tasks.some((t) => t.kind === 'recall')
      ? recalls(p, now).cards
      : undefined
  let ordinary = previous?.map((t) => row(p, t, old!.startedAt, now, visits))
  const nextRound =
    !!ordinary && !ordinary.some((r) => r.status === 'ready') && selection.tasks.length > 0
  if (!ordinary || nextRound) ordinary = selection.tasks.map((t) => row(p, t, now, now, visits))
  else if (old && now >= old.startedAt) {
    for (const task of additions(p, old.tasks, selection.tasks)) {
      const fresh = row(p, task, old.startedAt, now, visits)
      if (fresh.status === 'ready') ordinary.push({ ...fresh, arrival: true })
    }
  }
  const started = !!old && !nextRound
  const tasks = [...base, ...ordinary]
  const done = ordinary.filter((t) => t.status === 'done').length
  const at = Math.min(live.next, selection.nextAt ?? Infinity)
  const remaining = tasks.filter((r) => r.status === 'ready').length + live.letters.pending.length
  return {
    date,
    started,
    tasks,
    done,
    remaining,
    letters: live.letters,
    nextAt: Number.isFinite(at) ? at : undefined,
    complete: (started || live.checked) && remaining === 0 && done === tasks.length,
    next:
      base[0] ??
      ordinary.find((t) => t.task.kind === old?.focus && t.status === 'ready') ??
      ordinary.find((t) => t.status === 'ready'),
  }
}
export type TodayPlan = ReturnType<typeof todayPlan>

export function beginToday(p: Book, now: number, focus?: Ticket['kind']) {
  const plan = todayPlan(p, now)
  if (plan.started || !plan.next) return false
  // Transfer answers and drafts already live on their station. Visiting
  // one never freezes or resets an unrelated regular pack.
  const tasks = plan.tasks.flatMap(({ task }) => (task.kind === 'checkpoint' ? [] : [task]))
  if (!tasks.length || (focus && !tasks.some((t) => t.kind === focus))) return false
  p.today = { date: plan.date, startedAt: now, tasks, ...(focus ? { focus } : {}) }
  return true
}

export function resumeToday(
  p: Book,
  kind: Ticket['kind'],
  startedAt: number,
  now: number,
  expected?: Ticket,
) {
  if (!p.today || p.today.startedAt !== startedAt || now < startedAt || p.today.date !== dateKey(now))
    return false
  const plan = todayPlan(p, now)
  const choice = plan.tasks.find((t) => t.status === 'ready' && t.task.kind === kind)
  if (
    !plan.started ||
    !choice ||
    choice.task.kind === 'checkpoint' ||
    (expected && JSON.stringify(expected) !== JSON.stringify(choice.task))
  )
    return false
  if (choice.arrival) p.today.tasks.push(choice.task)
  p.today.focus = kind
  return true
}

export function gradeToday(p: Profile, ref: Ref, rating: Grade, seconds: number, now: number) {
  const plan = todayPlan(p, now)
  if (
    !plan.started ||
    !p.today ||
    now < p.today.startedAt ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 4 ||
    !Number.isFinite(seconds)
  )
    return false
  const row = plan.tasks.find((r) => r.task.kind === 'cards')
  if (
    !row?.card ||
    row.arrival ||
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
  const ref = plan.tasks.find((r) => r.task.kind === 'office' && !r.arrival && r.status === 'ready')?.task
  if (
    !plan.started ||
    !p.today ||
    now < p.today.startedAt ||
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
