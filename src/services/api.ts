import { useSyncExternalStore } from 'react'
import { openDB } from 'idb'
import { hasBundledCourse } from '../native/runtime'

const offline = {
  cloud: false,
  pilot: false,
  push: false,
  coach: false,
  pronunciation: false,
  speech: false,
}
type Flags = typeof offline
const flags = Object.keys(offline) as (keyof Flags)[]
type State = { signedIn: boolean; account?: string; ready: boolean }
export type Access = {
  account: string
  token: string
  revoke: string
  expires: number
  key: CryptoKey
  base: string
}
const guest: State = { signedIn: false, ready: true }
let state: State = { ...guest, ready: false }
let features = offline
let root: string | undefined
let current: Access | undefined
const subscribers = new Set<() => void>()
function subscribe(callback: () => void) {
  subscribers.add(callback)
  return () => {
    subscribers.delete(callback)
  }
}
function emit() {
  for (const fn of subscribers) fn()
}
export const useServices = () =>
  useSyncExternalStore(
    subscribe,
    () => features,
    () => offline,
  )
export const useAccount = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => guest,
  )
export const access = () => current
export const serviceBase = () => root
export const accountDB = () =>
  openDB('hiyori-account:' + new URL('./', document.baseURI).pathname, 1, {
    upgrade(db) {
      db.createObjectStore('device')
    },
  })
let alarm: ReturnType<typeof setTimeout> | undefined
let generation = 0
function activate(value?: Access) {
  generation++
  clearTimeout(alarm)
  current = value
  state = value ? { signedIn: true, account: value.account, ready: true } : guest
  if (value) {
    function check() {
      if (!value || value !== current) return
      const remain = value.expires - Date.now()
      if (remain <= 0) void forget(value).catch(() => {})
      else alarm = setTimeout(check, Math.min(remain, 2_000_000_000))
    }
    check()
  }
  emit()
}
const channel = () => 'hiyori-session:' + new URL('./', document.baseURI).pathname
let bus: BroadcastChannel | undefined
async function restore() {
  const stamp = generation
  try {
    const db = await accountDB()
    let saved: Access | undefined
    try {
      saved = await db.get('device', 'access')
    } finally {
      db.close()
    }
    if (stamp === generation)
      activate(
        saved && saved.base === root && saved.expires > Date.now() && saved.key?.type === 'secret'
          ? saved
          : undefined,
      )
  } catch {
    if (stamp === generation) activate()
  }
}
export async function keep(value: Access) {
  if (value.base !== root) throw Error('服务地址已变化，请重新登录。')
  const db = await accountDB()
  try {
    const tx = db.transaction('device', 'readwrite')
    const previous = await tx.store.get('access')
    if (previous && previous.token !== value.token && previous.expires > Date.now()) {
      await tx.done
      throw Error('另一页已登录，请刷新后再试。')
    }
    const id = 'copy:' + value.account
    const existing = await tx.store.get(id)
    if (existing) await tx.store.put({ ...existing, enabled: false }, id)
    await tx.store.put(value, 'access')
    await tx.done
  } finally {
    db.close()
  }
  activate(value)
  bus?.postMessage(true)
}
export async function forget(value: Access, clearCopy = false, queue = false) {
  const db = await accountDB()
  try {
    const tx = db.transaction('device', 'readwrite')
    const saved = await tx.store.get('access')
    if (saved?.token === value.token) await tx.store.delete('access')
    if (clearCopy) await tx.store.delete('copy:' + value.account)
    if (queue)
      await tx.store.put(
        { receipt: value.revoke, base: value.base, expires: value.expires },
        'out:' + value.account + ':' + crypto.randomUUID(),
      )
    await tx.done
  } finally {
    db.close()
  }
  if (current === value) activate()
  bus?.postMessage(true)
}

