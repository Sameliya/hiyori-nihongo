import { readRecord } from '../lib/domains'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  CornerUpLeft,
  Ear,
  Eye,
  Headphones,
  Paperclip,
  Pause,
  PenLine,
  Phone,
  RotateCcw,
} from 'lucide-react'
import { cx, useApp } from '../lib/app'
import type { Change } from '../lib/profile'
import { catalog, useDuty } from '../lib/resources'
import { region } from '../lib/course'
import { normalize } from '../lib/japanese'
import { play, stop, useAudio } from '../lib/voice'
import { useLocalLessons } from '../adventure/Atlas'
import { journalDay } from '../adventure/route'
import { newSeed } from '../adventure/session'
import { chapterFor, chapterNumber, pageArt } from '../story/chapters'
import { Picture } from '../ui/Loading'
import { AudioButton } from '../ui/AudioButton'
import { KanaPad } from '../ui/KanaPad'
import { Downloads } from '../ui/Downloads'
import { useActionView } from '../ui/useActionView'
import { DutyNav, Roster, Steps, dateLabel, useClockAt } from './Book'
import {
  changeDuty,
  correctProof,
  credit,
  dutyKey,
  dutyPath,
  noteKey,
  order,
  readDuty,
  shiftDue,
  statusOf,
  tapeKey,
  type Assignment,
  type DutyAction,
  type DutyCard,
  type DutyIndex,
  type DutyRecord,
} from './record'

