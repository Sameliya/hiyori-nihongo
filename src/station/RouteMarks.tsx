import { Check } from 'lucide-react'
import type { stationProgress } from './progress'
import './map.css'

type Status = ReturnType<typeof stationProgress>
const marks = [
  ['学', 'learned', 'learn'],
  ['练', 'practiced', 'practice'],
  ['测', 'passed', 'test'],
] as const

export function routeBadge(state: Status) {
  if (state.mastered) return '已掌握'
  if (state.cleared) return '已通关'
  if (state.skipped) return '已跳过（可回看）'
  return ''
}

export function routeDescription(state: Status) {
  return [...marks.map(([name, key]) => name + (state[key] ? '已完成' : '未完成')), routeBadge(state)]
    .filter(Boolean)
    .join('，')
}

// Reading a list should never trigger a second navigation. These marks are
// inert; the individual step controls live on the selected station only.
export function RouteMarks({ state }: { state: Status }) {
  const badge = routeBadge(state)
  return (
    <span
      className="route-marks"
      data-cleared={state.cleared}
      data-skipped={state.skipped}
      data-mastered={state.mastered}
    >
      <span className="visually-hidden">{routeDescription(state)}</span>
      <span className="route-bars" aria-hidden>
        {marks.map(([name, key, stage]) => (
          <span
            key={stage}
            data-stage={stage}
            data-done={state[key]}
            data-next={!state.skipped && !state[key] && state.current === stage}
          >
            {name}
            {state[key] && <Check size={12} />}
          </span>
        ))}
      </span>
      {badge && (
        <span className="route-badge" aria-hidden>
          {badge}
        </span>
      )}
    </span>
  )
}
