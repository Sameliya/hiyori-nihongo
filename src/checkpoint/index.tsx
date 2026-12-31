import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Clock, RotateCcw } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLesson } from '../lib/resources'
import { useAudio } from '../lib/voice'
import { recordingKeys } from '../lib/editions'
import { StationNext } from '../station/StationNext'
import { stationLabel, stationTitle } from '../station/terminology'
import { stationProgress } from '../station/progress'
import type { StationPlan, StationQuestion } from '../../content/station/types'
import { Listening } from './Listening'
import {
  blank,
  canCheck,
  changeCheckpoint,
  checkpointPath,
  checkpointStatus,
  choices,
  compatible,
  pendingRepair,
  questionOrder,
  type CheckAction,
  type CheckpointStatus,
} from './engine'
import {
  latest,
  type CheckpointPhase,
  type CheckpointState,
  type Report,
  type TransferPhase,
} from './schema'
import './checkpoint.css'

type Props = { day: number; phase: CheckpointPhase }
type Shared = {
  plan: StationPlan
  state?: CheckpointState
  status: CheckpointStatus
  disabled: boolean
  send: (action: CheckAction, expected?: number) => Promise<boolean>
}
const stage = { check: '小测', tomorrow: '隔日测', week: '七日测' }
const date = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
const lang = (s: string) => (/[ぁ-ヺ]/u.test(s) ? 'ja' : undefined)
const labels = ['阅读', '语法', '听力']
// Legacy option pairs keep their stored text and answer indices.
const optionText = (text: string) => text.replace(' · ', '，')
const correct = (report: Report) => report.hits.filter(Boolean).length

function QuizText({ item }: { item: StationQuestion }) {
  return (
    <>
      {item.source && (
        <p className="cp-source" lang="ja">
          {item.source}
        </p>
      )}
      <h2 className="cp-prompt" lang={lang(item.ask)}>
        {item.ask}
      </h2>
    </>
  )
}
function Options({
  item,
  order,
  selected,
  disabled,
  pick,
  omit,
}: {
  item: StationQuestion
  order: number[]
  selected?: number
  disabled: boolean
  pick: (n: number) => void
  omit?: number
}) {
  return (
    <div role="group" className="cp-options" aria-label="作答选项">
      {order.map((value, i) => (
        <button
          key={value}
          type="button"
          disabled={disabled || omit === value}
          aria-pressed={selected === value}
          onClick={() => pick(value)}
        >
          <span aria-hidden>{selected === value ? <Check size={16} /> : i + 1}</span>
          <span lang={lang(item.options[value])}>{optionText(item.options[value])}</span>
        </button>
      ))}
    </div>
  )
}
function Submit({ disabled, onClick, label }: { disabled: boolean; onClick: () => void; label: string }) {
  return (
    <button className="btn primary cp-submit" type="button" onClick={onClick} disabled={disabled}>
      {label}
      <ArrowRight aria-hidden />
    </button>
  )
}
function Paper({ plan, state, status, send, disabled, lines }: Shared & { lines: string[] }) {
  const { p } = useApp()
  const playing = useAudio()
  const sheet = state?.active ?? blank(0)
  const number = sheet.locked.length
  const index = questionOrder(p.created, plan.day, sheet.round)[number]
  const item = plan.check[index]
  const canChoose = index !== 2 || sheet.heard || sheet.script
  const locked = disabled || !!playing
  return (
    <article key={sheet.round + '/' + index} className="cp-question cp-slip" data-question={index}>
      <div className="cp-position">
        <span>{sheet.round === 1 ? labels[index] : labels[index] + '（重练）'}</span>
        <span>第 {number + 1}/3 题</span>
      </div>
      <QuizText item={item} />
      {index === 2 && (
        <Listening
          sheet={sheet}
          lines={lines}
          revision={status.revision}
          disabled={disabled}
          send={send}
        />
      )}
      {canChoose && (
        <>
          <Options
            item={item}
            order={choices(p.created, plan.day, sheet.round, index)}
            selected={sheet.pencil}
            disabled={locked}
            pick={(value) => void send({ type: 'pick', index, value })}
          />
          <Submit
            label={number === 2 ? '交卷' : '下一题'}
            disabled={locked || sheet.pencil === undefined}
            onClick={() => void send({ type: 'next', index })}
          />
        </>
      )}
      {number === 0 && (
        <small>
          {sheet.round === 1 ? '下一题开始后不能改选，交卷后可看解析' : '重练不改变首次成绩和复习时间'}
        </small>
      )}
      {sheet.round > 1 && (
        <button
          className="link"
          type="button"
          disabled={disabled}
          onClick={() => void send({ type: 'leave' })}
        >
          结束重练
        </button>
      )}
    </article>
  )
}

