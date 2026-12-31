import { useApp } from '../lib/app'
import { Check } from 'lucide-react'
import { stationProgress } from './progress'
import { stepLabels } from './terminology'
import './steps.css'

export function StationSteps({ day }: { day: number }) {
  const { p, go } = useApp()
  const flow = stationProgress(p, day)
  const routes = [flow.needsKana ? 'starter/0' : flow.learnPath, flow.practicePath, flow.testPath]
  const done = [flow.learned, flow.practiced, flow.passed]
  return (
    <nav className="station-steps" data-station={day} data-current={flow.current} aria-label="本站学练测">
      {stepLabels.map((label, i) => {
        const current = flow.current === ['learn', 'practice', 'test'][i]
        const disabled = (i === 1 && flow.needsKana) || (i === 2 && (!flow.learned || !flow.practiced))
        return (
          <button
            key={label}
            type="button"
            data-complete={done[i]}
            aria-current={current ? 'step' : undefined}
            disabled={disabled}
            onClick={() => go(routes[i])}
          >
            {done[i] ? <Check size={15} aria-hidden /> : <span aria-hidden>0{i + 1}</span>}
            {label}
            <span className="visually-hidden">
              {done[i] ? '已完成' : current ? '下一步' : disabled ? '待完成前面步骤' : '未完成'}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
