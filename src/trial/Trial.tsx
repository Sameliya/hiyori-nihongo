import { readRecord } from '../lib/domains'
import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  CircleHelp,
  Clock,
  Flag,
  Headphones,
  List,
  RotateCcw,
  Square,
} from 'lucide-react'
import { cx, mmss, useApp } from '../lib/app'
import { catalog, usePacket } from '../lib/resources'
import { play, stop, useAudio } from '../lib/voice'
import { Modal } from '../ui/Modal'
import { AudioButton } from '../ui/AudioButton'
import { Downloads } from '../ui/Downloads'
import { newSeed } from '../adventure/session'
import {
  assisted,
  changeTrial,
  duration,
  listeningCounts,
  oneListen,
  order,
  questions,
  readTrial,
  score,
  tapeKey,
  totalCount,
  trialCheck,
  trialKey,
  writtenCount,
  type Decision,
  type Document,
  type Round,
  type Trial as Paper,
} from './engine'
import type { Packet } from '../../content/trial/types'
import { repairCounts, repairKey, repairPath, repairSession, repairSummary } from './repair'
import { RepairPage } from './RepairPage'
import './trial.css'

const sections = ['语言知识', '阅读', '独立听答']
const totals = [8, 6, 6]
const date = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
type Send = (action: Decision) => Promise<boolean>

export function Trial({ id }: { id?: string }) {
  const repair = catalog.trials.find((a) => repairPath(a.id) === 'trial/' + id)
  if (repair) return <RepairPage path={repair.path} key={id} />
  const entry = catalog.trials.find((a) => a.id === id)
  if (!entry) return <TrialList />
  return <TestPacket entry={entry} key={id} />
}

function Results({ rounds, hits }: { rounds: Round[]; hits: number[] }) {
  const counts = listeningCounts(rounds)
  return (
    <>
      <p className="trial-independent">
        听一遍、没看原文就答对 {hits[2]} / {6 * rounds.length} 题
      </p>
      <div className="trial-sums">
        {sections.map((name, i) => (
          <div key={name}>
            <small>{name}</small>
            <strong>
              {hits[i]} / {totals[i] * rounds.length}
            </strong>
            <progress aria-label={name + '答对'} max={totals[i] * rounds.length} value={hits[i]} />
          </div>
        ))}
      </div>
      <details className="trial-method">
        <summary>
          听一遍 {counts.once} · 重听 {counts.replay} · 看稿 {counts.transcript} · 未答 {counts.blank}
        </summary>
        <small>听力每题只归一类。没选答案计未答，重听后看过文字稿计看稿。</small>
      </details>
    </>
  )
}

