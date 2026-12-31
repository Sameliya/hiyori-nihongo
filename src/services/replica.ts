import { fresh, type Profile } from '../lib/profile'
import type { Domain } from '../lib/domains'
import { verify } from '../lib/storage'
import { bucket } from '../lib/shards'

// Account credentials, the learner's model settings, conversations, the sound
// unlock, and local operation metadata never belong to the shared snapshot.
const privateDraft = (id: string) =>
  /^(?:tutor:|conversation-start:|secret:|api[-_:]|auth:|pilot:)/i.test(id)
type Shared = Omit<Profile, 'revision' | 'vault' | 'settings' | 'conversations' | 'changes' | 'sound'>
const fields = [
  [
    'schema',
    'created',
    'name',
    'day',
    'kana',
    'furigana',
    'speed',
    'katakana',
    'keepAlive',
    'onboarding',
    'placement',
  ],
  ['steps', 'kanaLog', 'awards', 'starter', 'legacyStations', 'checkpoints'],
  ['drafts'],
  ['attempts', 'scores'],
  ['mistakes'],
  ['items'],
  ['log'],
  ['bonds', 'regional', 'finale', 'encounters', 'transfer', 'today', 'features'],
  ['edition'],
] as const satisfies readonly (readonly (keyof Shared)[])[]
export function share(p: Profile): Shared {
  const {
    settings: _settings,
    vault: _vault,
    revision: _revision,
    conversations: _chats,
    sound: _sound,
    changes: _events,
    ...data
  } = p
  return {
    ...data,
    drafts: Object.fromEntries(Object.entries(p.drafts).filter(([key]) => !privateDraft(key))),
  }
}
export function localize(remote: Shared, local: Profile) {
  const privateEntries = Object.entries(local.drafts).filter(([key]) => privateDraft(key))
  return verify({
    ...remote,
    settings: local.settings,
    revision: local.revision,
    vault: local.vault,
    drafts: { ...remote.drafts, ...Object.fromEntries(privateEntries) },
    conversations: local.conversations,
    ...(local.changes ? { changes: local.changes } : {}),
    ...(local.sound ? { sound: local.sound } : {}),
  })
}
const partitions = 8
// V1 keeps the original twelve domain slots and all subsequent card/FSRS
// offsets. New per-question records travel with the lesson evidence book.
const booksBySlot = [
  ['adventure'],
  ['recall'],
  ['parcel'],
  ['typecase'],
  ['press'],
  ['duty'],
  ['trial'],
  ['trial-repair'],
  ['letters'],
  ['revisit'],
  ['clue', 'quiz', 'supplement'],
  ['departure'],
] as const satisfies readonly (readonly Domain[])[]
export const slotCount = fields.length + booksBySlot.length + 2 * partitions
// Keep slot numbers stable across builds. A new wire layout gets a new
// version. Individual records are packed together, never named on the wire.
export function sections(p: Shared) {
  const chunks: Record<string, unknown>[] = fields.map((names) =>
    Object.fromEntries(names.map((k) => [k, p[k]])),
  )
  for (const group of booksBySlot)
    chunks.push(Object.fromEntries(group.map((area) => [area, p.domains?.[area]])))
  for (const row of [p.cards, p.knowledge?.nodes]) {
    const shards: Record<string, unknown>[] = Array.from({ length: partitions }, () =>
      Object.create(null),
    )
    if (row) for (const [id, item] of Object.entries(row)) shards[bucket(id) % partitions][id] = item
    chunks.push(...shards)
  }
  return chunks.map((row) => JSON.stringify(row))
}
// A read can move one answer out of an older slot into a typed book.
// Until the next accepted upload, neither end of that move is the actual
// wire value. Track only slot numbers for this particular decoded copy.
const migratedSlots = new WeakMap<Shared, Set<number>>()
export function baselineSections(copy: Shared) {
  const affected = migratedSlots.get(copy)
  return sections(copy).map((row, index) => (affected?.has(index) ? undefined : row))
}

