import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
import { play, stop, useAudio } from '../lib/voice'
import { feedback as soundEffect } from '../sound/mix'
import { CastFace, cast, type Actor, type Mood } from '../cast/CastFace'
import { Picture } from '../ui/Loading'
import {
  type Board,
  type Kind,
  type End,
  sequence,
  isEnd,
  discrepancy,
  changeTotal,
  timeText,
  table,
  alreadyServed,
  tender,
  leadMinutes,
} from './rules'
import { type Attempt, type Shift, type Receipt } from './schema'
import {
  type Action,
  currentShift,
  commitFinale,
  canWork,
  canCheck,
  independent,
  finaleStatus,
} from './engine'
import { story, chapters, feedback } from './story'
import { Workbench } from './Table'
import './finale.css'

export { finaleStatus } from './engine'
export const finalePath = (day: number) => 'finale/' + day
type Send = (action: Action, version?: number) => Promise<boolean>

export function FinaleLink({ day }: { day: number }) {
  const { p, go } = useApp()
  if (!isEnd(day)) return null
  const chapter = chapters[day],
    status = finaleStatus(p, day)
  const completed = status.stage === 3
  return (
    <button className="finale-link" onClick={() => go(finalePath(day))}>
      <span className="finale-tag" aria-hidden="true">
        {status.completed ? '済' : day === 7 ? '屋台' : '旅舍'}
      </span>
      <span>
        <b>{chapter.title}</b>
        <small>
          {completed
            ? '初次一听就对 ' + status.cleared + ' / 3'
            : status.started
              ? '接着办 · 已完成 ' + status.stage + ' / 3'
              : chapter.start}
        </small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function FinalePage({ day }: { day: number }) {
  const { go } = useApp()
  if (!isEnd(day))
    return (
      <main className="finale">
        <h1>找不到这张交接单</h1>
        <button className="link" onClick={() => go('journal')}>
          回到手帐
        </button>
      </main>
    )
  return <Counter day={day} key={day} />
}
function Counter({ day }: { day: End }) {
  const { p, go, confirm, locked } = useApp()
  const [busy, wait] = useState(false)
  const [warning, warn] = useState('')
  const saving = useRef(false)
  const s = currentShift(p, day)
  const chapter = chapters[day]
  const stage = s.receipts.length
  const current = s.current
  const kind = sequence[day][stage - (current ? 0 : 1)]
  const send: Send = async (action, version = s.version) => {
    if (saving.current || locked) return false
    saving.current = true
    wait(true)
    warn('')
    let accepted = false
    try {
      const ok = await confirm((d) => {
        accepted = commitFinale(d, day, version, action)
      })
      if (!ok) warn('还没存好，先留在这页。')
      else if (!accepted) warn('单子有变动，请按新一页再试。')
      else if (current && action.kind === 'check') {
        const conflict = discrepancy(kind, current.board, s.seed)
        soundEffect(
          conflict !== null ? 'erase' : stage === sequence[day].length - 1 ? 'arrival' : 'stamp',
        )
      } else if (current && action.kind === 'proof') {
        soundEffect(discrepancy(kind, current.board, s.seed) === action.index ? 'check' : 'erase')
      }
      return ok && accepted
    } finally {
      saving.current = false
      wait(false)
    }
  }
  const view = current ? (current.checking ? 'check' : 'work') : 'receipt'
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.focus({ preventScroll: true })
    return () => stop()
  }, [stage, view])
  return (
    <main className={cx('finale', day === 7 ? 'final-hakata' : 'final-unzen')}>
      <nav className="final-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          {chapter.place}手帐
        </button>
        <span>{chapter.title}</span>
      </nav>
      <section className="final-sheet">
        <header className="final-head">
          <h1 tabIndex={-1} ref={heading}>
            {!current && stage === 3 ? chapter.mark : story[kind].title}
          </h1>
          <span className="final-progress" aria-label={'完成 ' + stage + ' 件，共 3 件'} role="group">
            {sequence[day].map((key, i) => (
              <span key={key} className={cx(i < stage && 'done', i === stage && !!current && 'now')}>
                {i < stage ? <Check /> : i + 1}
              </span>
            ))}
          </span>
        </header>
        {warning && (
          <p className="final-warning" role="status">
            {warning}
          </p>
        )}
        {current ? (
          <Scene
            key={kind}
            day={day}
            kind={kind}
            seed={s.seed}
            current={current}
            walk={s.walk}
            send={send}
            version={s.version}
            disabled={busy || locked}
            rehearsing={!!s.original}
          />
        ) : (
          <ReceiptPage day={day} shift={s} kind={kind} send={send} disabled={busy || locked} />
        )}
      </section>
    </main>
  )
}

function Speech({ actor, mood, children }: { actor: Actor; mood: Mood; children: React.ReactNode }) {
  return (
    <div className="final-speech">
      <CastFace actor={actor} mood={mood} size={80} />
      <div>
        <b>{cast[actor]}</b>
        <p>{children}</p>
      </div>
    </div>
  )
}