function TrialList() {
  const { p, go } = useApp()
  const entries = catalog.trials.map((t) => ({ ...t, record: readTrial(readRecord(p, trialKey(t.id))) }))
  const fresh = entries.filter((e) => e.record === undefined).length
  const taken = entries.flatMap((e) =>
    e.record?.firstStats && e.record.first ? [{ ...e.record.firstStats, round: e.record.first }] : [],
  )
  const sums = totals.map((_, i) =>
    taken.reduce((n, t) => n + (i === 2 ? t.independent : t.sections[i]), 0),
  )
  const oldest = Math.min(...taken.map((e) => e.round.ended!))
  const newest = Math.max(...taken.map((e) => e.round.begin))
  const pending = entries
    .filter((e) => e.record?.current.phase === 'result')
    .map((e) => ({ ...e, remaining: repairSummary(p, e.id)?.pending ?? 0 }))
    .find((e) => e.remaining > 0)
  const sorted = [...entries].sort((a, b) => {
    const rank = (v: typeof a) =>
      v.record === undefined ? 1 : !v.record || v.record.current.phase === 'result' ? 2 : 0
    return rank(a) - rank(b)
  })
  return (
    <main className="trial narrow stack">
      <nav className="post-nav">
        <button onClick={() => go('exam')}>
          <ArrowLeft />
          全部试卷
        </button>
        <button onClick={() => go('advanced')}>
          N1 词汇加练 <ChevronRight />
        </button>
      </nav>
      <header>
        <h1>N1 独立短卷</h1>
        <p>还有 {fresh} 套新题。每套笔试 18 分钟，另有 6 段听力。首次成绩单独保存。</p>
      </header>
      {taken.length > 0 && (
        <section className="trial-recap">
          <h2>初次作答 · {taken.length} 套</h2>
          <Results rounds={taken.map((t) => t.round)} hits={sums} />
          <small>
            {newest - oldest < 86400000
              ? '暂时没有相隔 24 小时的两套记录。'
              : '这些记录来自不同日期的首答。'}
            重做不会改写这组数字。
          </small>
        </section>
      )}
      {pending && (
        <button className="btn secondary" onClick={() => go(repairPath(pending.id))}>
          订正《{pending.name}》· 还剩 {pending.remaining} 题 <ChevronRight />
        </button>
      )}
      <section className="trial-shelf">
        {sorted.map((t) => {
          const state = t.record
          return (
            <button
              key={t.id}
              className="trial-entry"
              disabled={state === null}
              onClick={() => go('trial/' + t.id)}
            >
              <span className="trial-no">{String(entries.indexOf(t) + 1).padStart(2, '0')}</span>
              <span>
                <strong>{t.name}</strong>
                <small>
                  {state === null
                    ? '进度受损，请恢复备份'
                    : !state
                      ? '新材料 · 20 题'
                      : state.current.phase === 'result'
                        ? '已交卷 ' + state.rounds + ' 次 · ' + date.format(state.current.ended)
                        : (state.first ? '重练' : '初次') +
                          ' · 已答 ' +
                          state.current.marks.filter((v) => v >= 0).length +
                          ' / 20'}
                </small>
              </span>
              <span>
                {state === null
                  ? ''
                  : !state
                    ? '说明'
                    : state.current.phase === 'result'
                      ? '回顾'
                      : '继续'}
                <ChevronRight size={15} />
              </span>
            </button>
          )
        })}
      </section>
      <p className="small muted">成绩取自每套短卷首次交卷。原创练习不能换算成正式考试分数。</p>
      <button className="link" onClick={() => go('readiness')}>
        N1 阶段报告 <ChevronRight />
      </button>
    </main>
  )
}

