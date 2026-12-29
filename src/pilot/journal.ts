import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  enroll,
  excludeImported,
  exportReport,
  expiresAt,
  localSchema,
  markTransfer,
  observe,
  optIn,
  since,
  wireReport,
  type Group,
  type Pilot,
} from './metrics'
import { deleteSchema, issue, pause, resendLimit, type PendingDelete } from './records'
import type { Learner } from './transfer'
import type { Profile } from '../lib/profile'

const localKey = () => 'hiyori-pilot:v1:' + new URL('./', document.baseURI).pathname
const deleteKey = () => 'hiyori-forget:v1:' + new URL('./', document.baseURI).pathname
type Snapshot = { pilot?: Pilot; failed?: boolean; pending?: PendingDelete }
const empty: Snapshot = {}
const unavailable: Snapshot = { failed: true }
let priorRaw: string | null = null
let priorDelete: string | null = null
let prior: Snapshot = empty
const listeners = new Set<() => void>()
function snapshot(): Snapshot {
  try {
    const raw = localStorage.getItem(localKey())
    const waiting = localStorage.getItem(deleteKey())
    if (raw === priorRaw && waiting === priorDelete) return prior
    const pending = waiting ? deleteSchema.parse(JSON.parse(waiting)) : undefined
    const pilot = raw ? localSchema.parse(JSON.parse(raw)) : undefined
    if (pilot) since(pilot, Date.now())
    priorRaw = raw
    priorDelete = waiting
    prior = pilot || pending ? { pilot, pending } : empty
    return prior
  } catch {
    return unavailable
  }
}
function signal() {
  for (const notify of listeners) notify()
}
function onStorage(e: StorageEvent) {
  if (e.key === null || e.key === localKey() || e.key === deleteKey()) {
    if (sending?.sample !== snapshot().pilot?.sample) sending?.request.abort()
    signal()
  }
}
function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener('storage', onStorage)
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
    if (!listeners.size) window.removeEventListener('storage', onStorage)
  }
}
export const useParticipation = () => useSyncExternalStore(subscribe, snapshot, () => empty)
async function transaction(run: (s: Snapshot) => boolean) {
  const write = () => {
    const ok = run(snapshot())
    if (ok) signal()
    return ok
  }
  try {
    return navigator.locks ? await navigator.locks.request(localKey(), write) : write()
  } catch {
    return false
  }
}
function save(next: Pilot, bump = true) {
  if (JSON.stringify(next) === priorRaw) return false
  if (bump) next.version++
  localStorage.setItem(localKey(), JSON.stringify(localSchema.parse(next)))
  return true
}
export async function join(learner: Learner, group: Group, automatic = false) {
  // No IDs, network activity or retrospective migration for an existing
  // local enrollment. Only this explicit opt-in can enable automatic mode.
  const existing = snapshot()
  if (existing.pilot || existing.failed || (automatic && existing.pending)) return false
  try {
    const secrets = automatic ? await issue() : undefined
    return transaction(({ pilot, failed, pending }) => {
      if (pilot || failed || (secrets && pending)) return false
      const next = enroll(
        learner,
        group,
        Date.now(),
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        crypto.randomUUID(),
      )
      if (secrets) optIn(next, secrets)
      return save(next)
    })
  } catch {
    return false
  }
}
function removePilot() {
  localStorage.removeItem(localKey())
  priorRaw = null
  priorDelete = null
  prior = empty
}
export function leave(sample?: string) {
  return transaction(({ pilot, failed }) => {
    if (pilot?.sample !== sample) return false
    sending?.request.abort()
    removePilot()
    if (pilot?.upload) {
      // Discard the entire local queue, UUID, profile counters and write
      // capability. A deletion-only outbox can survive a browser restart.
      const pending: PendingDelete = {
        erase: pilot.upload.erase,
        expires: expiresAt(pilot, 15),
        failures: 0,
        retryAt: 0,
      }
      localStorage.setItem(deleteKey(), JSON.stringify(pending))
    } else if (failed) localStorage.removeItem(deleteKey())
    return true
  })
}
function append(sample: string, edit: (draft: Pilot) => void) {
  void transaction(({ pilot }) => {
    if (!pilot || pilot.sample !== sample) return false
    const draft: Pilot = JSON.parse(JSON.stringify(pilot))
    edit(draft)
    return save(draft)
  })
}

