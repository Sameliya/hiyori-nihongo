import { readRecord } from '../lib/domains'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Flag,
  ListChecks,
  Trophy,
} from 'lucide-react'
import { choiceCounts, routes, type Question } from '../lib/course'
import {
  blockKey,
  changedClock,
  isFull,
  firstPaper,
  playedThrough,
  independentPaper,
  matchesPaper,
  reserves,
} from '../lib/editions'
import { Downloads } from '../ui/Downloads'
import { adviceFor } from '../study/benchmarks'
import { remedialPath } from '../study/progress'
import { trialKey } from '../trial/engine'
import { catalog, usePaper } from '../lib/resources'
import { cx, mmss, useApp } from '../lib/app'
import { examName, grade, stages, groupName } from '../lib/exam'
import { PinBack, PinShelf, WeeklyPin } from '../weekly/Pins'
import { newSitting, stageIndices, updateExam, weekComplete } from '../lib/seats'
import { type Sitting, uniqueAdd } from '../lib/profile'
import { QuestionCard } from '../ui/Question'
import { Modal } from '../ui/Modal'
import { stop } from '../lib/voice'
import { AudioButton } from '../ui/AudioButton'
import { TimedPlayer, paperSeed, slotAt, timelineFor } from '../ui/TimedPlayer'
import standard from '../data/n1-timeline.json'
import './exam.css'

