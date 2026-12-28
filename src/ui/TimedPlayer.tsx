import { useEffect, useRef, useState } from 'react'
import { Headphones, Play, LocateFixed } from 'lucide-react'
import timeline from '../data/n1-timeline.json'
import { mmss } from '../lib/app'
import { stop } from '../lib/voice'
import { resource, catalog } from '../lib/resources'
import type { Sitting } from '../lib/profile'

export const paperSeed = (s: Sitting, index: number) =>
  (s.timed && s.id === 'N1' && index >= 71 ? timeline.orderSeed : s.seed) + index
export const slotAt = (elapsed: number) =>
  timeline.items.find((item) => elapsed < item.end) ?? timeline.items.at(-1)!
function position(deadline: number) {
  return Math.max(0, Math.min(timeline.total, timeline.total - (deadline - Date.now()) / 1000))
}
type Props = { sitting: Sitting; elapsed: number; following: boolean; follow: () => void }
export function TimedPlayer({ sitting, elapsed, following, follow }: Props) {
  const el = useRef<HTMLAudioElement>(null)
  const [status, setStatus] = useState<'loading' | 'live' | 'retry' | 'blocked'>('loading')
  const [version, retry] = useState(0)
  const mark = slotAt(elapsed)
  const review = elapsed >= timeline.review
  const preview =
    mark.preview != null && elapsed >= mark.preview && mark.resume != null && elapsed < mark.resume
  const answering = elapsed >= mark.answer
  const remaining =
    (review ? timeline.total : preview ? mark.resume! : answering ? mark.end : mark.answer) - elapsed
  const label = review ? '检查答案' : preview ? '预读选项' : answering ? '作答时间' : '正在听题'
  async function begin() {
    const audio = el.current
    if (!audio || !Number.isFinite(audio.duration)) return
    audio.currentTime = position(sitting.deadline)
    try {
      await audio.play()
      if (el.current === audio) setStatus('live')
    } catch {
      if (el.current === audio) setStatus('blocked')
    }
  }
  useEffect(() => {
    const audio = el.current!
    stop()
    const controller = new AbortController()
    let url = ''
    async function load() {
      try {
        const r = await resource(catalog.voice.timed, controller.signal)
        if (!r.ok) throw Error()
        const blob = await r.blob()
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        audio.onloadedmetadata = () => void begin()
        audio.onerror = () => setStatus('retry')
        audio.onpause = () => {
          if (position(sitting.deadline) < timeline.total - 1) setStatus('blocked')
        }
        audio.src = url
      } catch {
        if (!controller.signal.aborted) setStatus('retry')
      }
    }
    void load()
    return () => {
      controller.abort()
      audio.onerror = audio.onloadedmetadata = audio.onpause = null
      audio.pause()
      audio.removeAttribute('src')
      if (url) URL.revokeObjectURL(url)
    }
  }, [version, sitting.deadline])
  useEffect(() => {
    const audio = el.current
    if (!audio || status !== 'live') return
    if (Math.abs(elapsed - audio.currentTime) > 1.5 && elapsed < timeline.total)
      audio.currentTime = elapsed
  }, [elapsed, status])
  return (
    <div className="track">
      <audio ref={el} aria-label="N1 限时听解录音" preload="auto" />
      <div className="row split wrap">
        <span className="row">
          <Headphones size={18} />
          听解连播 · {review ? '全卷' : `第 ${mark.index + 1} 题`}
        </span>
        <b>
          {label}　{mmss(remaining * 1000)}
        </b>
      </div>
      <progress value={elapsed} max={timeline.total} />
      {status === 'loading' && <small>正在载入本地录音…</small>}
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
          音频读取失败，重新载入
        </button>
      )}
      {!following && !review && (
        <button className="link" onClick={follow}>
          <LocateFixed />
          跟随正在播放的题号
        </button>
      )}
      <small>
        {sitting.index >= 99
          ? '第 100、101 题共用一段材料，先听男女双方的需求。'
          : '选项按录音顺序标号。查看其他题不影响音轨，离开后计时继续。'}
      </small>
    </div>
  )
}