// Keep the pilot lock until the profile has been published. All foreground
// observations, including storage events from another tab, queue behind it.
export async function replaceLearningProfile(
  before: Learner,
  after: Learner,
  commit: () => Promise<boolean>,
) {
  if (!snapshot().pilot) return commit()
  const run = async () => {
    const { pilot } = snapshot()
    if (!pilot) return commit()
    const next: Pilot = structuredClone(pilot)
    excludeImported(next, before, after)
    if (next.omit.length === pilot.omit.length) return commit()
    // Write the exclusions first so even a crash between the two commits
    // cannot promote an imported answer. No client sends this local-only list.
    try {
      save(next, false)
    } catch {
      return false
    }
    let ok = false
    try {
      ok = await commit()
      return ok
    } finally {
      if (!ok && snapshot().pilot?.sample === pilot.sample) save(pilot, false)
      signal()
    }
  }
  return navigator.locks ? navigator.locks.request(localKey(), run) : run()
}
export function usePilotObserver(p: Profile, route: string) {
  const { pilot } = useParticipation()
  const sample = pilot?.sample
  const auto = !!pilot?.upload
  useEffect(() => {
    if (!sample) return
    const record = (active: boolean) => {
      const at = Date.now()
      if (document.visibilityState !== 'visible') {
        if (auto)
          append(sample, (draft) => {
            if (draft.upload) pause(draft.upload, at)
          })
        return
      }
      append(sample, (draft) => observe(draft, p, route, active, at))
    }
    const foreground = () => record(false)
    const tapped = (e: MouseEvent) => {
      if (!e.isTrusted || !(e.target instanceof Element)) return
      const control = e.target.closest('button,a[href],summary,select,input,textarea')
      if (control?.closest('.main-wrap') && !control.closest('dialog,footer')) record(true)
    }
    foreground()
    document.addEventListener('visibilitychange', foreground)
    document.addEventListener('click', tapped, true)
    // No heartbeat while outside the two introductory chapters. No clock
    // outside automatic mode. Long suspension gaps are ignored in pause().
    const beat =
      auto && /^adventure\/(?:[1-9]|1[01])$/.test(route)
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible') record(false)
          }, 10000)
        : undefined
    return () => {
      document.removeEventListener('visibilitychange', foreground)
      document.removeEventListener('click', tapped, true)
      window.clearInterval(beat)
    }
  }, [p, route, sample, auto])
}

