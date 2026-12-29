import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, List, Mail, Stamp, TrainFront } from 'lucide-react'
import { nowPlaying } from '../adventure/memory'
import { adventurePath, journalDay, stopFor } from '../adventure/route'
import { useApp } from '../lib/app'
import { dayLabel, region } from '../lib/course'
import { completed } from '../lib/profile'
import { DayPicker } from '../ui/DayPicker'
import { chapterFor, chapters } from './chapters'
import { postState } from './post'
import './postmap.css'

type View = 'postmap' | 'map'

// Browsing a route never advances the study position. Each view carries the
// selected day in its URL, so reloading and switching views keep the same place.
export function useMapFocus(view: View, source?: number) {
  const { p } = useApp()
  const bookmark = journalDay(p)
  const origin = source ?? bookmark
  const [recent, remember] = useState([origin])
  useEffect(() => remember([origin]), [origin])
  function choose(day: number) {
    remember((old) => [day, ...old.filter((n) => n !== day)])
    history.replaceState(history.state, '', '#' + view + '/' + day)
  }
  function preferred(matches: (day: number) => boolean, fallback: number) {
    return recent.find(matches) ?? [bookmark, p.day].find(matches) ?? fallback
  }
  return { day: recent[0], choose, preferred }
}

export function MapTabs({
  view,
  day,
  choose,
}: {
  view: View
  day: number
  choose: (day: number) => void
}) {
  const { p, go } = useApp()
  const [picker, pick] = useState(false)
  const bookmark = journalDay(p)
  const chapter = chapterFor(day)
  const course = region(day)
  const active = nowPlaying(day, p)
  const stop = stopFor(day)
  const learned = completed(p).length
  const sent = chapters.filter((ch) => postState(p, ch).sent).length
  const action = active?.history.length === 4 ? '看回执' : active ? '接着办' : stop?.task
  return (
    <>
      <header className="map-spread">
        <nav aria-label="地图视图" className="map-spread-nav">
          <button className="map-return" aria-label="回到手帐" onClick={() => go('journal/' + day)}>
            <ArrowLeft />
          </button>
          <h1>旅途地图</h1>
          <div className="map-views">
            <button
              type="button"
              aria-pressed={view === 'postmap'}
              onClick={() => view !== 'postmap' && go('postmap/' + day)}
            >
              <Mail />
              寄信地
            </button>
            <button
              type="button"
              aria-pressed={view === 'map'}
              onClick={() => view !== 'map' && go('map/' + day)}
            >
              <TrainFront />
              课程线
            </button>
          </div>
          <button
            className="chapter-picker"
            aria-label="课程目录"
            title="课程目录"
            onClick={() => pick(true)}
          >
            <List />
          </button>
        </nav>
        <div className="map-position">
          <button className="postal-here" onClick={() => go(adventurePath(stop))}>
            <span>
              {chapter.place}来信 · {course.level}
            </span>
            <strong>
              第 {day} 站 · {action} <ArrowRight />
            </strong>
          </button>
          <button
            className="map-bookmark"
            title={'定位到手帐书签 · ' + dayLabel(bookmark)}
            aria-label={'手帐书签 第 ' + bookmark + ' 站'}
            aria-current={day === bookmark ? 'location' : undefined}
            onClick={() => choose(bookmark)}
          >
            <span>
              <Bookmark size={14} /> 书签
            </span>
            <span>第 {bookmark} 站</span>
          </button>
          <button
            className="postal-count"
            onClick={() => go('keepsakes/' + day)}
            aria-description={'已收下 ' + sent + ' 件纪念物，学完 ' + learned + ' 课'}
          >
            <span>
              <span className="visually-hidden">旅途收藏</span>
              <Stamp size={14} />
              {sent} / {chapters.length}
            </span>
            <span>{learned} / 100 课</span>
          </button>
        </div>
        <div className="travel-progress map-progress">
          <progress aria-label="百日进度" value={learned} max={100} />
        </div>
      </header>
      {picker && <DayPicker day={day} choose={choose} close={() => pick(false)} />}
    </>
  )
}
