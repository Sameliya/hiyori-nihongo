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
import { stationPlace } from '../station/terminology'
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
  done: '已接到回电',
}
export const dateLabel = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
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
  let title = book.finished === book.rows.length ? '查看值班簿' : '替林值班'
  let detail = '已接到回电 ' + book.finished + '/17 次'
  if (active) {
    const { status, v } = active
    title = status === 'new' ? '替林值班（' + stationPlace(v.day) + '）' : label[status] + '　' + v.title
    switch (status) {
      case 'new':
        detail = v.title
        break
      case 'waiting':
        detail = dateLabel.format(active.due) + ' 后接回电'
        break
      case 'done':
        detail = '回看便签和首答'
        break
      case 'later':
        detail = '听留言填空'
        break
      default:
        detail = '继续上次的交接'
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
        已交班 {book.handoffs}/17 次，已接到回电 {book.finished} 次
      </p>
      <dl>
        {book.scores.map((s, i) => (
          <div key={i}>
            <dt>{['听留言', '核对依据', '隔天回电'][i]}</dt>
            <dd>{s.first ? s.right + '/' + s.first : '未答'}</dd>
          </div>
        ))}
      </dl>
      <small>只统计首答。留言和回电需一遍听完、不看稿就答对。核对时须选对做法和两处依据。</small>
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
          N1 备考记录
          <ChevronRight />
        </button>
      </nav>
      <h1>替林值班</h1>
      <p className="duty-preface">听留言，选出两处依据，替林交班。24 小时后再接回电，补全交接簿。</p>
      {!online && (
        <div className="duty-offline" role="status">
          {!local
            ? '正在查找本机来信…'
            : unavailable
              ? '本班来信尚未下载，请先选已保存的来信。'
              : '离线时只能打开已保存的来信。'}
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
              {stationPlace(lead.v.day)}（{region(lead.v.day).level}）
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
        <h2 className="wash-title">值班地点</h2>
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
                  {stationPlace(v.day)}（{region(v.day).level}）
                </small>
                {status === 'waiting' && (
                  <small>
                    <Clock3 />
                    {dateLabel.format(due)} 可接回电
                  </small>
                )}
              </span>
              <span>
                {missing
                  ? '未保存'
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
          {['听留言', '选依据', waiting ? '等回电' : '接回电'][i]}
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
