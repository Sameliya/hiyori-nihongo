import { stationTitle } from '../station/terminology'
import { providers, hasRelay, usesTemperature } from '../lib/connections'
import { useLesson } from '../lib/resources'
import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  CloudOff,
  Mic,
  Plug,
  Send,
  Settings2,
  MessageSquareText,
  Square,
  Trash2,
  UserRound,
  Volume2,
} from 'lucide-react'
import { useApp } from '../lib/app'
import { dayLabel, region } from '../lib/course'
import { errors, logEvent, type Settings } from '../lib/profile'
import { notify, storeSecret, useSecret, validEndpoint } from '../lib/storage'
import {
  apiPath,
  buildMessages,
  localTutor,
  requestChat,
  roles,
  tutorModes,
  type Mode,
} from '../lib/tutor'
import { play, stop } from '../lib/voice'
import { availableHistory, isolatePreviousChats, rememberBoundary } from '../lib/conversation'
import { JapaneseInput } from '../ui/Output'
import { PilotSettings } from '../pilot'
import { SoundSettings } from '../sound/Controls'
import { ReminderSettings } from '../native'

export function Connection({ showModel = false }: { showModel?: boolean }) {
  const { p, confirm, open } = useApp()
  const [expanded, expand] = useState(showModel)
  const modelToggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!expanded) return
    const frame = requestAnimationFrame(() =>
      modelToggle.current?.scrollIntoView({ block: 'start', behavior: 'instant' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [expanded])
  const [form, setForm] = useState<Settings>(p.settings)
  const [via, setVia] = useState(false)
  useEffect(() => {
    if (!expanded) return
    let live = true
    const probe = () =>
      void hasRelay().then((relay) => {
        if (live) setVia(relay)
      })
    probe()
    window.addEventListener('online', probe)
    return () => {
      live = false
      window.removeEventListener('online', probe)
    }
  }, [expanded])
  const choice = providers.find((pr) => pr.url === form.url)
  const canTune =
    usesTemperature(form.url, form.model) || !!(form.editor && usesTemperature(form.url, form.editor))
  const [secret, setSecret] = useState(''),
    [remove, setRemove] = useState(false)
  const [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false)
  const [name, setName] = useState(p.name)
  const ctl = useRef<AbortController | null>(null)
  useEffect(() => () => ctl.current?.abort(), [])
  const remoteChanged = form.url.trim() !== p.settings.url
  const keep = p.vault && !secret && !remove && !remoteChanged
  const edited =
    !!secret ||
    remove ||
    (Object.keys(form) as (keyof Settings)[]).some((key) => form[key] !== p.settings[key])
  function update(overrides: Partial<Settings>) {
    if (overrides.url !== undefined && form.url !== overrides.url) setSecret('')
    setForm({ ...form, ...overrides })
    setStatus('')
  }
  function settings() {
    const url = form.url.trim(),
      model = form.model.trim(),
      editor = form.editor.trim()
    if (url && !validEndpoint(url))
      throw Error('请输入有效的 HTTPS 地址，本地模型可填 http://127.0.0.1:11434/v1。')
    if ((secret || model || editor) && !url) throw Error('请填写服务地址。')
    if ((secret || editor) && !model) throw Error('请填写日常模型名称。')
    if (!name.trim()) throw Error('请填写旅行者昵称。')
    if (/[\r\n]/.test(secret)) throw Error('密钥不能含换行。')
    return { url, model, editor, temp: form.temp, stream: form.stream }
  }
  async function test() {
    if (busy) return
    setBusy(true)
    setStatus('正在测试，不发送任何学习记录…')
    const ac = new AbortController()
    ctl.current = ac
    try {
      const data = settings()
      const key = keep ? await useSecret(p) : secret.trim()
      await requestChat(
        data,
        key,
        data.model,
        [{ role: 'user', content: 'Reply OK.' }],
        ac.signal,
        () => {},
      )
      setStatus('连接成功，' + data.model + ' 已返回有效内容。')
    } catch (e) {
      setStatus(ac.signal.aborted ? '测试已取消。' : (e as Error).message + ' 仍可使用离线课程。')
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    if (busy) return
    setBusy(true)
    try {
      const config = settings()
      const sealed = keep ? p.vault : await storeSecret(secret.trim())
      if (
        await confirm((s) => {
          if (s.settings.url !== config.url) isolatePreviousChats(s)
          s.settings = config
          s.name = name.trim()
          s.vault = sealed
        })
      ) {
        setSecret('')
        setRemove(false)
        setForm(config)
        setStatus(
          '已保存到此浏览器。' +
            (expanded ? (config.model ? '可在伴学中开始对话。' : '未配置模型，使用离线伴学。') : ''),
        )
      } else setStatus('未能保存。请检查本机存储空间，输入的设置已保留。')
    } catch (e) {
      if (name.trim()) expand(true)
      setStatus('未能保存。' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack settings">
      <label>
        旅行者昵称
        <input maxLength={24} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <SoundSettings />
      <ReminderSettings />
      <PilotSettings />
      <h3 className="model-heading">
        <button
          type="button"
          ref={modelToggle}
          className="model-toggle"
          disabled={busy}
          aria-expanded={expanded}
          aria-controls="model-fields"
          aria-describedby="model-state"
          onClick={() => expand(!expanded)}
        >
          <span>连接个人模型</span>
          <ChevronDown aria-hidden="true" />
        </button>
        <small id="model-state">{edited ? '待保存' : p.settings.model ? '已设置' : '可选'}</small>
      </h3>
      <div id="model-fields" hidden={!expanded}>
        <div className="stack">
          <p className="muted small">
            {via
              ? '请求由本机转发，转发程序不保留密钥或请求日志。'
              : '浏览器直接连接服务商。选择预设会填入服务地址和示例模型。能否连接取决于服务商是否允许当前网页访问。'}
          </p>
          <div
            className={'provider-row row wrap' + (via ? ' local-presets' : ' web-presets')}
            role="group"
            aria-label={via ? '本地转发预设' : '浏览器直连预设'}
          >
            {providers
              .filter((pr) => via || !('local' in pr))
              .map((pr) => (
                <button
                  key={pr.name}
                  className="chip"
                  aria-pressed={form.url === pr.url && form.model === pr.model}
                  onClick={() => update({ url: pr.url, model: pr.model, editor: '' })}
                >
                  {pr.name}
                </button>
              ))}
          </div>
          <label>
            服务地址
            <input
              type="url"
              placeholder="https://api.openai.com/v1"
              autoComplete="off"
              maxLength={500}
              value={form.url}
              onChange={(e) => update({ url: e.target.value })}
            />
          </label>
          {choice?.name === '本机 Ollama' && (
            <p className="muted small">请填写本机已安装的模型名。默认无需密钥。</p>
          )}
          <label>
            服务密钥
            <input
              type="password"
              autoComplete="off"
              maxLength={8000}
              placeholder={
                keep ? '已加密保存，留空沿用' : via ? '本机兼容服务可留空' : '填写所选服务的密钥'
              }
              value={secret}
              onChange={(e) => {
                setSecret(e.currentTarget.value)
                setStatus('')
                setRemove(false)
              }}
            />
          </label>
          {remoteChanged && p.vault && !secret && (
            <p className="warning small">已换服务。测试时不会发送原来的密钥，保存后会清除旧密钥。</p>
          )}
          {keep && (
            <button
              className="link back"
              onClick={() => {
                setRemove(true)
                setStatus('保存设置后清除密钥。')
              }}
            >
              <Trash2 />
              移除密钥
            </button>
          )}
          <div className="form-grid">
            <label>
              日常模型
              <input
                autoComplete="off"
                placeholder="填写服务商提供的模型名"
                maxLength={120}
                value={form.model}
                onChange={(e) => update({ model: e.target.value })}
              />
            </label>
            <label>
              批改模型
              <input
                autoComplete="off"
                maxLength={120}
                placeholder="留空使用日常模型"
                value={form.editor}
                onChange={(e) => update({ editor: e.target.value })}
              />
            </label>
          </div>
          <div className="row split wrap">
            <label>
              回复多样性 {canTune ? form.temp.toFixed(1) : '由模型决定'}
              <input
                type="range"
                disabled={!canTune}
                min="0"
                max="2"
                step="0.1"
                value={form.temp}
                onChange={(e) => update({ temp: Number(e.target.value) })}
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={form.stream}
                onChange={() => update({ stream: !form.stream })}
              />
              边生成边显示
            </label>
          </div>
          <p className="small muted">
            密钥在此浏览器中加密保存。请使用个人设备和可信服务。发送时会附上本课资料、相关错题、练习统计和最近最多
            8 条对话。更换服务地址后，旧对话仅留在本机。录音不会发送。服务可能按量收费。
          </p>
        </div>
      </div>
      <div className="row wrap">
        <button className="btn primary" disabled={busy} onClick={() => void save()}>
          <Check />
          保存设置
        </button>
        {expanded && (
          <button className="btn secondary" onClick={() => (busy ? ctl.current?.abort() : void test())}>
            <Plug />
            {busy ? '取消测试' : '测试连接'}
          </button>
        )}
        <button className="link" disabled={busy} onClick={() => open('伴学')}>
          <MessageSquareText />
          打开伴学
        </button>
      </div>
      {status && (
        <p role="status" className="soft">
          {status}
        </p>
      )}
      <details className="connect-help" hidden={!expanded}>
        <summary>连接问题排查</summary>
        <ol>
          <li>先点「测试连接」。测试只发送一句简短指令，不会附带学习记录。</li>
          <li>
            如遇密钥或权限问题，请检查账户余额、模型权限和密钥有效期。预设的模型名可改为账户中可用的名称。
          </li>
          <li>
            {via
              ? '使用本机模型前，请先安装模型并启动服务。远程服务请填 HTTPS 地址，不能带账号、参数或跳转链接。'
              : '有些服务会限制网页直接访问。若地址和密钥都正确，仍然连不上，请用本地启动版转发。'}
          </li>
          <li>回复中途断开，可关闭「边生成边显示」后重新测试。没有连接也可使用离线课程。</li>
        </ol>
        {choice && (
          <a href={choice.docs} target="_blank" rel="noreferrer">
            查看 {choice.name} 的接入说明
          </a>
        )}
      </details>
      <a href="./credits.txt" target="_blank" rel="noreferrer" className="small">
        教学数据与素材来源
      </a>
      <div className="small row wrap">
        <a href="./licenses/kanjivg/strokes.json" download="strokes.json">
          下载假名笔顺数据
        </a>
        <a href="./licenses/kanjivg/NOTICE.txt" target="_blank" rel="noreferrer">
          KanjiVG（CC BY-SA 3.0）
        </a>
      </div>
    </div>
  )
}

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: (ev: { results: { [id: number]: { [id: number]: { transcript: string } } } }) => void
  onerror: () => void
  onend: () => void
  start: () => void
  abort: () => void
}
type SpeechWindow = Window & {
  webkitSpeechRecognition?: new () => Recognition
  SpeechRecognition?: new () => Recognition
}
function Say({ append }: { append: (s: string) => void }) {
  const speech = useRef<Recognition | null>(null)
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  useEffect(() => () => speech.current?.abort(), [])
  function start() {
    if (busy) {
      speech.current?.abort()
      setBusy(false)
      return
    }
    const ctor =
      (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition
    if (!ctor) {
      setWarn('本机不支持语音识别，可直接键入日语或使用跟读录音。')
      return
    }
    try {
      const r = new ctor()
      speech.current = r
      r.lang = 'ja-JP'
      r.continuous = false
      r.interimResults = false
      r.onresult = (event) => {
        const line = event.results[0]?.[0]?.transcript
        if (line) append(line)
      }
      r.onerror = () => {
        setWarn('语音输入未能完成，请检查麦克风或直接打字。')
        setBusy(false)
      }
      r.onend = () => setBusy(false)
      r.start()
      setBusy(true)
      setWarn('')
    } catch {
      setWarn('无法启动语音识别，可直接打字。')
    }
  }
  return (
    <div className="stack short">
      <button className="link back" onClick={start}>
        <Mic />
        {busy ? '结束语音输入' : '用语音输入日语'}
      </button>
      <p className="muted small">{warn || '开启后，浏览器可能联网识别语音。请核对文字后再发送。'}</p>
    </div>
  )
}
const hints: Record<Mode, string> = {
  诊断: '这课哪两个说法容易弄混？请举个例子，再出一道题让我试试。',
  精批: '',
  对话: '',
  复盘: '看看我这次写的和说的，哪一句最值得再练一遍？',
  顾问: '我有 15 分钟。根据最近的错题，帮我排一组练习。',
}
const startLabel: Record<Mode, string> = {
  诊断: '开始诊断',
  精批: '提交批改',
  对话: '发送回复',
  复盘: '开始复盘',
  顾问: '安排练习',
}
export function Tutor({ query, source, day }: { query?: string; source?: string; day?: number }) {
  const { p, commit, open, draft } = useApp()
  const d = useLesson(day || p.day)
  const [mode, setMode] = useState<Mode>(tutorModes.find((m) => m === query) || '诊断')
  const [role, setRole] = useState(0),
    [stream, setStream] = useState(''),
    [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [offline, setOffline] = useState(!navigator.onLine)
  const key = 'tutor:' + d.day + ':' + mode + (mode === '对话' ? ':' + role : '')
  const history = p.conversations[key] || []
  const included = availableHistory(
    p,
    key,
    mode === '复盘' ? 'tutor:' + d.day + ':对话:' + role : undefined,
  )
  const initial = source && query === mode && mode !== '对话' ? source : ''
  const input = p.drafts[key] ?? initial
  const ac = useRef<AbortController | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const model = mode === '精批' && p.settings.editor ? p.settings.editor : p.settings.model
  const enabled =
    !!model &&
    !!p.settings.url &&
    (!offline || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(p.settings.url))
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      ac.current?.abort()
      stop()
      window.removeEventListener('offline', update)
      window.removeEventListener('online', update)
    }
  }, [])
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [key, history.length, stream])
  function switchMode(v: Mode) {
    stop()
    setMode(v)
    setStream('')
    setStatus('')
  }
  async function send(value: string) {
    const question = value.trim()
    if (busy || !question || ac.current) return
    setBusy(true)
    setStatus('')
    setStream('')
    stop()
    const controller = new AbortController()
    ac.current = controller
    const prev =
      mode === '复盘'
        ? [...(p.conversations['tutor:' + d.day + ':对话:' + role] || []), ...history]
        : history
    let reply = ''
    try {
      if (enabled) {
        const msg = buildMessages(p, d, mode, role, included, question)
        try {
          const apiKey = await useSecret(p)
          reply = await requestChat(p.settings, apiKey, model, msg, controller.signal, setStream)
          setStatus('由 ' + model + ' 生成，请结合课内例句核对。')
        } catch (e) {
          if (controller.signal.aborted) {
            setStatus('已停止生成，草稿已保留。')
            return
          }
          setStatus((e as Error).message + ' 已切换到离线伴学。')
        }
      }
      if (controller.signal.aborted) return
      const fallback = !reply
      if (fallback) reply = localTutor(p, d, mode, role, question, prev)
      commit((s) => {
        s.conversations[key] = [
          ...history,
          { role: 'user' as const, content: question },
          { role: 'assistant' as const, content: (fallback ? '〔本地练习〕\n' : '') + reply },
        ].slice(-40)
        rememberBoundary(s, key, history.length, fallback || s.settings.url !== p.settings.url)
        s.drafts[key] = ''
        if (mode === '对话' && /[ぁ-ゖァ-ヺ]/.test(question))
          logEvent(s, 'talk:' + d.day + ':' + role, '口语', true, 5, d.day)
      })
    } catch {
      notify('本次辅导未完成，草稿已保留。')
    } finally {
      setStream('')
      ac.current = null
      setBusy(false)
    }
  }
  return (
    <div className="tutor stack">
      <div className="row split wrap">
        <span className="badge">
          {region(d.day).level}　{dayLabel(d.day)}　{stationTitle(d.day)}
        </span>
        <button className="link" disabled={busy} onClick={() => open('设置', '模型')}>
          <Settings2 />
          模型设置
        </button>
      </div>
      <div className="segments">
        {tutorModes.map((m) => (
          <button key={m} disabled={busy} aria-pressed={m === mode} onClick={() => switchMode(m)}>
            {m}
          </button>
        ))}
      </div>
      {!enabled ? (
        <div className="row small muted">
          <CloudOff size={18} />
          {offline ? '当前离线' : '尚未设置模型'}。仍可查例句、核对用法，或和小晴练对话。
        </div>
      ) : (
        <span className="small muted">
          发送至 {new URL(apiPath(p.settings.url)).host} 的 {model}。将附上本课资料、练习统计、
          {Math.min(errors(p).length, 5)} 道待订正的题
          {included.length ? '和最近 ' + included.length + ' 条对话' : ''}。
          {mode === '复盘' && '另附本课最近的 4 份作答（如有）。'}
          {history.length > included.length && included.length === 0 && '旧对话仅在本机显示。'}
        </span>
      )}
      {mode === '对话' && (
        <div className="stack short">
          <label className="row">
            <UserRound />
            对话角色
            <select
              value={role}
              disabled={busy}
              onChange={(e) => {
                setRole(+e.target.value)
                switchMode('对话')
              }}
            >
              {roles.map((r, i) => (
                <option key={i} value={i}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <p>{roles[role].task}</p>
        </div>
      )}
      <div className="chat-log stack" ref={scroll} aria-live="polite">
        {mode === '对话' ? (
          <div className="reply">
            <b>{roles[role].name}</b>
            <p lang="ja">{roles[role].hello}</p>
            <button className="link" onClick={() => void play(roles[role].hello)}>
              <Volume2 />
              听开场白
            </button>
          </div>
        ) : (
          !history.length && (
            <div className="reply">
              <b>小晴（{mode}）</b>
              <p>
                {mode === '精批'
                  ? '在下方粘贴日语，也可在「写作练习」中提交后从原题进入。'
                  : mode === '复盘'
                    ? '从本课作答和错题里挑一句，一起改。'
                    : mode === '顾问'
                      ? '根据最近的错题，安排 15 分钟练习。'
                      : d.grammar.name + '　' + d.grammar.contrast}
              </p>
            </div>
          )
        )}
        {history.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'speech' : 'reply'}>
            {m.content}
            {m.role === 'assistant' && mode === '对话' && !m.content.includes('对话复盘') && (
              <button
                className="link"
                onClick={() =>
                  void play(m.content.split('\n').find((t) => /[ぁ-んァ-ン]/.test(t)) || m.content)
                }
              >
                <Volume2 />
                听回复
              </button>
            )}
          </div>
        ))}
        {busy && <div className="reply">{stream || '等待回复…'}</div>}
      </div>
      {status && (
        <p role="status" className="small warning">
          {status}
        </p>
      )}
      <JapaneseInput
        id={key}
        placeholder={mode === '精批' ? '输入要批改的日语' : '输入问题或日语回答'}
        max={8000}
      />
      {mode === '对话' && <Say append={(s) => draft(key, (input + s).slice(0, 8000))} />}
      <div className="row wrap">
        {busy ? (
          <button className="btn secondary" onClick={() => ac.current?.abort()}>
            <Square />
            停止生成
          </button>
        ) : (
          <button
            className="btn primary"
            onClick={() => void send(input || hints[mode])}
            disabled={!input.trim() && !hints[mode]}
          >
            <Send />
            {input.trim() ? '发送' : startLabel[mode]}
          </button>
        )}
        {mode === '对话' && history.length > 0 && (
          <button
            className="btn secondary"
            disabled={busy}
            onClick={() => void send('结束对话，请复盘。')}
          >
            结束并复盘
          </button>
        )}
        {history.length > 0 && (
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              commit((s) => {
                delete s.conversations[key]
                delete s.drafts['conversation-start:' + key]
              })
              setStatus('已清空本次会话')
            }}
          >
            清空会话
          </button>
        )}
      </div>
    </div>
  )
}
