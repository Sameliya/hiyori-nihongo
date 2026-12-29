import { openDB } from 'idb'
import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer'
enablePatches()
import { Deflate, strFromU8, strToU8, zlibSync, unzlibSync } from 'fflate'
import { z } from 'zod'
import { fresh, profileSchema, envelope, type Profile, type Change } from './profile'
import { questionPool, choiceCounts } from './course'
import { blockKey } from './editions'
import { createSerializer } from './serialize'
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
function verify(s: unknown, full = true) {
  const parsed = profileSchema.safeParse(s)
  if (!parsed.success) throw Error('存档字段缺失或内容无效，已保留当前进度。')
  const next = parsed.data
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
function readRaw(raw: string | null) {
  if (!raw) return fresh()
  return verify(
    JSON.parse(raw.startsWith('~') ? strFromU8(unzlibSync(decode64(raw.slice(1)))) : raw),
    false,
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
type Operation = {
  created: number
  patches: Patch[]
  replace?: Profile
  draft?: [key: string, before: string | null]
  blocks?: [id: string, expected: string | null][]
}
function obsolete(op: Operation, snapshot: Profile) {
  if (op.draft && (snapshot.drafts[op.draft[0]] ?? null) !== op.draft[1]) return true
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
  // Called under the profile lock. Fold a pending tap into the same snapshot
  // as a submission so no tab can see a second, intermediate answer sheet.
  function stage(replace: boolean) {
    const keys = Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .sort()
    if (replace) return { keys, base: fresh(), changed: false }
    const ops: Operation[] = []
    for (const key of keys) {
      const raw = localStorage.getItem(key)
      if (raw === null) continue
      ops.push(JSON.parse(raw.startsWith('~') ? strFromU8(unzlibSync(decode64(raw.slice(1)))) : raw))
    }
    const reset = ops.findLastIndex((op) => op.replace != null)
    let snapshot = reset >= 0 ? ops[reset].replace! : readLatest()
    let revision = reset >= 0 ? current.revision - 1 : snapshot.revision
    if (reset < 0 && !cachedText && ops.length) snapshot = { ...snapshot, created: ops[0].created }
    let changed = false
    for (const op of ops.slice(Math.max(0, reset))) {
      if (op.replace) snapshot = op.replace
      else {
        if (obsolete(op, snapshot)) continue
        snapshot = applyPatches(snapshot, op.patches)
      }
      changed = true
      revision++
    }
    return { keys, base: changed ? { ...snapshot, revision } : snapshot, changed }
  }
  function publish(change?: Change, replace = false) {
    let staged: ReturnType<typeof stage>
    try {
      staged = stage(replace)
    } catch (e) {
      locked = true
      broadcast()
      throw e
    }
    const { keys, base } = staged
    let next = base
    if (change) {
      const [updated, patches] = produceWithPatches(base, (draft) => {
        change(draft)
      })
      if (replace || patches.length) {
        next = { ...updated, revision: (replace ? current : base).revision + 1 }
      }
    }
    // Leave the journal intact on failure. A later retry can still include
    // the last tap. Stale journal entries alone never rewrite the main save.
    const raw = next !== base || staged.changed ? writeSnapshot(next) : cachedText
    for (const key of keys) localStorage.removeItem(key)
    accept(next, raw)
    return true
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
    if (navigator.locks) void navigator.locks.request(saveKey, flush).catch(fail)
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
  async function confirm(change: Change, replace = false) {
    const persist = () => {
      if (locked && !replace) throw Error('存档无法读取。请先恢复备份，原数据未覆盖。')
      return publish(change, replace)
    }
    try {
      return navigator.locks ? await navigator.locks.request(saveKey, persist) : persist()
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
      const op: Operation = { created: current.created, patches }
      // Persist the tap before returning to the browser. When another tab
      // has already changed this decision, its revision takes precedence.
      if (guardDraft) op.draft = [guardDraft, base.drafts[guardDraft] ?? null]
      const touched = new Set<string>()
      for (const { path } of patches)
        if (path[0] === 'attempts' && typeof path[1] === 'string') touched.add(path[1])
      if (touched.size) op.blocks = Array.from(touched, (id) => [id, blockKey(base.attempts[id])])
      const key =
        prefix +
        String(Date.now()).padStart(15, '0') +
        '.' +
        writer +
        '.' +
        String(++sequence).padStart(9, '0')
      localStorage.setItem(key, encode(op))
      current = { ...next, revision: current.revision + 1 }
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
    replace: (s: Profile) => confirm((next) => Object.assign(next, s), true),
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
