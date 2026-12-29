import { useState } from 'react'
import { spokenOptions } from '../lib/course'
import { shuffle } from '../lib/exam'
import type { Mistake } from '../lib/profile'
import { usePaper } from '../lib/resources'
import { AudioSequence } from './AudioSequence'
import { listenScript, QuestionCard } from './Question'

export function listeningPaper(m?: Mistake) {
  return m?.skill === '听力' ? /^exam:(N[1-5]|N1[BC]|boss\d+(?=:weekly-)):/.exec(m.id)?.[1] : undefined
}

type Props = {
  item: Mistake
  paper: string
  seed: number
  reveal: boolean
  retry?: { answer: (value: string) => void; reset: () => void; review: () => void; corrected: boolean }
}

// Old saves contain the answer choices but not the question type. Read it from
// the downloaded paper, including when the last lesson has never been opened.
export function ReviewListening({ item, paper, seed, reveal, retry }: Props) {
  const questions = usePaper(paper)
  const [heard, setHeard] = useState(false)
  const q = questions.find((t) => 'exam:' + paper + ':' + t.id === item.id)
  if (!q || q.bank !== '听力' || q.material !== item.material || q.answers[0] !== item.answer)
    return (
      <div className="soft">
        <p role="status">这道题与当前试卷不符，保留原来的解析。</p>
        <details>
          <summary>查看上次作答与错因</summary>
          <p>{item.material}</p>
          <p>参考答案　{item.answer}</p>
          <p>{item.why}</p>
        </details>
      </div>
    )
  if (!retry) {
    const order = shuffle(q.answers.length, seed)
    const hidden = !reveal && spokenOptions(q)
    return (
      <>
        <h2>{hidden ? '请听材料和选项，回想自己的答案。' : q.prompt}</h2>
        <AudioSequence lines={listenScript(q, order)} label="重听整段" />
        {!hidden && (
          <ol lang="ja">
            {order.map((i) => (
              <li key={i}>{q.answers[i]}</li>
            ))}
          </ol>
        )}
      </>
    )
  }
  return (
    <>
      <QuestionCard
        key={seed}
        q={q}
        orderSeed={seed}
        answer={reveal ? (retry.corrected ? 0 : q.answers.indexOf(item.given)) : -1}
        pick={heard ? (i) => retry.answer(q.answers[i]) : undefined}
        onPlayed={() => setHeard(true)}
        reveal={reveal}
      />
      {!reveal && !heard && <p className="muted small">听完后再选答案。</p>}
      {!reveal && heard && (
        <button className="link" onClick={retry.review}>
          查看上次作答与错因
        </button>
      )}
      {reveal && !item.solved && (
        <button
          className="btn primary"
          onClick={() => {
            setHeard(false)
            retry.reset()
          }}
        >
          重新听答
        </button>
      )}
    </>
  )
}
