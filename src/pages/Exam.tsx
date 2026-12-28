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
  Swords,
  Trophy,
} from 'lucide-react'
import { bossDays, choiceCounts, routes, type Question } from '../lib/course'
import { usePaper } from '../lib/resources'
import { cx, mmss, useApp } from '../lib/app'
import { examName, grade, stages, groupName } from '../lib/exam'
import { newSitting, stageIndices, updateExam } from '../lib/seats'
import { type Sitting, uniqueAdd } from '../lib/profile'
import { QuestionCard } from '../ui/Question'
import { Modal } from '../ui/Modal'
import { stop } from '../lib/voice'
import { AudioButton } from '../ui/AudioButton'
import { TimedPlayer, paperSeed, slotAt } from '../ui/TimedPlayer'
import timeline from '../data/n1-timeline.json'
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
      <div className="paper exam-list">
        {routes.map((r) => {
          const id = r.level,
            attempt = p.attempts[id],
            last = p.scores.find((s) => s.id === id)
          return (
            <button className="exam-row" key={id} onClick={() => go('exam/' + id)}>
              <span className="seal">{r.level}</span>
              <div>
                <h3>{r.level === 'N1' ? 'N1 完整模拟考' : r.zone + ' · ' + r.name}</h3>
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
      </div>
      <div className="page-title">
        <div>
          <h2>周测</h2>
        </div>
        <span className="muted">每七课一场，满 70 分就能收集一枚印章</span>
      </div>
      <div className="boss-grid">
        {bossDays.map((d, i) => {
          const id = 'boss' + d,
            passed = p.scores.some((sc) => sc.id === id && sc.passed)
          return (
            <button
              key={d}
              className={'paper boss ' + (passed ? 'passed' : '')}
              onClick={() => go('exam/' + id)}
            >
              {passed ? <Trophy /> : <Swords />}
              <div>
                <b>第 {i + 1} 周</b>
                <small>
                  第 {String(d - 6).padStart(2, '0')}–{String(d).padStart(2, '0')} 课
                </small>
              </div>
              {p.attempts[id] && <small>继续</small>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
function Lobby({ id, qs }: { id: string; qs: Question[] }) {
  const { p, go, commit } = useApp()
  const blocks = stages(id)
  const scores = p.scores.filter((s) => s.id === id)
  const boss = id.startsWith('boss'),
    max = boss ? 100 : 180
  const start = (timed: boolean) => {
    commit((s) => {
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
            {boss ? '七日回顾' : '日和原创 · ' + (id === 'N1' ? '完整卷' : '阶段精练卷')}
          </span>
          <h1>{examName(id)}</h1>
        </div>
        <div className="row wrap">
          <span className="badge">{qs.length} 题</span>
          <span className="badge">满分 {max}</span>
          <span className="badge">参考线 {estimate.min}</span>
        </div>
        <div className="exam-start-strip">
          <div className="row wrap">
            <AudioButton label="考前试音" text={timeline.check} />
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
          <p>每周 7 课，交错练习词汇、语法、读解和听解。错题会进入复习队列。</p>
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
            {id === 'N1'
              ? '听解连续播放 55 分钟，包含预读与答题时间，题目随录音切换。'
              : '听力材料完整播放一次。'}
            场间可休息。{id !== 'N1' && !boss ? '精练卷题量较少，时限沿用对应级别的科目时长。' : ''}
          </p>
          <b>自由模式</b>
          <p>不计时，可以反复听、跨科目回看、随时继续。</p>
        </div>
      </section>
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
function ExamRun({ a, qs }: { a: Sitting; qs: Question[] }) {
  const { commit, go } = useApp()
  const [confirm, setConfirm] = useState(false)
  const clock = useRef(Date.now())
  const [now, setNow] = useState(Date.now())
  const blocks = stages(a.id),
    block = blocks[a.stage]
  const indices = stageIndices(a, qs)
  const done = indices.filter((i) => a.answers[i] >= 0).length
  const final = !a.timed || a.stage === blocks.length - 1
  const top = useRef<HTMLDivElement>(null)
  const question = qs[a.index]
  const continuous = a.id === 'N1' && a.timed && !a.break && a.stage === 1
  const [following, follow] = useState(true)
  const elapsed = Math.min(timeline.total, Math.max(0, timeline.total - (a.deadline - now) / 1000))
  const liveQuestion = slotAt(elapsed).index
  useEffect(() => {
    if (!continuous || !following || elapsed >= timeline.review || liveQuestion === a.index) return
    update((s) => {
      s.index = liveQuestion
    })
    top.current?.scrollIntoView({ block: 'start' })
  }, [liveQuestion, continuous, following])
  function update(edit: (s: Sitting) => void) {
    commit((p) => {
      const seat = p.attempts[a.id]
      if (seat && seat.start === a.start) edit(seat)
    })
  }
  function submit() {
    const at = Date.now()
    stop()
    setConfirm(false)
    const ok = commit((p) => {
      if (p.attempts[a.id]?.start === a.start) updateExam(p, a.id, at)
    })
    if (ok && final) go('result/' + a.id + '/' + at)
    else window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (a.break || !a.timed) return
    function tick() {
      const time = Date.now()
      setNow(time)
      if (time >= a.deadline) submit()
    }
    tick()
    const handle = setInterval(tick, 500)
    return () => clearInterval(handle)
  }, [a.deadline, a.break, a.stage, a.timed])
  useEffect(() => {
    clock.current = Date.now()
    stop()
  }, [a.index])
  if (a.break)
    return (
      <section className="narrow paper pad stack">
        <h2>上一场已交卷，休息一下</h2>
        <p>
          下一场为{block.name}，共 {indices.length} 题。点击开始后计时 {block.minutes} 分钟。
        </p>
        {a.id === 'N1' && <p>开始后自动连播并按录音切题。检查声音，留在此页。刷新只会恢复当前时间点。</p>}
        <AudioButton label="考前试音" text={timeline.check} />
        <button
          className="btn primary"
          onClick={() => {
            stop()
            setNow(Date.now())
            update((s) => {
              s.break = false
              s.deadline = Date.now() + block.minutes * 60000
            })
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
            {examName(a.id)}　{a.timed ? block.name : '自由练习'}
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
          {continuous && (
            <TimedPlayer
              sitting={a}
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
                      indices.find((i) => a.flagged.includes(i)) ??
                      a.index,
                  )
                }}
              >
                回去检查
              </button>
              <button className="btn primary" onClick={submit}>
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
  if (!sc && p.scores.some((s) => s.id === id && s.at === time))
    return (
      <section className="narrow paper pad" role="status">
        正在保存本次答卷…
      </section>
    )
  if (!sc && p.attempts[id]) return <ExamRun key={p.attempts[id].start} a={p.attempts[id]} qs={qs} />
  if (!sc) return <Lobby id={id} qs={qs} />
  const a = sc.sitting,
    g = grade(id, qs, a.answers)
  const indices = qs.flatMap((q, i) =>
    filter === '全部' || (filter === '错题' && !g.checks[i]) || filter === groupName(q) ? [i] : [],
  )
  const i = indices[index] ?? 0
  function change(type: string) {
    setFilter(type)
    setIndex(0)
  }
  return (
    <div className="narrow stack">
      <div className="page-title">
        <h2>{examName(id)} · 成绩单</h2>
        <button className="link" onClick={() => go('exam/' + id)}>
          试卷与历史成绩 <ChevronRight />
        </button>
      </div>
      <section className="paper pad stack">
        <div className="row split wrap">
          <div>
            <span className="eyebrow">{a.timed ? '限时' : '自由'} · 模考得分</span>
            <h1 data-testid="score">
              {g.score} / {g.perfect}
            </h1>
          </div>
          <div>
            <b className={g.passed ? 'good' : 'warning'}>{g.passed ? '本次达标' : '继续加练'}</b>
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
        <p className="small muted">
          这里按各项答对的比例计分。总分、各项分数都过线才算达标。正式考试另有计分方法。
        </p>
        {g.right < qs.length ? (
          <div className="feedback warn">
            <b>优先补强 · {g.byType[0].type}</b>
            <p>
              该题型答对 {g.byType[0].hits} / {g.byType[0].total}。{advice(qs[g.byType[0].indices[0]])}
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
            {['全部', '错题', ...g.byType.map((t) => t.type)].map((t) => (
              <option key={t}>{t}</option>
            ))}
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
function advice(q: Question) {
  return {
    听力: '先记人物和最终决定，再听一次转折处，划掉已经撤回的提议。',
    语法: '先用接续排除两项，再用前后句的立场决定语气。',
    词汇: '遮住原词，先根据搭配猜词性和含义，再连同读音一起复述。',
    阅读: '回到指示语或转折前后，找能直接支撑选项的原句，核对范围词。',
  }[q.bank]
}
export function ExamPage({ id = '', time = 0 }: { id?: string; time?: number }) {
  const { p } = useApp()
  if (!Object.hasOwn(choiceCounts, id)) return <Directory />
  const qs = usePaper(id)
  if (time) return <Result key={id} id={id} time={time} qs={qs} />
  const a = p.attempts[id]
  return a ? <ExamRun key={a.start} a={a} qs={qs} /> : <Lobby id={id} qs={qs} />
}
