import { activityLabel } from '../lib/feedbackLabels'
import { readRecord } from '../lib/domains'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Highlighter, RotateCcw } from 'lucide-react'
import type { Question } from '../lib/course'
import { cx, useApp } from '../lib/app'
import { setLink, stepFrom } from './benchmarks'
import { firstPaper, fullPapers, formName, isFull, recordingKeys } from '../lib/editions'
import { shuffle } from '../lib/exam'
import { catalog, useCoaching, usePaper } from '../lib/resources'
import { stop } from '../lib/voice'
import { AudioSequence } from '../ui/AudioSequence'
import { Pronounced } from '../ui/Japanese'
import {
  entryKey,
  fullSummary,
  parts,
  readEntry,
  remedialPath,
  submitPractice,
  type PracticeAction,
  type Update,
} from './progress'
import type { Pointers } from '../../content/repair/types'
import './revisit.css'

export function Revisit({ id, n, part }: { id: string; n: number; part?: string }) {
  const { p, go } = useApp()
  // No previews of the answers, even via a deep link or a second browser tab.
  if (!isFull(id) || !firstPaper(p, id) || !Number.isInteger(n) || n < 1 || n > 101)
    return (
      <main className="study-log narrow stack">
        <h1>考后练习</h1>
        <p>首次交卷后，可在这里练习新例句、查找原文依据或重听关键句。</p>
        <button className="btn primary" onClick={() => go(isFull(id) ? 'exam/' + id : 'exam')}>
          查看试卷 <ArrowRight />
        </button>
      </main>
    )
  return <Work key={id + ':' + n} id={id} n={n} step={stepFrom(part)} />
}
function Work({ id, n, step }: { id: string; n: number; step: number }) {
  const { p, go, confirm, locked, open } = useApp()
  const q = usePaper(id)[n - 1]
  const item = useCoaching(id)[n - 1]
  const raw = readRecord(p, entryKey(id, n))
  const state = readEntry(raw)
  const [busy, wait] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const history = fullSummary(p, id)
  const group = step
    ? setLink(
        history,
        n,
        step,
        fullPapers.map((q) => (q === id ? history : fullSummary(p, q))),
        catalog.tests,
      )
    : undefined
  const current = history.todo.indexOf(n)
  const issue = p.mistakes['exam:' + id + ':' + q.id]
  const next = history.todo.find((v) => v > n) ?? history.todo[0]
  const first = history.first!.sitting.answers[n - 1]
  const key = useRef(raw)
  key.current = raw
  async function act(action: PracticeAction) {
    if (busy || locked) return
    const before = key.current
    wait(true)
    await confirm((draft) => {
      submitPractice(draft, id, q, item, before, action)
    })
    wait(false)
  }
  useEffect(() => () => stop(), [])
  useEffect(() => {
    if (state.picked != null || state.seen)
      ref.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [state.picked, state.seen, state.done])
  return (
    <main className="study-log narrow stack">
      <nav className="post-nav">
        <button onClick={() => go('readiness')}>
          <ArrowLeft />
          备考记录
        </button>
        <button onClick={() => go('result/' + id + '/' + history.first!.at)}>
          首次答卷
          <ChevronRight />
        </button>
      </nav>
      <header>
        <small>
          {formName(id)} 第 {n} 题（{q.type}）
        </small>
        <h1>{'choices' in item ? '换个例句练习' : q.bank === '听力' ? '重听关键句' : '找出原文依据'}</h1>
        {group ? (
          <small>
            {group.title}（本组第 {group.step} 题）
          </small>
        ) : (
          current >= 0 && <small>本卷还剩 {history.todo.length} 题</small>
        )}
      </header>
      <article className="study-page stack">
        {'choices' in item ? (
          <>
            <h2>{activityLabel(item.prompt)}</h2>
            <p className="coach-context" lang="ja">
              {item.context}
            </p>
            <div className="trial-options" role="group" aria-label="新语境">
              {shuffle(3, p.created + n * 31 + id.charCodeAt(id.length - 1)).map((i, pos) => (
                <button
                  key={i}
                  disabled={busy || locked || state.picked != null}
                  lang="ja"
                  aria-pressed={state.picked === i}
                  onClick={() => void act({ type: 'answer', position: i })}
                >
                  <span>{pos + 1}</span>
                  <span>{item.choices[i]}</span>
                </button>
              ))}
            </div>
            {state.picked != null && (
              <section className="coach-feedback stack" ref={ref}>
                <p role="status" className={cx('feedback', state.done ? 'good' : 'warn')}>
                  {state.done
                    ? state.first === item.correct
                      ? '首次答对'
                      : '已订正，保留首次选择'
                    : '你选了「' + item.choices[state.picked] + '」。请再看一遍上下文。'}
                </p>
                <strong lang="ja">
                  {item.reading ? <Pronounced term={item.focus} reading={item.reading} /> : item.focus}
                </strong>
                <p>{item.why}</p>
                {!state.done && (
                  <button
                    className="btn secondary"
                    disabled={busy || locked}
                    onClick={() => void act({ type: 'clear' })}
                  >
                    <RotateCcw />
                    重新选择
                  </button>
                )}
              </section>
            )}
          </>
        ) : (
          <Evidence item={item} q={q} state={state} act={act} locked={busy || locked} reference={ref} />
        )}
      </article>
      {(state.seen || state.picked != null) && (
        <details className="study-page old-answer">
          <summary>查看原题和首次作答</summary>
          {q.material && (
            <p lang="ja" className="evidence-original">
              {q.material}
            </p>
          )}
          <p lang="ja">{q.prompt}</p>
          <p>{first < 0 ? '首次未答' : '首次选择　' + q.answers[first]}</p>
          <p>
            参考答案　<span lang="ja">{q.answers[0]}</span>
          </p>
          <p>{q.why}</p>
        </details>
      )}
      {state.done && (
        <div className="stack">
          {group ? (
            <button className="btn primary" onClick={() => go(group.more?.route ?? 'readiness')}>
              {group.more ? '下一题（' + group.more.name + '）' : '返回备考记录'} <ArrowRight />
            </button>
          ) : next ? (
            <button className="btn primary" onClick={() => go(remedialPath(id, next))}>
              继续练习第 {next} 题 <ArrowRight />
            </button>
          ) : (
            <button className="btn primary" onClick={() => go('readiness')}>
              返回备考记录 <ArrowRight />
            </button>
          )}
          {issue && !issue.solved && (
            <button className="link" onClick={() => open('错题', issue.id)}>
              到错题本重做原题
              <ChevronRight />
            </button>
          )}
          <small>考后练习单独保存，不影响原题订正和首次成绩。</small>
        </div>
      )}
    </main>
  )
}
function Evidence({
  q,
  item,
  state,
  act,
  locked,
  reference,
}: {
  q: Question
  item: Pointers
  state: Update
  act: (action: PracticeAction) => void
  locked: boolean
  reference: React.RefObject<HTMLElement | null>
}) {
  const { p } = useApp()
  const listen = q.bank === '听力'
  const lines = parts(q, item)
  const instant = q.type === '即时应答'
  const order = shuffle(q.answers.length, p.created + item.number)
  const audio = recordingKeys(q, order)
  const targetLines = [...new Set(lines.filter((t) => t.target).map((t) => t.line))]
  const show = !listen || state.heard || state.replay
  const selected = state.proposed
  return (
    <>
      <h2>{item.seek}</h2>
      {listen && (
        <>
          <AudioSequence
            lines={audio}
            label={state.heard ? '重听整段' : '听原题'}
            after={() => {
              if (!state.heard && !state.seen) act({ type: 'heard' })
            }}
          />
          {!show && (
            <button className="link" disabled={locked} onClick={() => act({ type: 'reveal' })}>
              查看文字稿
            </button>
          )}
        </>
      )}
      {show && instant && (
        <>
          {state.replay && <p lang="ja">{q.material}</p>}
          <div className="trial-options" role="group" aria-label="回答选项">
            {order.map((i, j) => (
              <button
                key={i}
                onClick={() => act({ type: 'mark', position: i })}
                aria-pressed={selected[0] === i}
                disabled={locked || state.seen}
              >
                <span>{j + 1}</span>
                <span lang="ja">
                  {state.replay || state.seen ? q.answers[i] : '第 ' + (j + 1) + ' 个回答'}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {show && !instant && (
        <>
          <p className="evidence-question" lang="ja">
            {q.prompt}
          </p>
          <small>
            <Highlighter size={15} /> 选出支持答案的原句，最多 4 处。
            {state.seen ? '浅绿色标出参考依据，黄线标出你的选择。' : ''}
          </small>
          <div
            className="evidence-lines"
            role="group"
            aria-label={listen ? '听力原话' : '阅读材料'}
            lang="ja"
          >
            {lines.map((line, i) => (
              <button
                key={i}
                aria-pressed={selected.includes(i)}
                disabled={locked || state.seen}
                className={cx(
                  state.seen && line.target && 'reference',
                  i > 0 && lines[i - 1].line !== line.line && 'new-para',
                )}
                onClick={() => act({ type: 'mark', position: i })}
              >
                {line.text}
              </button>
            ))}
          </div>
        </>
      )}
      {show && !state.seen && (
        <button
          className="btn primary compare-selection"
          disabled={locked || !selected.length}
          onClick={() => act({ type: 'compare' })}
        >
          {instant ? '核对回答' : '核对依据（已选 ' + selected.length + ' 处）'} <ArrowRight />
        </button>
      )}
      {state.seen && (
        <section className="coach-feedback stack" ref={reference}>
          <p role="status" className="feedback">
            {instant
              ? selected[0] === 0
                ? '回答正确'
                : '这个回答与对方的话不符。'
              : selected.some((i) => lines[i]?.target)
                ? '选中了参考依据，请对照下方原句。'
                : '所选原句与参考依据不同，请再看一遍。'}
          </p>
          {listen && <AudioSequence lines={targetLines.map((i) => audio[i])} label="听关键句" />}
          <div className="coach-quotes" lang="ja">
            {item.evidence.map((v) => (
              <p key={v}>{v}</p>
            ))}
            {instant && <strong>→ {q.answers[0]}</strong>}
          </div>
          <p>{item.comparison}</p>
          {state.done ? (
            <span className="good">已核对</span>
          ) : (
            <button className="btn primary" disabled={locked} onClick={() => act({ type: 'finished' })}>
              <Check />
              完成核对
            </button>
          )}
        </section>
      )}
    </>
  )
}