type Link = (typeof catalog.voice.duties)[number]
type Send = (move: DutyAction) => Promise<boolean>
export function Duty({ id }: { id?: string }) {
  const { local, online } = useLocalLessons('duty')
  const link = catalog.voice.duties.find((t) => t.id === id)
  if (!link) return <Roster />
  if (!online && !local)
    return (
      <main className="duty">
        <DutyNav />
        <p role="status">正在翻值班簿…</p>
      </main>
    )
  if (local && !local.has(link.day)) return <Roster unavailable />
  return <Shift key={link.id} link={link} />
}
function Shift({ link }: { link: Link }) {
  const { p, confirm, commit, locked } = useApp()
  const q = useDuty(link.path)
  const raw = readRecord(p, dutyKey(link.id))
  const r = readDuty(raw, q)
  const status = statusOf(r)
  const due = shiftDue(r)
  useClockAt(status === 'waiting' ? due : undefined)
  const stage: DutyIndex = status === 'desk' ? 1 : status === 'later' ? 2 : 0
  const ch = chapterFor(q.day)
  const [busy, wait] = useState(false)
  const [warning, warn] = useState('')
  const saving = useRef(false)
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    return () => stop()
  }, [status])
  const send: Send = async (action) => {
    const audio = action.kind === 'start' || action.kind === 'end'
    if ((saving.current && !audio) || locked) return false
    if (!audio) {
      saving.current = true
      wait(true)
      warn('')
    }
    let accepted = false
    try {
      const apply: Change = (d) => {
        accepted = changeDuty(d, q, stage, raw, action)
      }
      const ok = audio ? await confirm(apply) : commit(apply, dutyKey(q.id))
      if (!audio && ok && !accepted) warn('值班簿刚更新过，再看一眼这一页。')
      return ok && accepted
    } finally {
      if (!audio) {
        saving.current = false
        wait(false)
      }
    }
  }
  const finished = status === 'done' || status === 'waiting'
  return (
    <main className="duty duty-shift">
      <DutyNav />
      <section className="duty-page">
        <header>
          <div className="duty-byline">
            第 {chapterNumber(ch)} 班　{ch.place}
            <span>{region(q.day).level}</span>
          </div>
          <h1>{q.title}</h1>
        </header>
        <Steps stage={status === 'done' ? 3 : finished ? 2 : stage} waiting={status === 'waiting'} />
        {warning && (
          <p className="duty-warn" role="status">
            {warning}
          </p>
        )}
        {!r ? (
          <div className="duty-intro">
            <Picture image={pageArt(q.day)} alt={ch.place + '的值班照片'} />
            <p>{q.lead}</p>
            <button
              className="post-primary"
              disabled={busy || locked}
              onClick={() => void send({ kind: 'begin', seed: newSeed() })}
            >
              <Phone />
              接班
              <ArrowRight />
            </button>
            <small>先听留言，再夹两处依据。想安静练可以看稿，首答会留下记录。隔天有一通新电话。</small>
          </div>
        ) : finished ? (
          <Receipt q={q} r={r} done={status === 'done'} />
        ) : (
          <Work key={stage} q={q} i={stage} r={r} send={send} blocked={busy || locked} />
        )}
      </section>
      {(!r || finished) && (
        <Downloads
          compact
          day={q.day}
          extra={{ file: link.download, action: '存好本班和录音', done: '值班材料已存好' }}
        />
      )}
    </main>
  )
}
function Work({
  q,
  i,
  r,
  send,
  blocked,
}: {
  q: Assignment
  i: DutyIndex
  r: DutyRecord
  send: Send
  blocked: boolean
}) {
  const c = r.cards[i]
  const { p, draft } = useApp()
  const text = (p.drafts[noteKey(q.id)] ?? '').slice(0, 36)
  const audio = useAudio()
  const playing = i !== 1 && audio === tapeKey(q.id, i)
  const message = i === 0 ? q.call : i === 1 ? q.desk : q.later
  const clips = useRef<HTMLElement>(null)
  const picks = useRef<HTMLDivElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const ready = i === 1 || c.heard || c.shown
  const complete = i === 2 ? !!normalize(text) : c.choice != null && (i !== 1 || c.proof.length === 2)
  const bottom = useActionView(
    !c.last && complete && i !== 2 ? String(c.choice) + c.proof.join('.') : false,
  )
  useEffect(() => {
    if (c.last) result.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [!!c.last])
  const toChoices = () => picks.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  return (
    <div className="duty-work">
      <h2>
        {i === 1 ? <Paperclip /> : i === 0 ? <Headphones /> : <Phone />}
        {i === 1 ? q.desk.heading : (i === 0 ? q.call : q.later).from}
      </h2>
      <p className="duty-task">{message.ask}</p>
      {i === 1 ? (
        <section ref={clips} className="duty-document">
          <div className="duty-clipbar">
            <span>
              <Paperclip />
              夹两段依据　{c.proof.length} / 2
            </span>
            <button onClick={toChoices}>
              写便签 <ArrowDown />
            </button>
          </div>
          <div role="group" aria-label="选两条依据">
            {q.desk.lines.map((s, n) => {
              const selected = c.proof.includes(n)
              return (
                <button
                  className="duty-passage"
                  key={n}
                  onClick={() => void send({ kind: 'clip', index: n })}
                  aria-pressed={selected}
                  disabled={blocked || !!c.last || (!selected && c.proof.length === 2)}
                >
                  <span>{selected ? <Paperclip /> : String(n + 1).padStart(2, '0')}</span>
                  <span lang="ja">{s}</span>
                </button>
              )
            })}
          </div>
        </section>
      ) : (
        <Listen q={q} i={i} c={c} send={send} blocked={blocked} playing={playing} />
      )}
      <div ref={picks} className="duty-choices">
        {i === 1 && (
          <div className="duty-selection">
            <b>
              <PenLine />
              交接便签
            </b>
            <button className="link" onClick={() => clips.current?.scrollIntoView({ block: 'start' })}>
              {c.proof.length
                ? '已夹第 ' +
                  [...c.proof]
                    .sort((a, b) => a - b)
                    .map((k) => k + 1)
                    .join('、') +
                  ' 段'
                : '回去夹两段'}
              <CornerUpLeft />
            </button>
          </div>
        )}
        {i === 2 ? (
          <div className="duty-fill">
            <p lang="ja">{q.later.line}</p>
            {!c.last && (
              <>
                <label>
                  <span>填上缺的那一处</span>
                  <input
                    aria-label="交接簿填空"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    lang="ja"
                    maxLength={36}
                    disabled={!ready || blocked || playing}
                    value={text}
                    onChange={(e) => draft(noteKey(q.id), e.currentTarget.value)}
                    placeholder="ひらがな"
                  />
                </label>
                {ready && (
                  <KanaPad
                    value={text}
                    change={(v) => draft(noteKey(q.id), v)}
                    disabled={blocked || playing}
                    limit={36}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <div className="duty-actions" role="group" aria-label="选一种做法">
            {order(r, i).map((v, n) => (
              <button
                key={v}
                aria-pressed={c.choice === v}
                onClick={() => void send({ kind: 'choose', index: v })}
                disabled={blocked || !!c.last || !ready || playing}
              >
                <span>{c.choice === v ? <Check /> : n + 1}</span>
                <span lang="ja">{(i === 0 ? q.call : q.desk).options[v]}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {!c.last ? (
        <div ref={bottom} className="duty-submit">
          {i === 1 && c.proof.length < 2 && (
            <small>还差 {2 - c.proof.length} 段依据。再点一次能取下纸夹。</small>
          )}
          <button
            className="post-primary"
            disabled={blocked || !ready || playing || !complete}
            onClick={() => void send({ kind: 'submit', text })}
          >
            {i === 0 ? '照这个办' : i === 1 ? '交给下一班' : '写进交接簿'}
            <ArrowRight />
          </button>
        </div>
      ) : (
        <div ref={result} className="duty-outcome">
          <Reply q={q} i={i} c={c} />
          {c.last.right ? (
            <button
              className="post-primary"
              disabled={blocked}
              onClick={() => void send({ kind: 'close' })}
            >
              {i === 0 ? '拆开来信' : i === 1 ? '合上交接簿' : '收下回信'} <ArrowRight />
            </button>
          ) : (
            <button
              className="btn secondary"
              disabled={blocked}
              onClick={async () => {
                if (await send({ kind: 'retry' })) window.scrollTo({ top: 0, behavior: 'instant' })
              }}
            >
              <RotateCcw />
              {i === 1 ? '重新核对' : i === 2 ? '再写一次' : '再想想'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Listen({
  q,
  i,
  c,
  send,
  blocked,
  playing,
}: {
  q: Assignment
  i: 0 | 2
  c: DutyCard
  send: Send
  blocked: boolean
  playing: boolean
}) {
  const key = tapeKey(q.id, i)
  const tape = i === 0 ? q.call : q.later
  const [error, report] = useState('')
  function toggle() {
    report('')
    if (playing) {
      stop()
      return
    }
    const token = crypto.randomUUID()
    void play(key, {
      started: () => void send({ kind: 'start', token }),
      end: () => void send({ kind: 'end', token }),
      failed: report,
    })
  }
  return (
    <div className="duty-phone">
      {!c.last && (
        <div className="duty-playback">
          <button className="duty-play" disabled={blocked} onClick={toggle}>
            {playing ? (
              <>
                <Pause />
                停止播放
              </>
            ) : (
              <>
                <Ear />
                {c.plays ? '再听一遍' : '听录音'}
              </>
            )}
          </button>
          {!c.shown && (
            <button
              className="link"
              disabled={blocked}
              onClick={() => {
                stop()
                void send({ kind: 'transcript' })
              }}
            >
              <Eye />
              看原文
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="duty-warn" role="status">
          {error}
        </p>
      )}
      {!c.last && (
        <small role="status">
          {playing
            ? '正在播放…'
            : c.shown
              ? '已看原文，本次记作看稿练习。'
              : !c.heard
                ? c.plays
                  ? '上一遍没有听完。再听一遍，或打开原文。'
                  : '听完可以作答。重听和看稿会单独记录。'
                : c.plays > 1
                  ? '已重听，可以作答。'
                  : '听完了，试试自己作答。'}
        </small>
      )}
      {c.shown && <Transcript tape={tape} />}
    </div>
  )
}
function Transcript({ tape }: { tape: Assignment['later'] | Assignment['call'] }) {
  return (
    <div className="duty-transcript" lang="ja">
      {tape.script.map((line, j) => (
        <p key={j}>{line}</p>
      ))}
    </div>
  )
}
function recordLabel(c: DutyCard, i: number) {
  const f = c.first!
  const mode = i === 1 ? '' : f.alone ? '只听一遍，' : (f.sawText ?? c.shown) ? '看过原文，' : '重听过，'
  return mode + (f.right ? '首答正确' : c.last?.right ? '首答有误，已订正' : '首答有误')
}
function Reply({ q, i, c }: { q: Assignment; i: DutyIndex; c: DutyCard }) {
  const last = c.last!
  const part = i === 0 ? q.call : i === 1 ? q.desk : q.later
  const lines = i === 1 && correctProof(q, last.proof)
  const correct = i === 1 && last.choice === q.desk.correct
  const full = last.right || c.tries > 1
  return (
    <section className={cx('duty-reply', !last.right && 'miss')} role="status">
      <h3>
        {last.right
          ? i === 2
            ? '写好了'
            : '交接无误'
          : i === 1 && correct
            ? '便签对了，再核两处依据'
            : '这一步还要改'}
      </h3>
      {i === 2 ? (
        <p>
          你写了「<span lang="ja">{last.text}</span>」。
          {last.right ? '' : c.tries === 1 ? '留意这一次有哪些条件变了。' : ''}
        </p>
      ) : (
        <p>{(i === 0 ? q.call : q.desk).consequences[last.choice!]}</p>
      )}
      {i === 1 && <p>{lines ? '两处依据都找对了。' : '再确认一下，两段合起来能排除其他做法吗？'}</p>}
      {i !== 1 && <blockquote lang="ja">{(i === 0 ? q.call : q.later).quote}</blockquote>}
      {full && (
        <>
          {i === 2 && <p lang="ja">{q.later.line.replace('＿＿', q.later.accept[0])}</p>}
          {i === 1 && !lines && <p>看第 {q.desk.proof.map((n) => n + 1).join('、')} 段。</p>}
          <p>{part.why}</p>
        </>
      )}
      {i !== 1 && (
        <details>
          <summary>核对完整录音</summary>
          <AudioButton label="听原录音" text={tapeKey(q.id, i)} />
          <Transcript tape={i === 0 ? q.call : q.later} />
        </details>
      )}
      <small>{recordLabel(c, i)}</small>
    </section>
  )
}

function Receipt({ q, r, done }: { q: Assignment; r: DutyRecord; done: boolean }) {
  const { p, go } = useApp()
  const ch = chapterFor(q.day)
  const start = journalDay(p)
  const onward = ch.end < 100 && start === ch.end ? 'journal/' + (ch.end + 1) : 'journal/' + start
  return (
    <section className="duty-receipt">
      <Picture image={pageArt(q.day)} alt={ch.place + '的值班照片'} />
      <h2>{done ? '回电收到了' : '今天交班了'}</h2>
      {done ? (
        <p>{q.end}</p>
      ) : (
        <p className="duty-wait">
          <Clock3 />
          {dateLabel.format(shiftDue(r))} 后，回来听一通新留言，自己写一行。
        </p>
      )}
      <div className="duty-record">
        {r.cards.map(
          (c, i) =>
            c.closed && (
              <details key={i}>
                <summary>
                  <b>{['听留言', '夹证据', '接回电'][i]}</b>
                  <span>
                    {recordLabel(c, i)} {credit(c) ? <Check /> : <ChevronRight />}
                  </span>
                </summary>
                {c.first && !c.first.right && (
                  <p>
                    第一回写的是「
                    <span lang="ja">
                      {i === 2 ? c.first.text : (i === 0 ? q.call : q.desk).options[c.first.choice!]}
                    </span>
                    」
                    {i === 1 ? '，夹了第 ' + c.first.proof.map((n) => n + 1).join('、') + ' 段。' : '。'}
                  </p>
                )}
                {i === 1 ? (
                  <>
                    <p>
                      交班时留下的是「<span lang="ja">{q.desk.options[q.desk.correct]}</span>」。
                    </p>
                    {q.desk.proof.map((n) => (
                      <blockquote key={n} lang="ja">
                        {q.desk.lines[n]}
                      </blockquote>
                    ))}
                  </>
                ) : (
                  <>
                    <p lang="ja">
                      {i === 0
                        ? q.call.options[q.call.correct]
                        : q.later.line.replace('＿＿', c.last!.text)}
                    </p>
                    <AudioButton label="听原录音" text={tapeKey(q.id, i as 0 | 2)} />
                    <Transcript tape={i === 0 ? q.call : q.later} />
                  </>
                )}
                <p>{(i === 0 ? q.call : i === 1 ? q.desk : q.later).why}</p>
              </details>
            ),
        )}
      </div>
      <button className="post-primary" onClick={() => go(onward)}>
        {ch.end < 100 && start === ch.end ? '去下一站' : '回到手帐'}
        <ArrowRight />
      </button>
      <button className="link" onClick={() => go(dutyPath())}>
        换一班 <ChevronRight />
      </button>
      {ch.end >= 61 && (
        <button className="link" onClick={() => go(ch.end >= 86 ? 'trial' : 'press/' + ch.end)}>
          {ch.end >= 86 ? '试一份独立短卷' : '替小报校稿'}
          <ArrowRight />
        </button>
      )}
    </section>
  )
}
