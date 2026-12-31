import { useState } from 'react'
import { useApp } from '../lib/app'
import { useDispatch, useFeature } from '../lib/resources'
import { reviewKnowledge, type PracticeRef } from '../knowledge/engine'
import type { ReviewResult } from '../knowledge/Drill'
import { Answers, Sources } from './Features'
import { fragments } from './engine'
import { folio } from './lineup'
import { pairKey } from './feature'
import type { Question } from '../../content/features/types'

type Props = { item: PracticeRef; onResult: (result: ReviewResult) => void }
type Evidence = { text: string; proof: boolean }
function Retry({
  item,
  onResult,
  title,
  question,
  lines,
  task,
}: { title: string; question: Question; lines?: Evidence[]; task?: string } & Props) {
  const { confirm, locked, p } = useApp()
  const [picked, choose] = useState(-1)
  const [selected, clip] = useState<number[]>([])
  const [working, set] = useState(false)
  const [error, announce] = useState('')
  const required = lines?.filter((e) => e.proof).length ?? 0
  const disabled = working || locked
  async function submit() {
    if (disabled || picked < 0 || selected.length !== required) return
    const hit = picked === question.key && selected.every((i) => lines?.[i].proof)
    let changed = false
    set(true)
    try {
      const result = await confirm((s) => {
        changed = reviewKnowledge(s, item, hit ? 3 : 1, Date.now(), true)
      })
      if (!result || !changed) {
        announce(result ? '这份复习已在另一页完成，请回到今日复习。' : '未能保存，请重试。')
        return
      }
      onResult({
        right: hit,
        missed: !hit,
        answer: question.options[question.key],
        why:
          question.why +
          ' ' +
          question.quotes
            .filter(Boolean)
            .map((s) => '「' + s + '」')
            .join(' '),
      })
    } finally {
      set(false)
    }
  }
  return (
    <>
      <small>{title}（保留首次交卷记录）</small>
      <Answers
        question={question}
        value={picked}
        choose={choose}
        disabled={disabled}
        seed={(p.created % 10007) + item.reps * 853 + item.id.length}
      />
      {lines && picked !== -1 && (
        <>
          <h3 lang="ja">{task}</h3>
          <small>
            选出 {required} 处依据（已选 {selected.length}/{required}）
          </small>
          <div className="ed-quotes" role="group" aria-label="重新选择原话">
            {lines.map((line, i) => (
              <button
                key={i}
                disabled={disabled}
                aria-pressed={selected.includes(i)}
                onClick={() =>
                  clip((old) =>
                    old.includes(i) ? old.filter((v) => v !== i) : [...old, i].slice(-required),
                  )
                }
              >
                <span>{folio(i + 1)}</span>
                <span lang="ja">{line.text}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <button
        className="btn primary"
        disabled={disabled || picked === -1 || selected.length !== required}
        onClick={() => void submit()}
      >
        提交答案
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
export function ShortAgain({ id, ...props }: { id: string } & Props) {
  const d = useDispatch(id)
  const { p } = useApp()
  if (props.item.id !== 'reading:edition:' + id || d.mode !== 'read' || !p.edition?.entries[id]?.filed)
    return <p>未找到已签发的阅读稿。</p>
  return (
    <article className="edition read-again today-flash stack">
      <h2>{d.title}</h2>
      <p className="ed-text" lang="ja">
        {d.passage}
      </p>
      <Retry
        {...props}
        title="原话核对"
        task={d.evidenceAsk}
        lines={fragments(d)}
        question={{
          ask: d.ask,
          options: d.options,
          key: d.key,
          quotes: [d.proof, d.corroboration?.[0] ?? ''],
          why: d.why,
        }}
      />
    </article>
  )
}
export function PairAgain({ id, index, ...props }: { id: number; index: number } & Props) {
  const d = useFeature(id)
  const { p } = useApp()
  const q = d.questions[index]
  if (!q || props.item.id !== pairKey(id, index) || !p.features?.[id]?.correct)
    return <p>未找到已提交的专题稿。</p>
  return (
    <article className="edition read-again today-flash stack">
      <h2>{d.title}</h2>
      <Sources data={d} />
      <Retry {...props} title="跨文对读" question={q} />
    </article>
  )
}
