import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Ear,
  Paperclip,
  RotateCcw,
  Square,
  Subtitles,
} from 'lucide-react'
import { cx, useApp } from '../lib/app'
import type { Profile } from '../lib/profile'
import { finaleStatus } from '../finale/engine'
import { cached, catalog, useRegional } from '../lib/resources'
import { play, stop, useAudio } from '../lib/voice'
import { feedback } from '../sound/mix'
import { CastFace, type Mood } from '../cast/CastFace'
import { chapterFor, letterPath, pageArt } from '../story/chapters'
import { Picture } from '../ui/Loading'
import { district } from './registry'
import { puzzle, type Mission, type Round } from './types'
import { type Slip, type Shift, type Turn } from './schema'
import {
  canCheck,
  commitRegional,
  compatible,
  currentRegion,
  describe,
  evidenceOrder,
  independent,
  proved,
  received,
  regionalStatus,
  regionPath,
  solved,
  type Send,
} from './engine'
import { Bench } from './Bench'
import './regional.css'

export { regionalStatus } from './engine'

// Postal stamps and handoffs have separate completion rules. Both kinds of
// three-part handoff keep the original completion while replaying a branch.
export function handoffStatus(p: Profile, day: number) {
  const status =
    day === 7 || day === 11
      ? { ...finaleStatus(p, day), title: day === 7 ? '照看三桌客人' : '替千代守柜台' }
      : regionalStatus(p, day)
  return {
    ...status,
    route: regionPath(day),
    underway: status.started && status.stage < 3,
  }
}

export function SeasonFork({ day, children }: { day?: number; children?: ReactNode }) {
  const { go } = useApp()
  if (day !== 60 && day !== 100) return <>{children}</>
  return (
    <div className="season-fork" role="group" aria-label="选择下一段旅程">
      <small>
        {day === 60
          ? '继续旅行，在横滨读 N2 材料。也可以去东京核稿，练习 N2 到 N1 的阅读。'
          : '留在第一季整理手帐，或跟林去东京核稿。两边的进度都会保留。'}
      </small>
      <div className="season-actions">
        {children ?? (
          <button
            className="btn secondary"
            onClick={() => go(day === 60 ? 'journal/61' : 'keepsakes/100')}
          >
            {day === 60 ? '继续旅行 · 第 61 站' : '回看旅途收藏'}
          </button>
        )}
        <button className="btn secondary season-edition" onClick={() => go('edition')}>
          去东京编辑部
        </button>
      </div>
    </div>
  )
}

