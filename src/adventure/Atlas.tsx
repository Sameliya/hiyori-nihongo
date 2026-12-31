import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CloudOff,
  Download,
  History,
  Mail,
  Map as MapIcon,
  Stamp,
} from 'lucide-react'
import { RegionalLink } from '../regional'
import { FinaleLink } from '../finale'
import { EditionLink } from '../edition'
import { useApp, cx } from '../lib/app'
import { region } from '../lib/course'
import { stationProgress, stationTotals } from '../station/progress'
import { chapterLabel, stationLabel, stationPlace, stationTitle, taskLabel } from '../station/terminology'
import { RouteMarks } from '../station/RouteMarks'
import { catalog, directory, bucketName } from '../lib/resources'
import { hasBundledCourse } from '../native/runtime'
import { chapterNumber, chapterFor, chapters, letterPath } from '../story/chapters'
import { postState } from '../story/post'
import { Picture } from '../ui/Loading'
import { journalDay, stopFor } from './route'
import { recalls, recallPath } from './memory'
import './atlas.css'

/** Getting the directory of cached lessons doesn't load the actual lesson or its recordings. */
export function useLocalLessons(kind: 'lesson' | 'bag' | 'duty' = 'lesson') {
  const [state, set] = useState<{ online: boolean; local: Set<number> | null }>(() => ({
    online: navigator.onLine || hasBundledCourse(),
    local: null,
  }))
  useEffect(() => {
    // CacheStorage requests do not support abort. Ignore results from a previous
    // connection or unmounted page, even if that request finishes last.
    let revision = 0
    const update = async () => {
      const current = ++revision
      if (navigator.onLine || hasBundledCourse()) return set({ online: true, local: null })
      const local = new Set<number>()
      if ('caches' in window) {
        try {
          const db = await caches.open(bucketName('data/'))
          if (current !== revision) return
          const urls = new Set((await db.keys()).map((r) => r.url))
          for (const { day, path } of kind === 'duty' ? catalog.voice.duties : directory) {
            const file = kind === 'bag' ? catalog.voice.mailbags[day - 1].path : path
            if (urls.has(new URL(file, document.baseURI).href)) local.add(day)
          }
        } catch {
          local.clear()
        }
      }
      // Publish the list in one render. Going offline mid-answer should not
      // unmount a cached form and discard what the player has typed.
      if (current === revision) set({ online: false, local })
    }
    void update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      revision++
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [kind])
  // Offline, null means the first cache scan is still pending. Do not mount
  // a lesson that can suspend its parent before the scan gets to run.
  return state
}

export function Atlas({ source }: { source?: number }) {
  const { p, go, open } = useApp()
  const day = source || journalDay(p)
  const { all, count, pending } = useMemo(() => recalls(p), [p])
  const initial = chapterFor(day)
  const [active, setActive] = useState(initial)
  const current = useRef<HTMLButtonElement>(null)
  const { online, local } = useLocalLessons()
  const received = postState(p, active).sent
  const list = directory.slice(active.start - 1, active.end)
  const totals = stationTotals(p)
  const stations = list.map((d) => ({ ...d, state: stationProgress(p, d.day) }))
  const cleared = stations.filter((d) => d.state.cleared).length
  useEffect(() => {
    const el = current.current
    if (!el) return
    const strip = el.parentElement!
    strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2
  }, [active])
  const checking = !online && local === null
  const available = (n: number) => online || local?.has(n)
  const suggested =
    stations.find((d) => d.day === day && available(d.day))?.day ??
    stations.find((d) => available(d.day) && !d.state.cleared && !d.state.skipped)?.day
  return (
    <main className="atlas narrow">
      <nav className="post-nav" aria-label="沿途委托">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('postmap/' + day)}>
          <MapIcon />
          旅途地图
        </button>
      </nav>
      <small className="muted">第一季《沿途来信》</small>
      <div className="atlas-heading">
        <h1>沿途委托</h1>
        <button onClick={() => go(recallPath(day))}>
          <History />
          回访 {pending.length > 0 && <b>{pending.length}</b>}
        </button>
      </div>
      <div className="atlas-meta">
        <span>
          通关 {totals.cleared}/100 站<br />
          完成 {count} 份委托
        </span>
        <button onClick={() => go('keepsakes/' + day)}>
          <Stamp />
          旅途纪念 <ChevronRight />
        </button>
      </div>
      <nav className="atlas-chapters" aria-label="选择章节">
        {chapters.map((ch) => (
          <button
            ref={ch === active ? current : undefined}
            key={ch.id}
            onClick={() => setActive(ch)}
            aria-current={ch === active ? 'step' : undefined}
          >
            <small>{chapterNumber(ch)}</small>
            {stationPlace(ch.start)}
            {postState(p, ch).sent && <Check aria-label="已回信" />}
          </button>
        ))}
      </nav>
      <section className="atlas-section">
        <div className="atlas-photo">
          <Picture
            key={active.id}
            image={'letter-' + active.id}
            alt={stationPlace(active.start) + '的明信片'}
          />
          <span>{stationPlace(active.start)}</span>
        </div>
        <div className="atlas-info">
          <small>
            {region(active.start).level} {active.title}
          </small>
          <h2>{chapterLabel(active.start)}</h2>
          <span>
            通关 {cleared}/{list.length} 站
          </span>
        </div>
      </section>
      {!online && (
        <p className="offline-line">
          <CloudOff size={17} />{' '}
          {checking ? '正在查找离线课件' : '离线时可以读已下载的日文。听录音需提前下载音频。'}
        </p>
      )}
      <ol className="atlas-steps">
        {stations.map(({ day: n, state, grammar }) => {
          const item = stopFor(n)!
          const session = all.get(n)
          const running = session && session.history.length < item.steps
          const missing = !available(n)
          const selected = n === suggested
          const task = running
            ? taskLabel(n) +
              (session.firstRun ? '（重玩，第 ' : '（第 ') +
              (session.history.length + 1) +
              '/' +
              item.steps +
              ' 步）'
            : taskLabel(n)
          return (
            <li key={n} data-day={n} className={cx(state.cleared && 'visited', selected && 'current')}>
              <button
                className="station-entry"
                onClick={() => go(state.nextPath)}
                aria-current={selected ? 'location' : undefined}
                disabled={missing}
              >
                <span className="entry-no">
                  <span className="visually-hidden">{stationLabel(n)}</span>
                  <span aria-hidden>{String(n).padStart(2, '0')}</span>
                </span>
                <span className="entry-topic">
                  <strong>{stationTitle(n)}</strong>
                  <RouteMarks state={state} />
                </span>
                <span className="entry-visit">
                  {checking ? '' : missing ? '未下载' : state.nextLabel}
                  {!missing && <ChevronRight />}
                </span>
              </button>
              <div className="entry-detail">
                <small lang="ja">{grammar.name}</small>
                {!missing &&
                  !state.needsKana &&
                  (state.nextPath === state.practicePath ? (
                    <span>{task}</span>
                  ) : (
                    <button className="entry-task" onClick={() => go(state.practicePath)}>
                      {task}
                      <ChevronRight />
                    </button>
                  ))}
              </div>
            </li>
          )
        })}
      </ol>
      {active.end > 11 ? <RegionalLink day={active.end} /> : <FinaleLink day={active.end} />}
      <button
        className="atlas-letter"
        onClick={() =>
          go(
            letterPath(
              active.end === 100 && !received
                ? Math.min(active.end, Math.max(active.start, day))
                : active.start,
            ),
          )
        }
      >
        <Mail size={20} />
        <span>
          {received
            ? '重读来信（' + active.item + '）'
            : active.end === 100
              ? '去教室门口迎新'
              : '章末来信（' + active.sender + '）'}
        </span>
        <ChevronRight size={18} />
      </button>
      <div className="post-nav">
        <button onClick={() => open('离线')}>
          <Download />
          离线课件
        </button>
        {active.end < 100 && (
          <button
            onClick={() => {
              setActive(chapterFor(active.end + 1))
              window.scrollTo(0, 0)
            }}
          >
            下一章 <ChevronRight />
          </button>
        )}
      </div>
      <details className="soft season-guide">
        <summary>接下来学什么</summary>
        <p>先认假名，再去博多帮小晴送回车票。前 60 站按 N5 到 N3 编排，第 61 站起试读 N2 材料。</p>
        <p>第 60 站后，可以去东京编辑部备考 N1，也可以随时回来接着走完最后 40 站。</p>
        <EditionLink />
      </details>
    </main>
  )
}
