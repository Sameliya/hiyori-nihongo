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
  Headphones,
  Inbox,
  List,
  Mail,
  MailOpen,
  Newspaper,
  PackageOpen,
  Phone,
  Stamp,
  Type,
} from 'lucide-react'
import { cx, dayPath, useApp } from '../lib/app'
import { stop } from '../lib/voice'
import { chapters } from '../story/chapters'
import { journalDay } from '../adventure/route'
import { checkpointPath } from '../checkpoint/engine'
import { atZero } from '../station/progress'
import { stationLabel, stationPlace, stationTitle } from '../station/terminology'
import { beginToday, resumeToday, type TodayPlan, type TodayRow, type TodayTask } from './plan'
import { useToday } from './useToday'
import type { Ticket } from './schema'
import { Work, useLocalRows } from './Work'
import { KnowledgePage } from '../knowledge'
import { KnowledgeReceipt, type ReviewResult } from '../knowledge/Drill'
import './today.css'

export { todayPlan } from './plan'

const clock = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23',
})
const icons = {
  checkpoint: Clock3,
  knowledge: Stamp,
  cards: Inbox,
  duty: Phone,
  press: Newspaper,
  recall: MailOpen,
  typecase: Type,
  office: PackageOpen,
}
function label(task: TodayTask) {
  switch (task.kind) {
    case 'checkpoint':
      return stationLabel(task.day) + '（' + (task.phase === 'tomorrow' ? '隔日测' : '七日测') + '）'
    case 'knowledge':
      return task.more ? '复习 ' + (task.more.length + 1) + ' 个知识点' : '复习一个知识点'
    case 'cards':
      return '复习 ' + task.cards.length + ' 张卡'
    case 'duty':
      return (
        '接' +
        (chapters
          .find((c) => c.id === task.id)
          ?.place.split('·')
          .at(-1) ?? '旅途') +
        '的回电'
      )
    case 'typecase':
      return '填写单词读音'
    case 'press':
      return '读小报回信'
    case 'recall':
      return '回到' + stationPlace(task.day)
    case 'office':
      return '重练 ' + task.ids.length + ' 个词'
  }
}
function hint(task: TodayTask) {
  switch (task.kind) {
    case 'checkpoint':
      return stationTitle(task.day)
    case 'knowledge':
      return '重做学过的题'
    case 'cards':
      return '想好再翻面'
    case 'duty':
      return '听留言，补全便签'
    case 'typecase':
      return stationLabel(task.day) + '（第 ' + (task.index + 1) + ' 盘）'
    case 'press':
      return '第 ' + (task.day - 60) + ' 期读者来信'
    case 'recall':
      return stationLabel(task.day) + (task.index ? '（补全句子）' : '（情境问答）')
    case 'office':
      return stationLabel(task.day) + '（读音练习）'
  }
}
const upNext = (plan: TodayPlan) => {
  if (plan.next?.task.kind === 'checkpoint')
    return plan.next.task.phase === 'tomorrow' ? '换个场景再练' : '一周后再练'
  if (plan.letters.pending.length) return '有新纸条待回复'
  if (plan.complete) return '今日复习已完成'
  if (plan.next)
    return plan.next.task.kind === 'recall'
      ? '换段对话再练'
      : plan.next.task.kind === 'office'
        ? '听词练读音'
        : plan.next.task.kind === 'typecase'
          ? '复习汉字读音'
          : plan.next.task.kind === 'press'
            ? '换句子练语法'
            : hint(plan.next.task)
  if (plan.nextAt) return '下次复习 ' + clock.format(plan.nextAt)
  if (plan.started) return '查看今天的清单'
  return '暂时没有要复习的内容'
}

export function TodayLink() {
  const { go, assessment } = useApp()
  const plan = useToday()
  const Icon = plan.complete ? Stamp : plan.next ? icons[plan.next.task.kind] : Inbox
  return (
    <button
      className={cx('today-link', plan.complete && 'finished')}
      onClick={() => go(assessment?.route ?? 'today')}
    >
      <Icon />
      <span>
        <b>{assessment ? '继续作答' : '今日复习'}</b>
        <small>{assessment ? assessment.name : upNext(plan)}</small>
      </span>
      {!assessment && plan.remaining > 0 && (
        <strong className="today-total">待办 {plan.remaining}</strong>
      )}
      <ChevronRight />
    </button>
  )
}

export function TodayReturn() {
  const { go, assessment } = useApp()
  const plan = useToday()
  if (!plan.started || assessment || !plan.remaining) return null
  return (
    <button className="today-return" onClick={() => go('today')}>
      <ArrowLeft />
      回到今日复习（待办 {plan.remaining}）
    </button>
  )
}

