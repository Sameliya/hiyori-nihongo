import { Picture } from './Loading'
import { wasCorrected, selection, selectAnswer, retryAnswer } from '../records/answers'
import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { routes, type Region } from '../lib/course'
import { logEvent, mistake, fix } from '../lib/profile'
import { QuestionCard } from './Question'
import { AudioButton } from './AudioButton'
import { Modal } from './Modal'
import { Recorder } from './VoiceLab'
import { errands, sideQuestion } from '../data/errands'
import { questionError } from '../lib/seats'
export function Errand({ zone, close, photo }: { zone: Region; close: () => void; photo: string }) {
  const { p, commit } = useApp()
  const index = routes.indexOf(zone),
    story = errands[index]
  const q = sideQuestion(index)
  const value = selection(p, q.id)
  const [recording, toggle] = useState(false)
  function pick(n: number) {
    if (value !== -1) return
    commit((s) => {
      const attempt = selectAnswer(s, q.id, n)
      if (!attempt) return
      logEvent(s, q.id, '阅读', n === 0, 25, zone.start, '练习', 0, Date.now(), attempt)
      if (n === 0) fix(s, q.id)
      else mistake(s, questionError(q, n, q.id, zone.start))
    })
  }
  return (
    <Modal title={zone.zone + '支线 · ' + story.title} onClose={close}>
      <section className="stack side-errand">
        <div className="side-postcard">
          <Picture image={photo} alt={story.from} />
          <span>{story.from}</span>
        </div>
        <p>{story.hook}</p>
        <div className="row split">
          <span className="small muted">
            {p.awards[q.id] ? '委托已完成' : '读懂提示，办完委托可得 25 点经验'}
          </span>
          <AudioButton text={story.text} speed={p.speed} label="听现场" />
        </div>
        <QuestionCard
          q={q}
          orderSeed={(p.created % 10007) + index}
          answer={value}
          repaired={wasCorrected(p, q.id)}
          reveal={value >= 0}
          pick={pick}
        />
        {value >= 0 && (
          <>
            <p className="muted">{story.zh}</p>
            {value !== 0 ? (
              <button
                className="btn primary"
                onClick={() =>
                  commit((s) => {
                    retryAnswer(s, q.id)
                  })
                }
              >
                再试一次
              </button>
            ) : (
              <div className="soft stack">
                <b>已收集 · {story.collect}</b>
                <p>{story.task}</p>
                <details>
                  <summary>参考回应</summary>
                  <p lang="ja">{story.reply}</p>
                  <AudioButton text={story.reply} speed={p.speed} />
                </details>
                <button className="link" onClick={() => toggle(!recording)}>
                  {recording ? '收起录音' : '录下我的回应'} <ArrowRight />
                </button>
                {recording && <Recorder standard={story.reply} />}
              </div>
            )}
          </>
        )}
      </section>
    </Modal>
  )
}
