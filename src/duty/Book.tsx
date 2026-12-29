import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardList,
  Clock3,
  Headphones,
  MailOpen,
  Phone,
  Stamp,
} from 'lucide-react'
import { useApp, cx } from '../lib/app'
import { catalog } from '../lib/resources'
import { region } from '../lib/course'
import { Picture } from '../ui/Loading'
import { chapterNumber, pageArt } from '../story/chapters'
import { journalDay } from '../adventure/route'
import { useLocalLessons } from '../adventure/Atlas'
import { dutyPath, progress, type Status } from './record'
import './duty.css'

const label: Record<Status, string> = {
  new: '接班',
  call: '听留言',
  desk: '核对来信',
  waiting: '已交班',
  later: '接回电',
  done: '已回电',
}
export const dateLabel = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
export function useClockAt(due?: number) {
  const [, update] = useState(0)
  useEffect(() => {
    if (!due) return
    const tick = () => update((n) => n + 1)
    const timer = window.setTimeout(tick, Math.min(2147483600, Math.max(0, due - Date.now()) + 50))
    window.addEventListener('pageshow', tick)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pageshow', tick)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [due])
}
export function useShifts(source?: number) {
  const { p } = useApp()
  const day = source ?? journalDay(p)
  const book = useMemo(() => progress(p, catalog.voice.duties, day), [p.drafts, p.domains, day])
  const first = book.waiting[0]?.due
  const current = first && first <= Date.now() ? progress(p, catalog.voice.duties, day) : book
  useClockAt(current.waiting[0]?.due)
  return current
}
type Book = ReturnType<typeof progress>
export function DutyLink({
  source,
  chapter,
  showAll = false,
}: {
  source?: number
  chapter?: string
  showAll?: boolean
}) {
  const { go } = useApp()
  const book = useShifts(source)
  const active = chapter ? book.rows.find((row) => row.ch.id === chapter) : book.next
  if (!active && !showAll) return null
  let title = book.finished === book.rows.length ? '翻看值班簿' : '替林值班'
  let detail = book.finished + ' / 17 班已回电'
  if (active) {
    const { status, ch, v } = active
    title =
      status === 'new' ? '替林值班 · ' + ch.place.split('·').at(-1) : label[status] + ' · ' + v.title
    switch (status) {
      case 'new':
        detail = v.title
        break
      case 'waiting':
        detail = dateLabel.format(active.due) + ' 后再听一条新留言'
        break
      case 'done':
        detail = '重看当时的便签和第一次作答'
        break
      case 'later':
        detail = '一条新留言，自己填一行'
        break
      default:
        detail = '你的便签还夹在这页'
    }
  }
  return (
    <button className="duty-invite" onClick={() => go(dutyPath(active?.v.id))}>
      {active?.status === 'later' ? <Phone /> : <ClipboardList />}
      <span>
        <b>{title}</b>
        <small>{detail}</small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function DutyTally({ book }: { book: Book }) {
  return (
    <section className="duty-tally">
      <h2 className="wash-title">值班簿</h2>
      <p>
        已交班 {book.handoffs} / 17 次　已回电 {book.finished} 次
      </p>
      <dl>
        {book.scores.map((s, i) => (
          <div key={i}>
            <dt>{['留言', '查证', '隔天回电'][i]}</dt>
            <dd>{s.first ? s.right + ' / ' + s.first : '未试'}</dd>
          </div>
        ))}
      </dl>
      <small>只看首答。两次接听要一遍听完、没看稿就答对。查证要同时选对做法和两处依据。</small>
    </section>
  )
}

export function Roster({ unavailable = false }: { unavailable?: boolean }) {
  const { go, open, p } = useApp()
  const book = useShifts()
  const { local, online } = useLocalLessons('duty')
  const ready = book.rows.filter((c) => !local || local.has(c.v.day))
  const lead =
    ready.find((c) => c === book.next) ??
    ready.find((c) => c.ch.start <= journalDay(p) && journalDay(p) <= c.ch.end && c.status === 'new') ??
    ready.find((c) => c.status === 'new')
  return (
    <main className="duty duty-roster">
      <nav className="post-nav">
        <button onClick={() => go('journal')}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('readiness')}>
          备考记录
          <ChevronRight />
        </button>
      </nav>
      <h1>替林值班</h1>
      <p className="duty-preface">
        听一条留言，夹下两处依据，替林把事情交代清楚。隔 24 小时，接一通新电话，自己写下答案。
      </p>
      {!online && (
        <div className="duty-offline" role="status">
          {!local
            ? '正在查看已存的信…'
            : unavailable
              ? '这一班还没下载，先挑本机存好的信。'
              : '离线中，只能打开存好的信。'}
          <button className="link" onClick={() => open('离线')}>
            离线课件 <ChevronRight />
          </button>
        </div>
      )}
      {lead && (online || local) && (
        <button className="duty-feature" onClick={() => go(dutyPath(lead.v.id))}>
          <Picture image={pageArt(lead.v.day)} alt="" />
          <span>
            <small>
              {lead.ch.place} · {region(lead.v.day).level}
            </small>
            <strong>{lead.v.title}</strong>
            <b>
              {label[lead.status]}
              <ArrowRight />
            </b>
          </span>
        </button>
      )}
      <section className="duty-roster-page">
        <h2 className="wash-title">十七处接班地</h2>
        {book.rows.map(({ v, record, ch, status, due }) => {
          const missing = !online && !local?.has(v.day)
          return (
            <button
              className={cx('duty-row', status)}
              key={v.id}
              disabled={missing}
              onClick={() => go(dutyPath(v.id))}
            >
              <small>{chapterNumber(ch)}</small>
              <span>
                <b>{v.title}</b>
                <small>
                  {ch.place}　·　{region(v.day).level}
                </small>
                {status === 'waiting' && (
                  <small>
                    <Clock3 />
                    {dateLabel.format(due)} 可回电
                  </small>
                )}
              </span>
              <span>
                {missing
                  ? '未存'
                  : record?.cards.at(-1)?.last && !record.cards.at(-1)?.closed
                    ? '看回执'
                    : label[status]}
              </span>
              {status === 'done' ? <Check /> : <ChevronRight />}
            </button>
          )
        })}
      </section>
      <DutyTally book={book} />
    </main>
  )
}

export function Steps({ stage, waiting = false }: { stage: number; waiting?: boolean }) {
  return (
    <ol className="duty-steps" aria-label="值班进度">
      {[Headphones, MailOpen, Phone].map((Icon, i) => (
        <li
          key={i}
          aria-current={stage === i ? 'step' : undefined}
          className={cx(stage > i && 'checked')}
        >
          {stage > i ? <Stamp /> : <Icon />}
          {['听留言', '夹证据', waiting ? '等回电' : '接回电'][i]}
        </li>
      ))}
    </ol>
  )
}
export function DutyNav() {
  const { go } = useApp()
  return (
    <nav className="post-nav">
      <button onClick={() => go('duty')}>
        <ArrowLeft />
        值班簿
      </button>
      <button onClick={() => go('journal')}>
        <BookOpen />
        回到手帐
      </button>
    </nav>
  )
}
