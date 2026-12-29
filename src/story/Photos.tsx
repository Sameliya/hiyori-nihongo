import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Images,
  NotebookPen,
  RotateCcw,
} from 'lucide-react'
import { useApp } from '../lib/app'
import { useLesson } from '../lib/resources'
import { stop } from '../lib/voice'
import { firstTripNote } from '../adventure/visitPlan'
import { firstMark } from '../cast/replies'
import { useClock } from '../pilot/journal'
import { transferPlan } from '../pilot/transfer'
import { passport, heardAgain, recallFor, recallPath } from '../adventure/memory'
import { journalDay, stopFor } from '../adventure/route'
import { afterword } from '../adventure/afterword'
import type { Session } from '../adventure/session'
import { Picture, Loading } from '../ui/Loading'
import { AudioButton } from '../ui/AudioButton'
import { Japanese } from '../ui/Japanese'
import { chapterFor, pageArt } from './chapters'
import { umbrellaCaption } from './snapshots'
import './photos.css'

const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' })
const code = (n: number) => String(n).padStart(2, '0')

function Later({ day, entry }: { day: number; entry: Session }) {
  const { p, go } = useApp()
  const now = useClock()
  const outcome = firstMark(p, day, entry)
  const note = transferPlan(p, now).inbox.find((item) => item.slip.day === day)
  if (!note || !outcome) return null
  const result = note.open && note.row?.first
  const independent = result && !note.row?.hint && result.pick === note.slip.key
  return (
    <aside className="photo-return" aria-label="这张照片的回忆">
      <div className="photo-ink">
        <span>那一天</span>
        <b>{outcome}</b>
      </div>
      {note.open ? (
        <button type="button" onClick={() => go('transfer/' + day)}>
          <span>七天后</span>
          <b>
            {independent
              ? '独立答对'
              : result
                ? note.row?.hint
                  ? '借助提示'
                  : '再看一次'
                : '有封新口信'}
          </b>
          <ChevronRight size={17} />
        </button>
      ) : note.due ? (
        <p>满七天，小晴会带一张新纸条来。</p>
      ) : null}
    </aside>
  )
}

function Caption({ day, entry, count }: { day: number; entry: Session; count: number }) {
  const { p, go, open, save, locked } = useApp()
  const d = useLesson(day)
  const [revealed, show] = useState(false)
  const story = entry.history.length === 4 ? entry.history : entry.firstRun
  const black = day === 2 && story?.[0].last === '黑伞'
  const line = umbrellaCaption(d, story?.[0].last)
  const visit = recallFor(p, day, entry, count)
  const id = 'snapshot:' + day + (black ? ':black' : day === 2 ? ':white' : '')
  const note =
    p.drafts['note:' + day] ||
    Object.values(p.items)
      .filter((item) => item.day === day && item.kind === '笔记')
      .sort((a, b) => b.at - a.at)[0]?.back
  const saved = p.items[id]
  const review = p.cards[id]
  function collect() {
    const target = { id, kind: '摘抄' as const, day, audio: line.jp }
    save(
      { ...target, front: line.jp, back: line.zh },
      { ...target, skill: '口语', front: line.cue, back: line.jp + '\n' + line.zh },
    )
  }
  return (
    <div className="photo-caption">
      <p className="photo-cue">{line.cue}</p>
      {!revealed ? (
        <button className="btn primary" onClick={() => show(true)}>
          翻看那句话
          <RotateCcw size={17} />
        </button>
      ) : (
        <>
          <div className="photo-quote" aria-live="polite">
            <Japanese text={line.jp} day={day} show={p.furigana} />
            <p>{line.zh}</p>
          </div>
          <div className="photo-sounds">
            <AudioButton text={line.jp} speed={p.speed} label="再听一句" />
            {saved ? (
              <button className="link" onClick={() => open('收藏', line.jp)}>
                <Check />
                {review ? '已加入复习' : '已收藏'}
              </button>
            ) : (
              <button className="link" onClick={collect} disabled={locked}>
                <Bookmark />
                收藏并复习
              </button>
            )}
          </div>
        </>
      )}
      <div className="photo-after">
        <p>{afterword(d, entry)}</p>
        {day <= 11 && <Later day={day} entry={entry} />}
        <aside className="photo-memory">
          <div>初到这站　{firstTripNote(entry)}</div>
          {visit?.stamps.map((s, i) => (
            <div key={i}>
              {heardAgain(s, visit.firstAt) ? '隔天' : '当时'}
              {i ? '填写' : '辨意'}　
              {s.firstHit
                ? '首次答对'
                : s.hit
                  ? '首答有误，已重答'
                  : s.corrected
                    ? '首答有误，已订正'
                    : '需再试一次'}
            </div>
          ))}
          {visit && (visit.stage === 'report' || visit.stage === 'pending') && (
            <button onClick={() => go(recallPath(day) + '/photo')}>
              {visit.stage === 'report'
                ? '看上次反馈'
                : visit.index
                  ? '回访 · 这次自己写'
                  : '回访这张照片'}
              <ChevronRight />
            </button>
          )}
        </aside>
        {note && <blockquote>{note}</blockquote>}
        <div className="row split wrap">
          <button onClick={() => open('笔记', '', d.title, day)}>
            <NotebookPen />
            {note ? '写笔记' : '在这里写一句'}
          </button>
          <button onClick={() => go('adventure/' + day)}>
            查看回执
            <ChevronRight />
          </button>
        </div>
      </div>
    </div>
  )
}

