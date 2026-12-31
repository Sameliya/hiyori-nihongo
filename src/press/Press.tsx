import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Clock3,
  MailOpen,
  Newspaper,
  PenLine,
} from 'lucide-react'
import type { Issue, PressNote } from '../../content/press/types'
import { useApp, cx, dayPath } from '../lib/app'
import { dayLabel, region } from '../lib/course'
import { useIssue } from '../lib/resources'
import { stop } from '../lib/voice'
import { chapterFor, pageArt } from '../story/chapters'
import { journalDay, stopFor } from '../adventure/route'
import { AudioButton } from '../ui/AudioButton'
import { Picture, Loading } from '../ui/Loading'
import { Flipbook } from '../ui/Flipbook'
import { useActionView } from '../ui/useActionView'
import {
  articleKey,
  editIssue,
  firstDay,
  indexOfDay,
  issueKey,
  issuePath,
  issueState,
  optionsFor,
  printed,
  readIssue,
  readingOrder,
  type PrintAction,
} from './desk'
import './press.css'

const releaseTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const number = (day: number) => String(day - firstDay + 1).padStart(2, '0')
export function Press({ source, replies = false }: { source?: number; replies?: boolean }) {
  const { p, go } = useApp()
  const [now, tick] = useState(Date.now)
  const book = useMemo(() => readingOrder(p, now), [p.drafts, p.domains, now])
  const [initial] = useState(() => book.suggested.day)
  const day = source && indexOfDay(source) ? source : initial
  const here = book.list[day - firstDay]
  const address = chapterFor(day)
  const next = book.due.find((q) => q.day !== day) ?? book.newDay
  useEffect(() => {
    const refresh = () => tick(Date.now())
    const t = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      clearInterval(t)
    }
  }, [])
  return (
    <main className="press narrow">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + (source ? day : journalDay(p)))}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('readiness')}>
          N1 备考记录 <ChevronRight />
        </button>
      </nav>
      <header className="press-mast">
        <div>
          <h1>沿途小报</h1>
          <span>已出刊 {book.printed}/40 期</span>
        </div>
        <select
          aria-label="选择小报期数"
          value={day}
          onChange={(e) => go(issuePath(Number(e.target.value)))}
        >
          {book.list.map((b) => (
            <option key={b.day} value={b.day}>
              第 {number(b.day)} 期　{chapterFor(b.day).place}《{stopFor(b.day)?.title}》
              {b.complete
                ? '（回信已读）'
                : b.available
                  ? '（有新回信）'
                  : b.s.published !== undefined
                    ? '（已出刊）'
                    : b.n || b.page.active
                      ? '（校稿中）'
                      : ''}
            </option>
          ))}
        </select>
      </header>
      <div className="press-headline">
        <span>
          {address.place}（{region(day).level}）　{dayLabel(day)}
        </span>
        <button onClick={() => go(dayPath(day, 0))}>
          查看本课 <ArrowRight />
        </button>
      </div>
      <Loading route={issuePath(day)}>
        <EditionPage
          key={day}
          day={day}
          now={now}
          replies={replies}
          nextDay={next?.day}
          nextReply={!!next?.available}
        />
      </Loading>
      <section className="desk-footer">
        <h2 className="wash-title">校对手记</h2>
        <p>每期校完三句话就能出刊。24 小时后，在三封回信里重温这些句式。</p>
        <p>
          校稿首答正确 {book.firstHits}/{book.answerCount}，回信首答正确 {book.freshHits}/
          {book.freshCount}
        </p>
        {book.due.length > 0 && (
          <button className="link" onClick={() => go(issuePath(book.due[0].day) + '/reply')}>
            <MailOpen />
            读第 {number(book.due[0].day)} 期回信（待阅 {book.due.length} 期）
            <ChevronRight />
          </button>
        )}
        <button className="link" onClick={() => go('typecase/' + day)}>
          去活字房排字 <ArrowRight />
        </button>
        {here.s.published !== undefined && (
          <button className="link" onClick={() => go('adventure/' + day)}>
            回到「{stopFor(day)?.title}」<ArrowRight />
          </button>
        )}
      </section>
    </main>
  )
}

