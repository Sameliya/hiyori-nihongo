import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { cx, useApp } from '../lib/app'
import { region, routes } from '../lib/course'
import { directory as lessons } from '../lib/resources'
import { stopFor } from '../adventure/route'
import { chapterFor } from '../story/chapters'
import { stationProgress } from '../station/progress'
import { chapterLabel, stationLabel, stationTitle, taskLabel } from '../station/terminology'
import { RouteMarks } from '../station/RouteMarks'
import { Modal } from './Modal'

function normalizeTerm(text: string) {
  return text.normalize('NFKC').trim().replaceAll('東', '东').replaceAll('関', '关')
}

export function DayPicker({
  day,
  choose,
  close,
}: {
  day: number
  choose: (n: number) => void
  close: () => void
}) {
  const { p, go } = useApp()
  const [r, setRoute] = useState(region(day))
  const [term, setTerm] = useState('')
  const query = normalizeTerm(term)
  const number = Number(query.match(/^(?:day|第)?\s*(\d+)\s*[站课]?$/i)?.[1])
  const found = lessons.filter((d) => {
    if (!query) return region(d.day) === r
    if (Number.isInteger(number)) return d.day === number
    const chapter = chapterFor(d.day)
    return [
      stationTitle(d.day),
      taskLabel(d.day),
      stopFor(d.day)?.task ?? '',
      d.day === 1 ? '初见与自我介绍 帮小晴送回车票' : '',
      chapterLabel(d.day),
      d.title,
      d.goal,
      d.grammar.name,
      region(d.day).zone,
      chapter.place,
      chapter.title,
    ].some((text) => normalizeTerm(text).includes(query))
  })
  return (
    <Modal title="百站目录" onClose={close} wide>
      <div className="stack jump">
        <input
          value={term}
          placeholder="站号、地名、任务或语法"
          maxLength={80}
          aria-label="查找课程"
          onChange={(e) => setTerm(e.target.value)}
        />
        <div className="segments">
          {routes.map((zone) => (
            <button
              key={zone.level}
              aria-pressed={r === zone && !query}
              onClick={() => {
                setTerm('')
                setRoute(zone)
              }}
            >
              {zone.level}
            </button>
          ))}
        </div>
        {!query && p.onboarding !== 'placed' && (
          <button
            className="link"
            onClick={() => {
              close()
              go('departure')
            }}
          >
            测一下当前水平 <ArrowRight />
          </button>
        )}
        <div className="jump-grid">
          {found.map((d) => {
            const state = stationProgress(p, d.day)
            return (
              <button
                key={d.day}
                className={cx('jump-row', d.day === day && 'here')}
                aria-current={d.day === day ? 'location' : undefined}
                data-day={d.day}
                onClick={() => {
                  choose(d.day)
                  close()
                }}
              >
                <span className="jump-number">{stationLabel(d.day)}</span>
                <strong>{stationTitle(d.day)}</strong>
                <RouteMarks state={state} />
                {query && (
                  <small>
                    {chapterLabel(d.day)}（{chapterFor(d.day).title}）
                  </small>
                )}
              </button>
            )
          })}
        </div>
        {found.length === 0 && (
          <p className="no-jump muted" role="status">
            没找到站点。试试输入站号或地名。
          </p>
        )}
        <button className="link" onClick={() => go('exam')}>
          查看周测与模拟考 <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
