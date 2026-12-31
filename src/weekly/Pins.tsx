import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Award,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Play,
  RotateCcw,
} from 'lucide-react'
import { bossDays, dayLabel, weekPin } from '../lib/course'
import { useApp, cx } from '../lib/app'
import { catalog, cached } from '../lib/resources'
import { Picture } from '../ui/Loading'
import type { Profile } from '../lib/profile'
import './pins.css'

const number = (v: number) => String(v).padStart(2, '0')
function received(p: Profile, day: number) {
  return p.scores.some((v) => v.id === 'boss' + day && v.passed)
}
export function WeeklyPin({ day }: { day: number }) {
  const key = weekPin(day)
  const path = catalog.art[key]
  const [available, set] = useState(navigator.onLine)
  useEffect(() => {
    if (available || !path) return
    let alive = true
    const online = () => set(true)
    window.addEventListener('online', online)
    void cached(path)
      .then((r) => {
        if (r && alive) set(true)
      })
      .catch(() => {})
    return () => {
      alive = false
      window.removeEventListener('online', online)
    }
  }, [available, path])
  return (
    <span className="week-pin" aria-hidden="true">
      {available && path ? <Picture image={key} alt="" /> : <Award />}
    </span>
  )
}

export function PinShelf({ standalone = false }: { standalone?: boolean }) {
  const { p, go } = useApp()
  const n = bossDays.filter((day) => received(p, day)).length
  const Heading = standalone ? 'h1' : 'h2'
  return (
    <section className={cx('week-shelf', standalone && 'narrow')}>
      {standalone && (
        <nav className="post-nav">
          <button onClick={() => go('keepsakes')}>
            <ArrowLeft />
            旅途纪念
          </button>
          <button onClick={() => go('exam')}>
            全部试卷
            <ChevronRight />
          </button>
        </nav>
      )}
      <div className="week-heading">
        <Heading>周测纪念章</Heading>
        <b>已获 {n}/14 枚</b>
      </div>
      <p>每 7 站一场。答齐 14 题、听完两段录音并达到 70 分，即可获得一枚纪念章。</p>
      <div className="week-tray">
        {bossDays.map((day, i) => {
          const id = 'boss' + day
          const saved = received(p, day)
          const active = !!p.attempts[id]
          const last = p.scores.find((s) => s.id === id)
          return (
            <button
              className={cx('week-piece', saved && 'received')}
              key={id}
              onClick={() => go('exam/' + id)}
            >
              <small>第 {number(i + 1)} 周</small>
              <WeeklyPin day={day} />
              <strong>{catalog.tests[id].title}</strong>
              <span className="week-range">
                第 {number(day - 6)}–{number(day)} 站
              </span>
              <span className="week-state">
                {active ? (
                  <>
                    <Play />
                    继续作答
                  </>
                ) : saved ? (
                  <>
                    <Check />
                    已获得
                  </>
                ) : last ? (
                  '重做周测'
                ) : (
                  '查看周测'
                )}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
export function WeekCollection() {
  const { p, go } = useApp()
  return (
    <button className="pin-collection" onClick={() => go('exam/weekly')}>
      <Award />
      周测纪念章（{bossDays.filter((day) => received(p, day)).length}/14 枚） <ChevronRight />
    </button>
  )
}
export function WeekReminder({ day }: { day: number }) {
  const { p, go } = useApp()
  if (!bossDays.includes(day)) return null
  const id = 'boss' + day
  const sent = received(p, day)
  return (
    <button className="week-reminder" onClick={() => go('exam/' + id)}>
      <WeeklyPin day={day} />
      <span>
        <b>{catalog.tests[id].title}</b>
        <small>
          第 {day / 7} 周（{p.attempts[id] ? '继续作答' : sent ? '已获纪念章' : '查看周测'}）
        </small>
      </span>
      <ChevronRight />
    </button>
  )
}

// A sentence for use after the trip. The exercise stays independent of scores,
// and only an explicit save creates a delayed recall card.
export function PinBack({ day }: { day: number }) {
  const { p, locked, save } = useApp()
  const [flipped, flip] = useState(false)
  const note = catalog.tests['boss' + day]?.postscript
  if (!note || !received(p, day)) return null
  const key = 'week-pin:' + day
  const [before, after] = note.jp.split(note.focus)
  const saved = !!p.items[key]
  function collect() {
    if (!note) return
    const entry = { id: key, day: note.day, kind: '摘抄' as const, audio: '' }
    const meaning = note.reading + '\n' + note.zh + '\n' + note.grammar
    save(
      { ...entry, front: note.jp, back: meaning },
      { ...entry, skill: '语法', front: note.cue, back: note.jp + '\n' + meaning },
    )
  }
  return (
    <section className="pin-back" aria-label="纪念章上的一句话">
      <p>{note.cue}</p>
      <button className="pin-flip" aria-expanded={flipped} onClick={() => flip(!flipped)}>
        <RotateCcw />
        {flipped ? '再想一次' : '翻到背面'}
      </button>
      {flipped && (
        <div className="pin-line" aria-live="polite">
          <p lang="ja">
            {before}
            <mark>{note.focus}</mark>
            {after}
          </p>
          <small lang="ja">{note.reading}</small>
          <p>{note.zh}</p>
          <details className="pin-help">
            <summary className="pin-grammar">
              {dayLabel(note.day)}　{note.grammar} <ChevronDown />
            </summary>
            <p>{note.help.meaning}</p>
            <p lang="ja">{note.help.example}</p>
            <p>{note.help.zh}</p>
          </details>
          <button className="pin-save" onClick={collect} disabled={locked || saved}>
            {saved ? <Check /> : <Bookmark />}
            {saved ? (p.cards[key] ? '已加入复习' : '已收藏') : '收藏并加入复习'}
          </button>
        </div>
      )}
    </section>
  )
}
