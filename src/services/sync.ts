import type { Profile } from '../lib/profile'
import { api, access, keep, forget, accountDB, serviceBase, ServiceError, type Access } from './api'
import {
  loginSchema,
  keysFromCode,
  receipt,
  foldCopy,
  encryptChanges,
  decryptCopy,
  type Copy,
} from './crypt'
import { combine, equal, share, localize } from './replica'

export type Choice = { direction: 'pull' | 'push'; version: number; revision: number }
type Common = { version: number; at: number }
export type Pending = Common & {
  kind: 'choice'
  day: number
  revision: number
  conflicts: string[]
  cards: number
}
export type Synced = Common & { kind: 'done'; downloaded: boolean; uploaded: number; revision: number }
export type Outcome = Pending | Synced
export type Client = {
  user: Access
  snapshot: () => Profile
  replace: (p: Profile, expected: number) => Promise<boolean>
  canSync: () => boolean
}
export class ProgressChanged extends Error {}
const changed = () => new ProgressChanged('进度已变化，未覆盖这台设备的内容。请重新同步。')
let channel: BroadcastChannel | undefined
function updates() {
  try {
    return (channel ??= new BroadcastChannel('hiyori-cloud:' + new URL('./', document.baseURI).pathname))
  } catch {
    return undefined
  }
}
export function watchPreference(handle: () => void) {
  const bus = updates()
  bus?.addEventListener('message', handle)
  window.addEventListener('focus', handle)
  return () => {
    bus?.removeEventListener('message', handle)
    window.removeEventListener('focus', handle)
  }
}
async function serialized<T>(user: Access, run: () => Promise<T>): Promise<T> {
  return navigator.locks ? await navigator.locks.request('hiyori-sync:' + user.account, run) : await run()
}
function assertCurrent(client: Client) {
  if (client.user !== access() || !client.canSync()) throw changed()
}

export async function login(code: string, create: boolean) {
  const base = serviceBase()
  if (!base || access()) throw Error('当前无法切换账号。')
  const { key, proof } = await keysFromCode(code)
  const response = loginSchema.parse(
    await api(create ? 'account/new' : 'account/login', { method: 'POST', body: { proof } }),
  )
  const { account, token, expires, revoke } = response
  const user = { account, token, expires, revoke, base, key }
  await keep(user)
  // Authentication alone must not opt a new device into uploading its data.
  return { account, hasSave: response.version > 0 }
}
export async function signOut() {
  const user = access()
  if (!user) return
  // Never retain an account bearer after an offline sign-out. This
  // independent one-way credential can only invalidate its own session.
  if (!user.revoke) {
    await api('account/logout', { method: 'DELETE' })
    await forget(user, true)
    return true
  }
  await forget(user, true, true)
  return flushSignouts()
}
export async function flushSignouts() {
  if (!navigator.onLine) return false
  const db = await accountDB()
  try {
    for (const id of await db.getAllKeys('device')) {
      if (!String(id).startsWith('out:')) continue
      const pending = await db.get('device', id)
      if (!pending || pending.base !== serviceBase()) continue
      if (pending.expires > Date.now()) {
        await api('account/revoke', { method: 'DELETE', body: { receipt: pending.receipt } })
      }
      await db.delete('device', id)
    }
    return true
  } catch {
    return false
  } finally {
    db.close()
  }
}
export async function removeAccount(code: string) {
  const user = access()
  if (!user) return
  const { proof } = await keysFromCode(code)
  await api('account/delete', { method: 'DELETE', body: { proof } })
  await forget(user, true)
}
type Cached = { account: string; enabled: boolean; copy?: Copy; fallback?: Copy; staged?: Copy }
async function readCache(user: Access): Promise<Cached> {
  const db = await accountDB()
  try {
    const cache = await db.get('device', 'copy:' + user.account)
    return cache ?? { account: user.account, enabled: false }
  } finally {
    db.close()
  }
}
async function cache(user: Access, value: Partial<Cached>) {
  const db = await accountDB()
  try {
    const tx = db.transaction('device', 'readwrite')
    const auth = await tx.store.get('access')
    if (auth?.token !== user.token) {
      await tx.done
      throw changed()
    }
    const id = 'copy:' + user.account
    const previous = await tx.store.get(id)
    if (value.copy && previous?.copy?.version > value.copy.version) {
      await tx.done
      throw changed()
    }
    await tx.store.put({ account: user.account, enabled: false, ...previous, ...value }, id)
    await tx.done
    updates()?.postMessage(true)
  } finally {
    db.close()
  }
}
export async function preference(user: Access) {
  const saved = await readCache(user)
  return {
    enabled: saved.enabled,
    at: saved.copy?.at,
    version: saved.copy?.version,
    backup: saved.fallback?.at,
  }
}
export const automatic = (user: Access, enabled: boolean) =>
  serialized(user, () => cache(user, { enabled }))