type PageProps = { day: number; now: number; replies: boolean; nextDay?: number; nextReply: boolean }
function EditionPage({ day, now, replies, nextDay, nextReply }: PageProps) {
  const { p, go, confirm, locked } = useApp()
  const issue = useIssue(day)
  const [busy, wait] = useState(false)
  const [issueError, warn] = useState('')
  const raw = readRecord(p, issueKey(day))
  const edition = useMemo(() => readIssue(raw), [raw])
  const { mode, page, n, review, due, available, complete } = issueState(edition, now)
  const showPaper = edition.published !== undefined && (!replies || !available || complete)
  const [printing, print] = useState(false)
  const article = issue.notes[n]
  const mark = page.active
  const received = mode === 'news'
  const focus = useActionView(review && 'response')
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    return stop
  }, [n, day, showPaper])
  const submit = async (action: PrintAction) => {
    if (busy || locked) return
    stop()
    wait(true)
    let accepted = false
    const saved = await confirm((profile) => {
      accepted = editIssue(profile, issue, raw, mode, n, action)
    })
    wait(false)
    if (saved && accepted && action.type === 'advance' && n === 2 && !received) print(true)
    warn(saved && !accepted ? '校样已更新，请核对当前这句。' : '')
  }
  if (showPaper)
    return (
      <>
        <section className="press-paper">
          <div className="press-banner">
            <div>
              <small>第 {number(day)} 期（已出刊）</small>
              <h2>{stopFor(day)?.title}</h2>
              <span>校稿首答正确 {edition.proof.done.filter((a) => a.first === 0).length}/3</span>
            </div>
            <Flipbook
              play={printing}
              sheet="press-sheet"
              still="press-rest"
              cols={4}
              rows={4}
              className="print-film"
              alt="小晴守在印刷机旁，等一份新报纸"
            />
          </div>
          {complete ? (
            <p className="desk-printed">
              <Check />
              回信已读完，首答正确 {edition.news.done.filter((a) => a.first === 0).length}/3
            </p>
          ) : available ? (
            <button className="btn primary" onClick={() => go(issuePath(day) + '/reply')}>
              <MailOpen />
              {n || mark ? '接着读回信' : '拆开三封回信'}
              <ArrowRight />
            </button>
          ) : (
            <p className="press-time">
              <Clock3 />
              {releaseTime.format(due!)} 后收回信
            </p>
          )}
          {issue.notes.map((a, i) => (
            <article className="published-note" key={i}>
              <small>
                0{i + 1}　{a.pattern}
              </small>
              <p lang="ja">{printed(a)}</p>
              <Explanation issue={issue} note={a} n={i} />
              {complete && (
                <details>
                  <summary>
                    读者来信（{edition.news.done[i].first === 0 ? '首答正确' : '已订正'}）
                  </summary>
                  <p lang="ja">{a.news[0]}</p>
                  <p>{a.news[4]}</p>
                  <AudioButton text={a.news[0]} label="听这封来信" speed={p.speed} />
                </details>
              )}
            </article>
          ))}
          <button
            className="btn secondary"
            onClick={() => go(nextDay ? issuePath(nextDay) + (nextReply ? '/reply' : '') : 'readiness')}
          >
            {nextDay ? (nextReply ? '读下一期的回信' : '再校一期') : '查看 N1 备考记录'}
            <ArrowRight />
          </button>
        </section>
      </>
    )
  const [sentence, , , , why] = article[mode]
  const order = optionsFor(p.created, day, n, mode)
  const right = mark?.last === 0
  return (
    <section className="press-paper" key={mode + n}>
      <div className="press-strip">
        <span>
          {received ? <MailOpen /> : <PenLine />}
          {received ? '读者来信' : '校稿'}（{n + 1}/3）
        </span>
        <span aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <i key={i} className={cx((i < n || (i === n && right)) && 'proofed')} />
          ))}
        </span>
      </div>
      <div className="press-feature">
        <Picture image={pageArt(day)} alt="" />
        <div>
          <strong>{stopFor(day)?.title}</strong>
          <p>{received ? '这段话的意思是哪一个？' : '选一句合适的说法填进空白。'}</p>
        </div>
      </div>
      <blockquote className="press-quote" lang="ja">
        {received ? (
          sentence
        ) : (
          <>
            {sentence.split('＿＿')[0]}
            <mark>{review ? article.proof[1] : '＿＿'}</mark>
            {sentence.split('＿＿')[1]}
          </>
        )}
      </blockquote>
      {received && <AudioButton text={sentence} label="听这封来信" speed={p.speed} />}
      <div className="press-choices" role="group" aria-label={received ? '回信的意思' : '校对短讯'}>
        {order.map((v) => (
          <button
            lang={received ? 'zh-CN' : 'ja'}
            key={v}
            aria-pressed={mark?.last === v}
            disabled={review || busy || locked}
            className={cx(
              review && v === 0 && 'proper',
              review && v !== 0 && mark?.last === v && 'rejected',
            )}
            onClick={() => void submit({ type: 'answer', value: v })}
          >
            <span>{article[mode][v + 1]}</span>
            {review && v === 0 && <Check aria-label="参考答案" />}
          </button>
        ))}
      </div>
      {issueError && <p role="alert">{issueError}</p>}
      {review && (
        <div className="press-result" ref={focus}>
          <div role="status">
            <strong>
              {right
                ? mark!.first === 0
                  ? received
                    ? '答对了'
                    : '可以付印'
                  : '改好了'
                : received
                  ? '再读一遍'
                  : '这句还要改'}
            </strong>
            <p>{why}</p>
          </div>
          {right && <Explanation issue={issue} note={article} n={n} />}
          <button
            className="btn primary"
            disabled={busy || locked}
            onClick={() => void submit({ type: right ? 'advance' : 'correct' })}
          >
            {!right
              ? '再选一次'
              : received
                ? n === 2
                  ? '收好回信'
                  : '下一封信'
                : n === 2
                  ? '开印'
                  : '下一段'}
            <ArrowRight />
          </button>
        </div>
      )}
      {received && (
        <button className="link" onClick={() => go(issuePath(day))}>
          翻回这一期 <Newspaper />
        </button>
      )}
    </section>
  )
}

function Explanation({ issue, note, n }: { issue: Issue; note: PressNote; n: number }) {
  const { p, open, save, locked } = useApp()
  const id = articleKey(issue.day, n)
  const audio = printed(note)
  const name = '～' + note.pattern
  const entry = { id, day: issue.day, kind: '语法' as const, audio }
  return (
    <div className="press-gloss">
      <p>
        <b lang="ja">{name}</b>　{note.sense}
      </p>
      <small>{note.link}</small>
      <div>
        <AudioButton label="听例句" text={audio} speed={p.speed} />
        <button
          className="link"
          disabled={locked && !p.items[id]}
          onClick={() => {
            if (p.items[id]) open('收藏', name)
            else
              save(
                { ...entry, front: name, back: note.sense + '\n' + note.link + '\n' + audio },
                {
                  ...entry,
                  front: note.proof[0],
                  back: audio + '\n' + note.sense + '\n' + note.link,
                  skill: '语法',
                },
              )
          }}
        >
          {p.items[id] ? <Check /> : <Bookmark />}
          {p.items[id] ? '查看收藏' : '收藏并加入复习'}
        </button>
      </div>
    </div>
  )
}
