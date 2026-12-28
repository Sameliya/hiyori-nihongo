import { openDB } from 'idb'
import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer'
enablePatches()
import { strFromU8, strToU8, zlibSync, unzlibSync } from 'fflate'
import { z } from 'zod'
import { fresh, profileSchema, envelope, type Profile, type Change } from './profile'
import { questionPool, choiceCounts } from './course'
const base = typeof document === 'undefined' ? '/' : new URL('./', document.baseURI).pathname
const storageSuffix = base === '/' ? '' : ':' + base
export const saveKey = 'hiyori.v1' + storageSuffix
const enc = new TextEncoder(),
  dec = new TextDecoder()
function decode64(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
function encode64(u: Uint8Array) {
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
function encode(value: unknown) {
  const json = JSON.stringify(value)
  return json.length > 1250000 ? '~' + encode64(zlibSync(strToU8(json), { level: 1 })) : json
}
export function notify(detail: string) {
  window.dispatchEvent(new CustomEvent('hiyori-message', { detail }))
}
type Operation = { created: number; patches: Patch[]; replace?: Profile }
const prefix = saveKey + '.pending.'
// A synchronous, collision-free write-ahead entry survives an immediate reload.
// Commit only changed paths over the latest snapshot under an origin-wide Web Lock.
export function createProfileStore() {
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
  function flush() {
    scheduled = false
    const keys = Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .sort()
    if (!keys.length) {
      reload()
      return
    }
    const ops = keys.map((key) => {
      const raw = localStorage.getItem(key)!
      return JSON.parse(
        raw.startsWith('~') ? strFromU8(unzlibSync(decode64(raw.slice(1)))) : raw,
      ) as Operation
    })
    const reset = ops.findLastIndex((op) => op.replace != null)
    let snapshot = reset >= 0 ? ops[reset].replace! : readLatest()
    let revision = reset >= 0 ? current.revision - 1 : snapshot.revision
    if (reset < 0 && !cachedText) snapshot = { ...snapshot, created: ops[0].created }
    const visible = ops.slice(Math.max(0, reset))
    for (const op of visible) {
      if (op.replace) snapshot = op.replace
      else snapshot = applyPatches(snapshot, op.patches)
      revision++
    }
    const merged = { ...snapshot, revision }
    const raw = encode(merged)
    try {
      localStorage.setItem(saveKey, raw)
    } catch (e) {
      // An unsuccessful snapshot must not delete a draft from the previous snapshot.
      for (const key of keys) localStorage.removeItem(key)
      reload()
      warn(e)
      return
    }
    for (const key of keys) localStorage.removeItem(key)
    accept(merged, raw)
  }
  function schedule() {
    if (scheduled) return
    scheduled = true
    const fail = (e: unknown) => {
      scheduled = false
      locked = true
      broadcast()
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
  reload()
  try {
    if (Object.keys(localStorage).some((k) => k.startsWith(prefix))) schedule()
  } catch {
    locked = true
  }
  window.addEventListener('storage', (e) => {
    if (scheduled) return
    if (e.key === saveKey || e.key === null) reload()
    else if (e.key?.startsWith(prefix) && e.newValue) schedule()
  })
  // Destructive transitions publish their success only after the atomic snapshot write.
  // Waiting for the lock leaves the prior draft and any pending answer visible.
  async function confirm(change: Change, replace = false) {
    const persist = () => {
      if (locked && !replace) throw Error('存档无法读取。请先恢复备份，原数据未覆盖。')
      const pending = replace ? Object.keys(localStorage).filter((key) => key.startsWith(prefix)) : []
      if (!replace) flush()
      const base = replace ? fresh() : current
      const [next, patches] = produceWithPatches(base, (draft) => {
        change(draft)
      })
      if (!patches.length && !replace) return true
      const snapshot = { ...next, revision: current.revision + 1 }
      const raw = encode(snapshot)
      localStorage.setItem(saveKey, raw)
      for (const key of pending) localStorage.removeItem(key)
      accept(snapshot, raw)
      return true
    }
    try {
      return navigator.locks ? await navigator.locks.request(saveKey, persist) : persist()
    } catch (e) {
      warn(e)
      return false
    }
  }
  function commit(change: Change) {
    try {
      if (locked) throw Error('存档无法读取。请先恢复备份，原数据未覆盖。')
      const base = current
      const [next, patches] = produceWithPatches(base, (draft) => {
        change(draft)
      })
      if (!patches.length) return true
      const op: Operation = { created: current.created, patches }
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
