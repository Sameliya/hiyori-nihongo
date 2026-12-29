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
import { dayLabel, region } from '../lib/course'
import { catalog, directory, bucketName } from '../lib/resources'
import { hasBundledCourse } from '../native/runtime'
import { chapterNumber, chapterFor, chapters, letterPath } from '../story/chapters'
import { postState } from '../story/post'
import { Picture } from '../ui/Loading'
import { journalDay, stopFor, adventurePath } from './route'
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
  const cleared = list.filter((d) => all.get(d.day)?.firstRun).length
  useEffect(() => {
    const el = current.current
    if (!el) return
    const strip = el.parentElement!
    strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2
  }, [active])
  const checking = !online && local === null
  const available = (n: number) => online || local?.has(n)
  const inside = list.some((d) => d.day === day)
  const suggested =
    (inside && available(day) && !all.get(day)?.firstRun ? day : null) ??
    list.find((d) => available(d.day) && !all.get(d.day)?.firstRun)?.day
  return (
    <main className="atlas narrow">
      <nav className="post-nav" aria-label="沿途委托">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('postmap/' + day)}>
          <MapIcon />
          来信地图
        </button>
      </nav>
      <small className="muted">第一季 · 沿途来信</small>
      <div className="atlas-heading">
        <h1>沿途委托</h1>
        <button onClick={() => go(recallPath(day))}>
          <History />
          回访 {pending.length > 0 && <b>{pending.length}</b>}
        </button>
      </div>
      <div className="atlas-meta">
        <span>已走过 {count} / 100 站</span>
        <button onClick={() => go('keepsakes/' + day)}>
          <Stamp />
          旅途收藏 <ChevronRight />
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
            {ch.place.split('·').at(-1)}
            {postState(p, ch).sent && <Check aria-label="已回信" />}
          </button>
        ))}
      </nav>
      <section className="atlas-section">
        <div className="atlas-photo">
          <Picture key={active.id} image={'letter-' + active.id} alt={active.place + '的明信片'} />
          <span>{active.place}</span>
        </div>
        <div className="atlas-info">
          <small>
            第 {chapterNumber(active)} 章　{region(active.start).level}
          </small>
          <h2>{active.title}</h2>
          <span>
            完成 {cleared} / {list.length} 站
          </span>
        </div>
      </section>
      {!online && (
        <p className="offline-line">
          <CloudOff size={17} />{' '}
          {checking ? '正在查找本机的关卡…' : '当前离线。已保存的关卡可以读日文，听音需要对应录音。'}
        </p>
      )}
      <ol className="atlas-steps">
        {list.map((l) => {
          const item = stopFor(l.day)!
          const s = all.get(l.day)
          const touched = s && s.history.length < item.steps
          const missing = !available(l.day)
          const selected = l.day === suggested
          return (
            <li key={l.day} className={cx(s?.firstRun && 'visited', selected && 'current')}>
              <button
                className="station-entry"
                onClick={() => go(adventurePath(item))}
                disabled={missing}
              >
                <span className="entry-no" aria-label={dayLabel(l.day)}>
                  {String(l.day).padStart(2, '0')}
                </span>
                <span>
                  <strong>{item.title}</strong>
                  <small>{l.grammar.name}</small>
                </span>
                <span className="entry-visit">
                  {s?.firstRun && <Check aria-label="已完成" />}
                  {checking
                    ? ''
                    : missing
                      ? '未下载'
                      : touched
                        ? (s.firstRun ? '重玩中' : '继续') + ' ' + (s.history.length + 1) + '/4'
                        : s?.firstRun
                          ? '已完成'
                          : selected
                            ? '出发'
                            : ''}
                  {!missing && <ChevronRight />}
                </span>
              </button>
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
            ? '重读来信 · ' + active.item
            : active.end === 100
              ? '最后一次迎新'
              : '章末来信 · ' + active.sender}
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
        <p>零基础可以从假名和博多的第一张车票开始。先走完前 60 站，练到 N3。第 61 站起试读 N2 材料。</p>
        <p>想准备 N1，可从第 61 站转去东京编辑部。最后 40 站的故事和原有进阶课仍可随时继续。</p>
        <EditionLink />
      </details>
    </main>
  )
}
