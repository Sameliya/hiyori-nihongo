import { z } from 'zod'
import { quizEntry, quizId, supplementEntry, supplementId, liftSelection } from '../records/answers'
import { schema as adventure } from '../records/adventure'
import { record as recall } from '../records/recall'
import { file as parcel } from '../records/mail'
import { record as drawer } from '../records/drawers'
import { state as press } from '../records/press'
import { entry as duty } from '../records/duty'
import { history as trial } from '../records/trial'
import { repair } from '../records/repair'
import { stateSchema as letters } from '../records/letters'
import { check as revisit } from '../records/revisit'
import { guide } from '../records/guide'

const index = z.int().min(0).max(3)
const clue = z
  .strictObject({ selected: index.optional(), first: index.optional(), marked: z.boolean() })
  .refine((r) => !r.marked || (r.first !== undefined && r.selected !== undefined))
const schemas = {
  adventure,
  recall,
  parcel,
  typecase: drawer,
  press,
  duty,
  trial,
  'trial-repair': repair,
  letters,
  revisit,
  clue,
  departure: guide,
  quiz: quizEntry,
  supplement: supplementEntry,
}
export type Domain = keyof typeof schemas
export const domains = Object.keys(schemas) as Domain[]
const day = z.string().regex(/^(?:[1-9]\d?|100)$/)
const tag = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,80}$/)
  .refine((v) => !['__proto__', 'prototype', 'constructor', 'toString', 'valueOf'].includes(v))
const keys = {
  adventure: day,
  recall: day,
  parcel: day,
  typecase: z.string().regex(/^(?:[1-9]\d?|100):\d{1,3}$/),
  press: day,
  duty: tag,
  trial: tag,
  'trial-repair': tag,
  letters: tag,
  revisit: z.string().regex(/^[\w-]{1,32}:\d{1,4}$/),
  clue: day,
  departure: z.literal('start'),
  quiz: quizId,
  supplement: supplementId,
} as const
function section<K extends Domain>(name: K) {
  return z.record(keys[name] as z.ZodType<string>, schemas[name]).optional()
}
// Each book has its own per-task records, with the same validation used by
// the interactive page. No JSON-in-JSON strings on disk or in the sync log.
export const domainSchema = z.strictObject({
  version: z.literal(1),
  adventure: section('adventure'),
  recall: section('recall'),
  parcel: section('parcel'),
  typecase: section('typecase'),
  press: section('press'),
  duty: section('duty'),
  letters: section('letters'),
  trial: section('trial'),
  'trial-repair': section('trial-repair'),
  revisit: section('revisit'),
  clue: section('clue'),
  departure: section('departure'),
  quiz: section('quiz').refine(
    (rows) =>
      !rows ||
      Object.entries(rows).every(
        ([id, row]) => !id.startsWith('side:') || (row.first !== 3 && row.answer !== 3),
      ),
  ),
  supplement: section('supplement'),
})
export type Domains = z.infer<typeof domainSchema>
export type Book = { domains?: Domains; drafts: Record<string, string> }
export const storageKey = (area: Domain, id: string) =>
  area === 'departure' ? 'departure:v1' : area + ':v1:' + id

export function domainOf(key: string): [Domain, string] | undefined {
  if (key === 'departure:v1') return ['departure', 'start']
  const at = key.indexOf(':v1:')
  if (at < 1) return
  const name = key.slice(0, at) as Domain
  const id = key.slice(at + 4)
  if (Object.hasOwn(schemas, name) && keys[name].safeParse(id).success) return [name, id]
}
export function readRecord(book: Partial<Book>, key: string): string | undefined {
  // A malformed legacy value remains recoverable at its original key, with
  // the existing domain-specific reset controls. Text drafts remain text.
  const legacy = book.drafts?.[key]
  if (legacy !== undefined) return legacy
  if (!book.domains) return
  const row = domainOf(key)
  if (!row) return
  return JSON.stringify(book.domains[row[0]]?.[row[1]])
}

function put(book: Book, area: Domain, id: string, record: unknown) {
  const data = (book.domains ??= { version: 1 })
  const ledger: Record<string, unknown> = (data[area] ??= {})
  ledger[id] = record
}
export function writeRecord(book: Book, key: string, value: unknown) {
  const pair = domainOf(key)
  if (!pair) throw Error('无法识别这份进度。')
  const [area, id] = pair
  const valid = schemas[area].safeParse(value)
  if (!valid.success) throw Error('这次进度不完整，旧记录已保留。')
  put(book, area, id, valid.data)
  if (Object.hasOwn(book.drafts, key)) delete book.drafts[key]
}
export function removeRecord(book: Book, key: string) {
  const pair = domainOf(key)
  if (pair && book.domains) {
    const ledger = book.domains[pair[0]]
    if (ledger) {
      delete ledger[pair[1]]
      if (!Object.keys(ledger).length) delete book.domains[pair[0]]
      if (Object.keys(book.domains).length === 1) delete book.domains
    }
  }
  delete book.drafts[key]
}
function identical(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && identical(Reflect.get(a, k), Reflect.get(b, k)))
  )
}
export function migrateRecords(p: Book) {
  for (const [key, raw] of Object.entries(p.drafts)) {
    const pair = domainOf(key)
    if (!pair) {
      liftSelection(p, key)
      continue
    }
    const [area, id] = pair
    let value: unknown
    try {
      value = JSON.parse(raw)
    } catch {
      continue
    }
    const valid = schemas[area].safeParse(value)
    if (!valid.success || !identical(value, valid.data)) continue
    if (p.domains?.[area]?.[id] !== undefined && !identical(value, p.domains[area]?.[id]))
      throw Error('旧版和新版记录不一致，请保留两份进度后再合并。')
    put(p, area, id, valid.data)
    delete p.drafts[key]
  }
}

// Only domain names and local revision metadata. Never include note text,
// individual answers, browser credentials or the anonymous pilot identity.
const areas = [
  'progress',
  'cards',
  'knowledge',
  'mistakes',
  'attempts',
  'items',
  'bonds',
  'edition',
  'features',
  'regional',
  'settings',
  'drafts',
  'log',
  'encounters',
  'today',
  ...domains,
] as const
export const eventSchema = z
  .array(
    z.strictObject({
      id: z.uuid(),
      revision: z.int().nonnegative(),
      at: z.int().nonnegative(),
      changes: z.array(z.enum(areas)).min(1).max(areas.length),
    }),
  )
  .max(96)