function Scene({
  day,
  kind,
  current: r,
  walk,
  seed,
  send,
  version,
  disabled,
  rehearsing,
}: {
  day: End
  kind: Kind
  current: Attempt
  walk?: Shift['walk']
  seed: number
  version: number
  send: Send
  disabled: boolean
  rehearsing: boolean
}) {
  const { p } = useApp()
  const script = story[kind]
  const active = useAudio()
  const [line, setLine] = useState(-1)
  const [failed, showFailure] = useState('')
  const [show, read] = useState(r.text)
  const playing = line >= 0 && active === script.clips[line]?.jp
  const generation = useRef(0)
  const interrupted = useRef<number | undefined>(undefined)
  const boardRef = useRef<HTMLDivElement>(null)
  const workspace = canWork(r)
  const doneHakata = day === 11 && kind === 'sort' && finaleStatus(p, 7).completed
  const firstDinner = doneHakata && p.finale?.['7']
  const souvenir = firstDinner ? alreadyServed(firstDinner.original?.seed ?? firstDinner.seed) : undefined
  function cancel() {
    generation.current++
    interrupted.current = undefined
    stop()
    setLine(-1)
  }
  useEffect(
    () => () => {
      generation.current++
      stop()
    },
    [],
  )
  useEffect(() => {
    if (interrupted.current !== undefined && version > interrupted.current) cancel()
  }, [version])
  async function listen() {
    if (playing) {
      cancel()
      return
    }
    showFailure('')
    const origin = location.hash
    const id = ++generation.current,
      token = version + 1
    if (!(await send({ kind: 'listen' })) || generation.current !== id || origin !== location.hash) return
    interrupted.current = token
    function cue(i: number) {
      if (generation.current !== id || origin !== location.hash) return
      if (i === script.clips.length) {
        setLine(-1)
        interrupted.current = undefined
        void send({ kind: 'heard', token }, token)
        return
      }
      setLine(i)
      void play(script.clips[i].jp, {
        end: () => cue(i + 1),
        failed: (message) => {
          if (generation.current !== id || origin !== location.hash) return
          interrupted.current = undefined
          setLine(-1)
          showFailure(message)
        },
      })
    }
    cue(0)
  }
  async function text() {
    if (playing) cancel()
    if (show) {
      read(false)
      return
    }
    if (r.text || (await send({ kind: 'text' }))) read(true)
  }
  function toTable() {
    read(false)
    requestAnimationFrame(() => boardRef.current?.scrollIntoView({ block: 'start' }))
  }
  if (r.checking)
    return (
      <Audit
        kind={kind}
        board={r.board}
        seed={seed}
        disabled={disabled}
        send={send}
        selected={r.wrongLine}
      />
    )
  const previous = r.rejected ? discrepancy(kind, r.rejected, seed) : null
  return (
    <>
      {!workspace && (
        <div className="final-view">
          <Picture image={script.image} alt="" />
        </div>
      )}
      <Speech actor={script.actor} mood={playing ? 'listen' : r.misses ? 'relief' : 'normal'}>
        {kind === 'time' && walk
          ? (walk === 'trail'
              ? '林想沿着你圈的小路走，再到车站。'
              : '你印的题签已经挂好了，林直接去车站。') + '喝茶和看夜景都要提前敲门，替我拨好钟。'
          : script.prompt}
      </Speech>
      {!workspace && souvenir !== undefined && (
        <p className="final-memory">林说，博多那晚，你替他补送过{souvenir ? '一碗面' : '一盘饺子'}。</p>
      )}
      <div className="final-sources">
        <button className="final-play" disabled={disabled && !playing} onClick={() => void listen()}>
          {playing ? <Square /> : <Ear />}
          {playing
            ? '停止 · ' + (line + 1) + ' / ' + script.clips.length
            : r.listens
              ? '再听一遍'
              : script.listen}
        </button>
        <button
          className="final-read"
          onClick={() => void text()}
          disabled={disabled}
          aria-expanded={show}
        >
          <Subtitles />
          {show ? '收起日文' : '看日文'}
        </button>
      </div>
      {failed && (
        <p className="final-warning" role="status">
          {failed}
        </p>
      )}
      {show && (
        <div className="final-script">
          {script.clips.map(({ from, jp }, i) => (
            <p key={i}>
              <small>{from}</small>
              <span lang="ja">{jp}</span>
            </p>
          ))}
          <button onClick={toTable} className="link">
            回到{day === 7 ? '摊前' : '柜台'}
            <ArrowRight />
          </button>
        </div>
      )}
      {!workspace ? (
        <p className="final-instruction">
          {rehearsing
            ? '重玩只练这一趟，第一次的记录还在。'
            : '听完一遍就摆对，能盖一枚首听印。随时可以看日文，照样能过关。'}
        </p>
      ) : (
        <div ref={boardRef} className="final-work">
          {previous !== null && r.rejected && (
            <p className="final-fact" role="status">
              <Paperclip />
              {feedback(kind, previous, r.rejected, seed).fact}
            </p>
          )}
          <Workbench
            kind={kind}
            seed={seed}
            board={r.board}
            version={version}
            disabled={disabled || playing}
            send={send}
          />
          <button
            className="final-primary final-submit"
            disabled={disabled || playing || !canCheck(r)}
            onClick={() => void send({ kind: 'check' })}
          >
            {script.action}
            <ArrowRight />
          </button>
        </div>
      )}
    </>
  )
}

