import { readRecord } from '../lib/domains'
import { useEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Lightbulb,
  MailOpen,
  PencilLine,
  RotateCcw,
  Send,
  Stamp,
} from 'lucide-react'
import { cx, dayPath, useApp } from '../lib/app'
import { stationProgress } from '../station/progress'
import { chapterLabel, stationPlace, stationTitle } from '../station/terminology'
import { stationNumber, dayLabel, region } from '../lib/course'
import { directory } from '../lib/resources'
import { AudioButton } from '../ui/AudioButton'
import { stop } from '../lib/voice'
import { Japanese, RubyToggle } from '../ui/Japanese'
import { PawStamp } from './Keepsakes'
import { DutyLink } from '../duty/Book'
import { handoffStatus, SeasonFork } from '../regional'
import { nowPlaying, passport } from '../adventure/memory'
import { Picture } from '../ui/Loading'
import { chapterFor, chapterNumber, chapters, letterPath } from './chapters'
import { useActionView } from '../ui/useActionView'
import { ReplyBoard } from './ReplyBoard'
import { reasonForReturn } from './returnSlip'
import { feedback } from '../sound/mix'
import { letterKey, memoKey, postState, sendMove, type Move } from './post'
import type { Chapter } from './types'
import { Handoff, handoffKey, handoffNote, understoodKey } from './Handoff'
import './letters.css'

