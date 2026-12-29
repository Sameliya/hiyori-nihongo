import { readRecord } from '../lib/domains'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, RotateCcw, Ticket } from 'lucide-react'
import { cx, useApp } from '../lib/app'
import { dayLabel, routes } from '../lib/course'
import { shuffle } from '../lib/exam'
import { stop } from '../lib/voice'
import { chapterFor, pageArt } from '../story/chapters'
import { currentStop, journalDay, stopFor } from '../adventure/route'
import { newSeed } from '../adventure/session'
import { Picture } from '../ui/Loading'
import { AudioSequence } from '../ui/AudioSequence'
import { useActionView } from '../ui/useActionView'
import { stationCards } from './cards'
import { changeGuide, guideKey, locate, messageKey, readGuide, type GuideAction } from './guide'
import './departure.css'

const beginnings = [
  [0, '刚学会读假名', '在车站买午饭'],
  [2, '能听懂日常对话', '去港口帮忙演纸芝居'],
  [4, '能读新闻和评论', '参与旧车站的布展'],
] as const
export function Departure() {
  const { p, go, confirm, locked } = useApp()
  const raw = readRecord(p, guideKey)
  const s = readGuide(raw)
  const status = s && locate(s)
  const [busy, setBusy] = useState(false)
  const [issue, warn] = useState('')
  const q = status && stationCards[status.index]
  const audio = q?.kind === '听留言'
  const disabled = busy || locked
  const choice = s?.current.value
  const review = choice !== undefined
  const enabled = !audio || s?.current.heard || s?.current.shown
  const controls = useActionView(!review && !!audio && !!enabled && (s?.current.shown ? 'read' : 'heard'))
  const feedback = useActionView(review && 'picked')
  const day = journalDay(p)
  const target = status?.route.start
  useEffect(() => {
    window.scrollTo(0, 0)
    return stop
  }, [status?.index, status?.complete])
  async function send(action: GuideAction) {
    if (disabled) return
    if (action.type !== 'heard') stop()
    setBusy(true)
    let updated = false
    const saved = await confirm((draft) => {
      updated = changeGuide(draft, raw, action)
    })
    setBusy(false)
    warn(saved && !updated ? '这份路书刚在别处更新，请按当前页继续。' : '')
  }
  async function depart(n: number) {
    if (busy) return
    if (!locked) {
      setBusy(true)
      const saved = await confirm((draft) => {
        draft.day = n
        delete draft.drafts[currentStop]
      })
      setBusy(false)
      if (!saved) return
    }
    go('journal/' + n)
  }
  return (
    <main className="departure narrow">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('postmap/' + day)}>
          来信地图
          <ChevronRight />
        </button>
      </nav>
      <h1>{status?.complete ? '你的起点' : '找个起点'}</h1>
      {issue && (
        <p role="alert" className="feedback warn">
          {issue}
        </p>
      )}
      {!s || !status || !q || !target ? (
        <>
          <section className="route-slip stack">
            <div className="departure-letter">
              <Picture image="letter-haru" alt="柴犬小晴" />
              <p>田中老师留了几张便条。先挑一件办得到的事，再看看从哪一站上车。</p>
            </div>
            <p>每组读一张便条、听一段留言，再替人传句话。最多三组，只用来帮你选课。</p>
            <div className="ticket-list">
              {beginnings.map(([first, title, subtitle]) => (
                <button
                  key={first}
                  disabled={disabled}
                  onClick={() => void send({ type: 'start', first, seed: newSeed() })}
                >
                  <Ticket />
                  <span>
                    <strong>{title}</strong>
                    <small>{subtitle}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </div>
            <button className="link" onClick={() => go('kana')}>
              还不熟悉假名？先去五十音 <ArrowRight />
            </button>
          </section>
          <section className="departure-skip">
            <h2 className="wash-title">我想自己选</h2>
            {routes.map((r) => (
              <button key={r.level} onClick={() => void depart(r.start)}>
                <strong>{r.level}</strong>
                <span>
                  {chapterFor(r.start).place} · {r.study}
                </span>
                <ChevronRight />
              </button>
            ))}
            <button onClick={() => go('readiness')}>
              <strong>N1</strong>
              <span>直接去备考</span>
              <ChevronRight />
            </button>
          </section>
        </>
      ) : status.complete ? (
        <section className="route-slip stack">
          <Picture className="guide-photo" image={pageArt(target)} alt={chapterFor(target).place} />
          <div>
            <small>
              {status.route.level} 课段 · {status.route.study}
            </small>
            <h2>
              {chapterFor(target).place} · {dayLabel(target)}
            </h2>
          </div>
          <p>从「{stopFor(target)?.title}」开始试试看。选好后，首页会翻到这里，之前学过的内容都保留。</p>
          <button className="btn primary" disabled={busy} onClick={() => void depart(target)}>
            从第 {target} 站出发
            <ArrowRight />
          </button>
          {target === 86 && (
            <button className="link" onClick={() => go('trial')}>
              想多做些新题？试试 N1 短卷
              <ArrowRight />
            </button>
          )}
          <h3>刚才的差事</h3>
          <p>
            共试了 {s.answers.length} 件，独立听懂 {status.audible} 条留言
            {status.helped ? '，看原文 ' + status.helped + ' 次' : ''}
            {status.skip ? '，跳过 ' + status.skip + ' 件' : ''}
            。这几道题只能帮你选起点，不能认定考试等级。
          </p>
          {status.indices.map((i, n) => {
            const old = s.answers[n],
              item = stationCards[i]
            return (
              <details key={i}>
                <summary>
                  {item.title}
                  <small>
                    {old.value === -1
                      ? '跳过'
                      : old.value === item.correct
                        ? old.shown
                          ? '看过原文'
                          : '已完成'
                        : '再看看'}
                  </small>
                </summary>
                <p lang="ja">{item.text}</p>
                <p>{item.why}</p>
              </details>
            )
          })}
          <button className="link" disabled={disabled} onClick={() => void send({ type: 'restart' })}>
            <RotateCcw />
            重选起点
          </button>
        </section>
      ) : (
        <section className="route-slip stack" key={status.index}>
          <div className="row split">
            <small>
              第 {1 + Math.floor(s.answers.length / 3)} 组 · {q.kind}
            </small>
            <span>{(status.index % 3) + 1} / 3</span>
          </div>
          <h2>{q.title}</h2>
          <p>{q.prompt}</p>
          {audio && (
            <div className="row split wrap">
              <AudioSequence
                lines={[messageKey(status.index)]}
                label={s.current.heard || review ? '再听一遍' : '听留言'}
                after={() => {
                  if (!s.current.heard && !review) void send({ type: 'heard' })
                }}
              />
              {!s.current.shown && !review && (
                <button disabled={disabled} className="link" onClick={() => void send({ type: 'show' })}>
                  不方便听，看原文
                </button>
              )}
            </div>
          )}
          {(!audio || s.current.shown || review) && (
            <blockquote className="guide-text" lang="ja">
              {q.text}
            </blockquote>
          )}
          <div className="guide-choices" ref={controls} role="group" aria-label="选择做法">
            {shuffle(3, s.seed + status.index).map((i) => (
              <button
                key={i}
                disabled={disabled || review || !enabled}
                lang={q.kind === '传句话' ? 'ja' : 'zh-CN'}
                className={cx(
                  review && i === q.correct && 'best',
                  review && i !== q.correct && choice === i && 'picked',
                )}
                aria-pressed={choice === i}
                onClick={() => void send({ type: 'answer', value: i })}
              >
                {q.choices[i]}
                {review && i === q.correct && <Check aria-label="参考做法" />}
              </button>
            ))}
          </div>
          {review ? (
            <div className="guide-feedback stack" ref={feedback} role="status">
              <b>
                {choice === -1
                  ? '这件事先放一放'
                  : choice === q.correct
                    ? '办好了'
                    : audio
                      ? '这里容易听岔'
                      : '再读一遍这句'}
              </b>
              <p>{q.why}</p>
              <button
                className="btn primary"
                disabled={disabled}
                onClick={() => void send({ type: 'next' })}
              >
                {status.index % 3 === 2 ? '看看下一站' : '下一件'}
                <ArrowRight />
              </button>
            </div>
          ) : (
            <button
              className="link"
              disabled={disabled}
              onClick={() => void send({ type: 'answer', value: -1 })}
            >
              不太确定，跳过
            </button>
          )}
        </section>
      )}
    </main>
  )
}
