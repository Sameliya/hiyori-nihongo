import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Play, Square, AudioLines, RotateCcw } from 'lucide-react'
import { play, stop, useAudio, referenceAudio, type HeardSample } from '../lib/voice'
import type { SpeechSpeed, SpeechVoice } from '../services/api'
import { catalog } from '../lib/resources'
import { useLessonSpeech } from './AudioButton'
import { useApp } from '../lib/app'
import { analyseAudio, makeTrace, PitchProbe, type PitchFrame, type PitchTrace } from '../lib/speechPitch'
import { PitchPlot } from './PitchPlot'
import { Pronunciation } from '../services/Pronunciation'

export function Speed() {
  const { p, commit } = useApp()
  return (
    <label className="speed row">
      语速
      <select
        aria-label="语速"
        value={p.speed}
        onChange={(e) => {
          stop()
          commit((s) => {
            s.speed = +e.target.value
          })
        }}
      >
        {[0.6, 0.75, 0.9, 1, 1.1, 1.25, 1.5].map((v) => (
          <option key={v} value={v}>
            {v}×
          </option>
        ))}
      </select>
    </label>
  )
}

type Status = 'idle' | 'permission' | 'recording' | 'encoding' | 'playing'
type Take = { blob: Blob; url: string; silent: boolean }