export function RegionalLink({ day }: { day: number }) {
  const { p, go } = useApp()
  const status = regionalStatus(p, day)
  if (!status.title) return null
  return (
    <button className="finale-link region-link" onClick={() => go(regionPath(day))}>
      <span className="finale-tag" aria-hidden="true">
        {status.completed ? '済' : '章末'}
      </span>
      <span>
        <b>{status.title}</b>
        <small>
          {status.stage === 3
            ? '查看交接单'
            : status.started
              ? '继续 · 已办 ' + status.stage + ' / 3'
              : '三件事 · ' + chapterFor(day).place}
        </small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function RegionalFinale({ day }: { day: number }) {
  const { go } = useApp()
  if (!district(day) || !catalog.regional.some((r) => r.day === day))
    return (
      <main className="regional">
        <h1>这一站没有交接单</h1>
        <button className="link" onClick={() => go('journal')}>
          回到手帐
        </button>
      </main>
    )
  return <RegionalDesk day={day} key={day} />
}
function RegionalDesk({ day }: { day: number }) {
  const m = useRegional(day)
  const { p, confirm, go, locked } = useApp()
  const ch = chapterFor(day),
    s = currentRegion(m, p)
  const [busy, wait] = useState(false)
  const saving = useRef(false)
  const [notice, warn] = useState('')
  const stage = s.slips.length
  const pos = s.current ? stage : stage - 1
  const q = puzzle(m, pos, s.branch)
  const phase = s.current ? (s.current.checking ? 'audit' : 'working') : 'receipt'
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.focus({ preventScroll: true })
    return () => stop()
  }, [pos, phase])
  const send: Send = async (action, expected = s.version) => {
    if (saving.current || locked) return false
    saving.current = true
    wait(true)
    warn('')
    try {
      let accepted = false
      const ok = await confirm((d) => {
        accepted = commitRegional(d, m, expected, action)
      })
      if (!ok) warn('这一步还没存好。先留在这页，稍后再试。')
      else if (!accepted) warn('这张单子刚有变动，请对一下新内容。')
      else if (action.kind === 'verify' && s.current)
        feedback(proved(q, s.current.proof) ? 'check' : 'erase')
      else if (action.kind === 'check' && s.current)
        feedback(!solved(q, s.current.slots) ? 'erase' : pos === 2 ? 'arrival' : 'stamp')
      else if (action.kind === 'next') feedback('paper')
      return ok && accepted
    } finally {
      wait(false)
      saving.current = false
    }
  }
  const valid = m.day === day && m.id === ch.id && compatible(m, s)
  return (
    <main className="regional">
      <nav className="region-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          {ch.place}
        </button>
        <span>{m.title}</span>
      </nav>
      {!valid ? (
        <section role="status">
          <h1>上次的交接单与这一版对不上</h1>
          <p>已保留上次的记录，仍能回手帐看原信。</p>
          <button className="link" onClick={() => go(letterPath(day))}>
            回到来信
          </button>
        </section>
      ) : (
        <article className="region-page">
          <header className="region-heading">
            <h1 ref={heading} tabIndex={-1}>
              {phase === 'receipt' && stage === 3 ? '三件事，都办妥了' : q.name}
            </h1>
            <span role="group" aria-label={'已办 ' + stage + ' 件，共 3 件'} className="region-steps">
              {m.rounds.map((r, i) => (
                <i key={r.name} className={cx(i < stage && 'done', i === stage && 'now')}>
                  {i < stage ? <Check /> : i + 1}
                </i>
              ))}
            </span>
          </header>
          {notice && (
            <p className="region-warning" role="status">
              {notice}
            </p>
          )}
          {s.current ? (
            s.current.checking ? (
              <Audit q={q} r={s.current} stage={stage} send={send} disabled={locked || busy} />
            ) : (
              <ShiftPage
                key={stage}
                m={m}
                s={s}
                q={q}
                r={s.current}
                send={send}
                disabled={locked || busy}
              />
            )
          ) : (
            <Tickets m={m} s={s} q={q} send={send} disabled={locked || busy} />
          )}
        </article>
      )}
    </main>
  )
}
type TurnProps = { q: Round; r: Turn; send: Send; disabled: boolean }

