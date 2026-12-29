import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Headphones, Square, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { usePacket } from '../lib/resources'
import { play, stop, useAudio } from '../lib/voice'
import { order, questions, readTrial, tapeKey, trialKey } from './engine'
import { changeRepair, repairCounts, repairKey, repairSession, type PracticeAction } from './repair'

export function RepairPage({ path }: { path: string }) {
  const packet = usePacket(path)
  const { p, confirm, go, locked } = useApp()
  const id = packet.id
  const paper = readRecord(p, trialKey(id))
  const raw = readRecord(p, repairKey(id))
  const qs = useMemo(() => questions(packet), [packet])
  const t = useMemo(() => readTrial(paper), [paper])
  const s = useMemo(() => t && repairSession(t, qs, raw), [t, qs, raw])
  const [busy, wait] = useState(false)
  const [message, warn] = useState('')
  const sending = useRef(false)
  const feedback = useRef<HTMLDivElement>(null)
  const current = useAudio()
  const i = s?.group[s.position] ?? -1
  const q = qs[i]
  const reveal = s?.reveal
  useEffect(() => {
    if (reveal) feedback.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
    else window.scrollTo(0, 0)
    return stop
  }, [i, reveal])
  const back = () => go('trial/' + id)
  const blocked = busy || locked
  async function send(action: PracticeAction) {
    if (sending.current || locked) return
    sending.current = true
    wait(true)
    stop()
    let changed = false
    const ok = await confirm((draft) => {
      changed = changeRepair(draft, id, qs, paper, raw, action)
    })
    wait(false)
    sending.current = false
    warn(!ok ? '这次没能保存，请再试一次。' : changed ? '' : '另一页已更新进度，请按当前题目继续。')
  }
  const shot = q?.tape ? tapeKey(id, q.group) : ''
  const playing = !!shot && current === shot
  function listen() {
    if (playing) return stop()
    warn('')
    void play(shot, {
      // Keep the revision that started this clip. A late callback cannot unlock a newer item.
      end: () => {
        if (!s?.heard) void send({ type: 'heard' })
      },
      failed: warn,
    })
  }
  const counts = s && repairCounts(s)
  const previous = s?.answers.find((a) => a.index === i)
  const round = (previous?.tries ?? 0) - Number(!!reveal)
  const sequence = q && s ? order(q, s.seed + 971 * (round + 1), i) : []
  const short = q?.kind === '応答' && !reveal
  return (
    <main className="trial narrow stack trial-repair">
      <nav className="post-nav">
        <button onClick={back}>
          <ArrowLeft /> 回到短卷
        </button>
        <span>{packet.name}</span>
      </nav>
      <header>
        <h1>首卷订正</h1>
        {counts && (
          <p>
            已订正 {counts.fixed} / {counts.total} 题 · 不改变第一次成绩
          </p>
        )}
      </header>
      {message && (
        <p className="warning" role="alert">
          {message}
        </p>
      )}
      {!s ? (
        <section className="trial-sheet stack">
          <p>
            {s === null
              ? '订正记录暂时无法读取，原记录已保留。'
              : !t?.first || t.current.phase !== 'result'
                ? '请先完成当前短卷，再回来订正。'
                : '首卷没有需要订正的题。'}
          </p>
          <button className="btn secondary" onClick={back}>
            查看短卷
          </button>
        </section>
      ) : !q ? (
        <section className="trial-sheet stack">
          <h2>{counts?.pending ? '这一组练完了' : '首卷订正完成'}</h2>
          {counts?.pending ? (
            <button
              className="btn primary"
              disabled={blocked}
              onClick={() => void send({ type: 'batch' })}
            >
              再练 {Math.min(3, counts.pending)} 题 <ArrowRight />
            </button>
          ) : null}
          <button className="link" onClick={() => go('trial')}>
            查看其他短卷 <ArrowRight />
          </button>
        </section>
      ) : (
        <section className="trial-sheet stack">
          <div className="trial-row">
            <h2>
              {q.part} · {q.kind}
            </h2>
            <small>
              本组 {s.position + 1} / {s.group.length}
            </small>
          </div>
          {q.passage && (
            <div lang="ja" className="trial-passage">
              {q.passage}
            </div>
          )}
          {q.tape && (
            <>
              <button className="btn secondary" onClick={listen} disabled={blocked}>
                {playing ? <Square /> : <Headphones />}
                {playing ? '停止播放' : s.heard ? '重听录音' : '听录音'}
              </button>
              {!reveal && (
                <small>{short ? '听完四句回答，按录音顺序选编号。' : '听完整段录音后再选答案。'}</small>
              )}
            </>
          )}
          {(!q.tape || reveal) && (
            <p lang="ja" className="trial-ask">
              {q.ask}
            </p>
          )}
          <div
            className={'trial-options' + (short ? ' number-only' : '')}
            role="group"
            aria-label="本题选项"
          >
            {sequence.map((value, pos) => (
              <button
                lang="ja"
                key={value}
                className={
                  reveal
                    ? value === q.correct
                      ? 'repair-correct'
                      : value === previous?.last
                        ? 'repair-wrong'
                        : undefined
                    : undefined
                }
                disabled={blocked || playing || reveal || (!!q.tape && !s.heard)}
                aria-pressed={!!reveal && previous?.last === value}
                onClick={() => void send({ type: 'pick', value })}
              >
                <span>{pos + 1}</span>
                {!short && <span>{q.options[value]}</span>}
                {reveal && value === q.correct && <Check aria-label="正解" size={18} />}
                {reveal && value === previous?.last && !previous.fixed && (
                  <X aria-label="误选" size={18} />
                )}
              </button>
            ))}
          </div>
          {reveal && previous && (
            <div ref={feedback} className="stack">
              <div role="status" className={'feedback ' + (previous.fixed ? 'ok' : 'warn')}>
                <strong>
                  {previous.fixed ? '已订正' : '正解'} · {q.options[q.correct]}
                </strong>
                <p>{q.why}</p>
              </div>
              {q.tape && (
                <details>
                  <summary>核对听力原文</summary>
                  <div className="trial-passage" lang="ja">
                    {q.tape.script.map(([role, line], j) => (
                      <p key={j}>
                        {role === 'narrator' ? '' : role + '　'}
                        {line}
                      </p>
                    ))}
                  </div>
                </details>
              )}
              {!previous.fixed && (
                <button
                  className="btn primary"
                  disabled={blocked}
                  onClick={() => void send({ type: 'retry' })}
                >
                  {q.tape ? '收起答案再听' : '收起答案再试'}
                </button>
              )}
              <button
                className={previous.fixed ? 'btn primary' : 'link'}
                disabled={blocked}
                onClick={() => void send({ type: 'next' })}
              >
                {s.position + 1 === s.group.length ? '结束本组' : '下一题'} <ArrowRight />
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  )
}
