import { useEffect, useRef, useState } from 'react'
import { Headphones, Square } from 'lucide-react'
import { play, stop, useAudio } from '../lib/voice'
import type { CheckAction } from './engine'
import type { Sheet } from './schema'

type Props = {
  sheet: Sheet
  revision: number
  lines: string[]
  disabled: boolean
  send: (action: CheckAction, expected?: number) => Promise<boolean>
}

export function Listening({ sheet, revision, lines, disabled, send }: Props) {
  const audio = useAudio()
  const [position, move] = useState(-1)
  const [problem, notify] = useState('')
  const track = useRef<{ token: string; started?: Promise<boolean> } | undefined>(undefined)
  const running = position >= 0 && !!audio
  function cancel() {
    track.current = undefined
    stop()
  }
  useEffect(() => cancel, [])
  useEffect(() => {
    const active = track.current
    if (active && (sheet.script || (active.started && sheet.token && sheet.token !== active.token))) {
      cancel()
      move(-1)
    }
  }, [sheet.token, sheet.script])
  function listen() {
    if (running) {
      cancel()
      move(-1)
      return
    }
    if (disabled || sheet.script) return
    notify('')
    const current: { token: string; started?: Promise<boolean> } = { token: crypto.randomUUID() }
    track.current = current
    let verified = true
    function part(index: number) {
      if (track.current !== current || document.hidden) return
      move(index)
      void play(lines[index], {
        speed: 1,
        started: () => {
          if (index !== 0 || current.started || track.current !== current) return
          const saved = send({ type: 'play', token: current.token }, revision)
          current.started = saved
          void saved.then((ok) => {
            if (!ok && track.current === current) {
              cancel()
              move(-1)
            }
          })
        },
        playedThrough: (whole) => {
          verified = verified && whole
        },
        failed: () => {
          if (track.current !== current) return
          track.current = undefined
          move(-1)
          notify('录音未播完。请联网重试，或用文字作答。')
        },
        end: async () => {
          if (
            !current.started ||
            !(await current.started) ||
            track.current !== current ||
            document.hidden
          )
            return
          if (index + 1 < lines.length) part(index + 1)
          else {
            track.current = undefined
            move(-1)
            await send({ type: 'heard', token: current.token, verified }, revision + 1)
          }
        },
      })
    }
    part(0)
  }
  if (sheet.script)
    return (
      <section className="cp-listening" aria-label="文字辅助">
        <small>已看原文，不计独立听辨</small>
        <div className="cp-source cp-transcript" lang="ja">
          {lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      </section>
    )
  return (
    <section className="cp-listening" aria-label="听对话">
      <div className="cp-listen-buttons">
        <button type="button" className="sound" onClick={listen} disabled={disabled && !running}>
          {running ? (
            <>
              <Square aria-hidden />
              停止（{position + 1}/{lines.length}）
            </>
          ) : (
            <>
              <Headphones aria-hidden />
              {sheet.plays ? '再听一遍' : '听对话'}
            </>
          )}
        </button>
        <button
          type="button"
          className="link"
          disabled={disabled}
          onClick={() => {
            cancel()
            move(-1)
            void send({ type: 'show' })
          }}
        >
          用文字作答
        </button>
      </div>
      {problem && (
        <p role="alert" className="warning">
          {problem}
        </p>
      )}
      <small role="status">
        {sheet.plays > 1
          ? '已重听，记为辅助'
          : sheet.heard && !sheet.verified
            ? '无法确认是否听完，不计独立听辨'
            : sheet.heard
              ? '已听完，重听或看原文会记为辅助'
              : sheet.plays && !running
                ? '上次未听完，可重听或看原文（均计辅助）'
                : '听完再选，重听或看原文会记为辅助'}
      </small>
    </section>
  )
}
