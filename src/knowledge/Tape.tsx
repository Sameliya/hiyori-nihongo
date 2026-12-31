import { useEffect, useState } from 'react'
import { Eye, Volume2, Square } from 'lucide-react'
import { useApp } from '../lib/app'
import { play, stop, useAudio } from '../lib/voice'
import { recordHearing, type HearingStep } from './hearing'
import type { PracticeRef } from './engine'

export type Recording = { key: string; script: string[] }
export function Tape({
  recording,
  item,
  saving,
}: {
  recording: Recording
  item: PracticeRef
  saving: boolean
}) {
  const { p, confirm, locked } = useApp()
  const [error, setError] = useState('')
  const playing = useAudio() === recording.key
  const current = p.knowledge?.nodes[item.id]?.hearing
  const disabled = locked || saving
  useEffect(() => stop, [])
  async function mark(step: HearingStep) {
    let changed = false
    const saved = await confirm((d) => {
      changed = recordHearing(d, item, step, Date.now())
    })
    if (!saved || !changed) setError('听力记录未保存，请重新打开。')
    return saved && changed
  }
  // Like a duty call, only an explicit tap may request playback. The
  // browser's real end event, never pressing the button, unlocks scoring.
  function toggle() {
    if (playing) {
      stop()
      return
    }
    if (disabled) return
    setError('')
    const token = crypto.randomUUID()
    let started: Promise<boolean> | undefined
    void play(recording.key, {
      started: () => {
        started = mark({ kind: 'start', token })
      },
      end: () => {
        void started?.then((saved) => {
          if (saved) void mark({ kind: 'end', token })
        })
      },
      failed: setError,
    })
  }
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="btn secondary" onClick={toggle} disabled={disabled}>
          {playing ? (
            <>
              <Square />
              停止播放
            </>
          ) : (
            <>
              <Volume2 />
              {current?.plays ? '再听一遍' : '听录音'}
            </>
          )}
        </button>
        {!current?.shown && (
          <button
            className="link"
            disabled={disabled}
            onClick={() => {
              stop()
              void mark({ kind: 'transcript' })
            }}
          >
            <Eye />
            看原文
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {current?.shown && (
        <div className="knowledge-transcript" lang="ja">
          {recording.script.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}
      <small>
        {current?.shown || (current?.plays ?? 0) > 1
          ? '本次看过原文或重听过录音，答对不计独立听辨。'
          : '请先听完录音。看原文或重听后答对，不计独立听辨。'}
      </small>
    </div>
  )
}
