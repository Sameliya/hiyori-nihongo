import { useEffect, useRef, useState } from 'react'
import { listeningTip, relativePitch, type PitchTrace } from '../lib/speechPitch'
import './pitch-plot.css'

const width = 680
const middle = 64

function line(trace: PitchTrace | null, xSpan: number, range: number) {
  if (!trace?.voiced) return ''
  let data = '',
    last = -1
  for (const frame of trace.frames) {
    if (!frame.hz) {
      last = -1
      continue
    }
    const at = ((frame.time - trace.start) / xSpan) * width
    const pitch = relativePitch(frame.hz, trace.median) / range
    const height = middle - 56 * Math.max(-1, Math.min(1, pitch))
    data += (last < 0 || frame.time - last > 0.095 ? 'M' : 'L') + at.toFixed(1) + ' ' + height.toFixed(1)
    last = frame.time
  }
  return data
}

type Props = {
  reference: PitchTrace | null | undefined
  mine: PitchTrace | null
  liveHz: number | null
  recording: boolean
  speed: number
  cursor: number | null
  elapsed: number
  encoding: boolean
}
const trimmed = (trace: PitchTrace | null | undefined) => (trace?.voiced ? trace.span : 0)

export function PitchPlot({
  reference,
  mine,
  liveHz,
  recording,
  speed,
  cursor,
  elapsed,
  encoding,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [guide, showGuide] = useState(true)
  const [showSelf, toggleSelf] = useState(true)
  const sample = reference || null
  // While speaking, advance both tracks on one clock. Afterwards stretch each voiced
  // interval to the width of the chart, without warping internal pauses or syllables.
  const sampleSpan = trimmed(sample) / (recording ? speed : 1)
  const sameSpan = Math.max(sampleSpan, trimmed(mine), 1.2)
  const refSpan = recording ? sameSpan * speed : sampleSpan
  const ownSpan = recording ? sameSpan : trimmed(mine)
  const referencePath = sample && sample.voiced ? line(sample, refSpan, 9) : ''
  const ownPath = mine?.voiced ? line(mine, ownSpan, 9) : ''
  const playback =
    cursor !== null && mine?.voiced ? Math.max(0, Math.min(1, (cursor - mine.start) / mine.span)) : null
  useEffect(() => {
    if (recording) {
      showGuide(true)
      toggleSelf(true)
    }
  }, [recording])
  useEffect(() => {
    const pen = canvas.current?.getContext('2d')
    if (!pen) return
    pen.clearRect(0, 0, width, 30)
    if (!mine) return
    pen.fillStyle = '#678783'
    const bins = new Float32Array(width / 3 + 1)
    for (const f of mine.frames) {
      if (!ownSpan) continue
      const k = Math.round((((f.time - mine.start) / ownSpan) * (width - 1)) / 3)
      if (k < 0 || k >= bins.length) continue
      bins[k] = Math.max(bins[k], f.rms)
    }
    bins.forEach((rms, x) => {
      const h = Math.min(14, Math.round(Math.sqrt(rms) * 37))
      if (h) pen.fillRect(x * 3, 15 - h, 2, h * 2)
    })
  }, [mine, ownSpan])
  const guideReady = !!referencePath
  const selfReady = !!ownPath
  return (
    <section className="pitch-card" aria-label="音高对照">
      <div className="pitch-key">
        <button
          type="button"
          className="pitch-guide"
          aria-pressed={guide}
          disabled={!selfReady || !guideReady || !showSelf || recording}
          onClick={() => showGuide(!guide)}
          aria-label="显示范读曲线"
        >
          <i />
          范读{sampleSpan > 0 && !recording && <span>{(sampleSpan / speed).toFixed(1)} 秒</span>}
        </button>
        <button
          type="button"
          className="pitch-self"
          aria-pressed={showSelf}
          disabled={!selfReady || !guideReady || !guide || recording}
          onClick={() => toggleSelf(!showSelf)}
          aria-label="显示录音曲线"
        >
          <i />
          我的声音{selfReady && !recording && <span>{ownSpan.toFixed(1)} 秒</span>}
        </button>
        {recording && <small className="pitch-timer">录音中 · {elapsed} / 90 秒</small>}
        {!recording && !selfReady && <small className="muted">音高走势</small>}
      </div>
      <div className="pitch-chart">
        <div className="pitch-scale" aria-hidden="true">
          <span>高</span>
          <span>低</span>
        </div>
        <div className="pitch-visual">
          <svg
            role="img"
            aria-label="范读与录音的高低音曲线"
            viewBox={'0 0 ' + width + ' 128'}
            preserveAspectRatio="none"
          >
            <path className="pitch-lines" d="M0 22H680M0 64H680M0 106H680" />
            {referencePath && guide && (
              <path
                className="draw-guide"
                d={referencePath}
                data-series="reference"
                data-voiced={sample?.voiced}
              />
            )}
            {ownPath && showSelf && (
              <path className="draw-self" d={ownPath} data-series="learner" data-voiced={mine?.voiced} />
            )}
            {playback !== null && (
              <line
                className="pitch-playhead"
                x1={playback * width}
                y1={1}
                x2={playback * width}
                y2={128}
              />
            )}
          </svg>
          {!(referencePath || ownPath) && (
            <span className="pitch-placeholder">
              {recording
                ? '请自然地读一句'
                : encoding
                  ? '正在整理录音'
                  : reference === undefined
                    ? '正在准备范读'
                    : '录音后在这里查看声音的起伏'}
            </span>
          )}
          {recording && (
            <span className="pitch-now" data-live-hz={liveHz ? Math.round(liveHz) : ''}>
              {liveHz ? Math.round(liveHz) + ' Hz' : '等待发声'}
            </span>
          )}
          <canvas
            width={width}
            height="30"
            ref={canvas}
            aria-label="录音波形"
            hidden={!mine?.frames.length}
          />
        </div>
      </div>
      {!recording && mine && mine.frames.some((f) => f.rms >= 0.0028) && (
        <p className="small pitch-note">{listeningTip(sample, mine, speed)}</p>
      )}
      {reference === null && (
        <p className="small muted">这句暂时没有本地范读曲线。仍可录下自己的声音。</p>
      )}
      <details className="pitch-help">
        <summary>怎么看两条曲线</summary>
        <p>
          曲线表示基频（F0）的变化。两段声音分别以自己的音高中位数为中线。先比较哪里升高、哪里落下。下方短竖线表示音量。
        </p>
        <p>
          录完后，两段声音按发声起止时间对齐。停顿和清辅音可能留下空白。语速不同，音节也会错开。点上方图例可单独查看一条线。
        </p>
      </details>
    </section>
  )
}