export function Photos({ source }: { source?: number }) {
  const { p, go } = useApp()
  const entries = useMemo(
    () => [...passport(p).all].filter(([, s]) => !!s.firstRun),
    [p.drafts, p.domains],
  )
  const selection = source ?? journalDay(p)
  const first = entries.findIndex(([day]) => day === selection)
  const ix = first >= 0 ? first : entries.length - 1
  const [day, entry] = entries[ix] ?? [selection, null]
  const gesture = useRef<{ x: number; y: number } | null>(null)
  const target = (delta: number) => {
    const to = entries[ix + delta]
    if (to) go('photos/' + to[0])
  }
  useEffect(() => () => stop(), [day])
  return (
    <main className="photo-book">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('keepsakes/' + day)}>
          <Images />
          旅途收藏
        </button>
      </nav>
      <div className="photo-stats">
        <h1>沿途相册</h1>
        <span>已收下 {entries.length} / 100 张</span>
      </div>
      {!entry ? (
        <section className="photo-blank stack">
          <Picture image="letter-haru" alt="小晴" />
          <p>每走完一站，小晴就把一张照片和一句日语夹进这里。</p>
          <button className="btn primary" onClick={() => go('adventure/' + selection)}>
            {stopFor(selection)?.task}
            <ArrowRight />
          </button>
        </section>
      ) : (
        <>
          <nav className="photo-wheel" aria-label="翻相册">
            <button aria-label="上一张照片" disabled={ix === 0} onClick={() => target(-1)}>
              <ChevronLeft />
            </button>
            <select
              aria-label="已收下的照片"
              value={day}
              onChange={(e) => go('photos/' + e.target.value)}
            >
              {entries.map(([n]) => (
                <option value={n} key={n}>
                  第 {code(n)} 站 · {stopFor(n)?.title}
                </option>
              ))}
            </select>
            <button
              aria-label="下一张照片"
              disabled={ix === entries.length - 1}
              onClick={() => target(1)}
            >
              <ChevronRight />
            </button>
          </nav>
          <article className="photo-print" key={day}>
            <div
              className="photo-image"
              onTouchStart={(e) => {
                const finger = e.touches[0]
                gesture.current = e.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null
              }}
              onTouchCancel={() => {
                gesture.current = null
              }}
              onTouchEnd={(e) => {
                const begin = gesture.current
                gesture.current = null
                if (!begin || e.touches.length || e.changedTouches.length !== 1) return
                const end = e.changedTouches[0]
                const dx = end.clientX - begin.x
                if (Math.abs(dx) > 54 && Math.abs(dx) > 2 * Math.abs(end.clientY - begin.y))
                  target(dx > 0 ? -1 : 1)
              }}
            >
              <Picture image={pageArt(day)} alt={stopFor(day)?.title ?? '旅途照片'} draggable={false} />
              <span>{code(day)}</span>
            </div>
            <header>
              <strong>{chapterFor(day).place}</strong>
              <span>
                {entry.firstAt && entry.firstAt < 8.64e15 ? date.format(entry.firstAt) : '已走过'}
              </span>
            </header>
            <Loading route={'photos/' + day} label="在找这页手帐…">
              <Caption count={entries.length} day={day} entry={entry} />
            </Loading>
          </article>
        </>
      )}
    </main>
  )
}
