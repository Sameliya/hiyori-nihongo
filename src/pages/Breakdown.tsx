import { useState } from 'react'
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, MessageCircleQuestion } from 'lucide-react'
import { useApp, cx } from '../lib/app'
import type { Course } from '../lib/course'
import { shuffle } from '../lib/exam'
import { mistake, fix, logEvent } from '../lib/profile'
import { Japanese } from '../ui/Japanese'
import './breakdown.css'
export function Breakdown({ d }: { d: Course }) {
  const { p, draft, open, commit } = useApp()
  const plan = d.syntax!
  const { depth, predicate, reading } = plan
  const id = 'position:' + d.day + ':clause'
  const chosen = Number(p.drafts[id])
  const focus = Number.isInteger(chosen) && d.parts[chosen] ? chosen : predicate
  const [expanded, expand] = useState(true)
  const [selection, select] = useState(-1)
  const [test, testing] = useState(false)
  const [order, setOrder] = useState<number[]>([])
  const visible = d.parts.flatMap((_, i) => (depth[i] >= 0 ? [i] : []))
  const spine = visible.filter((i) => depth[i] === 0)
  const current = d.parts[focus]
  const excerpt = (i: number) => plan.focus[i] || d.parts[i].text
  function locate(i: number) {
    draft(id, String(i))
    if (!test || selection === predicate) return
    select(i)
    commit((s) => {
      const key = 'clause:' + d.day
      logEvent(s, key, '阅读', i === predicate, 6, d.day)
      if (i === predicate) fix(s, key)
      else
        mistake(s, {
          id: key,
          day: d.day,
          skill: '阅读',
          prompt: '哪一段收束了主句的判断？',
          material: visible.map((j) => d.parts[j].text).join(''),
          answer: d.parts[predicate].text,
          given: d.parts[i].text,
          why: reading + ' ' + d.parts[predicate].note,
          options: order.map((j) => d.parts[j].text),
        })
    })
  }
  function quiz() {
    if (!test) {
      const pool = visible
        .filter((i) => i !== predicate)
        .sort(
          (a, b) =>
            Number(!['话题', '谓语', '主语', '接续', '引语'].includes(d.parts[a].tag)) -
            Number(!['话题', '谓语', '主语', '接续', '引语'].includes(d.parts[b].tag)),
        )
      const choices = [predicate, ...pool.slice(0, 3)]
      setOrder(shuffle(choices.length, Math.floor(Math.random() * 100000)).map((i) => choices[i]))
    }
    select(-1)
    testing(!test)
  }
  const blind = test && selection !== predicate
  return (
    <article className="paper pad stack breakdown">
      <div className="row split wrap">
        <h2>长句解析</h2>
        <button className="chip" aria-pressed={test} onClick={quiz}>
          {test ? '退出自测' : '主干自测'}
        </button>
      </div>
      {blind ? (
        <section className="clause-test stack">
          <p>哪一段收束了主句的判断？先读完整句，再从下面选择。</p>
          <p className="test-sentence" lang="ja">
            {visible.map((i) => (
              <Japanese key={i} day={d.day} text={d.parts[i].text} interactive={false} />
            ))}
          </p>
          <div className="answer-grid parsed-test">
            {order.map((i, j) => (
              <button
                key={i}
                data-fragment={i}
                className={cx('test-fragment answer', selection === i && 'incorrect')}
                aria-pressed={selection === i}
                onClick={() => locate(i)}
              >
                <b>{String.fromCharCode(65 + j)}</b>
                <Japanese interactive={false} text={d.parts[i].text.replace(/[、。]+$/, '')} />
              </button>
            ))}
          </div>
          {selection >= 0 && (
            <p className="feedback warn" role="status">
              这一段作{current.tag}。{current.note} 再看看它和后面哪个词相连。
            </p>
          )}
        </section>
      ) : (
        <>
          {test && (
            <p className="feedback ok" role="status">
              答对了。再把省略的部分逐一放回原句。
            </p>
          )}
          <section className="main-clause">
            <b className="clause-label">主句结构</b>
            <div className="spine-line" lang="ja">
              {spine.map((i, k) => (
                <span key={i}>
                  {(k ? i > spine[k - 1] + 1 : i > 0 || !!plan.focus[i]) && (
                    <span className="ellipsis">…</span>
                  )}
                  <button onClick={() => locate(i)} aria-pressed={focus === i} className="spine">
                    <Japanese day={d.day} text={excerpt(i)} interactive={false} />
                  </button>
                </span>
              ))}
            </div>
            <p>{reading}</p>
          </section>
          <button
            className="row split parse-switch"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? '收起分段' : '展开分段'}
            <span>
              {visible.length} 段 {expanded ? <ChevronUp /> : <ChevronDown />}
            </span>
          </button>
          {expanded && (
            <div className="parsed">
              {visible.map((i) => {
                const part = d.parts[i],
                  outer = depth[i] === 0
                const selected = focus === i
                const core = plan.focus[i]
                const [left, right] = core ? part.text.split(core) : ['', '']
                return (
                  <div className="parse-row" key={i} data-depth={depth[i]}>
                    <button
                      className={cx('fragment', outer && 'outer', selected && 'lit')}
                      onClick={() => locate(i)}
                      aria-pressed={selected}
                      aria-expanded={selected}
                    >
                      <span className="role">
                        {outer ? (i === predicate ? '谓语' : '主句') : part.tag}
                      </span>
                      <span lang="ja">
                        {core ? (
                          <>
                            {left}
                            <strong>{core}</strong>
                            {right}
                          </>
                        ) : (
                          <Japanese text={part.text} interactive={false} day={d.day} />
                        )}
                      </span>
                    </button>
                    {selected && <p className="fragment-note">{part.note}</p>}
                  </div>
                )
              })}
            </div>
          )}
          <div className="clause-inspector stack short" aria-live="polite">
            <div className="row split wrap">
              <b>
                {depth[focus] === -1
                  ? '省略的成分'
                  : depth[focus] === 0
                    ? '主句（' + current.tag + '）'
                    : '第 ' + depth[focus] + ' 层（' + current.tag + '）'}
              </b>
              <span className="muted small">
                第 {focus + 1}/{d.parts.length} 段
              </span>
            </div>
            <Japanese text={current.text} day={d.day} />
            {(!expanded || depth[focus] === -1) && <p>{current.note}</p>}
            {d.parts.map((_, i) =>
              depth[i] === -1 && i !== focus ? (
                <button key={i} className="link" onClick={() => locate(i)}>
                  这里省略了什么？
                </button>
              ) : null,
            )}
            <div className="row split wrap">
              <button
                className="link"
                onClick={() => locate((focus + d.parts.length - 1) % d.parts.length)}
              >
                <ChevronLeft />
                上一段
              </button>
              <button
                className="link"
                onClick={() => {
                  draft(id, String(focus))
                  open('伴学', '诊断', '请解释本段与全句的关系。', d.day)
                }}
              >
                <MessageCircleQuestion />
                请伴学讲解
              </button>
              <button className="link" onClick={() => locate((focus + 1) % d.parts.length)}>
                下一段
                <ChevronRight />
              </button>
            </div>
          </div>
        </>
      )}
    </article>
  )
}