function Repair({
  state,
  plan,
  send,
  disabled,
  lines,
}: Shared & { state: CheckpointState; lines: string[] }) {
  const { p } = useApp()
  const index = pendingRepair(state)
  const item = plan.check[index]
  const first = state.first!
  const wrong = first.answers[index]
  return (
    <article className="cp-slip cp-review" data-question={index}>
      <div className="cp-position">
        <span>首次答对 {correct(first)}/3 题</span>
        <span>
          订正第 {state.repaired.length + 1}/{3 - correct(first)} 题
        </span>
      </div>
      <QuizText item={item} />
      {index === 2 && (
        <p className="cp-source" lang="ja">
          {lines.join('\n')}
        </p>
      )}
      <section className="cp-note">
        <p>
          首次选择「<span lang={lang(item.options[wrong])}>{optionText(item.options[wrong])}</span>」
        </p>
        <p>{item.why}</p>
      </section>
      <Options
        item={item}
        order={choices(p.created, plan.day, 1, index)}
        selected={state.repairPick}
        omit={state.rejected}
        disabled={disabled}
        pick={(value) => void send({ type: 'repair', index, value })}
      />
      {state.rejected !== undefined && (
        <p role="status" className="warning">
          再看解析，换个答案试试。
        </p>
      )}
      <Submit
        label="确认订正"
        disabled={disabled || state.repairPick === undefined}
        onClick={() => void send({ type: 'confirm', index })}
      />
    </article>
  )
}

function Forecast({ status, day }: { status: CheckpointStatus; day: number }) {
  const { go } = useApp()
  if (status.mastered)
    return (
      <div className="cp-mastery" role="status">
        <Check aria-hidden />
        <span>已掌握</span>隔日测和七日测都已通过
      </div>
    )
  if (!status.nextPhase || status.nextAt === undefined) return null
  return status.due ? (
    <button
      className="btn secondary cp-forecast"
      type="button"
      onClick={() => go(checkpointPath(day, status.due))}
    >
      去做{stage[status.due]}
      <ChevronRight aria-hidden />
    </button>
  ) : (
    <div className="cp-forecast">
      <Clock size={17} aria-hidden />
      <span>
        {stage[status.nextPhase]}（{date.format(status.nextAt)} 开放）
        <br />
        <small>届时可在今日复习中查看</small>
      </span>
    </div>
  )
}

