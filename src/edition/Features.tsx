import { useState, useRef, useLayoutEffect } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, BookOpenCheck, Check } from 'lucide-react'
import { useApp } from '../lib/app'
import { catalog, useFeature } from '../lib/resources'
import { shuffle } from '../lib/exam'
import { Downloads } from '../ui/Downloads'
import { knowledgePath } from '../knowledge/mastery'
import { nodeDue } from '../knowledge/schedule'
import { labels, folio } from './lineup'
import { featureReport, pairPath, pairKey, skills, workOnPair, type PairAction } from './feature'
import type { Feature, Question } from '../../content/features/types'
import './feature.css'

export function FeatureLink() {
  const { go, p } = useApp()
  if (!catalog?.features?.length) return null
  const { done } = featureReport(p)
  return (
    <button className="edition-link" onClick={() => go('edition/features')}>
      <BookOpenCheck />
      <span>
        <b>跨文对读</b>
        <small>
          已完成 {done}/{catalog.features.length} 组
        </small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function ReadingLink() {
  const { p, go } = useApp()
  const waiting = Object.entries(p.knowledge?.nodes ?? {})
    .filter(([, n]) => n.type === 'reading' && nodeDue(n) <= Date.now())
    .sort(([, a], [, b]) => Number(b.weak) - Number(a.weak) || nodeDue(a) - nodeDue(b))
  if (!waiting.length) return null
  const [key, node] = waiting[0]
  return (
    <button className="ed-review reading-review" onClick={() => go(knowledgePath(key))}>
      <span>
        重读原稿　{node.label}
        <small>待复习 {waiting.length} 题</small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function FeatureIndex() {
  const { p, go } = useApp()
  const { done, right, totals } = featureReport(p)
  const items = catalog.features
  return (
    <main className="edition narrow stack">
      <nav className="post-nav">
        <button onClick={() => go('edition')}>
          <ArrowLeft />
          回到编辑部
        </button>
        <button onClick={() => go('readiness')}>
          N1 备考记录
          <ChevronRight />
        </button>
      </nav>
      <header className="ed-heading">
        <small>东京编辑部专题</small>
        <h1>跨文对读</h1>
      </header>
      <section className="paper pad stack short">
        <p>对照两份材料，找出各自的依据。换个情境，原来的结论还成立吗？</p>
        {done === 0 ? (
          <small>每组 3 题，答完一起交卷。中途离开会保留选择。</small>
        ) : (
          <>
            <b>
              首次交卷答对 {right}/{done * 3} 题
            </b>
            <div className="pair-totals">
              {totals.map((v) => (
                <span key={v.label}>
                  {v.label}
                  <b>
                    {v.right}/{v.total}
                  </b>
                </span>
              ))}
            </div>
            <small>复习后会更新下次阅读时间，首次成绩保留。</small>
          </>
        )}
      </section>
      <ReadingLink />
      <section className="paper ed-run">
        <h2>
          专题稿（已完成 {done}/{items.length} 组）
        </h2>
        <ol>
          {items.map((i) => {
            const record = p.features?.[i.id]
            return (
              <li key={i.id}>
                <button onClick={() => go(pairPath(i.id))} data-feature={i.id}>
                  <span aria-hidden="true">{record?.correct ? <Check /> : folio(i.id)}</span>
                  <span>
                    {i.title}
                    <small>{labels[i.desk]}</small>
                  </span>
                  <small>
                    {record?.correct
                      ? '答对 ' + record.correct.filter(Boolean).length + '/3'
                      : record
                        ? '继续'
                        : ''}
                  </small>
                  <ChevronRight />
                </button>
              </li>
            )
          })}
        </ol>
      </section>
    </main>
  )
}

export function Sources({ data, quote }: { data: Feature; quote?: Question['quotes'] }) {
  const [which, pick] = useState(0)
  const source = data.sources[which]
  const mark = quote?.[which]
  const at = mark ? source.text.indexOf(mark) : -1
  return (
    <section className="pair-sources" aria-label="两份资料">
      <div className="pair-switch">
        {data.sources.map((part, i) => (
          <button key={part.label} aria-pressed={which === i} onClick={() => pick(i)}>
            <b>{i ? 'B' : 'A'}</b>
            <span lang="ja">{part.label}</span>
          </button>
        ))}
      </div>
      <div className="ed-text" lang="ja" data-source={which ? 'B' : 'A'}>
        {mark && at >= 0 ? (
          <>
            {source.text.slice(0, at)}
            <mark>{mark}</mark>
            {source.text.slice(at + mark.length)}
          </>
        ) : (
          source.text
        )}
      </div>
    </section>
  )
}
export function Answers({
  question,
  value,
  choose,
  seed,
  disabled = false,
}: {
  question: Pick<Question, 'ask' | 'options'>
  value: number
  choose: (n: number) => void
  seed: number
  disabled?: boolean
}) {
  return (
    <div className="stack">
      <h2 lang="ja">{question.ask}</h2>
      <div className="ed-options" role="group" aria-label="作答选项">
        {shuffle(4, seed).map((id, i) => (
          <button key={id} aria-pressed={value === id} disabled={disabled} onClick={() => choose(id)}>
            <span>{i + 1}</span>
            <span lang="ja">{question.options[id]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function PairPage({ id }: { id: number }) {
  const data = useFeature(id)
  const { p, go, confirm, locked } = useApp()
  const [busy, setBusy] = useState(false)
  const [warning, warn] = useState('')
  const [index, inspect] = useState(0)
  const inFlight = useRef(false)
  const state = p.features?.[id]
  const filed = state?.correct
  const position = filed ? index : (state?.position ?? 0)
  const chosen = state?.answers ?? [-1, -1, -1]
  const left = chosen.filter((x) => x === -1).length
  const q = data.questions[position]
  const targets = useRef<HTMLDivElement>(null)
  const submitted = !!filed
  const due = p.knowledge?.nodes[pairKey(id, position)]
  const jump = () => targets.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  useLayoutEffect(() => {
    if (submitted || position) jump()
  }, [submitted, position])
  async function act(action: PairAction) {
    if (inFlight.current || locked || filed) return
    inFlight.current = true
    setBusy(true)
    warn('')
    let written = false
    try {
      const ok = await confirm((draft) => {
        if (draft.created === p.created) written = workOnPair(draft, data, state?.rev ?? 0, action)
      })
      if (!ok || !written)
        warn(ok ? '另一页已更新进度，请核对后再选。' : '保存失败，请检查设备剩余空间。')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  const turn = (i: number) => {
    if (submitted) inspect(i)
    else if (i !== position) void act({ type: 'turn', position: i })
    else jump()
  }
  const next = position === 2 ? chosen.indexOf(-1) : position + 1
  const goSources = () =>
    document.querySelector('.pair-sources')?.scrollIntoView({ block: 'start', behavior: 'instant' })
  return (
    <main className="edition narrow stack pair-page">
      <nav className="post-nav">
        <button onClick={() => go('edition/features')}>
          <ArrowLeft />
          返回专题稿
        </button>
        <button onClick={() => go('edition')}>
          编辑部
          <ChevronRight />
        </button>
      </nav>
      <header className="ed-heading">
        <small>
          第 {folio(id)} 组　{labels[data.desk]}
        </small>
        <h1>{data.title}</h1>
      </header>
      {filed && (
        <div className="ed-stamp">
          <b>首次交卷答对 {filed.filter(Boolean).length}/3 题</b>
          <span>逐题回看</span>
        </div>
      )}
      <div className="pair-reader paper pad stack">
        <button className="link" onClick={jump}>
          看第 {position + 1} 题<ChevronRight />
        </button>
        <Sources data={data} quote={filed ? q.quotes : undefined} />
      </div>
      <section className="paper pad stack pair-task" aria-label="对读题">
        <div ref={targets} className="pair-numbers">
          {skills.map((_, i) => (
            <button key={i} aria-pressed={position === i} onClick={() => turn(i)} disabled={busy}>
              第 {i + 1} 题
              <small>{filed ? (filed[i] ? '答对' : '待复查') : chosen[i] !== -1 ? '已选' : '未选'}</small>
            </button>
          ))}
        </div>
        <div className="row split wrap">
          <small>{skills[position]}</small>
          <button className="link" onClick={goSources}>
            对照资料 A、B
          </button>
        </div>
        {filed ? (
          <article className="stack pair-notes">
            <h2 lang="ja">{q.ask}</h2>
            {!filed[position] && (
              <p className="ed-was">
                首次选择　<span lang="ja">{q.options[chosen[position]]}</span>
              </p>
            )}
            <p className="ed-signed good" lang="ja">
              {q.options[q.key]}
            </p>
            {q.quotes.map((part, i) => (
              <blockquote className="ed-attempt" key={part}>
                <small>资料 {i ? 'B' : 'A'}</small>
                <p lang="ja">{part}</p>
              </blockquote>
            ))}
            <p>{q.why}</p>
            {due && nodeDue(due) <= Date.now() && (
              <button className="link" onClick={() => go(knowledgePath(pairKey(id, position)))}>
                重做本题 <ArrowRight />
              </button>
            )}
            <button
              className="btn primary"
              onClick={() => (position === 2 ? go('edition/features') : turn(position + 1))}
            >
              {position === 2 ? '回到专题稿' : '看下一题'} <ArrowRight />
            </button>
          </article>
        ) : (
          <>
            <Answers
              question={q}
              value={chosen[position]}
              disabled={busy || locked}
              seed={(p.created % 100003) + id * 103 + position * 709}
              choose={(value) => {
                if (chosen[position] !== value) void act({ type: 'pick', value })
              }}
            />
            {left === 0 ? (
              <button
                className="btn primary pair-send"
                disabled={busy || locked}
                onClick={() => void act({ type: 'file' })}
              >
                提交本组答案 <ArrowRight />
              </button>
            ) : (
              <>
                <button
                  className="btn primary"
                  disabled={busy || locked || chosen[position] === -1}
                  onClick={() => turn(next)}
                >
                  去第 {next + 1} 题 <ArrowRight />
                </button>
                <small>还剩 {left} 题。交卷前可以改选。</small>
              </>
            )}
          </>
        )}
        {warning && (
          <p role="alert" className="warning">
            {warning}
          </p>
        )}
      </section>
      <Downloads
        day={100}
        compact
        extra={{
          file: catalog.features.find((item) => item.id === id)!.download,
          action: '保存这组资料',
          done: '资料已保存',
        }}
      />
    </main>
  )
}