function useReference(standard: string, speech: boolean, heard?: Blob) {
  const [sample, setSample] = useState<PitchTrace | null>()
  useEffect(() => {
    // Online lessons only analyse what the learner has actually played.
    // Mounting the recorder or changing the selection must not fetch a clip.
    if (speech && !heard) {
      setSample(null)
      return
    }
    const controller = new AbortController()
    const signal = controller.signal
    setSample(undefined)
    // Text in the pronunciation toolbox can change with every keystroke.
    const timer = setTimeout(async () => {
      try {
        const blob = heard ?? (await referenceAudio(standard))
        if (signal.aborted) return
        const trace = blob ? await analyseAudio(blob, signal) : null
        if (!signal.aborted) setSample(trace?.voiced ? trace : null)
      } catch {
        if (!signal.aborted) setSample(null)
      }
    }, 100)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [standard, speech, heard])
  return sample
}

type RecorderProps = { standard: string; onListen?: () => void; bundled?: boolean }

export function Recorder(props: RecorderProps) {
  // A recording belongs to exactly one reference, even in editable exercises.
  return <Recording key={props.standard} {...props} />
}

function Recording({ standard, onListen, bundled }: RecorderProps) {
  const { p } = useApp()
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')
  const [clip, setClip] = useState<Take>()
  const [pitch, setPitch] = useState<PitchTrace | null>(null)
  const [liveHz, setLiveHz] = useState<number | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const online = useLessonSpeech(standard)
  const speech = online || !!(bundled && catalog.voice.takes)
  const [speaker, setSpeaker] = useState<SpeechVoice | ''>('')
  const [rate, setRate] = useState<SpeechSpeed>(1)
  const [heard, setHeard] = useState<HeardSample>()
  const waitForTake = online || !!speaker || rate !== 1
  const reference = useReference(standard, waitForTake, heard?.blob)
  const voice = useAudio()
  const media = useRef<MediaRecorder | null>(null)
  const generation = useRef(0)
  const requesting = useRef<number | null>(null)
  const player = useRef<HTMLAudioElement>(null)
  const track = useRef<MediaStream | null>(null)
  const analyserContext = useRef<AudioContext | null>(null)
  const frame = useRef(0)
  const decoding = useRef<AbortController | null>(null)
  const live = useRef<PitchFrame[]>([])

  function releaseMic() {
    cancelAnimationFrame(frame.current)
    track.current?.getTracks().forEach((t) => t.stop())
    track.current = null
    const ctx = analyserContext.current
    analyserContext.current = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {})
  }

  function finish() {
    try {
      if (media.current?.state === 'recording') {
        setStatus('encoding')
        media.current.stop()
      }
    } finally {
      releaseMic()
    }
  }
  function cancelPermission() {
    if (requesting.current === null) return
    requesting.current = null
    generation.current++
    setStatus('idle')
  }

  useEffect(() => {
    function park() {
      // A permission sheet may resolve after the app has been suspended.
      // Stop that late stream before it can become a new recording.
      cancelPermission()
      if (track.current) finish()
      if (player.current) {
        pause()
        setStatus((value) => (value === 'playing' ? 'idle' : value))
      }
    }
    function hidden() {
      if (document.hidden) park()
    }
    window.addEventListener('hiyori-native-pause', park)
    window.addEventListener('pagehide', park)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('hiyori-native-pause', park)
      window.removeEventListener('pagehide', park)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])
  useEffect(() => {
    if (status !== 'recording') return
    const from = performance.now()
    const timer = setInterval(() => {
      const d = performance.now() - from
      setElapsed(Math.floor(d / 1000))
      if (d >= 90000) finish()
    }, 250)
    return () => clearInterval(timer)
  }, [status])
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url)
    },
    [clip],
  )
  useEffect(
    () => () => {
      generation.current++
      stop()
      decoding.current?.abort()
      if (media.current) {
        media.current.onstop = media.current.onerror = media.current.ondataavailable = null
        if (media.current.state === 'recording') media.current.stop()
      }
      releaseMic()
    },
    [],
  )

  function pause() {
    player.current?.pause()
    setCursor(null)
  }

  async function listenLive(stream: MediaStream, id: number) {
    const ctx = new AudioContext()
    analyserContext.current = ctx
    await ctx.resume()
    if (id !== generation.current || stream !== track.current) return
    const analyser = ctx.createAnalyser()
    const probe = new PitchProbe(ctx.sampleRate)
    analyser.fftSize = 2 ** Math.ceil(Math.log2(probe.window))
    ctx.createMediaStreamSource(stream).connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    const started = ctx.currentTime
    let prev = -1
    function tick() {
      if (id !== generation.current || track.current !== stream) return
      const seconds = ctx.currentTime - started
      if (seconds - prev > 0.037) {
        prev = seconds
        analyser.getFloatTimeDomainData(samples)
        const observation = probe.read(samples, seconds)
        live.current.push(observation)
        setLiveHz(observation.hz)
        setPitch(makeTrace(live.current, seconds))
      }
      frame.current = requestAnimationFrame(tick)
    }
    tick()
  }

  async function saveTake(blob: Blob, id: number) {
    releaseMic()
    setLiveHz(null)
    media.current = null
    if (!blob.size) {
      setStatus('idle')
      setError('录音太短。请读完一句再停止。')
      return
    }
    const controller = new AbortController()
    decoding.current = controller
    const samples = live.current
    let trace = samples.length ? makeTrace(samples, samples.at(-1)!.time) : null
    try {
      // Reanalyse the saved audio so slow screens and background tabs do not
      // remove syllables from the final comparison.
      trace = await analyseAudio(blob, controller.signal)
    } catch {
      if (!controller.signal.aborted && !trace) setError('浏览器无法提取音高，仍可回放录音。')
    }
    if (id !== generation.current || controller.signal.aborted) return
    setPitch(trace)
    const silent = trace !== null && trace.frames.every((f) => f.rms < 0.0028)
    if (silent) setError('录音不清晰。请靠近麦克风，或检查输入设备后重录。')
    setClip({ blob, url: URL.createObjectURL(blob), silent })
    setStatus('idle')
  }

  async function record() {
    if (
      document.hidden ||
      requesting.current !== null ||
      track.current ||
      status === 'permission' ||
      status === 'encoding'
    )
      return
    stop()
    pause()
    decoding.current?.abort()
    const id = ++generation.current
    requesting.current = id
    setStatus('permission')
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
        throw Error('unsupported')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (generation.current !== id || document.hidden) {
        stream.getTracks().forEach((t) => t.stop())
        if (generation.current === id) cancelPermission()
        return
      }
      requesting.current = null
      track.current = stream
      const chunks: Blob[] = []
      const recorder = new MediaRecorder(stream)
      media.current = recorder
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onstop = () => {
        if (id !== generation.current) return
        setStatus('encoding')
        void saveTake(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }), id).catch(() => {
          if (id !== generation.current) return
          setStatus('idle')
          setError('未能保存本次录音，请重录或用文字复述。')
        })
      }
      recorder.onerror = () => {
        if (id !== generation.current) return
        generation.current++
        releaseMic()
        setStatus('idle')
        setError('录音意外中止。可以重录，也可以用文字复述。')
      }
      recorder.start()
      live.current = []
      setClip(undefined)
      setElapsed(0)
      setPitch(null)
      setLiveHz(null)
      setStatus('recording')
      void listenLive(stream, id).catch(() => {
        if (id === generation.current && stream === track.current)
          setError('设备无法显示实时音高，录完仍可回放。')
      })
    } catch (e) {
      if (generation.current !== id) return
      releaseMic()
      setError(
        (e as Error).name === 'NotAllowedError'
          ? '未获麦克风权限。请在浏览器或系统设置中允许访问，也可以改用文字复述。'
          : '麦克风不可用。仍可听范读或用文字复述。',
      )
      setStatus('idle')
    } finally {
      if (requesting.current === id) requesting.current = null
    }
  }

  function eraseTake() {
    generation.current++
    pause()
    decoding.current?.abort()
    setClip(undefined)
    live.current = []
    setPitch(null)
    setElapsed(0)
    setStatus('idle')
    setError('')
  }

  async function playback() {
    stop()
    const el = player.current
    if (!el) return
    const id = generation.current
    try {
      el.currentTime = 0
      await el.play()
      if (id === generation.current && !el.paused) setStatus('playing')
    } catch (e) {
      if (id !== generation.current || (e as Error).name === 'AbortError') return
      setStatus('idle')
      setError('浏览器无法回放这段录音，请重录。')
    }
  }
  const busy = status === 'permission' || status === 'encoding',
    recording = status === 'recording'
  function changeReading(next: SpeechVoice | '', speed: SpeechSpeed) {
    stop()
    setSpeaker(next)
    setRate(speed)
    setHeard(undefined)
  }
  const chart = (
    <PitchPlot
      reference={reference}
      mine={pitch}
      liveHz={liveHz}
      recording={recording}
      speed={speech ? (heard?.rate ?? 1) : p.speed}
      cursor={cursor}
      elapsed={elapsed}
      encoding={status === 'encoding'}
    />
  )
  return (
    <div className="recorder stack">
      <div className="row split wrap">
        <b className="row">
          <AudioLines />
          跟读对照
        </b>
        {!speech && <Speed />}
      </div>
      {speech && (
        <div className="row split wrap">
          <label className="speed row">
            音色
            <select
              aria-label="范读音色"
              disabled={recording || busy}
              value={speaker}
              onChange={(e) => changeReading(e.target.value as SpeechVoice | '', rate)}
            >
              <option value="">自动</option>
              <option value="nise" lang="ja">
                にせ
              </option>
              <option value="kohaku" lang="ja">
                コハク
              </option>
              <option value="mao" lang="ja">
                まお
              </option>
            </select>
          </label>
          <label className="speed row">
            语速
            <select
              aria-label="范读语速"
              disabled={recording || busy}
              value={rate}
              onChange={(e) => changeReading(speaker, e.target.value === '0.8' ? 0.8 : 1)}
            >
              <option value={1}>常速</option>
              <option value={0.8}>慢速</option>
            </select>
          </label>
        </div>
      )}
      {!speech && chart}
      <div className="row wrap">
        <button
          className="btn secondary"
          disabled={recording || busy}
          onClick={() => {
            pause()
            setStatus('idle')
            if (voice === standard) stop()
            else if (speech) {
              void play(standard, {
                speed: rate,
                speech: { voice: speaker || undefined, heard: setHeard, localOnly: !online },
              })
            } else void play(standard, { speed: p.speed })
          }}
        >
          {voice === standard ? <Square /> : <Play />}
          {voice === standard ? '停止范读' : '听范读'}
        </button>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => (recording ? finish() : void record())}
        >
          {recording ? <Square /> : clip ? <RotateCcw /> : <Mic />}
          {recording
            ? '停止录音'
            : status === 'permission'
              ? '等待麦克风授权…'
              : busy
                ? '整理录音…'
                : clip
                  ? '重新录音'
                  : '开始录音'}
        </button>
        {status === 'permission' && (
          <button className="link" onClick={cancelPermission}>
            取消录音
          </button>
        )}
        {clip && (
          <button
            className="btn secondary"
            disabled={busy || recording}
            onClick={() => {
              if (status === 'playing') {
                pause()
                setStatus('idle')
              } else void playback()
            }}
          >
            {status === 'playing' ? <Square /> : <Play />}
            {status === 'playing' ? '停止回放' : '回放录音'}
          </button>
        )}
      </div>
      {/* Keep controls in place when a requested waveform arrives. */}
      {speech &&
        (waitForTake && !heard && !clip && !recording && !pitch ? (
          <p className="muted small" role="status">
            {voice === standard ? '正在准备范读…' : '点「听范读」查看音高曲线。'}
          </p>
        ) : (
          chart
        ))}
      {heard?.fallback && (
        <p className="muted small" role="status">
          已改用默认范读
        </p>
      )}
      {clip && (
        <audio
          ref={player}
          src={clip.url}
          onTimeUpdate={(e) => {
            if (!e.currentTarget.paused) setCursor(e.currentTarget.currentTime)
          }}
          onEnded={() => {
            setStatus('idle')
            setCursor(null)
            if (!clip.silent) onListen?.()
          }}
        />
      )}
      {error && (
        <p className="warning small" role="status">
          <MicOff size={16} /> {error}
        </p>
      )}
      <p className="muted small">录音默认只留在本页。听完范读再录音，对照音高和停顿。</p>
      {clip && !busy && !recording && (
        <>
          {!clip.silent && (
            <Pronunciation
              key={clip.url}
              reference={standard.trim()}
              take={clip.blob}
              duration={pitch?.duration}
              disabled={status === 'playing'}
            />
          )}
          <button className="link erase-take" type="button" onClick={eraseTake}>
            清除本次录音
          </button>
        </>
      )}
    </div>
  )
}
