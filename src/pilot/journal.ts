import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  enroll,
  exportReport,
  localSchema,
  markTransfer,
  observe,
  since,
  type Group,
  type Pilot,
} from './metrics'
import type { Learner } from './transfer'
import type { Profile } from '../lib/profile'

const localKey = () => 'hiyori-pilot:v1:' + new URL('./', document.baseURI).pathname
type Snapshot = { pilot?: Pilot; failed?: boolean }
const empty: Snapshot = {}
const unavailable: Snapshot = { failed: true }
let priorRaw: string | null = null
let prior: Snapshot = empty
const listeners = new Set<() => void>()
function snapshot(): Snapshot {
  try {
    const raw = localStorage.getItem(localKey())
    if (raw === priorRaw) return prior
    if (!raw) {
      priorRaw = null
      prior = empty
      return empty
    }
    const result = localSchema.safeParse(JSON.parse(raw))
    if (!result.success) return unavailable
    since(result.data, Date.now())
    priorRaw = raw
    prior = { pilot: result.data }
    return prior
  } catch {
    return unavailable
  }
}
function signal() {
  for (const notify of listeners) notify()
}
function onStorage(e: StorageEvent) {
  if (e.key === null || e.key === localKey()) signal()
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
async function change(run: (s: Snapshot) => Pilot | null | undefined) {
  function write() {
    const now = snapshot()
    const next = run(now)
    if (next === undefined) return false
    if (next === null) {
      localStorage.removeItem(localKey())
      prior = empty
      priorRaw = null
    } else {
      const data = JSON.stringify(next)
      if (data === priorRaw) return true
      next.version++
      localStorage.setItem(localKey(), JSON.stringify(localSchema.parse(next)))
    }
    signal()
    return true
  }
  try {
    return navigator.locks ? await navigator.locks.request(localKey(), write) : write()
  } catch {
    return false
  }
}
export function join(learner: Learner, group: Group) {
  return change(({ pilot, failed }) =>
    pilot || failed
      ? undefined
      : enroll(
          learner,
          group,
          Date.now(),
          Intl.DateTimeFormat().resolvedOptions().timeZone,
          crypto.randomUUID(),
        ),
  )
}
export function leave(sample?: string) {
  return change(({ pilot }) => (pilot?.sample === sample ? null : undefined))
}
function append(sample: string, edit: (draft: Pilot) => void) {
  void change(({ pilot }) => {
    // A queued event from a closed enrollment can never re-enable tracking.
    if (!pilot || pilot.sample !== sample) return
    const draft: Pilot = JSON.parse(JSON.stringify(pilot))
    edit(draft)
    return draft
  })
}

export function usePilot(p: Profile, route: string) {
  const { pilot } = useParticipation()
  const sample = pilot?.sample
  useEffect(() => {
    if (!sample) return
    const record = (active: boolean) => {
      if (document.visibilityState !== 'visible') return
      const at = Date.now()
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
    return () => {
      document.removeEventListener('visibilitychange', foreground)
      document.removeEventListener('click', tapped, true)
    }
  }, [p, route, sample])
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
