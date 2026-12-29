import { z } from 'zod'
import { shuffle } from '../lib/exam'
import { logEvent, type Profile } from '../lib/profile'
import { reading } from '../postoffice/game'
import type { CabinetLink, Sort, Tray } from './types'

export const caseCursor = 'typecase:cursor'
export const casePath = (day?: number, index?: number) =>
  day ? 'typecase/' + day + (index == null ? '' : '/' + (index + 1)) : 'typecase'
export const drawerKey = (day: number, index: number) => 'typecase:v1:' + day + ':' + index
export const caseDay = 86_400_000
export const trayLetters = (tray: Tray) => tray.sorts.map((s) => s.glyph).join('')
const clock = z
  .int()
  .min(0)
  .max(253402300799999 - caseDay)
const entry = z
  .object({
    first: z.string().min(1).max(24),
    last: z.string().min(1).max(24),
    tries: z.int().min(1).max(999),
    assisted: z.boolean(),
    firstHit: z.boolean(),
    at: clock,
  })
  .refine((r) => r.tries !== 1 || r.first === r.last)
const record = z
  .object({
    letters: z.string().refine((s) => [...s].length === 4 && new Set(s).size === 4),
    printedAt: clock.optional(),
    seed: z.int().nonnegative().max(0x7fffffff),
    completed: z.array(entry).max(8),
    current: entry.optional(),
    help: z.boolean(),
    solved: z.boolean(),
  })
  .refine((s) => {
    if (s.completed.length >= 4 !== (s.printedAt != null)) return false
    if (s.completed.length === 8 && (s.current || s.solved || s.help)) return false
    if (s.solved && !s.current) return false
    if (s.completed.length < 4 && s.help) return false
    if (s.current && s.current.assisted !== s.help) return false
    if (s.completed.slice(0, 4).some((r) => r.assisted)) return false
    if (s.completed.some((r) => r.firstHit && (r.tries !== 1 || r.assisted))) return false
    if (s.printedAt != null) {
      if (s.completed.slice(0, 4).some((r) => r.at > s.printedAt!)) return false
      if (s.completed.slice(4).some((r) => r.at < s.printedAt! + caseDay)) return false
      if (s.current && s.current.at < s.printedAt + caseDay) return false
    }
    return true
  })
export type TypeRecord = z.infer<typeof record>
export type TypeStep = 'cast' | 'dry' | 'read' | 'filed'
export function phase(s: TypeRecord, now = Date.now()): TypeStep {
  if (s.completed.length === 8) return 'filed'
  if (s.printedAt === undefined) return 'cast'
  return s.help || s.current || s.completed.length > 4 || now >= s.printedAt + caseDay ? 'read' : 'dry'
}
export function matchesReading(item: Sort, value: string) {
  const guess = reading(value)
  return guess === item.word.reading || !!item.readings?.includes(guess)
}
export function promptAt(tray: Tray, s: TypeRecord, i = s.completed.length) {
  const order = shuffle(4, s.seed + (i < 4 ? 153 : 941))
  return tray.sorts[order[i % 4]]
}
export function pieces(tray: Tray, s: TypeRecord) {
  return shuffle(4, s.seed).map((i) => tray.sorts[i])
}
export function loadCase(raw?: string, tray?: Tray) {
  if (!raw) return
  try {
    const r = record.parse(JSON.parse(raw))
    if (tray && r.letters !== trayLetters(tray)) return
    const letters = [...r.letters]
    const sorted = shuffle(4, r.seed + 153).map((n) => letters[n])
    for (const [i, response] of [...r.completed, ...(r.current ? [r.current] : [])].entries()) {
      const valid = (text: string) => (i < 4 ? letters.includes(text) : /^[ぁ-ゖー]{1,24}$/u.test(text))
      if (!valid(response.first) || !valid(response.last)) return
      const done = i < r.completed.length || r.solved
      if (response.firstHit !== (response.tries === 1 && !response.assisted && done)) return
      if (i >= 4 && !tray) {
        // The directory never needs to load the remaining 99 cabinets.
        if (done && response.tries > 1 && response.first === response.last) return
        continue
      }
      const accepts = (text: string) =>
        i < 4 ? text === sorted[i] : matchesReading(promptAt(tray!, r, i), text)
      if (response.firstHit !== (!response.assisted && accepts(response.first))) return
      if (accepts(response.first) && response.tries !== 1) return
      if (accepts(response.last) !== (i < r.completed.length || r.solved)) return
    }
    return r
  } catch {
    return
  }
}

