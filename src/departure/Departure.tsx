import { readRecord } from '../lib/domains'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, RotateCcw, Ticket } from 'lucide-react'
import { cx, useApp } from '../lib/app'
import { routes } from '../lib/course'
import { setPlacement } from '../station/progress'
import { stationTitle, stationLabel, stationPlace, chapterLabel } from '../station/terminology'
import { shuffle } from '../lib/exam'
import { stop } from '../lib/voice'
import { chapterFor, pageArt } from '../story/chapters'
import { journalDay } from '../adventure/route'
import { newSeed } from '../adventure/session'
import { Picture } from '../ui/Loading'
import { AudioSequence } from '../ui/AudioSequence'
import { useActionView } from '../ui/useActionView'
import { stationCards } from './cards'
import { changeGuide, guideKey, locate, messageKey, readGuide, type GuideAction } from './guide'
import './departure.css'

const beginnings = [
  [0, '刚学会假名', '车站的午餐'],
  [2, '能听懂日常对话', '港口的纸芝居'],
  [4, '能读新闻和评论', '旧车站布展'],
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
      if (draft.created !== p.created) return
      updated = changeGuide(draft, raw, action)
      if (!updated) return
      if (action.type === 'start' && draft.onboarding === 'undecided') draft.onboarding = 'skipped'
      if (action.type === 'next') {
        const revised = readGuide(readRecord(draft, guideKey))
        const destination = revised && locate(revised)
        if (destination?.complete) setPlacement(draft, destination.route.start)
      }
    })
    setBusy(false)
    warn(saved && !updated ? '另一页已更新进度，请从当前题目继续。' : '')
  }
  async function depart(n: number) {
    if (disabled) return
    setBusy(true)
    let selected = false
    const saved = await confirm((draft) => {
      if (draft.created === p.created && readRecord(draft, guideKey) === raw)
        selected = setPlacement(draft, n)
    })
    setBusy(false)
    if (saved && selected) go('journal/' + n)
    else warn('起点未保存，请核对进度后重试。')
  }
  return (
    <main className="departure narrow">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('postmap/' + day)}>
          旅途地图
          <ChevronRight />
        </button>
      </nav>
      <h1>{status?.complete ? '推荐起点' : '测一下当前水平'}</h1>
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
              <p>选出最接近你当前水平的一项。</p>
            </div>
            <p>每组 3 题，读便条、听留言、传句话。最多 3 组，答完推荐起点。</p>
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
            <button className="link" onClick={() => go('starter/0')}>
              从五十音开始 <ArrowRight />
            </button>
          </section>
          <section className="departure-skip">
            <h2 className="wash-title">自己选起点</h2>
            {routes.map((r) => (
              <button key={r.level} onClick={() => void depart(r.start)}>
                <strong>{r.level}</strong>
                <span>
                  {r.study}（{stationPlace(r.start)}）
                </span>
                <ChevronRight />
              </button>
            ))}
            <button onClick={() => go('readiness')}>
              <strong>N1</strong>
              <span>去备考</span>
              <ChevronRight />
            </button>
          </section>
        </>
      ) : status.complete ? (
        <section className="route-slip stack">
          <Picture className="guide-photo" image={pageArt(target)} alt={chapterFor(target).place} />
          <div>
            <small>
              {chapterLabel(target)}（{status.route.level}）
            </small>
            <h2>
              {stationLabel(target)} {stationTitle(target)}
            </h2>
          </div>
          <p>
            {p.onboarding === 'placed' && p.placement === target
              ? '手帐已翻到这一站。'
              : '建议从这一站开始。'}
            {target > 1 ? '前面未学的站会标为“已跳过”，可随时补学。' : '从自我介绍开始，已有进度会保留。'}
          </p>
          <button className="btn primary" disabled={busy} onClick={() => void depart(target)}>
            从{stationLabel(target)}出发
            <ArrowRight />
          </button>
          {target === 86 && (
            <button className="link" onClick={() => go('trial')}>
              做一份 N1 短卷
              <ArrowRight />
            </button>
          )}
          <h3>答题记录</h3>
          <p>
            共 {s.answers.length} 题，未看原文听对 {status.audible} 题
            {status.helped ? '，看原文 ' + status.helped + ' 次' : ''}
            {status.skip ? '，跳过 ' + status.skip + ' 题' : ''}
            。结果只用于推荐起点，不代表考试等级。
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
                          ? '看原文后答对'
                          : '答对'
                        : '答错'}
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
              第 {1 + Math.floor(s.answers.length / 3)} 组（{q.kind}）
            </small>
            <span>第 {(status.index % 3) + 1}/3 题</span>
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
                  看原文（辅助）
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
                  ? '已跳过'
                  : choice === q.correct
                    ? '答对了'
                    : audio
                      ? '对照原文再听'
                      : '再读一遍'}
              </b>
              <p>{q.why}</p>
              <button
                className="btn primary"
                disabled={disabled}
                onClick={() => void send({ type: 'next' })}
              >
                {status.index % 3 === 2 ? '继续' : '下一题'}
                <ArrowRight />
              </button>
            </div>
          ) : (
            <button
              className="link"
              disabled={disabled}
              onClick={() => void send({ type: 'answer', value: -1 })}
            >
              跳过这题
            </button>
          )}
        </section>
      )}
    </main>
  )
}
