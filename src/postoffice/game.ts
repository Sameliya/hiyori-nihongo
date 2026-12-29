import { z } from 'zod'
import { shuffle } from '../lib/exam'
import { wordId } from '../lib/course'
import { enqueue, logEvent, wordCue, type Profile } from '../lib/profile'
import { mora } from '../lib/japanese'
import type { Mailbag, MailWord } from './types'

export const officeKey = (day: number) => 'parcel:v1:' + day
export const officePage = 'parcel:where'
export const roundSize = 4
const dayMs = 86400000
// Keep Date.toISOString inside the four-digit year format used by the saved cards.
const lastDate = 253402300799999 - 31 * dayMs
const count = z.int().nonnegative()
const mark = z.object({
  visits: count.min(1).max(9999),
  at: count.max(lastDate),
  first: z.boolean(),
  mistakes: count.max(9999),
  // Only a first try with no support on a later day counts as a cold recall.
  checkedAt: count.optional(),
  exposedAt: count.max(lastDate).optional(),
  lastHit: z.boolean().optional(),
  retained: count.max(2),
})
const wordIdSchema = z.string().min(3).max(200).includes('・')
const ticket = z.object({
  id: wordIdSchema,
  misses: count.max(99),
  helped: z.boolean(),
  heard: z.boolean(),
})
const roundSchema = z
  .object({
    mode: z.enum(['new', 'return', 'practice']),
    seed: count.max(0x7fffffff),
    began: count,
    ids: z.array(wordIdSchema).min(1).max(roundSize),
    results: z.array(ticket).max(roundSize * 2),
    misses: count.max(99),
    helped: z.boolean(),
    heard: z.boolean(),
    last: z.string().max(200).optional(),
    repeated: z.boolean().optional(),
    solved: z.boolean(),
  })
  .refine(
    (s) =>
      s.ids.length === new Set(s.ids).size &&
      s.results.length <= s.ids.length * 2 &&
      s.results.every((q, i) => q.id === s.ids[i % s.ids.length]) &&
      (s.results.length < s.ids.length * 2 || !s.solved),
  )
const file = z.object({
  ledger: z.record(wordIdSchema, mark),
  round: roundSchema.optional(),
  sets: count.max(9999),
})
export type Ledger = z.infer<typeof mark>
export type Round = z.infer<typeof roundSchema>
export type Office = z.infer<typeof file>
export const blank = (): Office => ({ ledger: {}, sets: 0 })
export function readOffice(raw: string | undefined, bag?: Mailbag): Office | null {
  if (raw === undefined) return blank()
  try {
    const data = JSON.parse(raw)
    if (!data?.ledger || Object.hasOwn(data.ledger, '__proto__')) return null
    const state = file.parse(data)
    if (bag) {
      const ids = new Set(bag.words.map(wordId))
      const r = state.round
      if (r && r.ids.some((id) => !ids.has(id))) delete state.round
      else if (r) {
        const stage = delivery(bag, r)
        if (
          stage &&
          r.solved &&
          (r.last !== (stage.listen ? wordId(stage.w) : reading(stage.w.reading)) ||
            ((stage.listen || needsAudio(stage.w)) && !r.heard && !r.helped))
        )
          delete state.round
        if (
          r.results.some((ticket, i) => {
            const listen = i < r.ids.length === (r.mode === 'new')
            const word = bag.words.find((w) => wordId(w) === ticket.id)!
            return (listen || needsAudio(word)) && !ticket.heard && !ticket.helped
          })
        )
          delete state.round
      }
    }
    return state
  } catch {
    return null
  }
}
export function reading(text: string) {
  return text
    .normalize('NFKC')
    .replace(/[\s　]/g, '')
    .replace(/[ァ-ヶ]/gu, (k) => String.fromCharCode(k.charCodeAt(0) - 96))
}
export function needsAudio(w: MailWord) {
  return !/[一-龯々]/u.test(w.term)
}
// Eliminate common spoken ambiguities before ranking distractors by length.
// This conservative key is intentionally never used for spelling judgements.
export function soundGroup(w: MailWord) {
  return reading(w.reading)
    .replaceAll('ぢ', 'じ')
    .replaceAll('づ', 'ず')
    .replaceAll('を', 'お')
    .replace(/([おこごそぞとどのほぼぽもよろょ])(?:お|う|ー)/g, '$1―')
    .replace(/([えけげせぜてでねへべぺめれ])(?:い|え|ー)/g, '$1―')
}
export function candidates(bag: Mailbag, w: MailWord, seed: number) {
  const sounds = new Set([soundGroup(w)])
  const spellings = new Set([w.term])
  const n = mora(w.reading).length
  function distance(c: MailWord) {
    return (
      Math.abs(n - mora(c.reading).length) +
      Number(needsAudio(c) !== needsAudio(w)) * 3 +
      Number(c.pos !== w.pos)
    )
  }
  const pool = shuffle(bag.words.length, seed)
    .map((i) => bag.words[i])
    .sort((a, b) => distance(a) - distance(b))
  const targets = [w]
  for (const item of pool) {
    const sound = soundGroup(item)
    if (sounds.has(sound) || spellings.has(item.term)) continue
    targets.push(item)
    sounds.add(sound)
    spellings.add(item.term)
    if (targets.length === 3) break
  }
  return shuffle(targets.length, seed + 2003).map((i) => targets[i])
}

