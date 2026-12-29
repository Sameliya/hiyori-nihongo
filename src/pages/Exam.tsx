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
  formName,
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
          <h1>阶段模拟考</h1>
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
            每套 20 题 · 还剩{' '}
            {catalog.trials.filter((t) => readRecord(p, trialKey(t.id)) === undefined).length} 套新材料
          </span>
        </div>
        <ChevronRight size={20} />
      </button>
      <button className="link" onClick={() => go('readiness')}>
        我的 N1 备考记录 <ChevronRight />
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
                <h3>{r.level === 'N1' ? 'N1 A 卷 · 完整模拟考' : r.zone + ' · ' + r.name}</h3>
                <p>
                  {choiceCounts[id].length} 题　{r.minutes.join(' + ')} 分钟　参考线 {r.pass} / 180
                </p>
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
                <h3>{formName(id)} · 完整模拟考</h3>
                <p>
                  {choiceCounts[id].length} 题　110 + 55 分钟　
                  {score ? '已练过' : attempt ? '作答中' : '未练过'}
                </p>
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
        所有考卷
      </button>
      <section className="paper pad stack">
        <div>
          <span className="eyebrow">
            {boss
              ? '七日回顾 · ' + catalog.tests[id].title
              : '日和原创 · ' + (isFull(id) ? '完整卷' : '阶段精练卷')}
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
          <span className="badge">满分 {max}</span>
          <span className="badge">参考线 {estimate.min}</span>
        </div>
        {boss &&
          (scores.some((sc) => sc.passed) ? (
            <PinBack key={id} day={Number(id.slice(4))} />
          ) : (
            <p className="muted small">
              七个新情境，七个学过的词。答齐 14 题、听完两段录音，满 70 分就能收章。
            </p>
          ))}
        <div className="exam-start-strip">
          <div className="row wrap">
            <AudioButton label="考前试音" text={standard.check} />
            <span className="muted small">先听一听，确认耳机音量。</span>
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
              开始限时考试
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
              action: '保存本周试卷和录音',
              done: '周测材料已存好',
            }}
          />
        )}
        {isFull(id) && (
          <>
            <p className="small muted">
              {scores.length
                ? '这份卷已做过。再次作答会保留历史分，备考记录只取第一次交卷。'
                : '自由练习也会留下首次作答记录。限时作答时，站内查词和伴学暂时关闭。'}
              {id === 'N1' && 'A 卷部分词汇与进阶练习相同。练过这些词，可以选 B 卷或 C 卷。'}
            </p>
            <Downloads compact paper={id} day={100} />
          </>
        )}
        {blocks.map((b, i) => (
          <div key={i} className="exam-block">
            <b>
              {i + 1}. {b.name}　{b.minutes} 分钟
            </b>
            <p className="muted">
              {[...new Set(qs.filter((q) => b.banks.includes(q.bank)).map((q) => q.type))].join('、')}
            </p>
          </div>
        ))}
        {boss ? (
          <p>答错的题会放进错题本。没听完的录音可以在成绩单里单独找出来。</p>
        ) : (
          <p>
            按各分项答对比例折算练习分，每项须达{' '}
            {estimate.parts.map((t) => t.name + ' ' + t.min + '/' + t.max).join('，')}
            。正式考试另有计分方式，练习分仅作参考。
          </p>
        )}
        <div className="soft">
          <b>限时模式</b>
          <p>
            各场单独计时，交卷后不能返回。离开或刷新页面仍会计时。
            {isFull(id)
              ? '听解连续播放 55 分钟，包含预读与答题时间。重开后要点「继续收听」，录音会跟上当前进度。'
              : '听力材料完整播放一次。'}
            {!boss && '场间可休息。'}
            {!isFull(id) && !boss ? '精练卷题量较少，时限沿用对应级别的科目时长。' : ''}
          </p>
          <b>自由模式</b>
          <p>不计时，可以反复听、跨科目回看、随时继续。</p>
        </div>
      </section>
      {incomplete && <p className="soft">有一份历史答卷不完整，已保留原始记录，暂不能核对答案。</p>}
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
                {new Date(sc.at).toLocaleString('zh-CN')} · {sc.sitting.timed ? '限时' : '自由'}
                {boss && !sc.sitting.weekly && ' · 旧版'}
              </span>
              <b>
                {sc.score} / {max} <ChevronRight />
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
        <h2>上一场已交卷，休息一下</h2>
        <p>
          下一场为{block.name}，共 {indices.length} 题。点击开始后计时 {block.minutes} 分钟。
        </p>
        {isFull(a.id) && <p>开始后自动连播并按录音切题。检查声音，留在此页。刷新只会恢复当前时间点。</p>}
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
            {a.id.startsWith('boss') && !a.weekly && ' · 旧版'}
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
              第 {a.index + 1} 题 <span className="muted">/ {qs.length}</span>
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
              {a.flagged.includes(a.index) ? '取消标记' : '标记回看'}
            </button>
          </div>
          {changedClock(a, track) && (
            <p className="feedback warn" role="status">
              听解录音已更新。答案和计时都保留，本次只计练习分。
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
              {done} / {indices.length}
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
          <p className="small muted">绿底已答 · 红角待查 · 随答随存</p>
        </aside>
      </div>
      {confirm && (
        <Modal title={final ? '提交试卷' : '结束本场'} onClose={() => setConfirm(false)} small>
          <div className="stack">
            {missingAudio.length > 0 && (
              <p className="warning">
                有 {missingAudio.length} 段录音没听完。现在交卷可以看分数，这次不收周测纪念章。
              </p>
            )}
            <p>
              已答 {done} 题，尚有 <b>{indices.length - done} 题未作答</b>，标记{' '}
              {indices.filter((i) => a.flagged.includes(i)).length}{' '}
              题。未答按错题计分，提交后本场答案无法更改。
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
        <h2>{examName(id)} · 成绩单</h2>
        <button className="link" onClick={() => go('exam/' + id)}>
          试卷与历史成绩 <ChevronRight />
        </button>
      </div>
      <section className="paper pad stack">
        <div className="row split wrap">
          <div>
            <span className="eyebrow">{a.timed ? '限时' : '自由'} · 练习分</span>
            <h1 data-testid="score">
              {g.score} / {g.perfect}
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
                  ? '达到练习线'
                  : '继续加练'}
            </b>
            <p>
              答对 {g.right} / {qs.length} · 总线 {g.min}
            </p>
          </div>
        </div>
        {g.parts.map((part) => (
          <div className="exam-block" key={part.name}>
            <div className="row split">
              <b>{part.name}</b>
              <span className={part.passed ? 'good' : 'warning'}>
                {part.points} / {part.max} · 底线 {part.min}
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
                  }{' '}
                  / 7　认读 {qs.filter((q, i) => q.bank === '词汇' && a.answers[i] === 0).length} / 7
                </p>
                <p>
                  听完 {qs.filter((q, i) => q.bank === '听力' && a.played.includes(i)).length} / 2 段
                  {!eligible
                    ? '。有未答或没听完的题，保留练习分，新情境只统计听完的听力题。'
                    : sc.passed
                      ? '。已收下这周的纪念章。'
                      : '。看看还有哪一句没听明白。'}
                </p>
              </>
            ) : (
              <p>旧版周测 · 按当时的题目和结果保留。</p>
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
              {firstPaper(p, id)?.at === sc.at ? '首次交卷' : '已见材料 · 重做'}
              {a.timed
                ? '　已记录完整播放 ' + playedThrough(a) + ' / 30 题。'
                : '　自由练习，未按限时条件测试。'}
              {a.trackChanged
                ? '答题期间听解录音有更新，这次保留练习分，不计入独立限时记录。'
                : a.timed && playedThrough(a) < 30
                  ? '跳转、断音或旧记录缺少播放信息，不计入独立限时记录。'
                  : a.timed && !eligible
                    ? '试卷中有未答题，暂不判定是否达到练习线。'
                    : ''}
            </p>
            <button className="link" onClick={() => go('readiness')}>
              查看备考记录 <ChevronRight />
            </button>
          </>
        )}
        <p className="small muted">
          这里按各项答对的比例计算练习分。正式考试另有计分方法。
          {isFull(id) &&
            playedThrough(a) < 30 &&
            '练习分包含未完整播放就答对的题，备考记录里的听力正确数不含这些题。'}
        </p>
        {g.right < qs.length ? (
          <div className="feedback warn">
            <b>优先补强 · {g.byType[0].type}</b>
            <p>
              该题型答对 {g.byType[0].hits} / {g.byType[0].total}。{adviceFor(qs[g.byType[0].indices[0]])}
            </p>
            <button
              className="link"
              onClick={() => {
                change(g.byType[0].type)
                review.current?.scrollIntoView()
              }}
            >
              看这类题的解析 <ChevronRight />
            </button>
          </div>
        ) : (
          <p className="good">
            <Check /> 本卷全部答对。试着脱稿复述听力中最难的一段。
          </p>
        )}
        <div className="row wrap">
          <button className="btn secondary" onClick={() => go('review')}>
            <ListChecks />
            去复习
          </button>
          <button className="btn primary" onClick={() => go('exam')}>
            <Trophy />
            返回考场
          </button>
        </div>
      </section>
      <section className="paper pad stack" ref={review}>
        <div className="row split">
          <h2>逐题解析</h2>
          <select aria-label="解析筛选" value={filter} onChange={(e) => change(e.target.value)}>
            {['全部', '错题', ...(unheard.length ? ['没听完'] : []), ...g.byType.map((t) => t.type)].map(
              (t) => (
                <option key={t}>{t}</option>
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
                {i < 45 ? '换句话再练' : i < 71 ? '圈出原文依据' : '重听关键原话'} <ArrowRight />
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
      <h1>答卷和试题对不上</h1>
      <p>这份进度已保留。若有之前导出的备份，可以在工具里选择「备份与恢复」。</p>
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
