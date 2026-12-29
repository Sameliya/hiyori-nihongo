import { useMemo, useRef } from 'react'
import { ArrowRight, Check, ChevronRight, Mail, TrainFront } from 'lucide-react'
import places from '../data/postmap.json' with { type: 'json' }
import { useApp, cx, dayPath } from '../lib/app'
import { dayLabel, region } from '../lib/course'
import { dayDone, stepNames } from '../lib/profile'
import { directory } from '../lib/resources'
import { stopFor, adventurePath } from '../adventure/route'
import { passport } from '../adventure/memory'
import { Picture } from '../ui/Loading'
import { chapterFor, chapterNumber, chapters, letterPath } from './chapters'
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
  const { all } = useMemo(() => passport(p), [p.drafts, p.domains])
  const sent = chapters.filter((ch) => postState(p, ch).sent)
  const list = chapters
    .filter((ch) => choice.ids.includes(ch.id))
    .sort((a, b) => Number(b === from) - Number(a === from))
  function choose(group: typeof choice) {
    const groupChapters = chapters.filter((ch) => group.ids.includes(ch.id))
    const unfinished = groupChapters.find((ch) => !postState(p, ch).sent)
    const first = unfinished ?? groupChapters[0]
    const available = Array.from({ length: first.end - first.start + 1 }, (_, i) => first.start + i).find(
      (n) => !all.get(n)?.firstRun,
    )
    focus(preferred((n) => group.ids.includes(chapterFor(n).id), available ?? first.start))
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
                g.name + (g.area ? ' · ' + g.area : '') + '，已回信 ' + done + ' / ' + g.ids.length
              }
              onClick={() => choose(g)}
              style={{ left: x * 100 + '%', top: y * 100 + '%' }}
            >
              <span>{g.name}</span>
              {done === g.ids.length ? <Check /> : <i />}
            </button>
          )
        })}
        <small>旅途示意图 · 邮戳表示寄信地</small>
      </div>
      <div className="postal-panel" ref={panel}>
        <div className="atlas-heading">
          <h2 className="wash-title" aria-live="polite">
            {choice.area ?? choice.name} · {list.length} 封信
          </h2>
          <button onClick={() => go('letters')}>
            全部来信 <ChevronRight />
          </button>
        </div>
        {list.map((ch) => {
          const sealed = sent.includes(ch)
          const route = Array.from({ length: ch.end - ch.start + 1 }, (_, i) => ch.start + i)
          const next = route.find((i) => !all.get(i)?.firstRun)
          const first = ch === from && !all.get(day)?.firstRun ? day : next
          const stop = first ? stopFor(first) : null
          const lesson = preferred(
            (n) => ch === chapterFor(n),
            route.find((n) => !dayDone(p, n)) ?? ch.start,
          )
          const line = region(lesson)
          const step = Math.max(
            0,
            stepNames.findIndex((t) => !p.steps[lesson]?.includes(t)),
          )
          return (
            <article
              key={ch.id}
              className="postal-stop"
              aria-current={ch === from ? 'location' : undefined}
            >
              <button className="postal-info" onClick={() => go('adventure/list/' + (first ?? ch.start))}>
                <Picture
                  image={sealed ? 'token-' + ch.id : 'letter-' + ch.id}
                  className={sealed ? 'collected' : ''}
                  alt=""
                />
                <span>
                  <small>
                    {ch === from ? '这一站 · ' : chapterNumber(ch) + '　'}
                    {ch.place} · {ch.start}–{ch.end} 课
                  </small>
                  <strong>{ch.title}</strong>
                  {sealed && <small>已收下 · {ch.item}</small>}
                </span>
                <ChevronRight size={16} />
              </button>
              <button className="postal-course" onClick={() => go(dayPath(lesson, step))}>
                <TrainFront />
                <span>
                  {line.zone}线 · {line.level}
                </span>
                <b>
                  {dayLabel(lesson)}　{directory[lesson - 1].title}
                </b>
                <ChevronRight />
              </button>
              <div className="postal-actions">
                <button onClick={() => go(letterPath(ch === from ? day : ch.start))}>
                  <Mail />
                  {sealed ? '重读来信' : ch.end === 100 ? '未寄的信' : '拆开来信'}
                </button>
                <button onClick={() => go(stop ? adventurePath(stop) : 'adventure/list/' + ch.end)}>
                  {stop ? '第 ' + stop.day + ' 站 · ' + stop.task : '本章委托'}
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