export function Letters({ day }: { day?: number }) {
  const { p, go } = useApp()
  if (
    day &&
    chapterFor(day).end === 100 &&
    !postState(p, chapterFor(day)).sent &&
    p.drafts[understoodKey] !== 'phone'
  )
    return <Handoff day={day} />
  if (day) return <Envelope key={day} day={day} />
  const sent = chapters.filter((c) => postState(p, c).sent)
  const next = chapters.find((c) => !postState(p, c).sent)
  return (
    <main className="letter-index letter-page">
      <div className="post-nav">
        <button onClick={() => go('journal')}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('keepsakes')}>
          <Stamp />
          已回信 {sent.length}/{chapters.length}
          <ChevronRight />
        </button>
      </div>
      <div className="letter-cover">
        <div>
          <p className="letter-meta">田中老师的委托</p>
          <h1>旅途信箱</h1>
          <p>
            林在早餐桌上练了好多遍「初めまして」，说完却接不下去了。田中老师递给你们一本旧手帐，扉页上只写着一句话。
          </p>
          <blockquote>“下次再有一个人坐在这里，教他怎么听见第二句吧。”</blockquote>
          <p>
            和林、小晴一起出发。田中老师会把各地朋友的信转给你。把遇到的误会、当地的做法和你想问的话，留给下一位旅人。
          </p>
          <button className="post-primary" onClick={() => go(letterPath(next?.start ?? 100))}>
            {next ? '拆开下一封信' : '重读林的回信'} <ArrowRight />
          </button>
        </div>
        <Picture image="letter-coast" alt="驶过海边灯塔的列车" />
      </div>
      <div className="post-heading">
        <h2>十七封信</h2>
        <button className="link" onClick={() => go('postmap')}>
          在地图上找信 <ChevronRight />
        </button>
      </div>
      <div className="letter-list">
        {chapters.map((ch) => {
          const sealed = sent.includes(ch)
          const count = directory
            .slice(ch.start - 1, ch.end)
            .filter((c) => stationProgress(p, c.day).cleared).length
          return (
            <button
              key={ch.id}
              onClick={() => go(letterPath(ch.start))}
              className={cx('mail-row', sealed && 'sealed')}
              aria-description={sealed || count > 0 ? ch.sender : undefined}
            >
              <span className="mail-no">{chapterNumber(ch)}</span>
              <span>
                <small>
                  {stationPlace(ch.start)} {stationNumber(ch.start)}–{stationNumber(ch.end)} 站
                </small>
                <strong>{ch.title}</strong>
                <small>
                  {sealed
                    ? ch.item
                    : count > 0
                      ? '已通关 ' + count + '/' + (ch.end - ch.start + 1) + ' 站'
                      : ch.sender}
                </small>
              </span>
              {sealed ? <Stamp aria-label="已回信" /> : <ChevronRight />}
            </button>
          )
        })}
      </div>
      <div className="post-nav">
        <button onClick={() => go('adventure')}>
          沿途委托 <ArrowRight />
        </button>
        <button onClick={() => go('advanced')}>
          N1 词汇加练 <ArrowRight />
        </button>
      </div>
    </main>
  )
}
function Envelope({ day }: { day: number }) {
  const { p, go, confirm, locked } = useApp()
  const ch = chapterFor(day)
  const next = chapters[chapters.indexOf(ch) + 1]
  const state = postState(p, ch)
  const { kind, choices } = ch.task
  const [busy, wait] = useState(false)
  const [translated, reveal] = useState(false)
  const [tip, help] = useState(false)
  const raw = readRecord(p, letterKey(ch))
  const currentBeat = ch.beats[day - ch.start]
  const callback = ch.callback ? chapterFor(ch.callback) : null
  const complete =
    state.selection.length > 0 && (kind !== 'order' || state.selection.length === choices.length)
  async function move(action: Move) {
    if (busy || locked) return false
    wait(true)
    let accepted = false
    const ok = await confirm((s) => {
      if (readRecord(s, letterKey(ch)) !== raw) return
      sendMove(s, ch, raw, action)
      accepted = true
    })
    wait(false)
    return ok && accepted
  }
  const [soundOnly, listen] = useState(false)
  const wasSent = useRef(state.sent)
  const animate = useRef(!state.sent)
  const remaining = directory.slice(ch.start - 1, ch.end).find((l) => !nowPlaying(l.day, p)?.firstRun)
  useEffect(() => () => stop(), [day])
  const receipt = useRef<HTMLElement>(null)
  const returned = useActionView(!state.sent && state.checked && String(state.failures))
  const onJourney = !remaining && day === ch.end
  const handoff = handoffStatus(p, ch.end)
  const reachedEnd =
    !next &&
    state.sent &&
    !remaining &&
    chapters.every((c) => postState(p, c).sent) &&
    passport(p).count === 100
  useEffect(() => {
    if (state.sent && !wasSent.current) {
      feedback('stamp')
      receipt.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    wasSent.current = state.sent
  }, [state.sent])
  return (
    <main className="letter-page envelope">
      <div className="post-nav">
        <button onClick={() => go('letters')}>
          <ArrowLeft />
          全部来信
        </button>
        <button onClick={() => go('journal/' + day)}>
          <BookOpen />
          {dayLabel(day)} 手帐
        </button>
      </div>
      <div className="letter-fold">
        <article className="letter-paper">
          <div className="letter-meta">
            <span>{chapterLabel(day)}</span>
            <span>{region(day).level}</span>
          </div>
          <h1>{ch.title}</h1>
          <Picture
            image={'letter-' + ch.id}
            alt={stationPlace(day) + '寄来的明信片'}
            className="letter-art"
          />
          <p>{ch.end === 100 ? handoffNote(p.drafts[handoffKey]) : ch.intro}</p>
          <div className="post-by">
            <MailOpen /> {ch.sender}
          </div>
          <div className="letter-audio">
            <AudioButton text={ch.letter} speed={p.speed} label="听原信" />
            <button
              className="chip"
              aria-pressed={soundOnly}
              onClick={() => {
                listen(!soundOnly)
                reveal(false)
              }}
            >
              {soundOnly ? '看原文' : '遮住原文'}
            </button>
            {!soundOnly && <RubyToggle />}
          </div>
          {!soundOnly && (
            <p lang="ja" className="post-original">
              <Japanese text={ch.letter} day={day} />
            </p>
          )}
          {!soundOnly && (
            <button
              className="link"
              aria-expanded={translated}
              disabled={busy || (locked && !state.sent && !state.translation)}
              onClick={async () => {
                if (state.sent || state.translation || (await move({ kind: 'translation' })))
                  reveal(!translated)
              }}
            >
              {translated ? '收起译文' : '查看译文'}
            </button>
          )}
          {translated && <p>{ch.translation}</p>}
          <aside className="post-local">
            <h3>当地小记</h3>
            {ch.culture}
          </aside>
        </article>
        <div className="letter-paper">
          <h2 className="wash-title">
            {kind === 'order' ? '排好顺序' : kind === 'pack' ? '逐一核对' : '回一封信'}
          </h2>
          <p>{ch.task.prompt}</p>
          {kind !== 'select' && !state.sent && (
            <small className="letter-meta">
              {kind === 'pack' ? '点选或拖入物件，再点一次取回' : '依次点选，拖动排序，再点一次取回'}
            </small>
          )}
          {callback && (
            <details className="callback">
              <summary>
                回看{dayLabel(ch.callback!)} {stationTitle(ch.callback!)}
              </summary>
              <p>{callback.beats[ch.callback! - callback.start]}</p>
              {postState(p, callback).sent && <p>随信附上{callback.item}</p>}
              {p.drafts['note:' + ch.callback] && <p>当时的笔记「{p.drafts['note:' + ch.callback]}」</p>}
              {p.drafts[memoKey(callback)] && <p>你写过「{p.drafts[memoKey(callback)]}」</p>}
              <button className="link" onClick={() => go(letterPath(ch.callback!))}>
                重读这封信
              </button>
            </details>
          )}
          <ReplyBoard
            ch={ch}
            state={state}
            disabled={state.sent || busy || locked}
            send={move}
            seed={p.created}
          />
          {!state.sent && (
            <>
              {state.checked && (
                <div className="reply-returned" ref={returned} role="status">
                  <p className="post-consequence">{reasonForReturn(ch, state.selection)}</p>
                  <p className="post-warn">{ch.task.hint}</p>
                </div>
              )}
              <div className="post-nav">
                <button
                  disabled={busy || (locked && !state.hint)}
                  aria-expanded={tip}
                  onClick={async () => {
                    if (state.hint || (await move({ kind: 'hint' }))) help(!tip)
                  }}
                >
                  <Lightbulb />
                  {tip ? '收起提示' : '看提示'}
                </button>
                {kind !== 'select' && (
                  <button
                    disabled={busy || locked || !state.selection.length}
                    onClick={() => void move({ kind: 'clear' })}
                  >
                    <RotateCcw />
                    重新选
                  </button>
                )}
              </div>
              {tip && !state.checked && <p>{ch.task.hint}</p>}
              <button
                className="post-primary"
                disabled={busy || locked || !complete || state.checked}
                onClick={() => void move({ kind: 'check' })}
              >
                <Send />
                寄出回信
              </button>
            </>
          )}
          {state.sent && (
            <section ref={receipt} className="post-receipt" role="status">
              <div className="post-gift">
                <PawStamp play={animate.current} />
                <button onClick={() => go('keepsakes/' + day)}>
                  <Picture image={'token-' + ch.id} alt="" />
                  <span>已收下{ch.item}</span>
                </button>
              </div>
              <p>{ch.task.why}</p>
              <p>{ch.reply}</p>
              <small>
                {state.failures ? '修改 ' + state.failures + ' 次' : '首次答对'}
                {state.translation ? '，看过译文' : ''}
                {state.hint ? '，用过提示' : ''}
              </small>
              <Postscript chapter={ch} />
              {!remaining && <DutyLink chapter={ch.id} source={day} />}
              <div className="letter-next">
                {remaining ? (
                  <button className="link" onClick={() => go('adventure/' + remaining.day)}>
                    去{dayLabel(remaining.day)} <ArrowRight />
                  </button>
                ) : (
                  <button className="link" onClick={() => go('keepsakes/' + day)}>
                    <Stamp /> 已盖到访章
                  </button>
                )}
                {next && (
                  <SeasonFork day={onJourney ? undefined : ch.end}>
                    <button
                      className="link"
                      onClick={() => go(onJourney ? letterPath(next.start) : 'journal/' + next.start)}
                    >
                      {onJourney ? '先看下一封信' : '下一章手帐'} <ArrowRight />
                    </button>
                  </SeasonFork>
                )}
                {(handoff.underway || (!remaining && !handoff.completed)) && (
                  <button className="link" onClick={() => go(handoff.route)}>
                    {handoff.underway ? '继续交接（已办 ' + handoff.stage + '/3 件）' : '开始交接'}
                    <ArrowRight />
                  </button>
                )}
              </div>
              {!next && (
                <SeasonFork day={ch.end}>
                  {reachedEnd ? (
                    <button className="post-primary" onClick={() => go('keepsakes/100')}>
                      翻开手帐封底 <ArrowRight />
                    </button>
                  ) : undefined}
                </SeasonFork>
              )}
              <SeasonFork day={next && onJourney ? ch.end : undefined}>
                <button
                  className={reachedEnd ? 'link' : 'post-primary'}
                  onClick={() =>
                    go(
                      next
                        ? onJourney
                          ? 'journal/' + next.start
                          : letterPath(next.start)
                        : 'lesson/100/4/essay',
                    )
                  }
                >
                  {next ? '下一章 ' + stationPlace(next.start) : '给林写一封信'}
                  <ArrowRight />
                </button>
              </SeasonFork>
            </section>
          )}
        </div>
      </div>
      <section className="post-footer">
        <div className="post-heading">
          <h2>本章足迹</h2>
          <span>
            {dayLabel(day)} {stationTitle(day)}
          </span>
        </div>
        <p>{currentBeat}</p>
        <div className="footsteps">
          {directory.slice(ch.start - 1, ch.end).map((l) => (
            <button
              className={cx(stationProgress(p, l.day).cleared && 'sealed')}
              aria-current={day === l.day ? 'step' : undefined}
              key={l.day}
              onClick={() => go(letterPath(l.day))}
            >
              {l.day}
              {stationProgress(p, l.day).cleared && <Check />}
            </button>
          ))}
        </div>
        <div className="post-nav">
          <button onClick={() => go(dayPath(day))}>
            重温{dayLabel(day)} <ArrowRight />
          </button>
          {next ? (
            <button onClick={() => go(letterPath(next.start))}>
              下一封信（{stationPlace(next.start)}） <ArrowRight />
            </button>
          ) : (
            <button onClick={() => go('lesson/100/4/essay')}>
              写给林的信 <ArrowRight />
            </button>
          )}
        </div>
      </section>
    </main>
  )
}
function Postscript({ chapter }: { chapter: Chapter }) {
  const { p, draft } = useApp()
  const key = memoKey(chapter)
  return (
    <label className="afterword">
      <span>
        <PencilLine />
        留给下一位旅人的话
      </span>
      <textarea
        rows={2}
        maxLength={360}
        placeholder="写下还想问的话"
        value={p.drafts[key] ?? ''}
        onChange={(e) => draft(key, e.target.value)}
      />
    </label>
  )
}
