import { useRef } from 'react'
import { ArrowRight, Check, ChevronRight, Mail, TrainFront } from 'lucide-react'
import places from '../data/postmap.json' with { type: 'json' }
import { useApp, cx, dayPath } from '../lib/app'
import { stationRange, region } from '../lib/course'
import { stepNames } from '../lib/profile'
import { stationProgress } from '../station/progress'
import { chapterLabel, stationLabel, stationTitle, taskLabel } from '../station/terminology'
import { routeBadge, RouteMarks } from '../station/RouteMarks'
import { StationSteps } from '../station/Steps'
import { Picture } from '../ui/Loading'
import { chapterFor, chapters, letterPath } from './chapters'
import { postState } from './post'
import { MapTabs, useMapFocus } from './MapTabs'

// Closely spaced postmarks share one button. Anchors are normalized Blender
// camera coordinates, so resizing the page does not move a pin off the island.
const groups: { name: string; area?: string; pin: keyof typeof places; ids: string[] }[] = [
  { name: '九州', pin: 'hakata', ids: ['hakata', 'unzen'] },
  { name: '冲绳', pin: 'naha', ids: ['naha'] },
  {
    name: '西日本',
    area: '近畿与濑户内海',
    pin: 'kobe',
    ids: ['kobe', 'nara', 'osaka', 'kurashiki', 'aizome'],
  },
  { name: '中部', pin: 'gokayama', ids: ['hida', 'kanazawa', 'gokayama'] },
  { name: '关东', pin: 'theatre', ids: ['yokohama', 'gunma', 'theatre', 'tokyo'] },
  { name: '青森', pin: 'aomori', ids: ['aomori'] },
  { name: '北海道', pin: 'otaru', ids: ['otaru'] },
]
export function Postmap({ source }: { source?: number }) {
  const { p, go } = useApp()
  const { day, choose: focus, preferred } = useMapFocus('postmap', source)
  const from = chapterFor(day)
  const choice = groups.find((g) => g.ids.includes(from.id)) ?? groups[0]
  const panel = useRef<HTMLDivElement>(null)
  const sent = chapters.filter((ch) => postState(p, ch).sent)
  const list = chapters
    .filter((ch) => choice.ids.includes(ch.id))
    .sort((a, b) => Number(b === from) - Number(a === from))
  // A read letter is a souvenir. It never skips an unanswered test, and
  // the placement route can always be revisited from its own postmark.
  function available(ch: typeof from) {
    for (let n = ch.start; n <= ch.end; n++) {
      const state = stationProgress(p, n)
      if (!state.skipped && !state.cleared) return n
    }
  }
  function choose(group: typeof choice) {
    const groupChapters = chapters.filter((ch) => group.ids.includes(ch.id))
    const next = groupChapters.map(available).find((n) => n !== undefined)
    const letter = groupChapters.find((ch) => !sent.includes(ch))
    focus(
      preferred(
        (n) => group.ids.includes(chapterFor(n).id),
        next ?? letter?.start ?? groupChapters[0].start,
      ),
    )
    requestAnimationFrame(() => {
      const row = panel.current
      if (row && row.getBoundingClientRect().top > innerHeight - 212)
        row.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    })
  }
  return (
    <main className="postal-map">
      <MapTabs view="postmap" day={day} choose={focus} />
      <div className="archipelago" role="group" aria-label="选择寄信地区">
        <Picture image="postmap-japan" alt="从北海道到冲绳的日本列岛微缩模型" />
        {groups.map((g) => {
          const [x, y] = places[g.pin]
          const done = sent.filter((c) => g.ids.includes(c.id)).length
          return (
            <button
              key={g.pin}
              className={cx('island-pin', done === g.ids.length && 'collected')}
              aria-pressed={g === choice}
              aria-label={
                g.name + (g.area ? '（' + g.area + '）' : '') + '，已回信 ' + done + '/' + g.ids.length
              }
              onClick={() => choose(g)}
              style={{ left: x * 100 + '%', top: y * 100 + '%' }}
            >
              <span>{g.name}</span>
              {done === g.ids.length ? <Check /> : <i />}
            </button>
          )
        })}
        <small>邮戳标出寄信地</small>
      </div>
      <div className="postal-panel" ref={panel}>
        <div className="atlas-heading">
          <h2 className="wash-title" aria-live="polite">
            {choice.area ?? choice.name}（{list.length} 封信）
          </h2>
          <button onClick={() => go('letters')}>
            全部来信 <ChevronRight />
          </button>
        </div>
        {list.map((ch) => {
          const sealed = sent.includes(ch)
          const lesson = preferred((n) => ch === chapterFor(n), available(ch) ?? ch.start)
          const chosen = ch === from
          const state = stationProgress(p, lesson)
          const line = region(lesson)
          const step = Math.max(
            0,
            stepNames.findIndex((t) => !p.steps[lesson]?.includes(t)),
          )
          const badge = routeBadge(state)
          return (
            <article
              key={ch.id}
              className="postal-stop"
              aria-current={chosen ? 'location' : undefined}
              data-day={lesson}
            >
              <button
                className="postal-info"
                aria-description={sealed ? ch.title + '，已收下' + ch.item : ch.title}
                onClick={() => go('adventure/list/' + lesson)}
              >
                <Picture
                  image={sealed ? 'token-' + ch.id : 'letter-' + ch.id}
                  className={sealed ? 'collected' : ''}
                  alt=""
                />
                <span>
                  <strong>{chapterLabel(lesson)}</strong>
                  <small>{stationRange(ch.start, ch.end)}</small>
                  {sealed && <small>{ch.item}</small>}
                </span>
                <ChevronRight size={16} />
              </button>
              <button
                className="postal-course"
                onClick={() => go(state.needsKana ? state.nextPath : dayPath(lesson, step))}
              >
                <span>
                  <TrainFront />
                  {line.zone}线 {line.level}
                  {state.needsKana ? '　继续学五十音' : step > 0 ? '　继续加练' : ''}
                </span>
                <b>
                  {stationLabel(lesson)} {stationTitle(lesson)}
                </b>
                <ChevronRight />
              </button>
              {chosen ? (
                <div className="postal-steps">
                  {badge && <span className="small muted">{badge}</span>}
                  <StationSteps day={lesson} />
                </div>
              ) : (
                <RouteMarks state={state} />
              )}
              <div className="postal-actions">
                <button onClick={() => go(letterPath(lesson))}>
                  <Mail />
                  {sealed ? '重读来信' : ch.end === 100 ? '未寄的信' : '拆开来信'}
                </button>
                <button onClick={() => go(state.needsKana ? state.nextPath : state.practicePath)}>
                  {stationLabel(lesson)}{' '}
                  {state.needsKana ? '先学五十音' : state.practiced ? '回看委托' : taskLabel(lesson)}
                  <ArrowRight />
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </main>
  )
}