export type TypeAction =
  | { type: 'begin'; seed: number }
  | { type: 'set' | 'spell'; value: string }
  | { type: 'help' }
  | { type: 'keep' }
export function work(
  p: Profile,
  tray: Tray,
  raw: string | undefined,
  action: TypeAction,
  now = Date.now(),
) {
  const { day, index, sorts } = tray
  const size = Math.floor((day * 534) / 100) - Math.floor(((day - 1) * 534) / 100)
  if (
    !Number.isInteger(day) ||
    day < 1 ||
    day > 100 ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= size ||
    sorts.length !== 4 ||
    !clock.safeParse(now).success
  )
    return false
  const key = drawerKey(day, index)
  if (p.drafts[key] !== raw) return false
  const s = loadCase(raw, tray)
  if (action.type === 'begin') {
    if (s) return false
    const started = record.safeParse({
      letters: trayLetters(tray),
      seed: action.seed,
      completed: [],
      help: false,
      solved: false,
    })
    if (!started.success) return false
    p.drafts[key] = JSON.stringify(started.data)
    p.drafts[caseCursor] = String(day)
    return true
  }
  if (!s) return false
  const stage = phase(s, now)
  if (stage === 'dry' || stage === 'filed') return false
  const current = s.current
  const item = promptAt(tray, s)
  const typing = stage === 'read'
  if (action.type === 'keep') {
    if (!s.solved || !current) return false
    s.completed.push(current)
    if (s.completed.length === 4) s.printedAt = Math.max(now, ...s.completed.map((r) => r.at))
    delete s.current
    s.solved = s.help = false
    logEvent(p, 'type:' + stage + ':' + item.glyph, '词汇', true, 1, day, '过关', 0, now)
  } else if (s.solved) return false
  else if (action.type === 'help') {
    if (!typing || s.help || current) return false
    s.help = true
  } else {
    if ((action.type === 'spell') !== typing) return false
    const value = typing ? reading(action.value) : action.value
    if (typing ? !/^[ぁ-ゖー]{1,24}$/u.test(value) : !sorts.some((c) => c.glyph === value)) return false
    if (value === current?.last) return false
    const ok = typing ? matchesReading(item, value) : item.glyph === value
    s.current = {
      first: current?.first ?? value,
      last: value,
      tries: Math.min(999, (current?.tries ?? 0) + 1),
      assisted: s.help,
      firstHit: current?.firstHit ?? (!s.help && ok),
      at: current?.at ?? Math.max(now, s.printedAt != null ? s.printedAt + caseDay : 0),
    }
    s.solved = ok
  }
  p.drafts[key] = JSON.stringify(s)
  p.drafts[caseCursor] = String(day)
  return true
}

export function inventory(p: Pick<Profile, 'drafts'>, links: CabinetLink[], now = Date.now()) {
  const boxes = links.map(({ day, keys }) => {
    const letters = [...keys]
    const trays = Array.from({ length: letters.length / 4 }, (_, index) => {
      const glyphs = letters.slice(index * 4, index * 4 + 4).join('')
      const data = loadCase(p.drafts[drawerKey(day, index)])
      const s = data?.letters === glyphs ? data : undefined
      const status = s ? phase(s, now) : 'fresh'
      return { day, index, glyphs, s, status }
    })
    return { day, trays }
  })
  const trays = boxes.flatMap((v) => v.trays)
  const cast = trays.flatMap((t) => t.s?.completed.slice(0, 4) ?? [])
  const cold = trays.flatMap((t) => t.s?.completed.slice(4) ?? [])
  const due = trays.filter((t) => t.status === 'read').sort((a, b) => a.s!.printedAt! - b.s!.printedAt!)
  const running = trays.find(
    (t) =>
      t.status === 'cast' ||
      (t.status === 'read' && (t.s!.completed.length > 4 || t.s!.help || !!t.s!.current)),
  )
  return {
    boxes,
    cast: cast.length,
    first: cast.filter((t) => t.firstHit).length,
    read: cold.length,
    retained: cold.filter((t) => t.firstHit).length,
    due,
    running,
  }
}

const forms: Record<string, string> = { 叱: '𠮟', 填: '塡', 剥: '剝', 頬: '頰' }
export function findType(links: CabinetLink[], input: string) {
  const one = [...input.normalize('NFKC').trim()][0]
  if (!one || !/^\p{Script=Han}$/u.test(one)) return
  const glyph = forms[one] ?? one
  const cabinet = links.find((c) => c.keys.includes(glyph))
  if (!cabinet) return
  return { day: cabinet.day, index: Math.floor([...cabinet.keys].indexOf(glyph) / 4), glyph }
}
