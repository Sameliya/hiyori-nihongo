import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useApp } from '../lib/app'
import { todayPlan, priorityChecks } from './plan'
import { noteKey } from '../duty/record'
import { chapters } from '../story/chapters'

// Only the existence of an in-progress callback note affects its position.
// Typing a sentence or a diary entry shouldn't re-parse hundreds of trays.
const noteKeys = chapters.map((chapter) => noteKey(chapter.id))
export function useToday() {
  const { p } = useApp()
  const [tick, update] = useState(0)
  const notes = useMemo(() => noteKeys.map((key) => Number(!!p.drafts[key])).join(''), [p.drafts])
  // Valid legacy tickets have already been migrated by readRaw(). Other
  // unrecognised legacy drafts are deliberately ignored by the planner.
  const plan = useMemo(
    () => todayPlan(p, Date.now()),
    [
      p.today,
      p.checkpoints,
      p.steps,
      p.domains,
      p.transfer,
      p.knowledge,
      p.mistakes,
      p.cards,
      notes,
      tick,
    ],
  )
  const paused = plan.tasks.some((row) => row.status === 'waiting')
  useWake(plan.nextAt, paused, tick, update)
  return plan
}

function useWake(
  nextAt: number | undefined,
  paused: boolean,
  tick: number,
  update: Dispatch<SetStateAction<number>>,
) {
  useEffect(() => {
    const refresh = () => update((n) => n + 1)
    const now = Date.now()
    const midnight = new Date(now)
    midnight.setHours(24, 0, 0, 0)
    const next = Math.min(midnight.getTime(), nextAt ?? Infinity, paused ? now + 30000 : Infinity)
    const timer = window.setTimeout(refresh, Math.max(50, next - now + 25))
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [nextAt, paused, tick])
}

export function usePriorityChecks() {
  const { p } = useApp()
  const [tick, update] = useState(0)
  const guard = useMemo(
    () => priorityChecks(p, Date.now()),
    [p.steps, p.domains?.adventure, p.checkpoints, tick],
  )
  useWake(guard.next, false, tick, update)
  return guard.pending
}

export function useTodayCount() {
  const { assessment } = useApp()
  const plan = useToday()
  return assessment ? 0 : plan.remaining
}
