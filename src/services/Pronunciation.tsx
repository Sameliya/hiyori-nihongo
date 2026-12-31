import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MessageCircleMore } from 'lucide-react'
import { access, api, useAccount, useServices } from './api'
import {
  type Assessment,
  type WordAssessment,
  maxCharacters,
  maxSamples,
  maxSeconds,
  sampleRate,
  validReference,
} from './pronunciation-contract.mjs'
import { assessTake } from './pronunciationRequest'
import './pronunciation.css'

type Props = { reference: string; take: Blob; duration?: number; disabled: boolean }
type Phase =
  | { type: 'ready' }
  | { type: 'preparing' | 'sending' }
  | { type: 'notice'; message: string }
  | { type: 'report'; data: Assessment }

const referenceNote = '参考句请用单行日文，最多 ' + maxCharacters + ' 字。'
const lengthNote = '这次录音超过 ' + maxSeconds + ' 秒。请分成短句重录，原录音不会发送。'
const labels = {
  Mispronunciation: '再读一次',
  Omission: '可能漏读',
  Insertion: '可能多读',
  None: '',
}
const metrics = [
  ['overall', '综合'],
  ['accuracy', '准确度'],
  ['fluency', '流利度'],
  ['completeness', '完整度'],
] as const
const formatScore = (score: number) => String(Math.round(score * 10) / 10)

function advice(word: WordAssessment) {
  if (word.error === 'Omission') return '对照原句，看看这里是否漏读了。'
  if (word.error === 'Insertion') return '回放这段录音，听听是否多读了几个音。'
  return '先慢读这个词，再连起来读整句。'
}

function Report({ data, reference }: { data: Assessment; reference: string }) {
  const first = data.words.find((w) => w.error && w.error !== 'None')
  return (
    <div className="pron-result">
      <div role="status">
        <b>跟读结果</b>
        {first && (
          <p>
            <strong lang="ja">「{first.text}」</strong>
            {advice(first)}
          </p>
        )}
      </div>
      <p className="pron-reference" lang="ja">
        {reference}
      </p>
      <dl>
        {metrics.map(([key, title]) => {
          const score = data[key]
          return score === undefined ? null : (
            <div key={key}>
              <dt>{title}</dt>
              <dd>
                {formatScore(score)}
                <small>/100</small>
              </dd>
            </div>
          )
        })}
      </dl>
      {data.words.length ? (
        <details className="pron-words">
          <summary>
            逐词对照 <ChevronDown aria-hidden="true" />
          </summary>
          <ol>
            {data.words.map((word, i) => (
              <li key={i}>
                <span lang="ja">{word.text}</span>
                {word.error && labels[word.error] && <small>{labels[word.error]}</small>}
                {word.accuracy !== undefined && <b>{formatScore(word.accuracy)}</b>}
              </li>
            ))}
          </ol>
        </details>
      ) : (
        <p>本次只有整句评分，暂无逐词结果。</p>
      )}
      <p className="pron-hint">
        日语分词可能与课本不同。分数仅供跟读参考，不判定高低音或词重音，也不影响课程进度。
      </p>
    </div>
  )
}

async function decode(take: Blob, signal: AbortSignal) {
  if (typeof OfflineAudioContext === 'undefined') throw Error('wav')
  const raw = await take.arrayBuffer()
  signal.throwIfAborted()
  // Keep the existing MediaRecorder take for local listening. Decode a copy
  // in an offline context that resamples without connecting to a speaker.
  const context = new OfflineAudioContext(1, 1, sampleRate)
  const pcm = await context.decodeAudioData(raw)
  signal.throwIfAborted()
  if (pcm.length > maxSamples) throw Error('duration')
  if (pcm.numberOfChannels < 1 || pcm.numberOfChannels > 2) throw Error('wav')
  return {
    rate: pcm.sampleRate,
    channels: Array.from({ length: pcm.numberOfChannels }, (_, i) => pcm.getChannelData(i)),
  }
}

