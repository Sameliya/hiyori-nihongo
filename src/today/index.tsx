import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  Inbox,
  List,
  MailOpen,
  Newspaper,
  PackageOpen,
  Phone,
  Stamp,
  Type,
} from 'lucide-react'
import { cx, dayPath, useApp } from '../lib/app'
import { stop } from '../lib/voice'
import { chapters, chapterFor } from '../story/chapters'
import { journalDay } from '../adventure/route'
import { TransferLink } from '../pilot'
import { transferPlan } from '../pilot/transfer'
import { beginToday, resumeToday, todayPlan, type TodayPlan, type TodayRow } from './plan'
import type { Ticket } from './schema'
import { Work, useLocalRows } from './Work'
import { KnowledgePage } from '../knowledge'
import { KnowledgeReceipt, type ReviewResult } from '../knowledge/Drill'
import './today.css'

export { todayPlan } from './plan'

const clock = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23',
})
const icons = {
  knowledge: Stamp,
  cards: Inbox,
  duty: Phone,
  press: Newspaper,
  recall: MailOpen,
  typecase: Type,
  office: PackageOpen,
}
function label(task: Ticket) {
  switch (task.kind) {
    case 'knowledge':
      return task.more ? '回想 ' + (task.more.length + 1) + ' 个知识点' : '回想一个知识点'
    case 'cards':
      return '翻看 ' + task.cards.length + ' 张卡'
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
      return '写出整词的读音'
    case 'press':
      return '读小报的回信'
    case 'recall':
      return '回到' + chapterFor(task.day).place.split('·').at(-1)
    case 'office':
      return '回投 ' + task.ids.length + ' 个词'
  }
}
function hint(task: Ticket) {
  switch (task.kind) {
    case 'knowledge':
      return '再试一次学过的题'
    case 'cards':
      return '先回想，再翻面'
    case 'duty':
      return '听一条新留言，补全便签'
    case 'typecase':
      return '第 ' + task.day + ' 站 · 第 ' + (task.index + 1) + ' 盘'
    case 'press':
      return '第 ' + (task.day - 60) + ' 期 · 读者来信'
    case 'recall':
      return '第 ' + task.day + ' 站 · ' + (task.index ? '自己补一句' : '换个情境辨意思')
    case 'office':
      return '第 ' + task.day + ' 站 · 先写读音再投信'
  }
}