export function recordPilotTransfer(item: string, correct: boolean, assisted = false, shown?: number) {
  const active = snapshot().pilot
  if (!active) return
  const at = Date.now()
  append(active.sample, (draft) => {
    markTransfer(draft, item, correct, assisted, at, shown)
  })
}
export function currentReport() {
  const current = snapshot().pilot
  if (!current) return null
  try {
    return exportReport(current, Date.now())
  } catch {
    return null
  }
}
export function useClock() {
  const [at, set] = useState(() => Date.now())
  useEffect(() => {
    const refresh = () => set(Date.now())
    const timer = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return at
}
export function usePilotTransferEligible() {
  const { pilot } = useParticipation()
  const now = useClock()
  if (!pilot) return false
  const days = since(pilot, now)
  return days >= 7 && days < 30 && !!pilot.learnt[1]
}

type Sender = (
  path: string,
  options: { method: 'POST' | 'DELETE'; token: string; body?: unknown; signal: AbortSignal },
) => Promise<unknown>
let sending: { sample?: string; request: AbortController } | undefined
const backoff = [5000, 20000, 60000, 300000]
function failedAttempt(old: { failures: number; retryAt: number }, now: number) {
  old.failures = Math.min(resendLimit, old.failures + 1)
  old.retryAt = now + (backoff[old.failures - 1] ?? 0)
}
export function retry() {
  return transaction(({ pilot, pending }) => {
    if (pending) {
      localStorage.setItem(deleteKey(), JSON.stringify({ ...pending, failures: 0, retryAt: 0 }))
      return true
    }
    if (!pilot?.upload) return false
    return save({ ...pilot, upload: { ...pilot.upload, failures: 0, retryAt: 0 } }, false)
  })
}
function expired(s: Snapshot, now: number) {
  return (!!s.pending && now >= s.pending.expires) || (!!s.pilot?.upload && now >= expiresAt(s.pilot, 15))
}
export function cleanExpired(now = Date.now()) {
  return transaction((s) => {
    if (!expired(s, now)) return false
    if (s.pending && now >= s.pending.expires) localStorage.removeItem(deleteKey())
    if (s.pilot?.upload && now >= expiresAt(s.pilot, 15)) removePilot()
    return true
  })
}
function ready(s: Snapshot, now: number) {
  const { pilot, pending } = s
  if (pending) return pending.failures < resendLimit ? pending.retryAt : Infinity
  if (
    !pilot?.upload ||
    pilot.upload.ack >= pilot.version ||
    now >= expiresAt(pilot, 7) ||
    pilot.upload.failures >= resendLimit
  )
    return Infinity
  return pilot.upload.retryAt
}

// One complete cumulative snapshot per revision, never a persistent event
// trail. Retries are idempotent and cannot remove a newer pending snapshot.
export async function syncOnce(send: Sender, now = Date.now()) {
  if (sending) return
  const state = snapshot()
  if (expired(state, now)) {
    await cleanExpired(now)
    return
  }
  if (navigator.onLine === false || ready(state, now) > now) return
  const { pilot, pending } = state
  const request = new AbortController()
  const stop = setTimeout(() => request.abort(), 12000)
  const run = pilot?.sample
  sending = { sample: run, request }
  let accepted = false
  try {
    if (pending) {
      const response = (await send('pilot/record', {
        method: 'DELETE',
        token: pending.erase,
        signal: request.signal,
      })) as { ok?: boolean; deleted?: boolean }
      accepted = response?.ok === true && response.deleted === true
    } else if (pilot?.upload) {
      const body = wireReport(pilot, now)
      if (body) {
        const response = (await send('pilot/record', {
          method: 'POST',
          token: pilot.upload.write,
          body,
          signal: request.signal,
        })) as { ok?: boolean; revision?: number }
        accepted =
          response?.ok === true &&
          Number.isSafeInteger(response.revision) &&
          response.revision! >= body.revision
      }
    }
  } catch {
    // Never persist network error strings. Errors may contain URLs or headers.
  } finally {
    clearTimeout(stop)
    sending = undefined
  }
  await transaction((current) => {
    if (pending) {
      if (current.pending?.erase !== pending.erase) return false
      if (accepted) localStorage.removeItem(deleteKey())
      else {
        const next = { ...current.pending }
        failedAttempt(next, now)
        localStorage.setItem(deleteKey(), JSON.stringify(next))
      }
      return true
    }
    if (
      !current.pilot?.upload ||
      current.pilot.sample !== run ||
      !pilot ||
      current.pilot.upload.ack >= pilot.version
    )
      return false
    const upload = { ...current.pilot.upload }
    if (accepted) {
      upload.ack = pilot.version
      upload.failures = 0
      upload.retryAt = 0
    } else failedAttempt(upload, now)
    return save({ ...current.pilot, upload }, false)
  })
}
export function usePilotDelivery(enabled: boolean, send: Sender) {
  useEffect(() => {
    let timer: number | undefined
    let live = true
    let busy = false
    let stalled: Snapshot | undefined
    async function run() {
      if (!live || busy) return
      busy = true
      const before = snapshot()
      try {
        if (enabled) await syncOnce(send)
        else await cleanExpired()
      } finally {
        busy = false
        // Under a full quota or denied storage the outcome itself might not
        // persist. Do not continuously resend an unacknowledgeable snapshot.
        if (
          before === snapshot() &&
          (expired(before, Date.now()) ||
            (enabled && navigator.onLine !== false && ready(before, Date.now()) <= Date.now()))
        )
          stalled = before
        schedule()
      }
    }
    function schedule() {
      if (!live || busy) return
      window.clearTimeout(timer)
      const s = snapshot()
      const { pending, pilot } = s
      if ((!pending && !pilot?.upload) || s === stalled) return
      const now = Date.now()
      const ends = pending?.expires ?? expiresAt(pilot!, 15)
      const wake = enabled && navigator.onLine !== false ? ready(s, now) : Infinity
      const gap = pending || pilot?.upload?.ack === 0 ? 0 : 1200
      // Wait for the next data change when the snapshot is up to date.
      timer = window.setTimeout(
        run,
        Math.max(0, Math.min(ends - now, Math.max(gap, wake - now), 86400000)),
      )
    }
    const resume = () => {
      stalled = undefined
      schedule()
    }
    const unlisten = subscribe(schedule)
    window.addEventListener('online', resume)
    window.addEventListener('offline', schedule)
    window.addEventListener('pageshow', resume)
    schedule()
    return () => {
      live = false
      window.clearTimeout(timer)
      unlisten()
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', schedule)
      window.removeEventListener('pageshow', resume)
    }
  }, [enabled, send])
}
