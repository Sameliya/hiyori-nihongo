import { readRecord } from '../lib/domains'
import { useLayoutEffect, useRef } from 'react'
import { ArrowRight, BookOpen, Check, Paperclip, RotateCcw } from 'lucide-react'
import { useApp, cx } from '../lib/app'
import { clip, clueKey, clueText, readClue } from '../lib/closeReading'
import type { Course } from '../lib/course'
import './close-reading.css'

const letters = ['A', 'B', 'C', 'D']
export function CloseReading({
  d,
  next,
  back,
  size,
  spacing,
}: {
  d: Course
  next: () => void
  back: () => void
  size: number
  spacing: number
}) {
  const { p, commit, locked } = useApp()
  const key = clueKey(d.day)
  const raw = readRecord(p, key)
  const { selected, marked, first } = readClue(p, d)
  const { prompt, choices, why, correct } = d.clue
  const right = selected === correct
  const question = useRef<HTMLElement>(null)
  const report = useRef<HTMLDivElement>(null)
  const pick = (event: Parameters<typeof clip>[3]) =>
    commit((s) => {
      clip(s, d, raw, event)
    }, key)
  useLayoutEffect(() => {
    const el = marked ? report.current : question.current
    el?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [marked])
  return (
    <article className="paper pad close-reading">
      <header ref={question} className="clue-heading">
        <div className="row split wrap">
          <h2 className="row">
            <Paperclip size={19} />
            夹一句原文
          </h2>
          <button className="link" onClick={back}>
            <BookOpen size={16} />
            回正文
          </button>
        </div>
        <p lang={d.day > 35 ? 'ja' : 'zh-CN'}>{prompt}</p>
      </header>
      <div
        className="clue-passage"
        role="group"
        aria-label="夹住一处依据"
        lang="ja"
        style={{ fontSize: size, lineHeight: spacing }}
      >
        {clueText(d).map(({ phrase, pick: n, paragraph }, i) =>
          n == null ? (
            <span key={i} className={paragraph ? 'clue-break' : undefined}>
              {phrase}
            </span>
          ) : (
            <button
              key={i}
              className={cx(
                'clue-fragment',
                marked && n === correct && 'solution',
                marked && !right && n === selected && 'incorrect',
              )}
              aria-pressed={n === selected}
              disabled={locked || marked}
              onClick={() => pick({ type: 'select', n })}
            >
              <span aria-hidden="true">{letters[n]}</span>
              <span>{phrase}</span>
            </button>
          ),
        )}
      </div>
      {marked ? (
        <div ref={report} className="clue-report stack" role="status">
          <div className={cx('feedback', right ? 'ok' : 'warn')}>
            <strong>
              {right ? (first === correct ? '第一次就找到了' : '这次夹对了') : '再看一眼这句'}
            </strong>
            {first != null && first !== correct && (
              <p>
                第一次夹的　<span lang="ja">{choices[first]}</span>
              </p>
            )}
            <p>
              <b>原文依据</b>
            </p>
            <p lang="ja">{choices[correct]}</p>
            <p>{why}</p>
          </div>
          <button
            className="btn primary"
            disabled={locked && !right}
            onClick={() => (right ? next() : pick({ type: 'retry' }))}
          >
            {right ? '进入写作' : '再夹一次'}
            {right ? <ArrowRight /> : <RotateCcw />}
          </button>
        </div>
      ) : (
        <div className="clue-dock">
          <span>{selected == null ? '点一条画线的句子' : '已夹 ' + letters[selected] + ' · 可改选'}</span>
          <button
            disabled={locked || selected == null}
            className="btn primary"
            onClick={() => pick({ type: 'grade' })}
          >
            <Check />
            核对依据
          </button>
        </div>
      )}
    </article>
  )
}