function Result({ report, plan, lines }: { report: Report; plan: StationPlan; lines: string[] }) {
  const { p } = useApp()
  return (
    <details className="cp-answers">
      <summary>
        {report.round === 1 ? '查看首答解析' : '查看重练结果'}（答对 {correct(report)}/3 题）
      </summary>
      {questionOrder(p.created, plan.day, report.round).map((index, i) => {
        const item = plan.check[index]
        return (
          <section key={index}>
            <small>
              第 {i + 1} 题（{report.hits[index] ? '答对' : '答错'}）
            </small>
            <QuizText item={item} />
            {index === 2 && (
              <p className="cp-source" lang="ja">
                {lines.join('\n')}
              </p>
            )}
            {!report.hits[index] && <p>你的选择　{optionText(item.options[report.answers[index]])}</p>}
            <p className="good">答案　{optionText(item.options[item.key])}</p>
            <p>{item.why}</p>
          </section>
        )
      })}
    </details>
  )
}
function Finish({
  state,
  plan,
  status,
  send,
  disabled,
  lines,
}: Shared & { state: CheckpointState; lines: string[] }) {
  const first = state.first!
  const audio = first.script
    ? '看稿完成，不计独立听辨'
    : first.plays > 1
      ? '重听完成，不计独立听辨'
      : !first.verified
        ? '无法确认是否听完，不计独立听辨'
        : first.hits[2]
          ? '听一遍答对'
          : '听一遍答错，已订正'
  return (
    <div className="stack cp-finish">
      <section className="cp-slip">
        <div className="cp-position">
          <span>本站已通关</span>
          <span>首次答对 {correct(first)}/3 题</span>
        </div>
        <h2>
          {status.independent
            ? '独立通过小测'
            : state.repaired.length
              ? '已订正 ' + state.repaired.length + ' 题'
              : '辅助作答完成'}
        </h2>
        <p className="cp-caption">听力首答　{audio}</p>
        <Forecast day={plan.day} status={status} />
      </section>
      <StationNext day={plan.day} />
      <section className="cp-slip">
        {state.practice && <Result report={state.practice} plan={plan} lines={lines} />}
        <Result report={first} plan={plan} lines={lines} />
        <button
          className="link"
          type="button"
          disabled={disabled}
          onClick={() => void send({ type: 'again' })}
        >
          <RotateCcw size={17} aria-hidden />
          重新练习
        </button>
      </section>
    </div>
  )
}

function Transfer({
  phase,
  state,
  plan,
  status,
  disabled,
  send,
}: Shared & { phase: TransferPhase; state: CheckpointState }) {
  const { go, p } = useApp()
  const paper = state[phase]
  const previous = latest(paper)
  const item = plan[phase]
  const dueId = status.due === phase ? status.dueId : undefined
  const round = (paper?.attempts ?? 0) + 1
  const waiting = status.nextPhase === 'tomorrow' && phase === 'week'
  return (
    <>
      {dueId ? (
        <article className="cp-slip cp-question cp-transfer" data-phase={phase}>
          <div className="cp-position">
            <span>{round === 1 ? '新情境' : '重新作答'}</span>
            <span>共 1 题</span>
          </div>
          <QuizText item={item} />
          <Options
            item={item}
            selected={paper?.pencil}
            order={choices(p.created, plan.day, round, phase === 'week' ? 4 : 3)}
            disabled={disabled}
            pick={(value) => void send({ type: 'prepare', phase, value, dueId })}
          />
          <Submit
            disabled={disabled || paper?.pencil === undefined}
            label="提交答案"
            onClick={() => void send({ type: 'transfer', phase, dueId })}
          />
        </article>
      ) : previous ? (
        <article className="cp-slip cp-review cp-transfer" data-phase={phase}>
          <div className="cp-position">
            <span>{previous.hit ? (paper?.attempts === 1 ? '独立答对' : '重答正确') : '这次没答对'}</span>
            <span>已通过 {status.transferred}/2 次检验</span>
          </div>
          <QuizText item={item} />
          {paper?.first && !paper.first.hit && (
            <p>首次选择　{optionText(item.options[paper.first.choice])}</p>
          )}
          <p className="good">答案　{optionText(item.options[item.key])}</p>
          <p>{item.why}</p>
          {!previous.hit && <p>答错后需间隔 24 小时才能重答，首次结果保留。</p>}
          <Forecast day={plan.day} status={status} />
        </article>
      ) : (
        <section className="cp-slip">
          <h2>检验尚未开放</h2>
          <p>
            {waiting ? '先通过隔日测。七日测最早在通关满 7 天后开放。' : '下次会用新情境考同一个句式。'}
          </p>
          <Forecast day={plan.day} status={status} />
        </section>
      )}
      <button type="button" className="btn secondary" onClick={() => go('today')}>
        回到今日复习
      </button>
    </>
  )
}