function Audit({
  kind,
  board,
  seed,
  disabled,
  send,
  selected,
}: {
  kind: Kind
  board: Board
  seed: number
  disabled: boolean
  send: Send
  selected?: number
}) {
  const script = story[kind]
  const fault = discrepancy(kind, board, seed)!
  const clue = feedback(kind, fault, board, seed)
  return (
    <div className="final-audit">
      <Speech actor={script.actor} mood="worry">
        {clue.miss}
      </Speech>
      <p className="final-summary">刚才　{receiptLine(kind, board, seed)}</p>
      <h2>
        <Paperclip />
        {clue.ask}
      </h2>
      {selected !== undefined && (
        <p className="final-warning" role="status">
          {script.evidence[selected].fact}
        </p>
      )}
      <div className="final-lines" aria-label="夹住原话" role="group">
        {script.evidence.map(({ jp }, i) => (
          <button
            lang="ja"
            key={jp}
            aria-pressed={i === selected}
            disabled={disabled}
            onClick={() => void send({ kind: 'proof', index: i })}
          >
            <Paperclip />
            {jp}
          </button>
        ))}
      </div>
    </div>
  )
}

function receiptLine(kind: Kind, b: Board, seed: number) {
  if (kind === 'cash') return '实收 ' + tender(seed) + '，找零 ' + changeTotal(b) + ' 円'
  const { targets, pieces } = table[kind]
  return b
    .map((row, i) => {
      if (kind === 'time') return targets[i] + ' ' + timeText(row[0])
      return (targets.length === 1 ? '' : targets[i] + ' ') + row.map((id) => pieces[id]).join('、')
    })
    .join(' · ')
}
function summary(r: Receipt) {
  return independent(r)
    ? '首听答对'
    : r.misses
      ? '改过 ' + r.misses + ' 次'
      : r.text
        ? '看过日文'
        : '听过几遍'
}

function ReceiptPage({
  day,
  shift: s,
  kind,
  send,
  disabled,
}: {
  day: End
  shift: Shift
  kind: Kind
  send: Send
  disabled: boolean
}) {
  const { go } = useApp()
  const i = s.receipts.length - 1
  const complete = i === 2
  const chapter = chapters[day]
  const actor = story[kind].actor
  const original = s.original?.receipts ?? s.receipts
  const marks = original.filter(independent).length
  const last = s.receipts[i]
  return (
    <div className="final-receipt">
      <Speech actor={actor} mood={last.misses ? 'relief' : 'happy'}>
        {story[kind].after}
      </Speech>
      <div className="final-tickets">
        {s.receipts.map((r, index) => {
          const step = sequence[day][index]
          const first = original[index]
          const initialSeed = s.original?.seed ?? s.seed
          const missed = discrepancy(step, first.first, initialSeed)
          const reminder = missed === null ? null : feedback(step, missed, first.first, initialSeed)
          return (
            <article key={step}>
              <header>
                <b>{story[step].title}</b>
                <span className={cx('final-proof', !s.original && independent(r) && 'heard')}>
                  {s.original && independent(r) ? '重玩答对' : summary(r)}
                </span>
              </header>
              <p>{receiptLine(step, r.final, s.seed)}</p>
              {step === 'cash' && <small>两份面加一盘饺子，一共 1,300 円。</small>}
              {step === 'time' && <small>两次都提前 {leadMinutes(s.seed)} 分钟出门。</small>}
              {reminder && (
                <details className="final-retrace">
                  <summary>第一次错在哪儿</summary>
                  <p>第一次　{receiptLine(step, first.first, initialSeed)}</p>
                  <p lang="ja">{reminder.jp}</p>
                  <p>{reminder.fact}</p>
                  <p>改好后　{receiptLine(step, first.final, initialSeed)}</p>
                </details>
              )}
            </article>
          )
        })}
      </div>
      {complete ? (
        <>
          <p className="final-count">
            第一次 · 首听答对 {marks} / 3{s.original ? '　重玩不改首答' : ''}
          </p>
          <p className="final-ending">{chapter.finish}</p>
          <button className="final-primary" onClick={() => go('letters/' + day)}>
            翻开本章来信
            <ArrowRight />
          </button>
          <button
            className="final-again"
            disabled={disabled}
            onClick={() => void send({ kind: 'retry' })}
          >
            <RotateCcw />
            再来一趟
          </button>
        </>
      ) : (
        <button className="final-primary" disabled={disabled} onClick={() => void send({ kind: 'next' })}>
          {day === 7 ? '接下一桌' : '办下一件'}
          <ArrowRight />
        </button>
      )}
    </div>
  )
}