function useToday() {
  const { p } = useApp()
  const [now, tick] = useState(Date.now)
  const plan = useMemo(() => todayPlan(p, now), [p, now])
  const letters = useMemo(() => transferPlan(p, now), [p.drafts, p.domains, p.transfer, now])
  const paused = plan.tasks.some((row) => row.status === 'waiting')
  useEffect(() => {
    const refresh = () => tick(Date.now())
    const midnight = new Date(now)
    midnight.setHours(24, 0, 0, 0)
    const next = Math.min(
      midnight.getTime(),
      plan.nextAt ?? Infinity,
      letters.next,
      paused ? now + 30000 : Infinity,
    )
    const timer = window.setTimeout(refresh, Math.max(50, next - Date.now() + 25))
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [now, plan.nextAt, letters.next, paused])
  return { ...plan, letters }
}
const cycle = (plan: TodayPlan) => (plan.complete ? '今天已收好' : plan.started ? '接着回想' : '今日回想')
const upNext = (plan: TodayPlan) => {
  if (plan.complete) return '收好 ' + plan.done + ' 件 · 明天再来'
  if (plan.next) return label(plan.next.task) + ' · 共 ' + plan.tasks.length + ' 件'
  if (plan.nextAt) return clock.format(plan.nextAt) + ' 再来'
  if (plan.started) return '查看今天的清单'
  return '暂时没有到期的练习'
}

export function TodayLink() {
  const { go, assessment } = useApp()
  const plan = useToday()
  const slip = plan.letters.pending.length > 0
  const Icon = slip ? MailOpen : plan.complete ? Stamp : plan.next ? icons[plan.next.task.kind] : Inbox
  return (
    <button
      className={cx('today-link', plan.complete && !slip && 'finished')}
      onClick={() => go(assessment?.route ?? 'today')}
    >
      <Icon />
      <span>
        <b>{assessment ? '继续作答' : '今日回想'}</b>
        <small>{assessment ? assessment.name : slip ? '七天后的小纸条 · 等你答复' : upNext(plan)}</small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function TodayReturn() {
  const { p, go, assessment } = useApp()
  if (!p.today || assessment) return null
  const plan = todayPlan(p, Date.now())
  if (!plan.started || plan.complete) return null
  return (
    <button className="today-return" onClick={() => go('today')}>
      <ArrowLeft />
      回到今日回想 · 已收好 {plan.done} / {plan.tasks.length} 件
    </button>
  )
}

function Row({ row, playable, open }: { row: TodayRow; playable: boolean; open?: () => void }) {
  const { task, status } = row
  const Icon = icons[task.kind]
  const state =
    status === 'done'
      ? '已收好'
      : status === 'missing'
        ? '记录有变'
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
        <small>{hint(task)}</small>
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
    <li className={cx(status === 'done' && 'done')}>
      {open ? <button onClick={open}>{body}</button> : <div>{body}</div>}
    </li>
  )
}

export function TodayPage({ knowledgeId }: { knowledgeId?: string } = {}) {
  return knowledgeId ? <KnowledgePage key={knowledgeId} id={knowledgeId} /> : <TodayQueue />
}
function TodayQueue() {
  const [receipt, report] = useState<ReviewResult>()
  const { p, go, locked, confirm, assessment } = useApp()
  const plan = useToday()
  const { tasks, next, started, complete } = plan
  const pending = plan.letters.pending.length > 0
  const [menu, list] = useState(pending)
  const [saving, busy] = useState(false)
  const [warning, warn] = useState('')
  const { available, checking, online, retry } = useLocalRows(
    tasks,
    started && !menu && !assessment ? next : undefined,
  )
  const chosen = available.find((r) => r === next) ?? available[0]
  // A delayed connectivity event must not pull a different exercise on top of
  // a half-written answer. Hold this task until it is submitted or set aside.
  const [held, hold] = useState<Ticket['kind']>()
  const current = tasks.find((r) => r.task.kind === held && r.status === 'ready')
  const visible =
    current && (checking || available.includes(current)) ? current : checking ? undefined : chosen
  const active = started && !menu && !assessment && !receipt ? visible : undefined
  const journal = 'journal/' + journalDay(p)
  const first =
    !plan.nextAt &&
    !tasks.length &&
    p.day === 1 &&
    !p.steps[1]?.length &&
    !readRecord(p, 'adventure:v1:1')
  const canStart = !started && !!next && !!chosen
  useEffect(() => {
    hold(active?.task.kind)
    window.scrollTo({ top: 0, behavior: 'instant' })
    return stop
  }, [active?.task.kind, menu, plan.date])

  async function open(row: TodayRow) {
    if (!p.today || saving || locked) return
    busy(true)
    const when = p.today.startedAt
    const saved = await confirm((d) => {
      resumeToday(d, row.task.kind, when, Date.now())
    })
    busy(false)
    if (saved) {
      hold(row.task.kind)
      list(false)
    } else warn('没有存下这一页，请再试一次。')
  }
  async function begin() {
    if (saving || locked || !canStart) return
    busy(true)
    const saved = await confirm((d) => {
      beginToday(d, Date.now())
    })
    busy(false)
    if (!saved) warn('没能保存今天的清单，请再试一次。')
    else list(false)
  }

  return (
    <div className="today-sheet">
      <nav className="today-nav" aria-label="回想导航">
        <button onClick={() => go(journal)}>
          <ArrowLeft />
          回到手帐
        </button>
        {active ? (
          <button onClick={() => list(true)}>
            <List />
            今日清单
          </button>
        ) : (
          <span>今日回想</span>
        )}
      </nav>
      {assessment ? (
        <main className="today-paper stack">
          <h1>先回考场</h1>
          <p>正在做{assessment.name}。交卷后，今天的回想还在这里。</p>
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
            <span aria-live="polite">
              已收好 {plan.done} / {tasks.length} 件
            </span>
          </div>
          <Work key={plan.date + '-' + active.task.kind} row={active} onResult={report} />
        </>
      ) : (
        <main className="today-paper stack">
          <div className="today-head">
            <div>
              <small>{plan.date.replaceAll('-', ' · ')}</small>
              <h1>{pending ? '有新口信' : cycle(plan)}</h1>
            </div>
            {tasks.length > 0 && (
              <span className={cx('today-count', complete && 'sealed')}>
                {complete ? (
                  <>
                    <Check />
                    收讫
                  </>
                ) : (
                  <>
                    清单
                    <br />
                    {plan.done} / {tasks.length}
                  </>
                )}
              </span>
            )}
          </div>
          <TransferLink />
          {!tasks.length ? (
            <p className="today-empty">
              {pending
                ? '纸条可以慢慢读，每一张都会等你回来。'
                : first
                  ? '学过的词会寄到这里。第一课从博多站的一句自我介绍开始。'
                  : plan.nextAt
                    ? '手头的都练过了。下次回想从这里接着来。'
                    : '今天的练习都收好了。继续走几站，还会收到新问题。'}
            </p>
          ) : (
            <>
              <p>
                {complete
                  ? '今天就到这里。过几站，再试试自己能不能想起来。'
                  : started
                    ? '每做完一件，就在这里打个勾。'
                    : '今天的清单最多三件。开始后就不再添题。'}
              </p>
              <ol className="today-list">
                {tasks.map((row) => (
                  <Row
                    key={row.task.kind}
                    row={row}
                    playable={available.includes(row)}
                    open={started && available.includes(row) ? () => open(row) : undefined}
                  />
                ))}
              </ol>
            </>
          )}
          {!started && plan.nextAt != null && !tasks.length && (
            <p className="today-next">
              <Clock3 />
              {clock.format(plan.nextAt)} 后再来
            </p>
          )}
          {!pending && plan.letters.done.length > 0 && (
            <button className="today-archive" onClick={() => go('transfer')}>
              <MailOpen />
              读过的纸条
              <ChevronRight />
            </button>
          )}
          {checking ? (
            <p role="status">正在找已保存的课件…</p>
          ) : (
            <>
              {!online && tasks.some((r) => r.status === 'ready' && !available.includes(r)) && (
                <p className="today-offline">这次没带全课件。已保存的可以先做，其余等联网再来。</p>
              )}
              {retry && (
                <button className="btn secondary" onClick={retry}>
                  重新加载课件
                </button>
              )}
              {canStart ? (
                <button
                  className={pending ? 'btn secondary' : 'btn primary'}
                  disabled={saving || locked}
                  onClick={() => void begin()}
                >
                  开始回想
                  <ArrowRight />
                </button>
              ) : started && chosen ? (
                <button
                  className={pending ? 'btn secondary' : 'btn primary'}
                  disabled={saving || locked}
                  onClick={() => void open(chosen)}
                >
                  接着回想
                  <ArrowRight />
                </button>
              ) : (
                <button
                  className={pending ? 'btn secondary' : 'btn primary'}
                  onClick={() => go(first ? dayPath(1) : journal)}
                >
                  {first ? '去学第一课' : '继续旅行'}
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