export function dueAt(mark: Ledger) {
  return mark.at + dayMs * [1, 7, 30][mark.retained]
}
export function options(bag: Mailbag, ledger: Office['ledger'], now = Date.now()) {
  const unused = bag.words.filter((w) => !ledger[wordId(w)])
  const known = bag.words.filter((w) => ledger[wordId(w)])
  const due = known.filter((w) => now >= dueAt(ledger[wordId(w)]))
  return { unused, due, known }
}
export const finished = (r: Round) => r.results.length === 2 * r.ids.length
export function delivery(bag: Mailbag, r: Round) {
  const step = r.results.length
  if (finished(r)) return
  const w = bag.words.find((t) => wordId(t) === r.ids[step % r.ids.length])
  if (!w) return
  const listen = step < r.ids.length === (r.mode === 'new')
  return { w, listen, choices: listen ? candidates(bag, w, r.seed + 53 * step) : [] }
}

export type Move =
  | { type: 'begin'; mode: Round['mode']; seed: number }
  | { type: 'heard' | 'repeat' | 'help' | 'next' | 'queue' | 'close' }
  | { type: 'pick' | 'write'; value: string }

export function apply(state: Office, bag: Mailbag, action: Move, now: number): Office {
  const r = state.round
  if (!Number.isSafeInteger(now) || now < 0 || now > lastDate) return state
  if (action.type === 'begin') {
    if (
      (r && !finished(r)) ||
      !Number.isInteger(action.seed) ||
      action.seed < 0 ||
      action.seed > 0x7fffffff
    )
      return state
    const { unused, due, known } = options(bag, state.ledger, now)
    // Respect the learning sequence for new words. Revisit the oldest and
    // least successful words first; replaying the same day never pushes out a review.
    const pool = action.mode === 'new' ? unused : action.mode === 'return' ? due : known
    if (pool.length === 0) return state
    if (action.mode !== 'new') {
      pool.sort((a, b) => {
        const x = state.ledger[wordId(a)],
          y = state.ledger[wordId(b)]
        return dueAt(x) - dueAt(y) || y.mistakes - x.mistakes
      })
    }
    const ids = pool.slice(0, roundSize).map(wordId)
    return {
      ...state,
      round: {
        mode: action.mode,
        seed: action.seed,
        began: now,
        ids: shuffle(ids.length, action.seed).map((i) => ids[i]),
        results: [],
        misses: 0,
        heard: false,
        helped: false,
        solved: false,
      },
    }
  }
  if (!r) return state
  if (action.type === 'close') return finished(r) ? { ...state, round: undefined } : state
  const task = delivery(bag, r)
  if (!task) return state
  const { w, listen, choices } = task
  const id = wordId(w)
  const patch = (next: Partial<Round>) => ({ ...state, round: { ...r, ...next } })
  if (r.solved) {
    if (
      action.type !== 'next' ||
      r.last !== (listen ? id : reading(w.reading)) ||
      ((listen || needsAudio(w)) && !r.heard && !r.helped)
    )
      return state
    const results = [
      ...r.results,
      { id, misses: r.misses, helped: r.helped || !!r.repeated, heard: r.heard },
    ]
    const next = patch({
      results,
      heard: false,
      helped: false,
      misses: 0,
      last: undefined,
      repeated: undefined,
      solved: false,
    })
    if (!finished(next.round)) return next
    const ledger = { ...state.ledger }
    for (const word of r.ids) {
      const last = ledger[word]
      const steps = results.filter((s) => s.id === word)
      const independent = steps.every((s) => !s.misses && !s.helped)
      const mistakes = steps.reduce((sum, s) => sum + s.misses, 0)
      if (!last) {
        ledger[word] = { at: now, visits: 1, first: independent, retained: 0, mistakes }
      } else {
        const due = r.began >= dueAt(last)
        const cold = due && r.began - (last.exposedAt ?? last.at) >= dayMs
        // The first stage on a return visit is writing, before any word label or furigana is revealed.
        const hit = !steps[0].misses && !steps[0].helped
        ledger[word] = {
          ...last,
          visits: Math.min(9999, last.visits + 1),
          mistakes: Math.min(9999, last.mistakes + mistakes),
          exposedAt: now,
          ...(cold ? { lastHit: hit, checkedAt: r.began } : {}),
          ...(due || !independent
            ? {
                at: due ? now : Math.min(now, dueAt(last) - dayMs),
                retained: independent && cold ? Math.min(2, last.retained + 1) : 0,
              }
            : {}),
        }
      }
    }
    return { ...next, ledger, sets: Math.min(9999, state.sets + 1) }
  }
  if (action.type === 'help') return r.helped ? state : patch({ helped: true })
  if (action.type === 'repeat') return !r.heard || r.repeated ? state : patch({ repeated: true })
  if (action.type === 'heard') {
    if (r.heard) return state
    return patch({ heard: true, helped: r.helped || (!listen && !needsAudio(w)) })
  }
  if (action.type !== 'pick' && action.type !== 'write') return state
  if ((action.type === 'pick') !== listen || !action.value.trim() || action.value.length > 200)
    return state
  if ((listen || needsAudio(w)) && !r.heard && !r.helped) return state
  if (listen && !choices.some((t) => wordId(t) === action.value)) return state
  const value = listen ? action.value : reading(action.value)
  if (!listen && !/^[ぁ-ゖー]{1,24}$/u.test(value)) return state
  if (value === r.last) return state
  const solved = value === (listen ? id : reading(w.reading))
  return patch({ solved, misses: Math.min(99, r.misses + Number(!solved)), last: value })
}

export function post(p: Profile, bag: Mailbag, seen: string | undefined, action: Move, now = Date.now()) {
  const key = officeKey(bag.day)
  if (seen !== p.drafts[key] || !Number.isSafeInteger(now) || now < 0 || now > lastDate) return false
  const state = readOffice(seen, bag)
  if (!state) return false
  if (action.type === 'queue') {
    if (!state.round || !finished(state.round)) return false
    const wanted = new Set(state.round.results.filter((r) => r.misses || r.helped).map((r) => r.id))
    let inserted = false
    for (const w of bag.words) {
      if (!wanted.has(wordId(w))) continue
      const cue = wordCue(w, bag.day)
      if (!p.cards[cue.id]) {
        enqueue(p, cue, now)
        inserted = true
      }
    }
    return inserted
  }
  const next = apply(state, bag, action, now)
  if (next === state) return false
  if (action.type === 'next' && next.round && finished(next.round)) {
    logEvent(
      p,
      'office:' + bag.day + ':' + next.sets,
      '词汇',
      true,
      next.round.mode === 'practice' ? 0 : 4,
      bag.day,
      '过关',
      0,
      now,
    )
  }
  p.drafts[key] = JSON.stringify(next)
  p.drafts[officePage] = String(bag.day)
  return true
}
