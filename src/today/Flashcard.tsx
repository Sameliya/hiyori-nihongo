import { useEffect, useRef, useState } from 'react'
import { Eye, RotateCcw } from 'lucide-react'
import type { Grade } from 'ts-fsrs'
import { useApp } from '../lib/app'
import { nextCard, type Flash } from '../lib/profile'
import { reviewSeed } from '../lib/reviewOrder'
import { stop } from '../lib/voice'
import { AudioButton } from '../ui/AudioButton'
import { AudioSequence } from '../ui/AudioSequence'
import { listeningPaper, ReviewListening } from '../ui/ReviewListening'
import type { Ticket } from './schema'
import { gradeToday } from './plan'

const labels = ['忘记', '困难', '记住', '轻松']
function interval(card: Flash, score: Grade) {
  const now = Date.now()
  const minutes = Math.max(1, Math.ceil((Date.parse(nextCard(card, score, now).due) - now) / 60000))
  return minutes < 60
    ? minutes + ' 分钟'
    : minutes < 1440
      ? Math.round(minutes / 60) + ' 小时'
      : Math.round(minutes / 1440) + ' 天'
}
export function Flashcard({ card, pack }: { card: Flash; pack: Extract<Ticket, { kind: 'cards' }> }) {
  const { p, open, confirm, locked } = useApp()
  const [shown, reveal] = useState(false)
  const [busy, saving] = useState(false)
  const [warning, warn] = useState('')
  const started = useRef(Date.now())
  const index = pack.cards.findIndex((c) => c.id === card.id)
  const answer = useRef<HTMLDivElement>(null)
  const source = card.kind === '错题' ? p.mistakes[card.id.slice(4)] : undefined
  const paper = listeningPaper(source)
  useEffect(() => {
    if (shown) answer.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [shown])
  async function rate(score: Grade) {
    if (!shown || busy || locked) return
    stop()
    saving(true)
    const when = Date.now()
    let changed = false
    const ok = await confirm((d) => {
      changed = gradeToday(d, pack.cards[index], score, (when - started.current) / 1000, when)
    })
    if (!ok || !changed)
      warn(ok ? '这张卡在另一页更新过了。请重新打开今日回想。' : '这次没有保存，请再试一次。')
    saving(false)
  }

  return (
    <article className="today-flash stack">
      <div className="today-byline">
        <span>{card.kind}</span>第 {index + 1} / {pack.cards.length} 张
      </div>
      {paper && source ? (
        <ReviewListening
          item={source}
          paper={paper}
          seed={reviewSeed(source, p.drafts, card.memory.reps)}
          reveal={shown}
        />
      ) : (
        <>
          <h2 lang={['单词', '假名'].includes(card.kind) ? 'ja' : 'zh-CN'}>{card.front}</h2>
          {source?.material && source.skill === '听力' && (
            <AudioSequence lines={source.material.split('\n')} label="听材料" />
          )}
          {source?.material && (source.skill !== '听力' || shown) && (
            <details>
              <summary>查看材料</summary>
              <p lang="ja" className="prewrap">
                {source.material}
              </p>
            </details>
          )}
        </>
      )}
      {!shown ? (
        <>
          <p>
            {card.kind === '单词'
              ? '读出这个词，再想想它是什么意思。'
              : card.kind === '错题'
                ? '先自己答一次，翻面再看当时的选择。'
                : '先在心里答一遍。'}
          </p>
          <button className="btn primary" onClick={() => reveal(true)}>
            <Eye />
            显示答案
          </button>
        </>
      ) : (
        <>
          <div className="today-answer" ref={answer}>
            <p className="prewrap">{card.back}</p>
            {card.audio && !source?.material && (
              <AudioButton text={card.audio} label="听一遍" speed={p.speed} />
            )}
            {source && (
              <>
                <p>上次写的是「{source.given}」</p>
                {!source.solved && (
                  <button className="link" onClick={() => open('错题', source.id)}>
                    <RotateCcw />
                    去订正原题
                  </button>
                )}
              </>
            )}
          </div>
          <div>
            <p className="today-rule">想起来了吗？选一项，约好下次回想的时间。</p>
            <div className="today-grade">
              {labels.map((label, i) => (
                <button key={label} disabled={locked || busy} onClick={() => void rate((i + 1) as Grade)}>
                  {label}
                  <small>{interval(card, (i + 1) as Grade)}</small>
                </button>
              ))}
            </div>
            {source && !source.solved && <small>评价只安排复习，原题仍要在错题本里订正。</small>}
          </div>
          {warning && <p role="alert">{warning}</p>}
        </>
      )}
    </article>
  )
}
