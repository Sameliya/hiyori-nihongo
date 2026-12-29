import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { cx, useApp } from '../lib/app'
import { dayLabel, region, routes } from '../lib/course'
import { dayDone } from '../lib/profile'
import { directory as lessons } from '../lib/resources'
import { chapterFor } from '../story/chapters'
import { Modal } from './Modal'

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
  return (
    <Modal title="百日课程目录" onClose={close} wide>
      <div className="stack jump">
        <input
          value={term}
          placeholder="输入课号、地名、章名或语法"
          maxLength={80}
          aria-label="查找课程"
          onChange={(e) => setTerm(e.target.value)}
        />
        <div className="segments">
          {routes.map((zone) => (
            <button
              key={zone.level}
              aria-pressed={r === zone && !term}
              onClick={() => {
                setTerm('')
                setRoute(zone)
              }}
            >
              {zone.level}
            </button>
          ))}
        </div>
        {!term && (
          <button
            className="link"
            onClick={() => {
              close()
              go('departure')
            }}
          >
            不确定从哪一课开始？找个起点 <ArrowRight />
          </button>
        )}
        <div className="jump-grid">
          {lessons
            .filter((d) =>
              !term
                ? region(d.day) === r
                : Number(term.replace(/day|[第课\s]/gi, '')) === d.day ||
                  [
                    d.title,
                    d.grammar.name,
                    region(d.day).zone,
                    d.goal,
                    chapterFor(d.day).place,
                    chapterFor(d.day).title,
                  ].some((t) => t.includes(term.trim().replaceAll('東', '东').replaceAll('関', '关'))),
            )
            .map((d) => (
              <button
                key={d.day}
                className={cx('jump-row', d.day === day && 'here')}
                onClick={() => {
                  choose(d.day)
                  close()
                }}
              >
                <span>
                  {dayLabel(d.day)} {dayDone(p, d.day) ? ' ✓' : ''}
                </span>
                <strong>{d.title}</strong>
                {term.trim() && (
                  <small>
                    {chapterFor(d.day).place} · {chapterFor(d.day).title}
                  </small>
                )}
              </button>
            ))}
        </div>
        <p className="no-jump muted">没找到这课。试试输入“95”或“東京”。</p>
        <button className="link" onClick={() => go('exam')}>
          查看周测与模拟考 <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