function useDeadline(status: CheckpointStatus) {
  const [, tick] = useState(0)
  const pending = !status.due ? status.nextAt : undefined
  useEffect(() => {
    if (pending === undefined) return
    const wake = () => tick((n) => n + 1)
    const timer = setTimeout(wake, Math.min(2147483647, Math.max(0, pending - Date.now()) + 1))
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [pending])
}

export function Checkpoint({ day, phase }: Props) {
  const { p, go, confirm, locked, assessment } = useApp()
  const d = useLesson(day)
  const plan = d.station
  const progress = stationProgress(p, day)
  const state = p.checkpoints?.[day]
  const status = checkpointStatus(p, day)
  useDeadline(status)
  const [notice, tell] = useState('')
  const [busy, wait] = useState(false)
  const saving = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const mode = !status.submitted || state?.active ? 'answer' : !status.passed ? 'repair' : 'done'
  const location =
    phase === 'check'
      ? [mode, state?.active?.locked.length ?? 0, state?.repaired.length ?? 0].join(':')
      : (status.dueId ?? 'receipt')
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location])
  async function send(action: CheckAction, expected = status.revision) {
    if (!plan || locked || assessment || saving.current) return false
    saving.current = true
    wait(true)
    tell('')
    try {
      let done = false
      const saved = await confirm((draft) => {
        if (draft.created === p.created)
          done = changeCheckpoint(draft, plan, expected, action, Date.now())
      })
      if (!saved || !done)
        tell(saved ? '进度已更新，请从当前题目继续。' : '保存失败，请检查设备空间后重试。')
      return saved && done
    } finally {
      saving.current = false
      wait(false)
    }
  }
  const lines = recordingKeys(d.quiz[2])
  const shared = { plan: plan!, state, status, disabled: locked || busy, send }
  return (
    <main className="checkpoint narrow stack" aria-label={stage[phase]}>
      <nav className="cp-top">
        <button className="link" type="button" onClick={() => go('journal/' + day)}>
          <ArrowLeft size={17} aria-hidden />
          回到手帐
        </button>
        <span>
          {stationLabel(day)}（{stage[phase]}）
        </span>
      </nav>
      <h1 tabIndex={-1} ref={heading}>
        {stationTitle(day)}
      </h1>
      {notice && (
        <p role="alert" className="warning">
          {notice}
        </p>
      )}
      {assessment ? (
        <section className="cp-slip">
          <p>{assessment.name} 尚未交卷，交卷后可继续。</p>
          <button className="btn secondary" type="button" onClick={() => go(assessment.route)}>
            继续作答
          </button>
        </section>
      ) : !plan || (state && !compatible(state, plan)) ? (
        <p className="warning">本站题目与存档不一致，请更新课件后再试。</p>
      ) : !progress.learned || !progress.practiced || !canCheck(p, day) ? (
        <section className="cp-slip">
          <p>
            {progress.needsKana
              ? '请先完成五十音入门。'
              : !progress.learned
                ? '先学本站词句，再完成委托。'
                : '完成本站委托后即可开始小测。'}
          </p>
          <button className="btn primary" type="button" onClick={() => go(progress.nextPath)}>
            {progress.nextLabel}
            <ArrowRight aria-hidden />
          </button>
        </section>
      ) : phase !== 'check' && (!status.passed || !state) ? (
        <section className="cp-slip">
          <p>通过小测后，还会有隔日测和七日测。</p>
          <button className="btn primary" type="button" onClick={() => go(checkpointPath(day))}>
            开始小测
          </button>
        </section>
      ) : phase !== 'check' && state ? (
        <Transfer {...shared} state={state} phase={phase} />
      ) : mode === 'answer' ? (
        <Paper {...shared} lines={lines} />
      ) : mode === 'repair' && state ? (
        <Repair {...shared} state={state} lines={lines} />
      ) : (
        state && <Finish {...shared} state={state} lines={lines} />
      )}
    </main>
  )
}