function Landmark({ name }: { name: string }) {
  const path = catalog.art[name]
  const [url, show] = useState(navigator.onLine ? path : undefined)
  useEffect(() => {
    if (url === path || !path) return
    let active = true
    const ready = () => {
      if (active) show(path)
    }
    if (navigator.onLine) ready()
    else
      void cached(path)
        .then((hit) => {
          if (hit) ready()
        })
        .catch(() => {})
    window.addEventListener('online', ready)
    return () => {
      active = false
      window.removeEventListener('online', ready)
    }
  }, [url, path])
  return url && url === path ? <Picture image={name} alt="" className="region-photo" /> : null
}
function Conversation({ mood, text }: { mood: Mood; text: string }) {
  return (
    <div className="region-speech">
      <CastFace actor="rin" mood={mood} size={72} />
      <p>{text}</p>
    </div>
  )
}
function ShiftPage({ q, r, m, s, send, disabled }: TurnProps & { m: Mission; s: Shift }) {
  const active = useAudio()
  const [line, next] = useState(-1)
  const [show, reveal] = useState(r.reads && !r.misses)
  const [notice, warn] = useState('')
  const serial = useRef(0),
    token = useRef<number | undefined>(undefined)
  const onAir = line >= 0 && q.clips[line] === active
  const ready = received(r)
  const stage = s.slips.length
  const area = useRef<HTMLDivElement>(null)
  function silence() {
    serial.current++
    token.current = undefined
    stop()
    next(-1)
  }
  useEffect(
    () => () => {
      serial.current++
      stop()
    },
    [],
  )
  useEffect(() => {
    if (token.current !== undefined && s.version > token.current) silence()
  }, [s.version])
  async function listen() {
    if (onAir) {
      silence()
      return
    }
    warn('')
    const origin = location.hash,
      request = ++serial.current,
      version = s.version + 1
    const valid = () => request === serial.current && origin === location.hash
    if (!(await send({ kind: 'listen' })) || !valid()) return
    token.current = version
    function cue(i: number) {
      if (!valid()) return
      if (i === q.clips.length) {
        next(-1)
        token.current = undefined
        void send({ kind: 'heard', token: version }, version)
        return
      }
      next(i)
      void play(q.clips[i], {
        end: () => cue(i + 1),
        failed: (message) => {
          if (!valid()) return
          next(-1)
          token.current = undefined
          warn(message)
        },
      })
    }
    cue(0)
  }
  async function read() {
    if (onAir) silence()
    if (show) reveal(false)
    else if (r.reads || (await send({ kind: 'read' }))) reveal(true)
  }
  const act = { walk: '按这条路走', frame: '留下这张照片', trim: '剪下这一段', beads: '把数字记上' }[
    q.kind
  ]
  return (
    <>
      {!ready && (
        <>
          <Landmark name={stage === 0 ? 'letter-' + m.id : pageArt(q.day)} />
          {stage === 0 && <p className="region-lead">{m.lead}</p>}
          {stage === 2 && (
            <p className="region-memory">
              {s.remembered
                ? m.memory.callbacks[s.branch]
                : s.original
                  ? '这趟换一张便签。第一次的记录还在。'
                  : '最后一件事，来了一张新便签。'}
            </p>
          )}
        </>
      )}
      <Conversation mood={onAir ? 'listen' : r.misses ? 'relief' : 'normal'} text={q.task} />
      <div className="region-source">
        <button className="btn primary" onClick={() => void listen()} disabled={disabled && !onAir}>
          {onAir ? <Square /> : <Ear />}
          {onAir ? '停止 · ' + (line + 1) + ' / ' + q.clips.length : r.starts ? '再听一遍' : '听原话'}
        </button>
        <button
          className="btn secondary"
          onClick={() => void read()}
          aria-expanded={show}
          disabled={disabled}
        >
          <Subtitles />
          {show ? '收起日文' : '看日文'}
        </button>
      </div>
      {notice && (
        <p className="region-warning" role="status">
          {notice}
        </p>
      )}
      {show && (
        <div className="region-script">
          <small>第 {q.day} 课 · 原话</small>
          {q.clips.map((jp, i) => (
            <p lang="ja" key={i}>
              {jp}
            </p>
          ))}
          <button
            className="link"
            onClick={() => {
              reveal(false)
              requestAnimationFrame(() => area.current?.scrollIntoView({ block: 'start' }))
            }}
          >
            去看便签
            <ArrowRight />
          </button>
        </div>
      )}
      {!ready ? (
        <p className="region-tip">先听原话，也可以看日文。再把两边的线索合起来用。</p>
      ) : (
        <div className="region-activity" ref={area}>
          <div className="region-note">
            <small>
              <Paperclip />
              便签
            </small>
            <p lang="ja">{q.note}</p>
          </div>
          {r.misses > 0 && (
            <p className="region-fact" role="status">
              {q.explain}
            </p>
          )}
          <Bench
            q={q}
            backdrop={
              q.kind === 'frame' ? (
                <Landmark name={stage === 0 ? 'letter-' + m.id : pageArt(q.day)} />
              ) : null
            }
            slots={r.slots}
            version={s.version}
            send={send}
            disabled={disabled || onAir}
          />
          <button
            className="btn primary region-submit"
            onClick={() => void send({ kind: 'check' })}
            disabled={disabled || onAir || !canCheck(q, r)}
          >
            {act}
            <ArrowRight />
          </button>
        </div>
      )}
    </>
  )
}
function Audit({ q, r, stage, disabled, send }: TurnProps & { stage: number }) {
  const order = evidenceOrder(q, stage)
  return (
    <section className="region-audit">
      <Conversation mood="worry" text={q.miss} />
      <p className="region-previous">刚才　{describe(q, r.slots)}</p>
      <h2>{q.ask}</h2>
      <p className="region-tip">
        {q.proof.length === 2 ? '原话和便签各夹一处' : '在原话里夹一处'} · 已夹 {r.proof.length} /{' '}
        {q.proof.length}
      </p>
      <div className="region-options" role="group" aria-label="找回依据">
        {order.map((i) => (
          <button
            key={i}
            disabled={disabled}
            aria-pressed={r.proof.includes(i)}
            data-clip={i}
            onClick={() => void send({ kind: 'quote', index: i })}
          >
            <small>{q.note.includes(q.evidence[i]) ? '便签' : '原话'}</small>
            <span lang="ja">{q.evidence[i]}</span>
            <Paperclip />
          </button>
        ))}
      </div>
      {r.wrong && (
        <p className="region-warning" role="status">
          这几句还对不上。看看说的是谁，条件有没有变，再换一处。
        </p>
      )}
      <button
        className="btn primary region-proof"
        disabled={disabled || r.wrong || r.proof.length !== q.proof.length}
        onClick={() => void send({ kind: 'verify' })}
      >
        核对依据
        <ArrowRight />
      </button>
    </section>
  )
}
const label = (slip: Slip) =>
  independent(slip)
    ? '首听答对'
    : slip.misses
      ? '改过 ' + slip.misses + ' 次'
      : slip.reads
        ? '看过日文'
        : '听过几遍'