// A static install never probes for a backend. The same-origin course server
// advertises its capabilities on the catalog response. Native bundles can pin
// one HTTPS endpoint at packaging time. Never accept an endpoint from a URL.
export function initServices(header: string | null) {
  root = undefined
  features = offline
  const preset = Reflect.get(window, '__HIYORI_SERVICES__') as
    (Partial<Flags> & { base?: string }) | undefined
  const names = (header || import.meta.env?.VITE_HIYORI_SERVICES || '')
    .split(',')
    .map((s: string) => s.trim())
  const requested = { ...offline }
  for (const flag of flags) requested[flag] = preset ? preset[flag] === true : names.includes(flag)
  // Only a live catalog from this site can opt in. A native API preset or
  // a build-time feature list alone must never enable speech requests.
  requested.speech =
    !!header &&
    names.includes('speech') &&
    preset?.speech !== false &&
    !hasBundledCourse() &&
    !!globalThis.crypto?.subtle
  if (!flags.some((key) => requested[key])) {
    activate()
    return
  }
  let url: URL
  try {
    url = new URL(preset?.base || './api/', document.baseURI)
  } catch {
    activate()
    return
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.endsWith('/') ||
    (hasBundledCourse()
      ? url.protocol !== 'https:'
      : url.origin !== location.origin || (url.protocol !== 'https:' && !local))
  ) {
    activate()
    return
  }
  features = requested
  root = url.href
  if (!features.cloud) {
    activate()
    return
  }
  try {
    bus = new BroadcastChannel(channel())
    bus.onmessage = () => void restore()
  } catch {
    /* single tab */
  }
  void restore()
}

export type SpeechVoice = import('../lib/speechKeys').CastVoice
export type SpeechSpeed = import('../lib/speechKeys').TakeSpeed
export const speechAvailable = () => features.speech && navigator.onLine !== false

// This anonymous binary endpoint has no account session, text or recording.
// Do not route it through the authenticated JSON API below.
export async function speechClip(
  id: string,
  speed: SpeechSpeed,
  voice: SpeechVoice | undefined,
  signal: AbortSignal,
) {
  if (!root || !speechAvailable() || signal.aborted || !/^[a-f0-9]{64}$/.test(id)) return null
  if (speed !== 1 && speed !== 0.8) return null
  if (voice !== undefined && !['nise', 'kohaku', 'mao'].includes(voice)) return null
  const res = await fetch(new URL('speech/clip', root), {
    method: 'POST',
    headers: { Accept: 'audio/wav', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, speed, voice }),
    credentials: 'omit',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    // With no-referrer, WebKit sends Origin: null on same-origin POST.
    // Keep the origin check intact without sending any lesson path.
    referrerPolicy: 'strict-origin',
    signal,
  })
  if (res.status !== 200 || !/^audio\/wav(?:;|$)/i.test(res.headers.get('Content-Type') || ''))
    return null
  const blob = await res.blob()
  if (blob.size <= 44 || signal.aborted) return null
  const header = await blob.slice(0, 12).text()
  return header.startsWith('RIFF') && header.endsWith('WAVE') ? blob : null
}

type Options = {
  method?: 'POST' | 'GET' | 'DELETE' | 'PUT'
  body?: unknown
  token?: string
  signal?: AbortSignal
}
export class ServiceError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const flag = path.split('/')[0]
  const enabled = flag === 'account' || flag === 'save' ? features.cloud : features[flag as keyof Flags]
  if (!root || flag === 'speech' || enabled !== true || !/^[a-z]+(?:\/[a-z]+)?$/.test(path))
    throw new ServiceError(503, '这项服务暂未开放。')
  const user = current
  const anonymous = path === 'account/new' || path === 'account/login' || path === 'account/revoke'
  const token = flag === 'pilot' ? options.token : anonymous ? undefined : user?.token
  if (!anonymous && !token)
    throw new ServiceError(401, flag === 'pilot' ? '缺少内测凭据。' : '请先到「备份与恢复」登录。')
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (options.signal?.aborted) abort()
  options.signal?.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(abort, flag === 'coach' || flag === 'pronunciation' ? 55000 : 30000)
  try {
    const res = await fetch(new URL(path, root), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
    if (!res.ok) {
      if (res.status === 401 && user && user.token === token && flag !== 'pilot' && current === user)
        await forget(user).catch(() => {})
      const messages: Record<number, string> = {
        400: '请求内容有误，请检查后再试。',
        401: anonymous ? '恢复码无效，请核对。' : '登录已过期，请重新登录。',
        403: '当前设备没有访问权限。',
        409: '另一台设备已更新，请重新核对进度。',
        413: '数据过大，未发送完整。请保留本机进度。',
        422: '没有收到可以核对的内容，请再试一次。',
        429: '操作过于频繁，请稍后再试。',
        502: '服务暂时无法完成这次请求，请稍后再试。',
        503: '这项服务暂未开放。',
      }
      throw new ServiceError(res.status, messages[res.status] ?? '服务暂时不可用，请稍后再试。')
    }
    return (res.status === 204 ? undefined : await res.json()) as T
  } catch (err) {
    if (err instanceof ServiceError) throw err
    throw new ServiceError(
      0,
      controller.signal.aborted ? '请求已取消或超时。' : '连接失败，请检查网络后重试。',
    )
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abort)
  }
}