export function reunite(chunks: string[]): Shared {
  if (chunks.length !== slotCount) throw Error('云存档缺少部分内容。')
  const entries = chunks.map((raw) => {
    const obj = JSON.parse(raw)
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('无法识别云存档。')
    return obj as Record<string, unknown>
  })
  const data: Record<string, unknown> = Object.create(null)
  for (const [i, names] of fields.entries()) {
    for (const key of names) if (Object.hasOwn(entries[i], key)) data[key] = entries[i][key]
  }
  const start = fields.length,
    end = start + booksBySlot.length
  const books = Object.fromEntries(
    booksBySlot.flatMap((group, i) =>
      group.flatMap((key) =>
        Object.hasOwn(entries[start + i], key) ? [[key, entries[start + i][key]]] : [],
      ),
    ),
  )
  if (Object.keys(books).length) data.domains = { version: 1, ...books }
  const join = (at: number) =>
    Object.fromEntries(entries.slice(at, at + partitions).flatMap((section) => Object.entries(section)))
  data.cards = join(end)
  const nodes = join(end + partitions)
  if (Object.keys(nodes).length) data.knowledge = { version: 1, nodes }
  const decoded = share(localize(data as Shared, fresh()))
  if (
    !equal(data.drafts, decoded.drafts) ||
    data.onboarding !== decoded.onboarding ||
    !equal(data.legacyStations, decoded.legacyStations)
  ) {
    const changed = new Set<number>()
    for (const [slot, text] of sections(decoded).entries()) {
      if (text !== chunks[slot] && !equal(entries[slot], JSON.parse(text))) changed.add(slot)
    }
    if (changed.size) migratedSlots.set(decoded, changed)
  }
  return decoded
}
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && equal(Reflect.get(a, k), Reflect.get(b, k)))
  )
}
const asMap = (v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const fieldsOf = (...values: unknown[]) => [...new Set(values.flatMap((v) => Object.keys(asMap(v))))]
const get = (v: unknown, k: string) => (Object.hasOwn(asMap(v), k) ? asMap(v)[k] : undefined)
const isList = (a: unknown, b: unknown, c: unknown) =>
  [a, b, c].every((x) => x === undefined || Array.isArray(x))
function union(a: unknown, b: unknown, c: unknown) {
  if (!isList(a, b, c)) return
  const [base, ours, theirs] = [a ?? [], b ?? [], c ?? []] as unknown[][]
  if (base.every((x) => ours.includes(x) && theirs.includes(x))) return [...new Set([...ours, ...theirs])]
}
function events<T extends { at: number }>(a: T[], b: T[], c: T[], reverse = false) {
  const prefix = (list: T[]) => (reverse ? list.slice(list.length - a.length) : list.slice(0, a.length))
  if (!equal(prefix(b), a) || !equal(prefix(c), a)) return
  const more = (list: T[]) => (reverse ? list.slice(0, list.length - a.length) : list.slice(a.length))
  const left = more(b),
    right = more(c)
  const known = new Set(left.map((x) => JSON.stringify(x)))
  const extra = [...left, ...right.filter((x) => !known.has(JSON.stringify(x)))].sort((x, y) =>
    reverse ? y.at - x.at : x.at - y.at,
  )
  return reverse ? [...extra, ...a] : [...a, ...extra]
}
const maps = new Set([
  'steps',
  'starter',
  'checkpoints',
  'kanaLog',
  'awards',
  'drafts',
  'attempts',
  'cards',
  'items',
  'mistakes',
  'features',
  'regional',
  'bonds',
  'transfer',
  'finale',
  'domains',
  'knowledge',
  'edition',
])
// Three-way merge only disjoint records. Never combine half a game turn,
// two FSRS ratings of one concept, two exam attempts or opposite gift choices.
export function combine(
  base: Shared,
  local: Shared,
  remote: Shared,
): { merged?: Shared; conflicts: string[] } {
  const conflicts = new Set<string>()
  // Offline submissions of the same sitting are one attempt, even when the
  // recorded times differ. Keep the score, mistakes, awards and log together.
  if (local.scores.length > base.scores.length && remote.scores.length > base.scores.length) {
    const bySeat = (v: Profile['scores'][number]) =>
      JSON.stringify([v.id, v.sitting.start, v.sitting.seed])
    const added = new Map(
      local.scores.slice(0, local.scores.length - base.scores.length).map((v) => [bySeat(v), v]),
    )
    for (const result of remote.scores.slice(0, remote.scores.length - base.scores.length)) {
      const submitted = added.get(bySeat(result))
      if (submitted && !equal(submitted, result)) return { conflicts: ['scores'] }
    }
  }
  function reconcile(a: unknown, b: unknown, c: unknown, path: string[]): unknown {
    if (equal(b, c) || equal(a, c)) return b
    if (equal(a, b)) return c
    const [section, field] = path
    if (path.length === 1) {
      if (section === 'keepAlive') {
        const merged = union(a, b, c)
        if (merged) return merged
      }
      if (section === 'log' || section === 'scores') {
        const merged = events(
          a as Profile['log'],
          b as Profile['log'],
          c as Profile['log'],
          section === 'scores',
        )
        if (merged) return merged
      }
    }
    if (path.length === 2) {
      if (section === 'steps' || section === 'kanaLog') {
        const merged = union(a, b, c)
        if (merged) return merged
      }
      if (section === 'awards' && typeof b === 'number' && typeof c === 'number') return Math.max(b, c)
      // Which article to resume is a navigation preference. Article progress
      // itself is checked one record at a time below.
      if (section === 'edition' && field === 'last') return b
    }
    const branch =
      path.length === 0 ||
      (path.length === 1 && maps.has(section)) ||
      (path.length === 2 &&
        (section === 'domains' ||
          (section === 'knowledge' && field === 'nodes') ||
          (section === 'edition' && field === 'entries')))
    if (branch && (a === undefined || (b !== undefined && c !== undefined))) {
      const pairs = fieldsOf(a, b, c).map((k) => [
        k,
        reconcile(get(a, k), get(b, k), get(c, k), [...path, k]),
      ])
      return Object.fromEntries(pairs.filter(([, value]) => value !== undefined))
    }
    conflicts.add(section === 'domains' ? field : section)
    return b
  }
  const value = reconcile(base, local, remote, []) as Shared
  if (conflicts.size) return { conflicts: [...conflicts] }
  try {
    return { merged: share(localize(value, fresh())), conflicts: [] }
  } catch {
    return { conflicts: ['progress'] }
  }
}
