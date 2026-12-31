import { journalChange, changedRecords, replayRecords } from './operations'
import { openDB } from 'idb'
import { legacySelection, liftSelection, priorSelection } from '../records/answers'
import { domainOf, migrateRecords, readRecord, removeRecord, type Book } from './domains'
import { reconcileBonds } from '../bonds/engine'
import { migrateKnowledge, reconcileKnowledge } from '../knowledge/engine'
import { produce, applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer'
enablePatches()
import { Deflate, strFromU8, strToU8, zlibSync, unzlibSync } from 'fflate'
import { z } from 'zod'
import { fresh, profileSchema, envelope, type Profile, type Change } from './profile'
import { questionPool, choiceCounts } from './course'
import { blockKey } from './editions'
import { nowPlaying } from '../adventure/memory'
import { createSerializer } from './serialize'
import { createWriteFence } from './writeFence'
const base = typeof document === 'undefined' ? '/' : new URL('./', document.baseURI).pathname
const storageSuffix = base === '/' ? '' : ':' + base
export const saveKey = 'hiyori.v1' + storageSuffix
const enc = new TextEncoder(),
  dec = new TextDecoder()
function decode64(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
function encode64(u: Uint8Array) {
  // Native encoding avoids a large temporary JS string for compressed profiles.
  const native = u as Uint8Array & { toBase64?: () => string }
  if (native.toBase64) return native.toBase64()
  let chars = ''
  for (let i = 0; i < u.length; i += 16384) chars += String.fromCharCode(...u.subarray(i, i + 16384))
  return btoa(chars)
}
async function symmetricKey() {
  const db = await openDB('hiyori-keyring' + storageSuffix, 1, {
    upgrade(db) {
      db.createObjectStore('keys')
    },
  })
  try {
    const stored = await db.get('keys', 'local')
    if (stored) return stored as CryptoKey
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    const tx = db.transaction('keys', 'readwrite')
    const race: CryptoKey | undefined = await tx.store.get('local')
    if (!race) await tx.store.put(key, 'local')
    await tx.done
    return race ?? key
  } finally {
    db.close()
  }
}
async function passKey(pass: string, salt: Uint8Array<ArrayBuffer>) {
  const input = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    input,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
async function seal(key: CryptoKey, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(value))
  return { iv: encode64(iv), cipher: encode64(new Uint8Array(data)) }
}
async function open(key: CryptoKey, field: z.infer<typeof envelope>) {
  return dec.decode(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode64(field.iv) }, key, decode64(field.cipher)),
  )
}
export async function storeSecret(text: string) {
  return text ? seal(await symmetricKey(), text) : null
}
export async function useSecret(state: Profile) {
  if (!state.vault) return ''
  try {
    return await open(await symmetricKey(), state.vault)
  } catch {
    throw new Error('本机无法读取已存密钥，请在伴学设置中重新填写。')
  }
}
async function digest(body: string) {
  const hash = await crypto.subtle.digest('SHA-256', enc.encode(body))
  return encode64(new Uint8Array(hash))
}
export function verify(s: unknown, full = true) {
  const parsed = profileSchema.safeParse(s)
  if (!parsed.success) throw Error('存档字段缺失或内容无效，已保留当前进度。')
  const next = parsed.data
  migrateRecords(next)
  // Absence, rather than an explicit 'undecided', denotes a pre-onboarding
  // save. Preserve its actual three accomplishments once. No mastery is inferred.
  if (next.onboarding === undefined) {
    next.onboarding = 'skipped'
    const carried = Object.entries(next.steps).flatMap(([day, done]) =>
      done.includes('新知') && done.includes('小测') && nowPlaying(+day, next)?.firstRun ? [+day] : [],
    )
    if (carried.length) next.legacyStations = carried
  }
  for (const group of [next.attempts, next.cards, next.mistakes, next.items]) {
    for (const [key, obj] of Object.entries(group))
      if (key !== obj.id) throw Error('存档索引损坏，未覆盖进度。')
  }
  if (next.settings.url && !validEndpoint(next.settings.url)) throw Error('存档中的接口地址无效。')
  if (full) {
    if (next.scores.some((row) => row.id !== row.sitting.id))
      throw Error('成绩与试卷编号不一致，未覆盖进度。')
    const sessions = [...Object.values(next.attempts), ...next.scores.map((sc) => sc.sitting)]
    for (const a of sessions) {
      const choices = choiceCounts[a.id] ?? questionPool(a.id)?.map((q) => q.answers.length)
      if (!choices || choices.length !== a.answers.length || a.answers.some((n, i) => n >= choices[i]))
        throw Error('存档试卷与当前题库不匹配，未覆盖进度。')
    }
  }
  return next
}
export function validEndpoint(url: string) {
  try {
    const u = new URL(url)
    return (
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      (u.protocol === 'https:' ||
        (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
    )
  } catch {
    return false
  }
}
const format = z.literal('hiyori/1')
const backupFile = z.discriminatedUnion('locked', [
  z.strictObject({ format, locked: z.literal(false), checksum: z.base64(), profile: z.unknown() }),
  z.strictObject({ format, locked: z.literal(true), salt: z.base64(), payload: envelope }),
])
export async function backup(s: Profile, pass: string) {
  const profile = verify({ ...s, vault: null })
  if (!pass && !s.vault) {
    return JSON.stringify(
      { format: 'hiyori/1', locked: false, checksum: await digest(JSON.stringify(profile)), profile },
      null,
      2,
    )
  }
  if (pass.length < 8) throw Error('含密钥的备份需要至少 8 位备份口令。')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await passKey(pass, salt)
  const payload = await seal(key, JSON.stringify({ profile, secret: await useSecret(s) }))
  return JSON.stringify({ format: 'hiyori/1', locked: true, salt: encode64(salt), payload }, null, 2)
}
export async function restore(raw: string, pass: string) {
  let parsed
  try {
    parsed = backupFile.parse(JSON.parse(raw.replace(/^\uFEFF/, '')))
  } catch {
    throw Error('文件损坏或版本不兼容，当前数据未变。')
  }
  if (!parsed.locked) {
    if (!parsed.profile || (await digest(JSON.stringify(parsed.profile))) !== parsed.checksum)
      throw Error('校验不通过，存档可能已损坏。当前数据未变。')
    const result = verify(parsed.profile)
    if (result.vault) throw Error('明文存档包含无效的密钥字段。')
    return result
  }
  if (!pass) throw Error('请输入导出时设置的备份口令。')
  let data
  try {
    const key = await passKey(pass, decode64(parsed.salt))
    data = JSON.parse(await open(key, parsed.payload))
  } catch {
    throw Error('口令不符或文件损坏，当前数据未变。')
  }
  if (typeof data?.secret !== 'string' || data.secret.length > 8000) throw Error('密钥格式不正确。')
  const state = verify(data.profile)
  state.vault = await storeSecret(data.secret)
  return state
}
function upgrade(p: Profile) {
  // Upgrades are also used by an explicit restore, which must never
  // interpret a whole backup as a new round of practice.
  migrateRecords(p)
  if (!p.knowledge) migrateKnowledge(p)
  if (!p.bonds) reconcileBonds(p, Date.now())
  return p
}
function reflect(before: Profile, next: Profile) {
  if (before === next) return next
  if (
    before.domains === next.domains &&
    before.drafts === next.drafts &&
    before.cards === next.cards &&
    before.log === next.log
  )
    return next
  return produce(next, (s) => {
    const now = Date.now()
    reconcileKnowledge(before, s, now)
    if (before.domains?.adventure !== next.domains?.adventure || before.drafts !== next.drafts)
      reconcileBonds(s, now)
  })
}
function readRaw(raw: string | null) {
  if (!raw) return fresh()
  return upgrade(
    verify(JSON.parse(raw.startsWith('~') ? strFromU8(unzlibSync(decode64(raw.slice(1)))) : raw), false),
  )
}
const compressionThreshold = 1_250_000
function encode(value: unknown) {
  const json = JSON.stringify(value)
  return json.length > compressionThreshold ? '~' + encode64(zlibSync(strToU8(json), { level: 1 })) : json
}
// Reuse compressed text, never a draft or an object identity. The cache contains
// only the previous save; closing the tab or receiving another tab's write is safe.
// Deflate.flush(true) yields a byte-aligned, non-final stream. Independent blocks
// concatenate into ONE RFC 1950 zlib stream, readable by existing Hiyori releases.
type CompressedBlock = { parts: Uint8Array[]; length: number; sum: number; weighted: number }
function compressBlock(text: string): CompressedBlock {
  const bytes = strToU8(text)
  const parts: Uint8Array[] = []
  const stream = new Deflate({ level: 1, mem: 5 }, (part) => parts.push(part))
  stream.push(bytes)
  stream.flush(true)
  // Local Adler-32 contributions. The outer accumulator supplies the initial
  // value for each block (and therefore accounts for all preceding bytes).
  let sum = 0,
    weighted = 0
  // At most (65536 + 4096) UTF-16 units per block; the weighted sum stays
  // below 2^53 even with three bytes per unit.
  for (let i = 0; i < bytes.length; i++) {
    sum += bytes[i]
    weighted += sum
  }
  return { parts, length: bytes.length, sum, weighted }
}

function snapshotWriter() {
  let previous = new Map<string, CompressedBlock>()
  const serialize = createSerializer()
  return (profile: Profile) => {
    const json = serialize(profile)
    if (json.length <= compressionThreshold) {
      previous.clear()
      localStorage.setItem(saveKey, json)
      return json
    }
    const next = new Map<string, CompressedBlock>()
    const parts: Uint8Array[] = []
    let a = 1,
      b = 0
    // Prefer a nearby comma so a one-character edit does not invalidate the
    // entire suffix. Never break a UTF-16 surrogate pair at a hard boundary.
    for (let i = 0; i < json.length;) {
      let end = Math.min(i + 65536, json.length)
      if (end < json.length) {
        const comma = json.slice(end, end + 4096).indexOf(',')
        if (comma >= 0) end += comma + 1
        else if (json.charCodeAt(end) >= 0xdc00 && json.charCodeAt(end) <= 0xdfff) end++
      }
      const text = json.slice(i, end)
      const chunk = previous.get(text) ?? next.get(text) ?? compressBlock(text)
      next.set(text, chunk)
      parts.push(...chunk.parts)
      b = (b + a * chunk.length + chunk.weighted) % 65521
      a = (a + chunk.sum) % 65521
      i = end
    }
    // Use the library's two-byte zlib header and empty final block. Replace
    // its four-byte trailer with the Adler-32 of the concatenated UTF-8 data.
    const empty = zlibSync(new Uint8Array(0), { level: 1 })
    const bytes = new Uint8Array(empty.length + parts.reduce((n, p) => n + p.length, 0))
    bytes.set(empty.subarray(0, 2))
    let offset = 2
    for (const part of parts) {
      bytes.set(part, offset)
      offset += part.length
    }
    bytes.set(empty.subarray(2), offset)
    new DataView(bytes.buffer).setUint32(bytes.length - 4, b * 65536 + a)
    let raw = '~' + encode64(bytes)
    try {
      localStorage.setItem(saveKey, raw)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error
      // Full-stream compression can still fit a nearly exhausted quota.
      raw = '~' + encode64(zlibSync(strToU8(json), { level: 1 }))
      localStorage.setItem(saveKey, raw)
    }
    previous = next
    return raw
  }
}

export function notify(detail: string) {
  window.dispatchEvent(new CustomEvent('hiyori-message', { detail }))
}
// Before the first write, two freshly opened tabs assign their own creation
// times. Once a profile exists every action belongs to that specific learner.
type Origin = { created: number; persisted?: boolean }
type Operation = Origin & {
  patches: Patch[]
  records?: ReturnType<typeof changedRecords>
  replace?: Profile
  draft?: [key: string, before: string | null]
  blocks?: [id: string, expected: string | null][]
}
function matchesRecord(snapshot: Profile, key: string, prior: string | null) {
  const actual = readRecord(snapshot, key) ?? priorSelection(snapshot, key) ?? null
  if (actual === prior) return true
  if (actual === null || prior === null || !domainOf(key)) return false
  // A pre-upgrade guard may have serialized fields in insertion order.
  // Use exactly the same lossless schema migration as the saved snapshot.
  const guard: Book = { drafts: { [key]: prior } }
  migrateRecords(guard)
  return readRecord(guard, key) === actual
}
function replayOperation(snapshot: Profile, op: Operation) {
  const patched = applyPatches(snapshot, op.patches)
  const legacy = new Set<string>()
  const scalar = new Set<string>()
  for (const { path } of op.patches) {
    const [table, key] = path
    if (table !== 'drafts' || path.length !== 2 || typeof key !== 'string') continue
    if (domainOf(key)) legacy.add(key)
    else if (legacySelection(key)) scalar.add(key)
  }
  if (!legacy.size && !scalar.size && !op.records?.length) return patched
  return produce(patched, (draft) => {
    for (const key of scalar) liftSelection(draft, key, true)
    if (legacy.size) {
      // readRaw already lifted the previous versions into typed books. Apply
      // the old writer's final add/replace/remove to that same logical row,
      // retaining unsupported text verbatim just as a cold upgrade would.
      for (const key of legacy) {
        const value = draft.drafts[key]
        removeRecord(draft, key)
        if (value !== undefined) draft.drafts[key] = value
      }
      migrateRecords(draft)
    }
    if (op.records?.length) replayRecords(draft, op.records)
  })
}
function obsolete(op: Operation, snapshot: Profile) {
  if (op.records?.some((r) => !matchesRecord(snapshot, r.key, r.prior))) return true
  if (op.draft && !matchesRecord(snapshot, op.draft[0], op.draft[1])) return true
  if (op.blocks) return op.blocks.some(([id, key]) => blockKey(snapshot.attempts[id]) !== key)
  // Older versions could journal both the hand-in and a late tap. An edit
  // below a removed sitting cannot be replayed after its score was saved.
  // Leave malformed, unrelated operations on the normal recovery path.
  return op.patches.some(({ path, op }) => {
    const [table, id] = path
    return (
      table === 'attempts' &&
      typeof id === 'string' &&
      (path.length > 2 || op === 'remove') &&
      !snapshot.attempts[id] &&
      snapshot.scores.some((score) => score.id === id)
    )
  })
}
function differentProfile(origin: Origin, snapshot: Profile, persisted: boolean) {
  if (!persisted) return origin.persisted === true
  return snapshot.created !== origin.created
}
const changedProfile = '另一页已切换存档，已跳过原存档的操作。请核对当前学习进度。'
const prefix = saveKey + '.pending.'
// A synchronous, collision-free write-ahead entry survives an immediate reload.
// Commit only changed paths over the latest snapshot under an origin-wide Web Lock.
export function createProfileStore() {
  const writeSnapshot = snapshotWriter()
  const listeners = new Set<() => void>()
  let current: Profile = fresh(),
    locked = false
  let cached: Profile = current,
    cachedText: string | null = null
  const writer = crypto.randomUUID()
  let sequence = 0,
    scheduled = false
  const broadcast = () => listeners.forEach((cb) => cb())
  function accept(snapshot: Profile, raw: string | null) {
    cached = snapshot
    cachedText = raw
    locked = false
    if (current !== snapshot) {
      current = snapshot
      broadcast()
    }
  }
  function readLatest() {
    const raw = localStorage.getItem(saveKey)
    if (raw !== cachedText) {
      cached = raw ? readRaw(raw) : fresh()
      cachedText = raw
    }
    return cached
  }
  const fence = createWriteFence(saveKey, () => {
    try {
      const value = readLatest()
      return cachedText === null ? null : value
    } catch (error) {
      locked = true
      broadcast()
      throw error
    }
  })
  function reload() {
    try {
      accept(readLatest(), cachedText)
    } catch {
      locked = true
      broadcast()
    }
  }
  const warn = (e: unknown) =>
    notify(
      e instanceof DOMException
        ? '本机存储空间不足或不可用，未能保存。请导出备份并检查浏览器权限。'
        : e instanceof Error
          ? e.message
          : '未能保存，请导出当前进度。',
    )
  const hasPending = () => Object.keys(localStorage).some((k) => k.startsWith(prefix))
  const pendingKeys = () =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .sort()
  function readOperation(key: string): Operation | undefined {
    const raw = localStorage.getItem(key)
    if (raw !== null)
      return JSON.parse(raw.startsWith('~') ? strFromU8(unzlibSync(decode64(raw.slice(1)))) : raw)
  }
  function enqueue(op: Operation) {
    const key =
      prefix +
      String(Date.now()).padStart(15, '0') +
      '.' +
      writer +
      '.' +
      String(++sequence).padStart(9, '0')
    localStorage.setItem(key, encode(op))
  }
  function origin(reserve = false): Origin {
    const source = { created: current.created, persisted: cachedText !== null }
    if (source.persisted || locked || localStorage.getItem(saveKey) !== null) return source
    // Before a main file exists, concurrent first edits take the creation
    // time of the first pending edit. A confirmation has no patches until
    // it owns the lock, so reserve that time with an empty journal entry.
    // This cannot authorize a later write to a newly imported profile.
    for (const key of pendingKeys()) {
      const op = readOperation(key)
      if (op && op.persisted !== true) return { ...source, created: op.created }
    }
    if (reserve) enqueue({ ...source, patches: [] })
    return source
  }
  // Called under the profile lock. Fold a pending tap into the same snapshot
  // as a submission so no tab can see a second, intermediate answer sheet.
  function stage(replace: boolean) {
    const keys = pendingKeys()
    if (replace) return { keys, base: fresh(), changed: false, switched: false, persisted: false }
    const ops: Operation[] = []
    for (const key of keys) {
      const op = readOperation(key)
      if (op) ops.push(op)
    }
    let snapshot = readLatest()
    let revision = snapshot.revision
    let persisted = cachedText !== null
    let reset = -1
    let switched = false
    // A legacy replacement supersedes earlier taps only if it was actually
    // made against this profile. Follow A → B → C in journal order so an
    // unrelated late A → D cannot displace C or erase its pending changes.
    for (const [index, op] of ops.entries()) {
      if (!op.replace) continue
      if (differentProfile(op, snapshot, persisted)) {
        switched = true
        continue
      }
      snapshot = op.replace
      persisted = true
      reset = index
      revision++
    }
    if (reset >= 0) snapshot = upgrade(verify(snapshot, false))
    if (!persisted) {
      const first = ops.find((op) => op.persisted !== true)
      if (first) snapshot = { ...snapshot, created: first.created }
    }
    let changed = reset >= 0
    for (const op of ops.slice(reset + 1)) {
      if (op.replace || (!op.patches.length && !op.records?.length)) continue
      if (differentProfile(op, snapshot, persisted)) {
        switched = true
        continue
      }
      if (obsolete(op, snapshot)) continue
      snapshot = reflect(snapshot, replayOperation(snapshot, op))
      changed = true
      revision++
    }
    return { keys, base: changed ? { ...snapshot, revision } : snapshot, changed, switched, persisted }
  }
  function publish(change?: Change, replace = false, origin?: Origin) {
    let staged: ReturnType<typeof stage>
    try {
      staged = stage(replace)
    } catch (e) {
      locked = true
      broadcast()
      throw e
    }
    const { keys, base } = staged
    // A stale callback must not even run against a replacement. Still flush
    // any independent, valid operations submitted for the new profile.
    const stale = !replace && !!origin && differentProfile(origin, base, staged.persisted)
    let next = base
    if (change && !stale) {
      const [updated, patches] = produceWithPatches(base, (draft) => {
        change(draft)
      })
      if (replace || patches.length) {
        const reconciled = replace
          ? produce(updated, (p) => {
              upgrade(p)
            })
          : reflect(base, updated)
        next = { ...reconciled, revision: (replace ? current : base).revision + 1 }
      }
    }
    if (!replace && (next !== base || staged.changed)) next = journalChange(cached, next)
    // Leave the journal intact on failure. A later retry can still include
    // the last tap. Stale journal entries alone never rewrite the main save.
    const raw = next !== base || staged.changed ? writeSnapshot(next) : cachedText
    for (const key of keys) localStorage.removeItem(key)
    if (raw !== null && (next !== base || staged.changed || keys.length)) fence.record(next, keys)
    accept(next, raw)
    if (stale || staged.switched) notify(changedProfile)
    return !stale
  }
  function schedule() {
    if (scheduled) return
    scheduled = true
    const flush = () => {
      scheduled = false
      publish()
    }
    const fail = (e: unknown) => {
      scheduled = false
      warn(e)
    }
    if (navigator.locks) void fence.run(flush).catch(fail)
    else {
      try {
        flush()
      } catch (e) {
        fail(e)
      }
    }
  }
  function reconcile() {
    // A different tab may already have consumed our journal while this
    // tab's Web Lock is still queued. A drained journal is safe to reread
    // immediately. Never roll back a locally visible, unmerged tap.
    try {
      if (hasPending()) schedule()
      else reload()
    } catch {
      locked = true
      broadcast()
    }
  }
  reload()
  try {
    if (hasPending()) schedule()
  } catch {
    locked = true
  }
  window.addEventListener('storage', (e) => {
    if (e.key === saveKey || e.key === null || e.key?.startsWith(prefix)) reconcile()
  })
  window.addEventListener('pageshow', reconcile)
  window.addEventListener('focus', reconcile)
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reconcile()
    })
  async function confirm(change: Change, replace = false, expected?: number) {
    let source: Origin
    const persist = () => {
      if (locked && !replace) throw Error('存档无法读取。请先恢复备份，原数据未覆盖。')
      if (expected !== undefined && (locked || hasPending())) return false
      if (replace) {
        let latest: Profile
        try {
          latest = readLatest()
        } catch (e) {
          // After a read error the user can explicitly restore a backup.
          // If another tab has since repaired it, compare identities below.
          if (locked) return publish(change, true, source)
          locked = true
          broadcast()
          throw e
        }
        if (differentProfile(source, latest, cachedText !== null)) {
          accept(latest, cachedText)
          notify(changedProfile)
          return false
        }
        if (expected !== undefined && latest.revision !== expected) {
          accept(latest, cachedText)
          return false
        }
      }
      return publish(change, replace, source)
    }
    try {
      source = replace ? { created: current.created, persisted: cachedText !== null } : origin(true)
      // An explicit recovery of an unreadable save cannot match a revision.
      // persist() still checks for a repair made by another tab under the lock.
      return navigator.locks ? await fence.run(persist, locked && replace) : persist()
    } catch (e) {
      warn(e)
      return false
    }
  }
  function commit(change: Change, guardDraft?: string) {
    try {
      if (locked) throw Error('存档无法读取。请先恢复备份，原数据未覆盖。')
      const base = current
      const [next, patches] = produceWithPatches(base, (draft) => {
        change(draft)
      })
      if (!patches.length) return true
      const op: Operation = { ...origin(), patches }
      if (base.domains !== next.domains) {
        op.records = changedRecords(base, next)
        op.patches = patches.filter((v) => v.path[0] !== 'domains')
      }
      // Persist the tap before returning to the browser. When another tab
      // has already changed this decision, its revision takes precedence.
      if (guardDraft) op.draft = [guardDraft, readRecord(base, guardDraft) ?? null]
      const touched = new Set<string>()
      for (const { path } of patches)
        if (path[0] === 'attempts' && typeof path[1] === 'string') touched.add(path[1])
      if (touched.size) op.blocks = Array.from(touched, (id) => [id, blockKey(base.attempts[id])])
      enqueue(op)
      current = { ...next, created: op.created, revision: current.revision + 1 }
      locked = false
      broadcast()
      schedule()
      return true
    } catch (e) {
      warn(e)
      return false
    }
  }
  return {
    snapshot: () => current,
    committed: () => cached,
    confirm: (change: Change) => confirm(change),
    locked: () => locked,
    subscribe: (cb: () => void) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    commit,
    replace: (s: Profile, expected?: number) => confirm((next) => Object.assign(next, s), true, expected),
  }
}
export function download(name: string, content: string | Blob, type = 'application/json') {
  const link = document.createElement('a'),
    url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content)
  link.download = name
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