function Tickets({
  m,
  s,
  q,
  send,
  disabled,
}: {
  m: Mission
  s: Shift
  q: Round
  send: Send
  disabled: boolean
}) {
  const { go } = useApp()
  const done = s.slips.length === 3
  const original = s.original?.slips ?? s.slips,
    variant = s.original?.branch ?? s.branch
  return (
    <section className="region-result">
      <Conversation mood={s.slips.at(-1)?.misses ? 'relief' : 'happy'} text={q.win} />
      <div className="region-stubs">
        {s.slips.map((mark, i) => {
          const piece = puzzle(m, i, s.branch),
            old = puzzle(m, i, variant)
          return (
            <article key={i}>
              <header>
                <b>{piece.name}</b>
                <span>
                  {s.original ? '重玩 · ' : ''}
                  {label(mark)}
                </span>
              </header>
              <p>{describe(piece, mark.final)}</p>
              <details>
                <summary>对照原话与便签</summary>
                {original[i].misses > 0 && <p>首次提交　{describe(old, original[i].first)}</p>}
                {piece.proof.map((n) => (
                  <p key={n} lang="ja">
                    {piece.evidence[n]}
                  </p>
                ))}
                <p>{piece.explain}</p>
                {s.original && variant !== s.branch && i === 2 && (
                  <p>初次的便签不同。那次完成的是　{describe(old, original[i].final)}</p>
                )}
              </details>
            </article>
          )
        })}
      </div>
      {done ? (
        <>
          <p className="region-stamp">第一次 · 首听答对 {original.filter(independent).length} / 3</p>
          <p>{m.finish}</p>
          <button className="btn primary region-next" onClick={() => go(letterPath(m.day))}>
            {m.day === 100 ? '去教室门口迎新' : '翻开本章来信'}
            <ArrowRight />
          </button>
          <SeasonFork day={m.day} />
          <button
            disabled={disabled}
            className="link region-again"
            onClick={() => void send({ kind: 'replay' })}
          >
            <RotateCcw />
            换一张便签重玩
          </button>
        </>
      ) : (
        <button
          disabled={disabled}
          className="btn primary region-next"
          onClick={() => void send({ kind: 'next' })}
        >
          办下一件
          <ArrowRight />
        </button>
      )}
    </section>
  )
}