function failureMessage(error: unknown, posted: boolean) {
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : null
  if (status === 401) return '登录已过期。请先到「备份与恢复」登录。'
  if (status === 429) return '评估次数已达上限，可以先听自己的录音。'
  if (status === 422) return '这次没听清。请在安静的地方重新读一句。'
  if (status === 413) return '这次上传超过服务限制，请分成短句重录。'
  switch (error instanceof Error ? error.message : '') {
    case 'session':
      return '账号已切换，请重新确认这次跟读。'
    case 'duration':
      return lengthNote
    case 'reference':
      return referenceNote
    case 'silence':
      return '没有录到清晰的声音，请重录。'
    case 'offline':
      return '当前离线。仍能回放录音，联网后可自行选择发送。'
    case 'no_assessment':
      return '没有收到可用的发音评分。可以先回放录音。'
    default:
      return posted ? '暂时无法评估，可以先回放录音。' : '无法整理这段录音，没有发送。请尝试重录。'
  }
}

function Request({ reference, take, duration, disabled }: Props) {
  const [phase, setPhase] = useState<Phase>({ type: 'ready' })
  const running = useRef<{ controller: AbortController; posted: boolean } | null>(null)
  const pending = phase.type === 'preparing' || phase.type === 'sending'
  const issue =
    duration !== undefined && duration > maxSeconds
      ? lengthNote
      : !validReference(reference)
        ? referenceNote
        : null
  function cancel() {
    const active = running.current
    if (!active) return
    running.current = null
    active.controller.abort()
    setPhase({
      type: 'notice',
      message: active.posted ? '已停止等待。已发送的录音无法撤回。' : '已取消，录音没有发送。',
    })
  }
  useEffect(() => {
    function hidden() {
      if (document.hidden) cancel()
    }
    window.addEventListener('hiyori-native-pause', cancel)
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('hiyori-native-pause', cancel)
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', hidden)
      running.current?.controller.abort()
      running.current = null
    }
  }, [])
  async function agree() {
    if (running.current || pending || disabled || issue || phase.type === 'report' || document.hidden)
      return
    const session = access()
    const active = { controller: new AbortController(), posted: false }
    running.current = active
    const { signal } = active.controller
    try {
      if (!navigator.onLine) throw Error('offline')
      setPhase({ type: 'preparing' })
      const data = await assessTake(
        true,
        reference,
        signal,
        () => decode(take, signal),
        async (body, signal) => {
          if (document.hidden || running.current !== active) throw Error('cancelled')
          if (!navigator.onLine) throw Error('offline')
          if (!session || access() !== session || session.expires <= Date.now()) throw Error('session')
          active.posted = true
          setPhase({ type: 'sending' })
          return api<unknown>('pronunciation/assess', { method: 'POST', body, signal })
        },
      )
      if (access() !== session) throw Error('session')
      if (running.current === active) setPhase({ type: 'report', data })
    } catch (error) {
      if (running.current === active)
        setPhase({ type: 'notice', message: failureMessage(error, active.posted) })
    } finally {
      if (running.current === active) running.current = null
    }
  }
  if (issue) return <p className="pron-hint">{issue}</p>
  if (phase.type === 'report') return <Report data={phase.data} reference={reference} />
  return (
    <div className="pron-request">
      <p className="pron-reference" lang="ja">
        {reference}
      </p>
      <p>
        点同意后，本站会把这句日文和本次录音交给微软 Azure Speech
        评估。录音和评分都不写入学习记录或云存档。
      </p>
      <p className="pron-hint">请按原句跟读，避开个人信息和旁人的声音。发出后无法撤回。</p>
      {pending ? (
        <>
          <p role="status">{phase.type === 'preparing' ? '正在本机处理录音…' : '正在评估发音…'}</p>
          <button className="link" type="button" onClick={cancel}>
            {phase.type === 'preparing' ? '取消发送' : '停止等待'}
          </button>
        </>
      ) : (
        <>
          {phase.type === 'notice' && <p role="status">{phase.message}</p>}
          <button
            type="button"
            className="btn secondary"
            disabled={disabled}
            onClick={() => void agree()}
          >
            同意并发送本次录音和原句
          </button>
        </>
      )}
    </div>
  )
}

export function Pronunciation(props: Props) {
  const { pronunciation } = useServices()
  const { signedIn, account, ready } = useAccount()
  if (!pronunciation || !ready) return null
  return (
    <details className="pron-check">
      <summary>
        <MessageCircleMore aria-hidden="true" />
        日语发音评估
        <ChevronDown aria-hidden="true" />
      </summary>
      {signedIn ? (
        <Request key={account} {...props} />
      ) : (
        <p className="pron-hint">在「备份与恢复」登录后，可以选择发送本次录音。现在仍能在本机回放。</p>
      )}
    </details>
  )
}
