import { useEffect, useRef, useState } from 'react'
import { Headphones, Play, LocateFixed } from 'lucide-react'
import base from '../data/n1-timeline.json'
import { blockKey, changedClock, coveredSlots, isFull } from '../lib/editions'
import { useApp } from '../lib/app'
import { mmss } from '../lib/app'
import { stop } from '../lib/voice'
import { resource, catalog } from '../lib/resources'
import { listeningRequest } from '../native/lifecycle'
import type { Sitting } from '../lib/profile'

export const timelineFor = (id: string) => catalog?.voice.editions[id]?.timeline ?? base
export const paperSeed = (s: Sitting, index: number) =>
  (s.timed && isFull(s.id) && index >= 71 ? timelineFor(s.id).orderSeed : s.seed) + index
export const slotAt = (elapsed: number, timeline = base) =>
  timeline.items.find((item) => elapsed < item.end) ?? timeline.items.at(-1)!
function position(deadline: number, timeline = base) {
  return Math.max(0, Math.min(timeline.total, timeline.total - (deadline - Date.now()) / 1000))
}
type Props = {
  sitting: Sitting
  startHere: boolean
  elapsed: number
  following: boolean
  follow: () => void
}
export function TimedPlayer({ sitting, startHere, elapsed, following, follow }: Props) {
  const { commit } = useApp()
  const timeline = timelineFor(sitting.id)
  const el = useRef<HTMLAudioElement>(null)
  const request = useRef(0)
  const [status, setStatus] = useState<'loading' | 'live' | 'retry' | 'blocked'>('loading')
  const [version, retry] = useState(0)
  const track = catalog.voice.editions[sitting.id]?.path ?? catalog.voice.timed
  const mark = slotAt(elapsed, timeline)
  const review = elapsed >= timeline.review
  const preview =
    mark.preview != null && elapsed >= mark.preview && mark.resume != null && elapsed < mark.resume
  const answering = elapsed >= mark.answer
  const remaining =
    (review ? timeline.total : preview ? mark.resume! : answering ? mark.end : mark.answer) - elapsed
  const label = review ? '检查答案' : preview ? '预读选项' : answering ? '作答时间' : '正在听题'
  async function begin() {
    const audio = el.current
    if (!audio || document.hidden || !Number.isFinite(audio.duration)) return
    const id = ++request.current
    audio.currentTime = position(sitting.deadline, timeline)
    try {
      await audio.play()
      if (el.current === audio && id === request.current) setStatus('live')
    } catch {
      if (el.current === audio && id === request.current) setStatus('blocked')
    }
  }
  useEffect(() => {
    const audio = el.current!
    stop()
    const controller = new AbortController()
    const pending = listeningRequest(startHere || version > 0, () => {
      request.current++
      audio.pause()
      if (audio.readyState && !audio.ended) setStatus('blocked')
    })
    let url = ''
    async function load() {
      try {
        const r = await resource(track, controller.signal)
        if (!r.ok) throw Error()
        const blob = await r.blob()
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        audio.onloadedmetadata = () => {
          if (pending.take()) void begin()
          else setStatus('blocked')
        }
        audio.onerror = () => setStatus('retry')
        audio.onpause = () => {
          if (position(sitting.deadline, timeline) < timeline.total - 1) setStatus('blocked')
        }
        audio.src = url
      } catch {
        if (!controller.signal.aborted) setStatus('retry')
      }
    }
    void load()
    return () => {
      pending.remove()
      request.current++
      controller.abort()
      audio.onerror = audio.onloadedmetadata = audio.onpause = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      if (url) URL.revokeObjectURL(url)
    }
  }, [version, sitting.deadline, sitting.id, startHere, track])
  function credit() {
    const audio = el.current
    if (
      changedClock(sitting, track) ||
      !audio ||
      !audio.played.length ||
      audio.muted ||
      audio.volume === 0
    )
      return
    const credited = coveredSlots(timeline.items, audio.played, sitting.played)
    if (!credited.length) return
    commit((p) => {
      const active = p.attempts[sitting.id]
      if (blockKey(active) !== blockKey(sitting) || active.break || active.stage !== 1) return
      for (const q of credited) if (!active.played.includes(q)) active.played.push(q)
    })
  }
  useEffect(() => {
    const audio = el.current
    if (!audio || status !== 'live') return
    if (Math.abs(elapsed - audio.currentTime) > 1.5 && elapsed < timeline.total)
      audio.currentTime = elapsed
  }, [elapsed, status])
  return (
    <div className="track">
      <audio ref={el} aria-label="N1 限时听解录音" preload="auto" onTimeUpdate={credit} />
      <div className="row split wrap">
        <span className="row">
          <Headphones size={18} />
          听解连播（{review ? '全卷' : `第 ${mark.index + 1} 题`}）
        </span>
        <b>
          {label}　{mmss(remaining * 1000)}
        </b>
      </div>
      <progress value={elapsed} max={timeline.total} />
      {status === 'loading' && <small>正在加载录音…</small>}
      {status === 'blocked' && (
        <button className="btn secondary" onClick={() => void begin()}>
          <Play />
          继续收听
        </button>
      )}
      {status === 'retry' && (
        <button
          className="btn secondary"
          onClick={() => {
            setStatus('loading')
            retry(version + 1)
          }}
        >
          录音加载失败，点击重试
        </button>
      )}
      {!following && !review && (
        <button className="link" onClick={follow}>
          <LocateFixed />
          回到当前听力题
        </button>
      )}
      <small>
        {sitting.index >= 99
          ? '第 100、101 题共用一段录音，请留意双方的意见和条件。'
          : '选项按录音顺序编号。查看其他题时录音继续播放，离开页面后继续计时。'}
      </small>
    </div>
  )
}
