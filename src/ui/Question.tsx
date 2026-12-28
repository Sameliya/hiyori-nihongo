import { useEffect, useState } from 'react'
import { Check, Square, Volume2, X } from 'lucide-react'
import { spokenOptions, type Question } from '../lib/course'
import { shuffle } from '../lib/exam'
import { play, stop, useAudio } from '../lib/voice'
import { cx } from '../lib/app'
import { TeachingText, Japanese } from './Japanese'
export function listenScript(q: Question, order: number[]) {
  const lines = q.material.split('\n')
  if (q.type !== '即时应答') lines.push(q.prompt)
  if (spokenOptions(q)) lines.push(...order.map((i) => q.answers[i]))
  return lines
}
export function AudioSequence({
  lines,
  once = false,
  played = false,
  after,
  rate = 1,
  label = '播放听力',
}: {
  lines: string[]
  once?: boolean
  played?: boolean
  after?: () => void
  rate?: number
  label?: string
}) {
  const current = useAudio()
  const [pos, setPos] = useState(-1)
  const [message, setMessage] = useState('')
  useEffect(() => () => stop(), [])
  function run(i: number) {
    if (i === lines.length) {
      setPos(-1)
      after?.()
      return
    }
    setPos(i)
    setMessage('')
    void play(lines[i], {
      speed: rate,
      end: () => run(i + 1),
      failed: (t) => {
        setMessage(t)
        setPos(-1)
      },
    })
  }
  const running = !!current && pos >= 0 && lines[pos] === current
  return (
    <div className="row wrap">
      <button
        className="sound"
        disabled={once && (played || running)}
        onClick={() => {
          if (running) {
            stop()
            setPos(-1)
          } else run(0)
        }}
      >
        {running ? <Square size={16} /> : <Volume2 />}
        {running
          ? (once ? '播放中' : '停止') + ' · ' + (pos + 1) + ' / ' + lines.length
          : once && played
            ? '已播放'
            : label}
      </button>
      {message && <span className="warning">{message}</span>}
    </div>
  )
}
type Props = {
  q: Question
  orderSeed: number
  answer: number
  pick?: (i: number) => void
  reveal?: boolean
  timed?: boolean
  played?: boolean
  onPlayed?: () => void
  hideMaterial?: boolean
  continuous?: boolean
}
export function QuestionCard({
  q,
  orderSeed,
  answer,
  pick,
  reveal = false,
  timed = false,
  played = false,
  onPlayed,
  hideMaterial = false,
  continuous = false,
}: Props) {
  const order = shuffle(q.answers.length, orderSeed)
  const listen = q.bank === '听力',
    hidden = !reveal && spokenOptions(q)
  return (
    <div className="question-card">
      <span className="badge">{q.type}</span>
      <p className="muted small" lang="ja">
        {q.instruction}
      </p>
      {q.material && !hideMaterial && (!listen || reveal) && (
        <div className="passage" lang="ja">
          {q.day && q.day <= 15
            ? q.material.split('\n').map((s, i) => (
                <span key={i}>
                  {i > 0 && '\n'}
                  <Japanese text={s} day={q.day} interactive={false} />
                </span>
              ))
            : q.material}
        </div>
      )}
      <h3 lang="ja">
        {hidden ? (
          '请听材料和选项，按播放顺序选择。'
        ) : q.day && q.day <= 15 ? (
          <TeachingText text={q.prompt} day={q.day} />
        ) : (
          q.prompt
        )}
      </h3>
      {listen && !continuous && (
        <AudioSequence
          key={q.id}
          lines={listenScript(q, order)}
          once={timed && !reveal}
          played={played}
          after={onPlayed}
        />
      )}
      <div className="answer-grid" role="group" aria-label="作答选项">
        {order.map((j, i) => (
          <button
            key={j}
            className={cx(
              'answer',
              reveal && j === 0 && 'correct',
              reveal && answer === j && j !== 0 && 'incorrect',
            )}
            aria-pressed={answer === j}
            disabled={!pick || reveal}
            onClick={() => pick?.(j)}
          >
            <b>{i + 1}</b>
            <span lang="ja">{hidden ? '第 ' + (i + 1) + ' 个回答' : q.answers[j]}</span>
            {(reveal ? j === 0 : answer === j) && <Check size={16} />}
            {reveal && answer === j && j !== 0 && <X />}
          </button>
        ))}
      </div>
      {reveal && (
        <div className={'feedback ' + (answer === 0 ? 'ok' : 'warn')} role="status">
          <strong>
            {answer === 0 ? '回答正确' : answer < 0 ? '未作答' : '再辨一遍'} · {q.answers[0]}
          </strong>
          <p>
            <TeachingText text={q.why} day={q.day || 100} />
          </p>
        </div>
      )}
    </div>
  )
}