function Row({ row, playable, open }: { row: TodayRow; playable: boolean; open?: () => void }) {
  const { task, status } = row
  const Icon = icons[task.kind]
  const state =
    status === 'done'
      ? '已完成'
      : status === 'missing'
        ? '记录已更新'
        : status === 'waiting'
          ? '稍后再来'
          : playable
            ? ''
            : '待联网'
  const body = (
    <>
      <Icon />
      <span>
        <b>{label(task)}</b>
        <small>
          {row.arrival ? '（新）' : ''}
          {hint(task)}
        </small>
      </span>
      {open ? (
        <ChevronRight />
      ) : status === 'done' ? (
        <span className="today-check">
          <Check />
          {state}
        </span>
      ) : state ? (
        <small>{state}</small>
      ) : null}
    </>
  )
  return (
    <li className={cx(status === 'done' && 'done')} data-task={task.kind}>
      {open ? <button onClick={open}>{body}</button> : <div>{body}</div>}
    </li>
  )
}

const practices = [
  ['practice', '听说读写', '按站选练习', Headphones],
  ['recall', '旅途回访', '换场景补句子', MailOpen],
  ['office', '车站小邮局', '听词填假名', PackageOpen],
  ['typecase', '活字房', '汉字与读音', Type],
  ['press', '沿途小报', '校对进阶句式', Newspaper],
  ['duty', '替林值班', '核对留言细节', Phone],
  ['advanced', 'N1 词汇加练', '词义与搭配', BookOpen],
  ['transfer', '七天后的小纸条', '前两章的短对话', Mail],
] as const
function Library({ training }: { training: boolean }) {
  const { go, open } = useApp()
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const box = ref.current
    if (!training || !box) return
    box.open = true
    const frame = requestAnimationFrame(() => {
      box.querySelector('summary')?.focus({ preventScroll: true })
      box.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [training])
  return (
    <>
      <div className="today-tools">
        <button onClick={() => go('review')}>
          <Inbox />
          全部复习卡
        </button>
        <button onClick={() => open('错题')}>
          <Flag />
          错题本
        </button>
      </div>
      <details className="today-library" ref={ref}>
        <summary>
          专项练习 <ChevronRight />
        </summary>
        <div>
          {practices.map(([route, title, note, Icon]) => (
            <button key={route} onClick={() => go(route)}>
              <Icon />
              <span>
                <b>{title}</b>
                <small>{note}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      </details>
    </>
  )
}

export function TodayPage({
  knowledgeId,
  training = false,
}: { knowledgeId?: string; training?: boolean } = {}) {
  return knowledgeId ? (
    <KnowledgePage key={knowledgeId} id={knowledgeId} />
  ) : (
    <TodayQueue training={training} />
  )
}
function TodayQueue({ training }: { training: boolean }) {
  const [receipt, report] = useState<ReviewResult>()
  const { p, go, locked, confirm, assessment } = useApp()
  const plan = useToday()
  const { tasks, next, started, complete, remaining } = plan
  const letter = plan.letters.pending[0]
  const [menu, list] = useState<boolean>(training || !!letter || next?.task.kind === 'checkpoint')
  const [expanded, expand] = useState(false)
  const [saving, busy] = useState(false)
  const [warning, warn] = useState('')
  const { available, checking, online, retry } = useLocalRows(
    tasks,
    started && !menu && !assessment ? next : undefined,
  )
  const chosen = available.find((r) => r === next) ?? available[0]
  // A delayed connectivity event or a newly opened check must not pull
  // another exercise over a half-written answer.
  const [held, hold] = useState<Ticket['kind']>()
  const current = tasks.find((r) => r.task.kind === held && r.status === 'ready')
  const visible =
    current && (checking || available.includes(current)) ? current : checking ? undefined : chosen
  const active =
    started &&
    !menu &&
    !assessment &&
    !receipt &&
    !visible?.arrival &&
    visible?.task.kind !== 'checkpoint'
      ? visible
      : undefined
  const heldKind = active?.task.kind === 'checkpoint' ? undefined : active?.task.kind
  const journal = 'journal/' + journalDay(p)
  const first =
    !plan.nextAt &&
    !tasks.length &&
    p.day === 1 &&
    !p.steps[1]?.length &&
    !readRecord(p, 'adventure:v1:1')
  const starter = first && atZero(p)
  useEffect(() => {
    hold(heldKind)
    window.scrollTo({ top: 0, behavior: 'instant' })
    return stop
  }, [heldKind, menu, plan.date])

  async function open(row: TodayRow) {
    if (saving || locked || assessment) return
    const task = row.task
    if (task.kind === 'checkpoint') {
      go(checkpointPath(task.day, task.phase))
      return
    }
    busy(true)
    warn('')
    let entered = false
    const saved = await confirm((d) => {
      if (p.created !== d.created) return
      entered =
        started && p.today
          ? resumeToday(d, task.kind, p.today.startedAt, Date.now(), task)
          : beginToday(d, Date.now(), task.kind)
    })
    busy(false)
    if (!saved) warn('保存失败，请重试。')
    else if (!entered) warn('清单已更新，请重新选择。')
    else {
      hold(task.kind)
      list(false)
    }
  }
  const lead = chosen?.task.kind === 'checkpoint'
  const preview = expanded ? tasks : tasks.slice(0, 4)
  return (
    <div className="today-sheet">
      <nav className="today-nav" aria-label="复习导航">
        <button onClick={() => go(journal)}>
          <ArrowLeft />
          回到手帐
        </button>
        {active ? (
          <button onClick={() => list(true)}>
            <List />
            今日清单
          </button>
        ) : null}
      </nav>
      {assessment ? (
        <main className="today-paper stack">
          <h1>有未完成的试卷</h1>
          <p>请先完成{assessment.name}，交卷后再来复习。</p>
          <button className="btn primary" onClick={() => go(assessment.route)}>
            继续作答 <ArrowRight />
          </button>
        </main>
      ) : receipt ? (
        <KnowledgeReceipt result={receipt} onContinue={() => report(undefined)} />
      ) : active ? (
        <>
          <div className="today-ribbon">
            <b>{label(active.task)}</b>
            <span aria-live="polite">待办 {remaining}</span>
          </div>
          <Work key={plan.date + '-' + active.task.kind} row={active} onResult={report} />
        </>
      ) : (
        <main className="today-paper stack">
          <div className="today-head">
            <div>
              <small>{plan.date.replace(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/, '$1年$2月$3日')}</small>
              <h1>{complete ? '今日复习已完成' : '今日复习'}</h1>
            </div>
            {(remaining > 0 || complete) && (
              <span className={cx('today-count', complete && 'sealed')}>
                {complete ? (
                  <>
                    <Check />
                    完成
                  </>
                ) : (
                  <>
                    待办 <b>{remaining}</b>
                  </>
                )}
              </span>
            )}
          </div>
          <Library training={training} />
          {letter && (
            <button className="slip-link" onClick={() => go('transfer/' + letter.slip.day)}>
              <Mail />
              <span>
                <strong>七天后的小纸条</strong>
                <small>{stationLabel(letter.slip.day)}（情境问答）</small>
              </span>
              <ChevronRight />
            </button>
          )}
          {!tasks.length ? (
            <p className="today-empty">{letter ? '打开纸条，凭记忆答一次。' : '暂时没有要复习的内容'}</p>
          ) : (
            <>
              <p className="today-summary">
                {complete
                  ? '暂时没有要复习的内容'
                  : next?.task.kind === 'checkpoint'
                    ? '先做检验，再翻卡核对。'
                    : started
                      ? '选一项继续练习。'
                      : '先复习容易忘的内容。'}
              </p>
              <ol className="today-list">
                {preview.map((row) => (
                  <Row
                    key={row.task.kind === 'checkpoint' ? row.task.dueId : row.task.kind}
                    row={row}
                    playable={available.includes(row)}
                    open={
                      !saving && !locked && available.includes(row) ? () => void open(row) : undefined
                    }
                  />
                ))}
              </ol>
              {tasks.length > 4 && (
                <button className="link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
                  {expanded ? '收起清单' : '展开完整清单'}
                </button>
              )}
            </>
          )}
          {plan.nextAt != null && !remaining && (
            <p className="today-next">
              <Clock3 />
              下次复习 {clock.format(plan.nextAt)}
            </p>
          )}
          {!letter && plan.letters.done.length > 0 && (
            <button className="today-archive" onClick={() => go('transfer')}>
              <MailOpen />
              读过的纸条
              <ChevronRight />
            </button>
          )}
          {checking ? (
            <p role="status">正在检查离线课件…</p>
          ) : (
            <>
              {!online && tasks.some((r) => r.status === 'ready' && !available.includes(r)) && (
                <p className="today-offline">部分课件需要联网。可以先做已下载的练习。</p>
              )}
              {retry && (
                <button className="btn secondary" onClick={retry}>
                  重新加载课件
                </button>
              )}
              {chosen ? (
                <button
                  className={letter && !lead ? 'btn secondary' : 'btn primary'}
                  disabled={saving || locked}
                  onClick={() => void open(chosen)}
                >
                  {chosen.task.kind === 'checkpoint'
                    ? chosen.task.phase === 'week'
                      ? '开始七日测'
                      : '开始隔日测'
                    : started
                      ? '继续复习'
                      : '开始复习'}
                  <ArrowRight />
                </button>
              ) : (
                <button
                  className={letter ? 'btn secondary' : 'btn primary'}
                  onClick={() => go(starter ? 'starter/0' : first ? dayPath(1) : journal)}
                >
                  {starter
                    ? '继续学五十音'
                    : first
                      ? '从第 1 站出发'
                      : '回到' + stationLabel(journalDay(p))}
                  <ArrowRight />
                </button>
              )}
              {warning && <p role="alert">{warning}</p>}
            </>
          )}
        </main>
      )}
    </div>
  )
}