function Directory() {
  const { p, go } = useApp()
  return (
    <div className="exam-directory stack">
      <div className="page-title">
        <div>
          <h1>模拟考</h1>
        </div>
        <button className="btn secondary" onClick={() => go('review')}>
          <BookOpen />
          复习错题
        </button>
      </div>
      <button className="exam-trial-open" onClick={() => go('trial')}>
        <div>
          <strong>N1 独立短卷</strong>
          <span>
            还有 {catalog.trials.filter((t) => readRecord(p, trialKey(t.id)) === undefined).length} 套未做
          </span>
        </div>
        <ChevronRight size={20} />
      </button>
      <button className="link" onClick={() => go('readiness')}>
        N1 备考记录 <ChevronRight />
      </button>
      <div className="paper exam-list">
        {routes.map((r) => {
          const id = r.level,
            attempt = p.attempts[id],
            last = p.scores.find((s) => s.id === id && matchesPaper(id, s.sitting))
          return (
            <button className="exam-row" key={id} onClick={() => go('exam/' + id)}>
              <span className="seal">{r.level}</span>
              <div>
                <h3>{examName(id)}</h3>
                <p>共 {choiceCounts[id].length} 题</p>
              </div>
              <span className="exam-status">
                {attempt ? '继续作答' : last ? '最近 ' + last.score + ' 分' : '查看试卷'}
                <ChevronRight />
              </span>
            </button>
          )
        })}
        {reserves.map((id) => {
          const attempt = p.attempts[id],
            score = p.scores.find((s) => s.id === id && matchesPaper(id, s.sitting))
          return (
            <button key={id} className="exam-row" onClick={() => go('exam/' + id)}>
              <span className="seal">N1</span>
              <div>
                <h3>{examName(id)}</h3>
                <p>共 {choiceCounts[id].length} 题</p>
              </div>
              <span className="exam-status">
                {attempt ? '继续作答' : score ? '最近 ' + score.score + ' 分' : '查看试卷'}
                <ChevronRight />
              </span>
            </button>
          )
        })}
      </div>
      <PinShelf />
    </div>
  )
}
function Lobby({ id, qs }: { id: string; qs: Question[] }) {
  const { p, go, confirm } = useApp()
  const blocks = stages(id)
  const scores = p.scores.filter((s) => s.id === id && matchesPaper(id, s.sitting))
  const incomplete = p.scores.some((s) => s.id === id && !matchesPaper(id, s.sitting))
  const boss = id.startsWith('boss'),
    max = boss ? 100 : 180
  const start = (timed: boolean) => {
    void confirm((s) => {
      if (!s.attempts[id]) s.attempts[id] = newSitting(id, timed)
    })
  }
  const estimate = grade(
    id,
    qs,
    qs.map(() => -1),
  )
  return (
    <div className="narrow stack">
      <button className="link back" onClick={() => go('exam')}>
        <ArrowLeft />
        全部试卷
      </button>
      <section className="paper pad stack">
        <div>
          <span className="eyebrow">
            {boss ? catalog.tests[id].title : isFull(id) ? '日和原创整卷' : '日和原创精简卷'}
          </span>
          <h1>{examName(id)}</h1>
        </div>
        {boss && (
          <div className="weekly-cover">
            <WeeklyPin day={Number(id.slice(4))} />
            <span>{catalog.tests[id].postscript?.intro}</span>
          </div>
        )}
        <div className="row wrap">
          <span className="badge">{qs.length} 题</span>
          <span className="badge">满分 {max} 分</span>
          <span className="badge">参考线 {estimate.min} 分</span>
        </div>
        {boss &&
          (scores.some((sc) => sc.passed) ? (
            <PinBack key={id} day={Number(id.slice(4))} />
          ) : (
            <p className="muted small">
              7 道情境题，7 道词汇题。全部作答、听完两段录音并达到 70 分，即可获得纪念章。
            </p>
          ))}
        <div className="exam-start-strip">
          <div className="row wrap">
            <AudioButton label="考前试音" text={standard.check} />
            <span className="muted small">请先确认音量</span>
          </div>
          <div className="row wrap exam-start">
            <button
              className="btn primary"
              onClick={() => {
                stop()
                start(true)
              }}
            >
              <Clock3 />
              开始限时作答
            </button>
            <button
              className="btn secondary"
              onClick={() => {
                stop()
                start(false)
              }}
            >
              自由练习 <ArrowRight />
            </button>
          </div>
        </div>
        {boss && catalog.tests[id].download && (
          <Downloads
            compact
            day={Number(id.slice(4))}
            extra={{
              file: catalog.tests[id].download,
              action: '保存周测试卷和录音',
              done: '周测材料已保存',
            }}
          />
        )}
        {isFull(id) && (
          <>
            <p className="small muted">
              {scores.length
                ? '重做会保留历次成绩，备考记录只统计首次交卷。'
                : '自由练习也算首次作答。限时作答期间，查词和伴学暂停使用。'}
              {id === 'N1' && 'A 卷考查的 25 个词都在「N1 词汇加练」中。练过后可先选 B 卷或 C 卷。'}
            </p>
            <Downloads compact paper={id} day={100} />
          </>
        )}
        {blocks.map((b, i) => (
          <div key={i} className="exam-block">
            <b>
              第 {i + 1} 场　{b.name}（{b.minutes} 分钟）
            </b>
            <p className="muted">
              {[...new Set(qs.filter((q) => b.banks.includes(q.bank)).map((q) => q.type))].join('、')}
            </p>
          </div>
        ))}
        {boss ? (
          <p>错题自动收进错题本。可在成绩单中筛选没听完的题。</p>
        ) : (
          <p>
            练习分按各项正确率折算。各项最低分为{' '}
            {estimate.parts.map((t) => t.name + ' ' + t.min + '/' + t.max).join('，')}
            。正式考试计分方式不同，练习分仅供参考。
          </p>
        )}
        <div className="soft">
          <b>限时作答</b>
          <p>
            每场单独计时，交卷后不能返回。离开或刷新页面仍会计时。
            {isFull(id)
              ? '听解连播 55 分钟，含预读和作答时间。重新打开页面后，点「继续收听」从当前进度播放。'
              : '每段听力录音只完整播放一次。'}
            {!boss && '场间可休息。'}
            {!isFull(id) && !boss ? '本卷题量较少，时限与同级考试一致。' : ''}
          </p>
          <b>自由练习</b>
          <p>不限时，可重听录音、回看各科试题，随时继续作答。</p>
        </div>
      </section>
      {incomplete && <p className="soft">有一份旧答卷不完整，暂时无法核对答案。原记录已保留。</p>}
      {scores.length > 0 && (
        <section className="paper pad stack">
          <h2>历史成绩</h2>
          {scores.map((sc) => (
            <button
              key={sc.at}
              className="row split exam-block"
              onClick={() => go('result/' + id + '/' + sc.at)}
            >
              <span>
                {new Date(sc.at).toLocaleString('zh-CN', { dateStyle: 'long', timeStyle: 'short' })}（
                {sc.sitting.timed ? '限时' : '自由练习'}
                {boss && !sc.sitting.weekly && '，旧版'}）
              </span>
              <b>
                {sc.score}/{max} <ChevronRight />
              </b>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
function SavingPaper() {
  return (
    <section className="narrow paper pad" role="status">
      正在保存本次答卷…
    </section>
  )
}

// The store publishes a finished score before the hash changes. Keep this
// transition local to the tab that submitted, with no buttons underneath it.
function OpenPaper({ id, qs }: { id: string; qs: Question[] }) {
  const { p } = useApp()
  const [saving, setSaving] = useState(false)
  const a = p.attempts[id]
  if (!a) return saving ? <SavingPaper /> : <Lobby id={id} qs={qs} />
  return <ExamRun key={a.start} a={a} qs={qs} saving={saving} setSaving={setSaving} />
}
function ExamRun({
  a,
  qs,
  saving,
  setSaving,
}: {
  a: Sitting
  qs: Question[]
  saving: boolean
  setSaving: (saving: boolean) => void
}) {
  const { commit, confirm: persist, go } = useApp()
  const [confirm, setConfirm] = useState(false)
  const submitting = useRef(false)
  const startedHere = useRef<number | undefined>(undefined)
  const clock = useRef(Date.now())
  const [now, setNow] = useState(Date.now())
  const blocks = stages(a.id),
    block = blocks[a.stage]
  const indices = stageIndices(a, qs)
  const done = indices.filter((i) => a.answers[i] >= 0).length
  const final = !a.timed || a.stage === blocks.length - 1
  const missingAudio = a.weekly
    ? indices.filter((i) => qs[i].bank === '听力' && !a.played.includes(i))
    : []
  const top = useRef<HTMLDivElement>(null)
  const question = qs[a.index]
  const timeline = timelineFor(a.id)
  const track = catalog.voice.editions[a.id]?.path
  const continuous = isFull(a.id) && a.timed && !a.break && a.stage === 1
  const [following, follow] = useState(true)
  const elapsed = Math.min(timeline.total, Math.max(0, timeline.total - (a.deadline - now) / 1000))
  const liveQuestion = slotAt(elapsed, timeline).index
  useEffect(() => {
    if (!continuous || !following || elapsed >= timeline.review || liveQuestion === a.index) return
    update((s) => {
      s.index = liveQuestion
    })
    top.current?.scrollIntoView({ block: 'start' })
  }, [liveQuestion, continuous, following])
  function update(edit: (s: Sitting) => void) {
    if (submitting.current) return
    commit((p) => {
      const seat = p.attempts[a.id]
      if (blockKey(seat) === blockKey(a) && (!seat.timed || Date.now() < seat.deadline)) edit(seat)
    })
  }
  async function submit() {
    if (submitting.current) return
    submitting.current = true
    setSaving(true)
    const at = Date.now()
    const origin = location.hash
    stop()
    setConfirm(false)
    // Grade the latest saved choices once under the same lock as the
    // transition. Another tab may already have finished this block.
    let applied = false
    const ok = await persist((p) => {
      if (blockKey(p.attempts[a.id]) !== blockKey(a)) return
      updateExam(p, a.id, at, track)
      applied = true
    })
    submitting.current = false
    if (!ok || !applied || location.hash !== origin) {
      setSaving(false)
      return
    }
    if (final) go('result/' + a.id + '/' + at)
    else {
      setSaving(false)
      window.scrollTo(0, 0)
    }
  }
  useEffect(() => {
    if (a.break || !a.timed) return
    function tick() {
      const time = Date.now()
      setNow(time)
      if (time >= a.deadline) void submit()
    }
    tick()
    const handle = setInterval(tick, 500)
    return () => clearInterval(handle)
  }, [a.id, a.start, a.seed, a.deadline, a.break, a.stage, a.timed])
  useEffect(() => {
    clock.current = Date.now()
    stop()
  }, [a.index])
  if (saving) return <SavingPaper />
  if (a.break)
    return (
      <section className="narrow paper pad stack">
        <h2>场间休息</h2>
        <p>
          上一场已交卷。下一场是{block.name}，共 {indices.length} 题，开始后计时 {block.minutes} 分钟。
        </p>
        {isFull(a.id) && <p>请先试音，开始后留在本页。题目随录音自动切换，刷新后只能从当前进度收听。</p>}
        <AudioButton label="考前试音" text={standard.check} />
        <button
          className="btn primary"
          onClick={() => {
            stop()
            void persist((p) => {
              const s = p.attempts[a.id]
              if (blockKey(s) !== blockKey(a)) return
              const start = Date.now()
              s.break = false
              s.deadline = start + block.minutes * 60000
              if (track && isFull(s.id) && s.stage === 1) {
                s.track = track
                startedHere.current = s.deadline
              }
            }).then(() => setNow(Date.now()))
          }}
        >
          开始{block.name} <ArrowRight />
        </button>
      </section>
    )
  function move(index: number) {
    if (!indices.includes(index)) return
    if (continuous) follow(index === liveQuestion)
    update((s) => {
      s.index = index
    })
    top.current?.scrollIntoView({ block: 'start' })
  }
  const next = a.index === indices.at(-1)
  return (
    <div className={cx('stack exam-page', a.timed && 'timed-run')} ref={top}>
      <div className="page-title">
        <div>
          <button className="link" onClick={() => go('exam')}>
            <ArrowLeft />
            保存并离开{a.timed ? '（继续计时）' : ''}
          </button>
          <h2>
            {examName(a.id)}　{a.timed ? (a.id.startsWith('boss') ? '限时' : block.name) : '自由练习'}
            {a.id.startsWith('boss') && !a.weekly && '（旧版）'}
          </h2>
        </div>
        <div className="row">
          {a.timed && (
            <b className={cx('clock', a.deadline - now < 60000 && 'warning')}>
              <Clock3 />
              {mmss(a.deadline - now)}
            </b>
          )}
          <button className="btn primary" onClick={() => setConfirm(true)}>
            {final ? '交卷' : '提交本场'}
          </button>
        </div>
      </div>
      <div className="exam-layout">
        <section className="paper pad stack">
          <div className="row split">
            <strong>
              第 {a.index + 1}
              <span className="muted">/{qs.length}</span> 题
            </strong>
            <button
              className="link"
              aria-pressed={a.flagged.includes(a.index)}
              onClick={() =>
                update((s) => {
                  if (s.flagged.includes(s.index)) s.flagged = s.flagged.filter((n) => n !== s.index)
                  else s.flagged.push(s.index)
                })
              }
            >
              <Flag />
              {a.flagged.includes(a.index) ? '取消标记' : '标记'}
            </button>
          </div>
          {changedClock(a, track) && (
            <p className="feedback warn" role="status">
              听解录音已更新。答案和计时不变，本次只计练习分。
            </p>
          )}
          {continuous && (
            <TimedPlayer
              sitting={a}
              startHere={startedHere.current === a.deadline}
              elapsed={elapsed}
              following={following}
              follow={() => {
                follow(true)
                move(liveQuestion)
              }}
            />
          )}
          <QuestionCard
            key={question.id}
            q={question}
            continuous={continuous}
            orderSeed={paperSeed(a, a.index)}
            answer={a.answers[a.index]}
            timed={a.timed}
            played={a.played.includes(a.index)}
            onPlayed={() => update((s) => uniqueAdd(s.played, a.index))}
            pick={(j) =>
              update((s) => {
                if (s.timed && Date.now() >= s.deadline) return
                s.seconds[a.index] += Math.max(0, (Date.now() - clock.current) / 1000)
                clock.current = Date.now()
                s.answers[a.index] = j
              })
            }
          />
          <div className="row split">
            <button
              className="btn secondary"
              disabled={indices[0] === a.index}
              onClick={() => move(a.index - 1)}
            >
              <ArrowLeft />
              上一题
            </button>
            <button className="btn primary" onClick={() => (next ? setConfirm(true) : move(a.index + 1))}>
              {next ? '检查并提交' : '下一题'}
              <ArrowRight />
            </button>
          </div>
        </section>
        <aside className="paper pad stack exam-sheet">
          <div className="row split">
            <b>答题卡</b>
            <span className="muted">
              已答 {done}/{indices.length} 题
            </span>
          </div>
          <progress value={done} max={indices.length} />
          <div className="numbers">
            {indices.map((i) => (
              <button
                key={i}
                className={cx(
                  a.index === i && 'current',
                  a.answers[i] >= 0 && 'filled',
                  a.flagged.includes(i) && 'flagged',
                )}
                aria-label={'跳至第 ' + (i + 1) + ' 题'}
                onClick={() => move(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <p className="small muted">绿底表示已答，红角表示已标记。答案自动保存。</p>
        </aside>
      </div>
      {confirm && (
        <Modal title={final ? '提交试卷' : '结束本场'} onClose={() => setConfirm(false)} small>
          <div className="stack">
            {missingAudio.length > 0 && (
              <p className="warning">
                还有 {missingAudio.length} 段录音没听完。现在交卷可查看成绩，无法获得本次周测纪念章。
              </p>
            )}
            <p>
              已答 {done} 题，<b>{indices.length - done} 题未答</b>，已标记{' '}
              {indices.filter((i) => a.flagged.includes(i)).length}{' '}
              题。未答按错题计分，提交后无法修改本场答案。
            </p>
            <div className="row wrap">
              <button
                className="btn secondary"
                onClick={() => {
                  setConfirm(false)
                  move(
                    indices.find((i) => a.answers[i] < 0) ??
                      missingAudio[0] ??
                      indices.find((i) => a.flagged.includes(i)) ??
                      a.index,
                  )
                }}
              >
                回去检查
              </button>
              <button
                className="btn primary"
                onClick={(e) => {
                  // A fast burst can outlive the modal and reach the header
                  // or a link under it while React replaces the exam page.
                  if (e.detail !== 0) {
                    const { clientX, clientY } = e
                    const start = performance.now()
                    const guard = (event: MouseEvent) => {
                      if (
                        event.detail === 0 ||
                        Math.hypot(clientX - event.clientX, clientY - event.clientY) > 16
                      )
                        return
                      if (event.detail > 1 || performance.now() - start < 240) {
                        event.preventDefault()
                        event.stopPropagation()
                      }
                    }
                    window.addEventListener('click', guard, true)
                    window.setTimeout(() => window.removeEventListener('click', guard, true), 600)
                  }
                  void submit()
                }}
              >
                确认交卷
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
function Result({ id, time, qs }: { id: string; time: number; qs: Question[] }) {
  const { p, committed, go } = useApp()
  const sc = committed.scores.find((s) => s.id === id && s.at === time)
  const [filter, setFilter] = useState('全部')
  const [index, setIndex] = useState(0)
  const review = useRef<HTMLElement>(null)
  if (!sc && p.scores.some((s) => s.id === id && s.at === time)) return <SavingPaper />
  if (!sc) return <OpenPaper key={id} id={id} qs={qs} />
  if (!matchesPaper(id, sc.sitting)) return <Lobby id={id} qs={qs} />
  const a = sc.sitting,
    g = grade(id, qs, a.answers)
  const eligible = isFull(id) ? independentPaper(a) : weekComplete(a, qs)
  const unheard = qs.flatMap((q, i) =>
    a.weekly && q.bank === '听力' && !a.played.includes(i) ? [i] : [],
  )
  const indices = qs.flatMap((q, i) =>
    filter === '全部' ||
    (filter === '错题' && !g.checks[i]) ||
    (filter === '没听完' && unheard.includes(i)) ||
    filter === groupName(q)
      ? [i]
      : [],
  )
  const i = indices[index] ?? 0
  function change(type: string) {
    setFilter(type)
    setIndex(0)
  }
  return (
    <div
      className="narrow stack"
      onClickCapture={(event) => {
        // The last taps of a burst on the confirmation dialog can hit the result page below.
        if (event.detail > 1 && Date.now() - time < 500) event.stopPropagation()
      }}
    >
      <div className="page-title">
        <h2>{examName(id)} 成绩单</h2>
        <button className="link" onClick={() => go('exam/' + id)}>
          查看历次成绩 <ChevronRight />
        </button>
      </div>
      <section className="paper pad stack">
        <div className="row split wrap">
          <div>
            <span className="eyebrow">练习分（{a.timed ? '限时' : '自由练习'}）</span>
            <h1 data-testid="score">
              {g.score}/{g.perfect}
            </h1>
          </div>
          <div>
            <b className={eligible && g.passed ? 'good' : 'warning'}>
              {!eligible
                ? a.weekly
                  ? '周测记录不全'
                  : a.timed
                    ? '限时记录不完整'
                    : '自由练习'
                : g.passed
                  ? '达到参考线'
                  : '未达参考线'}
            </b>
            <p>
              答对 {g.right}/{qs.length} 题，总分参考线 {g.min} 分
            </p>
          </div>
        </div>
        {g.parts.map((part) => (
          <div className="exam-block" key={part.name}>
            <div className="row split">
              <b>{part.name}</b>
              <span className={part.passed ? 'good' : 'warning'}>
                {part.points}/{part.max} 分（最低 {part.min} 分）
              </span>
            </div>
            <progress value={part.points} max={part.max} />
          </div>
        ))}
        {id.startsWith('boss') && (
          <div className="soft weekly-tally">
            {a.weekly ? (
              <>
                {sc.passed ? (
                  <div className="week-print">
                    <WeeklyPin day={Number(id.slice(4))} />
                    <strong>{catalog.tests[id].title}</strong>
                  </div>
                ) : (
                  <b>{catalog.tests[id].title}</b>
                )}
                <p>
                  新情境{' '}
                  {
                    qs.filter(
                      (q, i) =>
                        q.id.startsWith('weekly-') &&
                        a.answers[i] === 0 &&
                        (q.bank !== '听力' || a.played.includes(i)),
                    ).length
                  }
                  /7　词汇 {qs.filter((q, i) => q.bank === '词汇' && a.answers[i] === 0).length}/7
                </p>
                <p>
                  听完 {qs.filter((q, i) => q.bank === '听力' && a.played.includes(i)).length}/2 段
                  {!eligible
                    ? '。有题目未答或录音没听完，本次保留练习分。情境题中的听力须听完才计入答对数。'
                    : sc.passed
                      ? '。已获得本周纪念章。'
                      : '。可在下方查看错题解析。'}
                </p>
              </>
            ) : (
              <p>旧版周测保留原题和成绩。</p>
            )}
            {sc.passed && <PinBack key={id} day={Number(id.slice(4))} />}
            <button className="link" onClick={() => go('exam/weekly')}>
              查看周测纪念章 <ChevronRight />
            </button>
          </div>
        )}
        {isFull(id) && (
          <>
            <p className="soft">
              {firstPaper(p, id)?.at === sc.at ? '首次交卷' : '再次作答'}
              {a.timed ? '，听解完整播放 ' + playedThrough(a) + '/30 题。' : '，自由练习不计入限时记录。'}
              {a.trackChanged
                ? '作答期间听解录音有更新，本次只计练习分。'
                : a.timed && playedThrough(a) < 30
                  ? '部分录音未完整播放或缺少播放记录，本次不计入限时对比。'
                  : a.timed && !eligible
                    ? '有题目未答，暂不评定是否达到参考线。'
                    : ''}
            </p>
            <button className="link" onClick={() => go('readiness')}>
              查看备考记录 <ChevronRight />
            </button>
          </>
        )}
        <p className="small muted">
          练习分按各项正确率折算，正式考试的计分方式不同。
          {isFull(id) &&
            playedThrough(a) < 30 &&
            '听力题答对就计入练习分，备考记录只统计完整播放且答对的题。'}
        </p>
        {g.right < qs.length ? (
          <div className="feedback warn">
            <b>建议练习　{g.byType[0].type.replace(' · ', '　')}</b>
            <p>
              答对 {g.byType[0].hits}/{g.byType[0].total} 题。{adviceFor(qs[g.byType[0].indices[0]])}
            </p>
            <button
              className="link"
              onClick={() => {
                change(g.byType[0].type)
                review.current?.scrollIntoView()
              }}
            >
              查看这类题的解析 <ChevronRight />
            </button>
          </div>
        ) : (
          <p className="good">
            <Check /> 全部答对
          </p>
        )}
        <div className="row wrap">
          <button className="btn secondary" onClick={() => go('review')}>
            <ListChecks />
            去复习
          </button>
          <button className="btn primary" onClick={() => go('exam')}>
            <Trophy />
            返回试卷列表
          </button>
        </div>
      </section>
      <section className="paper pad stack" ref={review}>
        <div className="row split">
          <h2>逐题解析</h2>
          <select aria-label="解析筛选" value={filter} onChange={(e) => change(e.target.value)}>
            {['全部', '错题', ...(unheard.length ? ['没听完'] : []), ...g.byType.map((t) => t.type)].map(
              (t) => (
                <option key={t} value={t}>
                  {t.replace(' · ', '　')}
                </option>
              ),
            )}
          </select>
        </div>
        {!!indices.length ? (
          <>
            <div className="numbers">
              {indices.map((i, j) => (
                <button
                  key={i}
                  className={cx(j === index && 'current', g.checks[i] ? 'filled' : 'missed')}
                  onClick={() => setIndex(j)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <QuestionCard q={qs[i]} orderSeed={paperSeed(a, i)} answer={a.answers[i]} reveal />
            {isFull(id) && (
              <button className="btn secondary" onClick={() => go(remedialPath(id, i + 1))}>
                {i < 45 ? '换个例句练习' : i < 71 ? '找出原文依据' : '重听关键句'} <ArrowRight />
              </button>
            )}
            <div className="row split">
              <button
                className="btn secondary"
                disabled={index === 0}
                onClick={() => setIndex(index - 1)}
              >
                上一题
              </button>
              <button
                className="btn secondary"
                disabled={index === indices.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                下一题
              </button>
            </div>
          </>
        ) : (
          <p>没有符合条件的题目。</p>
        )}
      </section>
    </div>
  )
}
function InvalidPaper() {
  const { go } = useApp()
  return (
    <section className="narrow paper pad stack">
      <h1>答卷与试题不匹配</h1>
      <p>作答进度已保留。如有备份，可在「备份与恢复」中导入。</p>
      <button className="btn secondary" onClick={() => go('exam')}>
        查看其他试卷
      </button>
    </section>
  )
}
export function ExamPage({ id = '', time = 0 }: { id?: string; time?: number }) {
  const { p } = useApp()
  if (id === 'weekly') return <PinShelf standalone />
  if (!Object.hasOwn(choiceCounts, id)) return <Directory />
  const seat = (time && p.scores.find((v) => v.at === time && v.id === id)?.sitting) || p.attempts[id]
  const qs = usePaper(id, !!seat && id.startsWith('boss') && !seat.weekly)
  if (p.attempts[id] && !matchesPaper(id, p.attempts[id])) return <InvalidPaper />
  if (time) return <Result key={id} id={id} time={time} qs={qs} />
  return <OpenPaper key={id} id={id} qs={qs} />
}
