import { useEffect, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { play, stop, useAudio } from '../lib/voice'

export function AudioSequence({
  lines,
  once = false,
  played = false,
  after,
  rate = 1,
  label = '播放听力',
}: {
  lines: string[]
  once?: boolean
  played?: boolean
  after?: () => void
  rate?: number
  label?: string
}) {
  const current = useAudio()
  const [pos, setPos] = useState(-1)
  const [message, setMessage] = useState('')
  useEffect(() => () => stop(), [])
  function run(i: number) {
    if (i === lines.length) {
      setPos(-1)
      after?.()
      return
    }
    setPos(i)
    setMessage('')
    void play(lines[i], {
      speed: rate,
      end: () => run(i + 1),
      failed: (t) => {
        setMessage(t)
        setPos(-1)
      },
    })
  }
  const running = !!current && pos >= 0 && lines[pos] === current
  return (
    <div className="row wrap">
      <button
        className="sound"
        disabled={once && (played || running)}
        onClick={() => {
          if (running) {
            stop()
            setPos(-1)
          } else run(0)
        }}
      >
        {running ? <Square size={16} /> : <Volume2 />}
        {running
          ? (once ? '播放中' : '停止') + ' · ' + (pos + 1) + ' / ' + lines.length
          : once && played
            ? '已播放'
            : label}
      </button>
      {message && <span className="warning">{message}</span>}
    </div>
  )
}