function TestPacket({ entry }: { entry: (typeof catalog.trials)[number] }) {
  const packet = usePacket(entry.path)
  const offline = (
    <Downloads
      day={100}
      compact
      extra={{ file: entry.download, action: '保存本卷和录音', done: '本卷和录音已存好' }}
    />
  )
  const { p, go, locked, confirm } = useApp()
  const raw = readRecord(p, trialKey(packet.id))
  const state = useMemo(() => readTrial(raw), [raw])
  const [busy, wait] = useState(false)
  const [notice, write] = useState('')
  const [panel, show] = useState<'list' | 'submit' | 'replay' | null>(null)
  const qs = useMemo(() => questions(packet), [packet])
  const phase = state?.current.phase
  const run = state?.current
  const sending = useRef(false)
  const send: Send = async (action) => {
    if (sending.current || locked) return false
    sending.current = true
    wait(true)
    let changed = false
    const saved = await confirm((s) => {
      changed = changeTrial(s, packet, raw, action)
    })
    wait(false)
    sending.current = false
    if (saved && !changed) write('这份答卷已经更新，请按当前进度继续。')
    else write('')
    return saved && changed
  }
  useEffect(() => {
    show(null)
    window.scrollTo({ top: 0, behavior: 'instant' })
    return stop
  }, [phase, run?.index])
  function depart() {
    stop()
    go('trial')
  }
  const blocked = locked || busy
  const start = () => void send({ type: 'start', seed: newSeed() })
  const writing = phase === 'writing'
  const missing = (
    run?.marks.slice(writing ? 0 : writtenCount, writing ? writtenCount : totalCount) ?? []
  ).filter((n) => n < 0).length
  return (
    <main className="trial narrow stack">
      <nav className="post-nav">
        <button onClick={depart}>
          <ArrowLeft />
          {run && phase !== 'result' ? '保存并返回' : '全部短卷'}
        </button>
        {run && writing ? (
          <Timer send={send} last={run.begin + duration} />
        ) : (
          <span>N1 · {packet.name}</span>
        )}
      </nav>
      {notice && (
        <p className="warning" role="alert">
          {notice}
        </p>
      )}
      {state === null ? (
        <p role="alert">这份答卷的记录已损坏，请从备份恢复。原记录已保留。</p>
      ) : !state ? (
        <section className="trial-sheet stack">
          <h1>{packet.name}</h1>
          <p>独立短卷共 20 题。交卷后才出现答案和解析，第一次的结果会单独保留。</p>
          <div className="trial-part">
            <Clock />
            <div>
              <h2>笔试 · 18 分钟</h2>
              <p>8 道语言知识，6 道阅读。可以标记、返回修改。离开后继续计时，到时收卷。</p>
            </div>
          </div>
          <div className="trial-part">
            <Headphones />
            <div>
              <h2>听力 · 6 段录音</h2>
              <p>笔试结束后可休息。听力按自己的节奏进行。重听或查看原文会标记为使用辅助。</p>
            </div>
          </div>
          <button className="btn primary" disabled={blocked} onClick={start}>
            开始第一次作答 <ArrowRight />
          </button>
          {offline}
          <p className="small muted">含试音和六段分角色合成录音。离线也能交卷和订正。</p>
        </section>
      ) : phase === 'pause' ? (
        <section className="trial-sheet stack">
          <h1>{run!.timedOut ? '笔试时间到' : '笔试已交卷'}</h1>
          <p>
            笔试已答 {run!.marks.slice(0, writtenCount).filter((n) => n >= 0).length} / {writtenCount}{' '}
            题。接下来是听力，可以先休息。
          </p>
          <h2>先试一下声音</h2>
          <p>下面是课内例句。正式开始后，短答题的四个选项也会在录音里读出。</p>
          <AudioButton text={trialCheck} label="试音" />
          {offline}
          <button
            className="btn primary"
            disabled={blocked}
            onClick={() => void send({ type: 'listen' })}
          >
            开始听力 <Headphones />
          </button>
        </section>
      ) : phase === 'result' ? (
        <TrialResult packet={packet} qs={qs} state={state} again={() => show('replay')} />
      ) : (
        <Answer
          key={state.current.index}
          packet={packet}
          r={state.current}
          qs={qs}
          send={send}
          blocked={blocked}
          panel={show}
        />
      )}
      {panel === 'list' && run && (
        <Modal title="答题进度" onClose={() => show(null)}>
          <p>有底色的是已答题，旗子是留待检查的题。</p>
          <div className="trial-numbers">
            {run.marks.map(
              (v, i) =>
                i < writtenCount === writing && (
                  <button
                    key={i}
                    className={cx(v >= 0 && 'marked')}
                    aria-current={run.index === i ? 'step' : undefined}
                    aria-label={
                      '第 ' +
                      (i + 1) +
                      ' 题，' +
                      (v >= 0 ? '已答' : '未答') +
                      (run.flags[i] ? '，已标记' : '')
                    }
                    onClick={() => {
                      if (i !== run.index) void send({ type: 'move', value: i })
                      show(null)
                    }}
                  >
                    {i + 1}
                    {run.flags[i] && <Flag size={12} />}
                  </button>
                ),
            )}
          </div>
        </Modal>
      )}
      {panel === 'submit' && run && (writing || phase === 'listening') && (
        <Modal small title={writing ? '结束笔试' : '提交短卷'} onClose={() => show(null)}>
          <div className="stack">
            <p>
              {missing ? '有 ' + missing + ' 题没答，留空按未答记录。' : '这个部分已经全部作答。'}
              {writing ? '交卷后不能再改笔试。' : '提交后查看本次结果与解析。'}
            </p>
            <div className="row wrap split">
              <button className="btn secondary" onClick={() => show(null)}>
                回去检查
              </button>
              <button
                className="btn primary"
                disabled={blocked}
                onClick={() => void send({ type: writing ? 'submit' : 'finish' })}
              >
                确认提交
              </button>
            </div>
          </div>
        </Modal>
      )}
      {panel === 'replay' && phase === 'result' && (
        <Modal small title="再做这份短卷" onClose={() => show(null)}>
          <div className="stack">
            <p>开始后重新计时。保留初次答卷和交卷次数，最近一次答卷会随新一轮更新。</p>
            <div className="row split">
              <button className="link" onClick={() => show(null)}>
                取消
              </button>
              <button className="btn primary" disabled={blocked} onClick={start}>
                开始重练
              </button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  )
}

function Timer({ send, last }: { send: Send; last: number }) {
  const [now, setNow] = useState(Date.now)
  const current = useRef(send)
  current.current = send
  useEffect(() => {
    const update = () => {
      const time = Date.now()
      setNow(time)
      if (time >= last) void current.current({ type: 'expire' })
    }
    update()
    const timer = window.setInterval(update, 500)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [last])
  return (
    <span className={cx('trial-clock', last - now < 60000 && 'warning')} role="timer">
      <Clock size={16} />
      笔试剩余 {mmss(last - now)}
    </span>
  )
}

function Answer({
  packet,
  r,
  qs,
  blocked,
  send,
  panel,
}: {
  packet: Packet
  r: Round
  qs: Document[]
  blocked: boolean
  send: Send
  panel: (name: 'list' | 'submit') => void
}) {
  const i = r.index,
    q = qs[i]
  const listening = i >= writtenCount
  const n = i - writtenCount
  const end = listening ? totalCount : writtenCount
  const from = listening ? writtenCount : 0
  const chosen = r.marks[i]
  const sequence = order(q, r.seed, i)
  const current = useAudio()
  const shot = tapeKey(packet.id, n)
  const [error, warn] = useState('')
  const playing = current === shot
  const enabled = !listening || r.heard[n] || r.shown[n]
  const aided = listening && assisted(r, n)
  const short = q.kind === '応答' && !r.shown[n]
  const ref = useRef(send)
  const mark = useRef<Promise<boolean> | undefined>(undefined)
  useLayoutEffect(() => {
    ref.current = send
  })
  const prompt = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    prompt.current?.focus({ preventScroll: true })
  }, [])
  function hear() {
    if (playing) {
      stop()
      return
    }
    warn('')
    void play(shot, {
      started: () => {
        mark.current = ref.current({ type: 'play' })
        void mark.current.then((saved) => {
          if (!saved) stop()
        })
      },
      end: () =>
        void mark.current?.then((ok) => {
          if (ok && !r.heard[n]) void ref.current({ type: 'ended' })
        }),
      failed: warn,
    })
  }
  function move(value: number) {
    stop()
    void send({ type: 'move', value })
  }
  return (
    <>
      <div className="trial-row">
        <button
          className="link"
          disabled={blocked}
          onClick={() => {
            stop()
            panel('list')
          }}
        >
          <List />
          {q.part} · 第 {i + 1} / {totalCount} 题
        </button>
        {!listening && (
          <button
            className="link"
            disabled={blocked}
            aria-pressed={r.flags[i]}
            onClick={() => void send({ type: 'flag' })}
          >
            <Flag size={17} />
            {r.flags[i] ? '取消标记' : '标记'}
          </button>
        )}
      </div>
      <section className="trial-sheet stack">
        <h2 ref={prompt} tabIndex={-1}>
          {listening ? '听力 · ' + (n + 1) + ' / 6' : '第 ' + (i + 1) + ' 题'}　
          <span lang="ja">{q.kind}</span>
        </h2>
        {q.passage && (
          <div lang="ja" className="trial-passage">
            {q.passage}
          </div>
        )}
        {listening && (
          <>
            <button className="btn primary" disabled={blocked} onClick={hear}>
              {playing ? <Square /> : <Headphones />}
              {playing ? '停止播放' : r.played[n] ? '重听录音' : '听录音'}
            </button>
            {error && (
              <p className="warning" role="alert">
                {error}
              </p>
            )}
            <p className="small muted" role="status">
              {aided
                ? '本题已使用辅助。'
                : r.played[n] && !r.heard[n] && !playing
                  ? '上次没有听完。再次播放会记作重听。'
                  : r.heard[n]
                    ? '已完整听过一遍。重听会记录为辅助。'
                    : short
                      ? '录音包含四句回答。听完后按听到的顺序选编号。'
                      : '选项可以先看，听完问题再作答。'}
            </p>
            {r.shown[n] ? (
              <Transcript q={q} />
            ) : (
              <button
                className="link trial-aid"
                onClick={() => {
                  stop()
                  void send({ type: 'read' })
                }}
                disabled={blocked}
              >
                <CircleHelp /> 看文字稿 · 记作辅助
              </button>
            )}
          </>
        )}
        {(!listening || r.shown[n]) && (
          <p lang="ja" className="trial-ask">
            {q.ask}
          </p>
        )}
        <div className={cx('trial-options', short && 'number-only')} role="group" aria-label="本题选项">
          {sequence.map((value, pos) => (
            <button
              key={value}
              lang="ja"
              disabled={blocked || !enabled || playing}
              aria-pressed={chosen === value}
              onClick={() => void send({ type: 'pick', value })}
            >
              <span>{pos + 1}</span>
              {!short && <span>{q.options[value]}</span>}
            </button>
          ))}
        </div>
      </section>
      <div className="trial-controls">
        <button className="link" disabled={blocked || i === from} onClick={() => move(i - 1)}>
          <ArrowLeft />
          上一题
        </button>
        {i + 1 === end ? (
          <button
            className="btn primary"
            disabled={blocked}
            onClick={() => {
              stop()
              panel('submit')
            }}
          >
            {listening ? '提交短卷' : '结束笔试'}
            <Check />
          </button>
        ) : (
          <button className="btn primary" disabled={blocked} onClick={() => move(i + 1)}>
            {chosen < 0 ? '先跳过' : '下一题'}
            <ArrowRight />
          </button>
        )}
      </div>
      {i + 1 < end && (
        <button
          className="link trial-finish"
          disabled={blocked}
          onClick={() => {
            stop()
            panel('submit')
          }}
        >
          {listening ? '提交短卷' : '结束笔试'}
        </button>
      )}
    </>
  )
}

function Transcript({ q }: { q: Document }) {
  if (!q.tape) return null
  return (
    <div lang="ja" className="trial-passage">
      {q.tape.script.map(([role, line], i) => (
        <p key={i}>
          {role !== 'narrator' && <b>{role}　</b>}
          {line}
        </p>
      ))}
    </div>
  )
}

function TrialResult({
  packet,
  qs,
  state,
  again,
}: {
  packet: Packet
  qs: Document[]
  state: Paper
  again: () => void
}) {
  const { p, save, open, go } = useApp()
  const [first, choose] = useState(false)
  const r = first ? state.first! : state.current
  const { checks, sections: results, independent, total, answered } = score(qs, r)
  const drill = repairSession(state, qs, readRecord(p, repairKey(packet.id)))
  const repair = drill && repairCounts(drill)
  const [analysis, display] = useState(false)
  const [focus, read] = useState(Math.max(0, checks.indexOf(false)))
  const [missesOnly, filter] = useState(total < qs.length)
  const visible = qs.flatMap((_, i) => (!missesOnly || !checks[i] ? [i] : []))
  const index = visible.includes(focus) ? focus : (visible[0] ?? 0)
  const q = qs[index]
  const chosen = r.marks[index]
  const source = q.tape ? tapeKey(packet.id, q.group) : ''
  const id = 'passage:trial:' + packet.id + '-' + index
  const selected = useRef<HTMLElement>(null)
  const step = (which: number) => {
    stop()
    read(which)
    selected.current?.scrollIntoView({ block: 'start' })
  }
  const bookmark = () => {
    if (p.items[id]) {
      open('收藏')
      return
    }
    const front = q.passage || q.tape!.script.map(([, s]) => s).join('\n')
    const back = q.ask + '\n' + q.options[q.correct] + '\n' + q.why
    const item = { id, day: 100, front, back, audio: source, kind: '摘抄' as const }
    save(item, {
      ...item,
      skill: q.tape
        ? '听力'
        : q.part === '阅读'
          ? '阅读'
          : q.kind === '文法' || q.kind === '文脈'
            ? '语法'
            : '词汇',
    })
  }
  return (
    <>
      <header>
        <p className="letter-meta">
          {state.rounds === 1 || first ? '第一次交卷' : '第 ' + state.rounds + ' 次交卷'} · {packet.name}
        </p>
        <h1>
          答对 {total} / {totalCount} 题
        </h1>
        <p>
          已答 {answered} / {totalCount} · 借助提示答对 {results[2] - independent} 题
        </p>
        {state.rounds > 1 && (
          <button
            className="link"
            onClick={() => {
              stop()
              choose(!first)
              display(false)
              filter(false)
              read(0)
            }}
          >
            {first ? '查看本次' : '查看第一次'}
          </button>
        )}
      </header>
      <section className="trial-recap stack" aria-label="短卷分项">
        <Results rounds={[r]} hits={[results[0], results[1], independent]} />
        <small>
          笔试 {mmss(r.writtenAt! - r.begin)}
          {r.timedOut ? '（到时交卷）' : ''} · 不换算正式考试分数
        </small>
        {repair &&
          (repair.pending ? (
            <>
              <button className="btn primary" onClick={() => go(repairPath(packet.id))}>
                首卷订正 · 还剩 {repair.pending} 题 <ArrowRight />
              </button>
              <small>每组最多 3 题，重练首卷中答错、漏答或用过辅助的题。</small>
            </>
          ) : (
            <p className="good">首卷 {repair.fixed} 题已订正</p>
          ))}
        {repair === null && <p className="warning">订正进度无法读取，原记录已保留。</p>}
        <div className="row wrap split">
          <button className="link" onClick={() => go('trial')}>
            查看其他短卷 <ChevronRight />
          </button>
          <button className="link" onClick={again}>
            <RotateCcw />
            再做一次
          </button>
        </div>
      </section>
      <button
        className="btn secondary"
        aria-expanded={analysis}
        onClick={() => {
          stop()
          display(!analysis)
        }}
      >
        {analysis ? '收起解析' : '查看答案与解析'}
      </button>
      {analysis && (
        <>
          <div className="row split wrap">
            <h2>答案与原文</h2>
            <button
              className="chip"
              disabled={total === totalCount}
              onClick={() => {
                stop()
                filter(!missesOnly)
              }}
            >
              {missesOnly ? '查看全部' : '只看错题'}
            </button>
          </div>
          <div className="trial-numbers">
            {visible.map((i) => (
              <button
                key={i}
                className={checks[i] ? 'marked' : 'missed'}
                onClick={() => step(i)}
                aria-label={
                  '第 ' + (i + 1) + ' 题，' + (checks[i] ? '答对' : r.marks[i] < 0 ? '未答' : '答错')
                }
                aria-current={i === index ? 'step' : undefined}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <section ref={selected} className="trial-sheet stack">
            <div className="trial-row">
              <h2>
                第 {index + 1} 题 · {q.part}
              </h2>
              {source && (
                <small>
                  {oneListen(r, q.group) ? '听过一遍' : assisted(r, q.group) ? '用过辅助' : '未完整试听'}
                </small>
              )}
            </div>
            {q.passage ? (
              <div lang="ja" className="trial-passage">
                {q.passage}
              </div>
            ) : (
              <>
                <AudioButton text={source} label="重听本题" speed={p.speed} />
                <Transcript q={q} />
              </>
            )}
            <p className="trial-ask" lang="ja">
              {q.ask}
            </p>
            <ol className="trial-analysis" lang="ja">
              {order(q, r.seed, index).map((value) => (
                <li
                  key={value}
                  className={cx(
                    value === q.correct && 'good',
                    value === chosen && value !== q.correct && 'warning',
                  )}
                >
                  {q.options[value]}
                  {value === q.correct && <span lang="zh-CN"> · 正解</span>}
                  {chosen === value && <span lang="zh-CN"> · 我选的</span>}
                </li>
              ))}
            </ol>
            <div className="feedback">{q.why}</div>
            <button className="link" onClick={bookmark}>
              <Bookmark />
              {p.items[id] ? '查看收藏' : '摘抄这一题并加入复习'}
            </button>
            {visible.indexOf(index) + 1 < visible.length && (
              <button className="btn primary" onClick={() => step(visible[visible.indexOf(index) + 1])}>
                下一道解析 <ArrowRight />
              </button>
            )}
          </section>
        </>
      )}
    </>
  )
}