// An imported file can belong to a different learner. Pause the entire
// installation and discard its common ancestor, even in a second tab.
export async function importLocal(replace: () => Promise<boolean>) {
  const user = access()
  if (!user) return replace()
  return serialized(user, async () => {
    if (access() !== user) throw changed()
    const saved = await readCache(user)
    await cache(user, { enabled: false, copy: undefined })
    let ok = false
    try {
      if (access() !== user) throw changed()
      ok = await replace()
      return ok
    } finally {
      if (!ok) await cache(user, { enabled: saved.enabled, copy: saved.copy })
      // Notify the current tab as well as peers, including a pending compare.
      window.dispatchEvent(new Event('hiyori-import'))
    }
  })
}
export const rollback = (client: Client, expected: number) =>
  serialized(client.user, async () => {
    const { user, snapshot, replace } = client
    const { fallback } = await readCache(user)
    if (!fallback) throw Error('没有可以撤回的云端替换。')
    const previous = await decryptCopy(user, fallback)
    assertCurrent(client)
    const local = snapshot()
    if (local.revision !== expected) throw changed()
    await cache(user, { enabled: false })
    assertCurrent(client)
    if (!(await replace(localize(previous, local), expected))) throw changed()
  })

// Pull only newer encrypted sections. If the same task was edited on both
// sides return a comparison first. A decision is scoped to both revisions.
async function exchange(client: Client, choice?: Choice): Promise<Outcome> {
  const { user, snapshot, replace } = client
  assertCurrent(client)
  const original = snapshot()
  const revision = original.revision
  if (choice && revision !== choice.revision) throw changed()
  const local = share(original)
  const { copy } = await readCache(user)
  assertCurrent(client)
  const update = await api('save/read', { method: 'POST', body: { since: copy?.version ?? 0 } })
  const remoteCopy = foldCopy(copy, update)
  if (choice && choice.version !== remoteCopy.version) throw changed()
  const old = copy?.version ? await decryptCopy(user, copy) : undefined
  const remote = remoteCopy.version
    ? remoteCopy.version === copy?.version
      ? old
      : await decryptCopy(user, remoteCopy)
    : undefined
  const { version, at } = remoteCopy
  const stable = () => {
    assertCurrent(client)
    if (snapshot().revision !== revision) throw changed()
  }
  stable()
  let selected = local
  if (remote && !equal(local, remote)) {
    if (choice?.direction === 'pull') selected = remote
    else if (!choice) {
      const outcome = old ? combine(old, local, remote) : { merged: undefined, conflicts: ['first'] }
      if (!outcome.merged)
        return {
          kind: 'choice',
          day: remote.day,
          cards: Object.keys(remote.cards).length,
          conflicts: outcome.conflicts,
          at,
          version,
          revision,
        }
      selected = outcome.merged
    }
  }
  let fallback: Copy | undefined
  if (choice) {
    // Save the actual side about to be replaced, encrypted with the device's
    // non-extractable key. One local rollback remains until explicit sign out.
    fallback =
      choice.direction === 'push'
        ? remoteCopy
        : { version, at: Date.now(), parts: await encryptChanges(user, local) }
    await cache(user, { staged: fallback })
  }
  let applied = false
  try {
    stable()
    const changedLocal = !equal(local, selected)
    const delta = remote && equal(remote, selected) ? [] : await encryptChanges(user, selected, remote)
    stable()
    let result = remoteCopy
    if (delta.length) {
      const saved = receipt.parse(
        await api('save', {
          method: 'PUT',
          body: { version, change: crypto.randomUUID(), parts: delta },
        }),
      )
      if (saved.version !== version + 1) throw Error('云端版本异常，请重新核对。')
      result = foldCopy(remoteCopy, { ...saved, parts: delta })
      applied = true
    }
    // A concurrent local edit must never be overwritten. If this was a
    // pure upload, however, its acknowledged version is our own older edit.
    // Preserve it as the next merge ancestor so the newer edit can follow.
    if (user !== access()) throw changed()
    if (changedLocal) {
      stable()
      const next = localize(selected, original)
      if (!(await replace(next, revision))) throw changed()
      applied = true
    }
    await cache(user, { copy: result, ...(applied && fallback ? { fallback, staged: undefined } : {}) })
    return {
      kind: 'done',
      at: result.at,
      version: result.version,
      downloaded: changedLocal,
      uploaded: delta.length,
      revision: revision + Number(changedLocal),
    }
  } catch (error) {
    if (fallback)
      await cache(user, { ...(applied ? { fallback } : {}), staged: undefined }).catch(() => {})
    throw error
  }
}
export async function sync(client: Client, choice?: Choice, background = false) {
  const run = async () => {
    // Preferences belong to the installation, not a tab. Read again *after*
    // winning the lock, even when a suspended tab missed the broadcast.
    if (background && !(await readCache(client.user)).enabled) return
    try {
      return await exchange(client, choice)
    } catch (e) {
      if (!choice && e instanceof ServiceError && e.status === 409) return exchange(client)
      throw e
    }
  }
  return serialized(client.user, run)
}
