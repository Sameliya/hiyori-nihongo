import type { Profile } from './profile'
import { domains, readRecord, storageKey, removeRecord, writeRecord } from './domains'

type Area = NonNullable<Profile['changes']>[number]['changes'][number]
const activities = [
  'cards',
  'knowledge',
  'mistakes',
  'attempts',
  'items',
  'bonds',
  'edition',
  'features',
  'regional',
  'drafts',
  'log',
  'encounters',
  'today',
] as const
// Records serve the local transaction boundary, not analytics. A bounded list
// of section names allows the cloud client to estimate pending edits.
export function journalChange(before: Profile, next: Profile, at = Date.now()): Profile {
  if (before === next) return next
  const changes: Area[] = []
  for (const key of activities) if (before[key] !== next[key]) changes.push(key)
  for (const area of domains) if (before.domains?.[area] !== next.domains?.[area]) changes.push(area)
  if (
    before.onboarding !== next.onboarding ||
    before.placement !== next.placement ||
    before.legacyStations !== next.legacyStations ||
    before.starter !== next.starter ||
    before.checkpoints !== next.checkpoints ||
    before.finale !== next.finale ||
    before.transfer !== next.transfer ||
    before.steps !== next.steps ||
    before.kanaLog !== next.kanaLog ||
    before.keepAlive !== next.keepAlive ||
    before.awards !== next.awards ||
    before.day !== next.day ||
    before.kana !== next.kana ||
    before.scores !== next.scores
  )
    changes.push('progress')
  if (
    before.furigana !== next.furigana ||
    before.speed !== next.speed ||
    before.name !== next.name ||
    before.sound !== next.sound ||
    before.katakana !== next.katakana
  )
    changes.push('settings')
  if (!changes.length) return next
  return {
    ...next,
    changes: [
      ...(next.changes ?? []).slice(-95),
      { id: crypto.randomUUID(), revision: next.revision, at, changes },
    ],
  }
}

type Delta = { key: string; prior: string | null; after?: unknown }
// When two tabs both create their first record the Immer patch for each
// would otherwise replace the entire domains object. Journal per-record
// updates instead, and compare with the last visible version under lock.
export function changedRecords(before: Profile, next: Profile) {
  const delta: Delta[] = []
  if (before.domains !== next.domains)
    for (const area of domains) {
      const a = before.domains?.[area],
        b = next.domains?.[area]
      if (a === b) continue
      const ids = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])
      for (const id of ids) {
        if (a?.[id] === b?.[id]) continue
        const key = storageKey(area, id)
        delta.push({ key, prior: readRecord(before, key) ?? null, after: b?.[id] })
      }
    }
  return delta
}
export function replayRecords(p: Profile, delta: Delta[]) {
  for (const { key, after } of delta) {
    if (after === undefined) removeRecord(p, key)
    else writeRecord(p, key, after)
  }
}
