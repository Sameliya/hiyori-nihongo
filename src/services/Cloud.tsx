import {
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  createContext,
  type ReactNode,
} from 'react'
import { Cloud, CloudCheck, CloudOff } from 'lucide-react'
import { useApp } from '../lib/app'
import { dayLabel } from '../lib/course'
import { access, useAccount, useServices, ServiceError } from './api'
import { newCode } from './crypt'
import {
  automatic,
  flushSignouts,
  watchPreference,
  ProgressChanged,
  login,
  preference,
  removeAccount,
  rollback,
  signOut,
  sync,
  type Choice,
  type Client,
  type Pending,
} from './sync'
import './cloud.css'

const initial = { enabled: false, at: undefined, version: undefined, backup: undefined }
type Preference = Awaited<ReturnType<typeof preference>>
type Control = {
  prefs: Preference
  busy: boolean
  message: string
  pending?: Pending
  request: (choice?: Choice) => Promise<void>
  setAuto: (enabled: boolean) => Promise<void>
  restore: (revision: number) => Promise<void>
  refresh: () => Promise<void>
}
const CloudContext = createContext<Control | null>(null)
const failure = (e: unknown) =>
  e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
    ? e.message
    : '无法完成这次操作，本机进度已保留。'
const date = (at: number) =>
  new Date(at).toLocaleString('zh-CN', {
    hour12: false,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const none = '本机和云端都保留了各自的版本。'

export function CloudProvider({ children }: { children: ReactNode }) {
  const app = useApp()
  const ref = useRef(app)
  ref.current = app
  const { account, ready } = useAccount()
  const { cloud } = useServices()
  useEffect(() => {
    if (!cloud || !ready) return
    const revoke = () => void flushSignouts().catch(() => {})
    revoke()
    window.addEventListener('online', revoke)
    return () => window.removeEventListener('online', revoke)
  }, [cloud, ready])
  const [prefs, pref] = useState<Preference>(initial)
  const [pending, compare] = useState<Pending>()
  const [message, say] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const attempts = useRef(0)
  const [signal, reschedule] = useState(0)
  const wake = useCallback(() => {
    attempts.current = 0
    last.current = undefined
    reschedule((v) => v + 1)
  }, [])
  const initialized = useRef<string | undefined>(undefined)
  const last = useRef<number | undefined>(undefined)
  const refresh = useCallback(async () => {
    const user = access()
    if (!user) return
    const next = await preference(user)
    if (access() === user) {
      pref(next)
      initialized.current = user.account
    }
  }, [])
  useEffect(() => {
    initialized.current = undefined
    last.current = undefined
    pref(initial)
    compare(undefined)
    say('')
    attempts.current = 0
    if (!ready || !account) return
    const update = () => void refresh().catch((e) => say(failure(e)))
    update()
    const reset = () => {
      compare(undefined)
      say('')
      last.current = undefined
      update()
    }
    window.addEventListener('hiyori-import', reset)
    const unsubscribe = watchPreference(update)
    return () => {
      unsubscribe()
      window.removeEventListener('hiyori-import', reset)
    }
  }, [ready, account, refresh])
  const client = useCallback((): Client => {
    const user = access()
    if (!user) throw Error('请重新登录。')
    return {
      user,
      snapshot: () => ref.current.committed,
      canSync: () =>
        !ref.current.locked &&
        !ref.current.assessment &&
        ref.current.p.revision === ref.current.committed.revision,
      replace: (next, expected) => ref.current.replace(next, expected),
    }
  }, [])
  const request = useCallback(
    async (choice?: Choice, background = false) => {
      if (running.current) return
      if (!access()) return
      if (!navigator.onLine) {
        say('当前离线。进度已保存在本机。')
        return
      }
      if (!client().canSync()) {
        say('请先完成当前测验或等本机保存完成。')
        return
      }
      const owner = access()
      running.current = true
      setBusy(true)
      say('')
      try {
        const result = await sync(client(), choice, background)
        if (owner !== access()) return
        attempts.current = 0
        if (!result) {
          await refresh()
          return
        }
        if (result.kind === 'choice') {
          compare(result)
          say(none)
        } else {
          last.current = result.revision
          compare(undefined)
          say(
            result.downloaded
              ? '已合并进度。'
              : result.uploaded
                ? '已加密保存到云端。'
                : '本机与云端进度一致。',
          )
          await refresh()
        }
      } catch (e) {
        if (owner === access()) {
          if (choice) compare(undefined)
          const transient =
            e instanceof ProgressChanged ||
            (e instanceof ServiceError && [0, 409, 429, 500, 502, 503, 504].includes(e.status))
          attempts.current = transient && !choice ? attempts.current + 1 : 4
          say(failure(e) + (attempts.current < 4 && prefs.enabled ? ' 稍后会再试。' : ''))
        }
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [client, refresh, prefs.enabled],
  )
  async function setAuto(enabled: boolean) {
    const user = access()
    if (!user || running.current) return
    running.current = true
    setBusy(true)
    try {
      await automatic(user, enabled)
      if (enabled) wake()
      await refresh()
      say(enabled ? '已开启自动同步。联网时，进度有变化就会同步。' : '已关闭自动同步。')
    } catch (e) {
      say(failure(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  async function restore(revision: number) {
    if (running.current || !access()) return
    setBusy(true)
    running.current = true
    try {
      await rollback(client(), revision)
      await refresh()
      compare(undefined)
      say('已找回替换前的副本，自动同步已暂停。')
    } catch (e) {
      say(failure(e))
    } finally {
      setBusy(false)
      running.current = false
    }
  }
  const revision = app.committed.revision
  useEffect(() => {
    if (!account || !prefs.enabled) return
    const visible = () => {
      if (document.visibilityState === 'visible') wake()
    }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pageshow', wake)
    return () => {
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pageshow', wake)
    }
  }, [account, prefs.enabled, wake])
  // When a save changes while a request is pending, waiting for busy=false
  // requeues the *latest* committed revision, even without a new button tap.
  useEffect(() => {
    if (
      !account ||
      !prefs.enabled ||
      initialized.current !== account ||
      pending ||
      app.assessment ||
      app.locked ||
      busy
    )
      return
    if (
      !navigator.onLine ||
      document.visibilityState !== 'visible' ||
      app.p.revision !== revision ||
      last.current === revision
    )
      return
    const delay = [3000, 8000, 30000, 120000][attempts.current]
    if (delay === undefined) return
    const timer = window.setTimeout(() => void request(undefined, true), delay)
    return () => clearTimeout(timer)
  }, [
    account,
    revision,
    app.p.revision,
    prefs.enabled,
    pending,
    app.assessment,
    app.locked,
    request,
    busy,
    signal,
  ])
  return (
    <CloudContext.Provider value={{ prefs, pending, busy, message, request, setAuto, restore, refresh }}>
      {children}
    </CloudContext.Provider>
  )
}

const areas: Record<string, string> = {
  cards: '复习卡',
  scores: '同一场模拟考的交卷记录',
  knowledge: '知识点复习',
  mistakes: '错题',
  steps: '课内进度',
  starter: '五十音',
  onboarding: '出发路线',
  placement: '定级起点',
  checkpoints: '本站小测与跨日复习',
  drafts: '练习草稿',
  quiz: '日课小测与支线',
  supplement: 'N1 词汇加练',
  attempts: '模拟考进度',
  items: '收藏和笔记',
  regional: '章末委托',
  bonds: '旅伴回信',
  features: '跨文阅读',
  edition: '编辑部稿件',
  today: '今日复习',
  speed: '播放速度',
  adventure: '主线委托',
  duty: '值班',
  press: '沿途小报',
  parcel: '邮局',
  typecase: '活字房',
  recall: '旅途回访',
  name: '昵称',
  day: '学习位置',
}
function differences(pending: Pending) {
  if (pending.conflicts.includes('first')) return '这台设备还没有与该账号同步过。'
  const names = new Set(pending.conflicts.map((key) => areas[key] ?? '学习进度'))
  return '本机和云端都改过' + [...names].join('、') + '，请选择要保留的版本。'
}
export function CloudPanel() {
  const { cloud } = useServices()
  const { signedIn, account, ready } = useAccount()
  const context = useContext(CloudContext)
  const { p, assessment, locked } = useApp()
  const [step, edit] = useState<
    'idle' | 'register' | 'login' | 'logout' | 'erase' | 'pull' | 'push' | 'undo'
  >('idle')
  const [revision, hold] = useState(-1)
  const [secret, type] = useState('')
  const [busy, lock] = useState(false)
  const [checked, check] = useState(false)
  const [notice, tell] = useState('')
  useEffect(() => {
    edit('idle')
    type('')
    check(false)
  }, [account])
  if (!cloud || !context || !ready) return null
  const { prefs, pending, restore, setAuto, request, message } = context
  const running = busy || context.busy
  function start(mode: typeof step) {
    hold(p.revision)
    edit(mode)
    type(mode === 'register' ? newCode() : '')
    check(false)
    tell('')
  }
  async function confirm() {
    if (running) return
    lock(true)
    tell('')
    try {
      if (step === 'register' || step === 'login') {
        const result = await login(secret, step === 'register')
        tell(
          result.hasSave
            ? '已登录。点「核对并同步」查看本机和云端的进度。'
            : '已登录。启用同步前，学习进度仅保存在本机。',
        )
      } else if (step === 'erase') {
        await removeAccount(secret)
        tell('云端账号、存档和提醒绑定已删除。本机进度仍保留。')
      } else if (step === 'logout') {
        const done = await signOut()
        tell(
          done ? '已退出。本机学习进度仍保留。' : '本机已退出。联网后将补办云端注销，期间可能仍有提醒。',
        )
      } else if (step === 'undo') await restore(revision)
      else if ((step === 'pull' || step === 'push') && pending)
        await request({ direction: step, version: pending.version, revision: pending.revision })
      edit('idle')
      type('')
      check(false)
    } catch (e) {
      tell(failure(e))
    } finally {
      lock(false)
    }
  }
  const registration = step === 'register'
  const credential = registration || step === 'login' || step === 'erase'
  const stale = !!pending && pending.revision !== p.revision
  const confirmLabel = {
    idle: '',
    register: '创建并登录',
    login: '在本机登录',
    erase: '确认删除云端账号',
    logout: '确认退出',
    pull: '确认替换本机进度',
    push: '确认替换云端进度',
    undo: '确认找回副本',
  }[step]
  return (
    <section className="cloud-book soft stack short" aria-label="云存档">
      <div className="row split wrap">
        <b className="row">
          {signedIn ? prefs.enabled ? <CloudCheck /> : <CloudOff /> : <Cloud />}云存档
        </b>
        {account && <small>账号尾号 {account.slice(-6)}</small>}
      </div>
      {signedIn && prefs.at ? (
        <small>
          上次同步 {date(prefs.at)}（v{prefs.version}）
        </small>
      ) : null}
      {assessment || locked ? (
        <p>当前无法同步。请先完成测验或修复本机存档。</p>
      ) : (
        <>
          {(step === 'idle' || credential) && (
            <p className="small muted">
              手帐、昵称、收藏、练习草稿和错题在本机加密后同步。个人模型设置和密钥、聊天、声音开关留在这台设备。云同步不包含内测记录，内测回传由单独的开关控制。登录不会自动上传进度。
            </p>
          )}
          {!signedIn && step === 'idle' && (
            <div className="row wrap">
              <button className="btn secondary" disabled={running} onClick={() => start('register')}>
                创建云存档
              </button>
              <button className="link" disabled={running} onClick={() => start('login')}>
                用恢复码登录
              </button>
            </div>
          )}
          {signedIn && step === 'idle' && (
            <>
              {pending && !stale ? (
                <div className="feedback warn stack short">
                  <b>选择保留的进度</b>
                  <p>{differences(pending)}</p>
                  <span>
                    本机　{dayLabel(p.day)}，{Object.keys(p.cards).length} 张卡片
                  </span>
                  <span>
                    云端　{dayLabel(pending.day)}，{pending.cards} 张卡片（{date(pending.at)}）
                  </span>
                  <button className="btn secondary" disabled={running} onClick={() => start('pull')}>
                    保留云端版本
                  </button>
                  <button className="btn secondary" disabled={running} onClick={() => start('push')}>
                    保留本机版本
                  </button>
                </div>
              ) : (
                <div className="row wrap">
                  <button
                    className="btn primary"
                    disabled={running}
                    onClick={() => {
                      tell('')
                      void request()
                    }}
                  >
                    核对并同步
                  </button>
                </div>
              )}
              <label className="cloud-toggle">
                <input
                  type="checkbox"
                  checked={prefs.enabled}
                  disabled={running}
                  onChange={(e) => {
                    tell('')
                    void setAuto(e.target.checked)
                  }}
                />
                <span>
                  本机自动同步<small>学习后或重新联网时同步。版本冲突时会暂停，等你确认。</small>
                </span>
              </label>
              {prefs.backup && (
                <button className="link" disabled={running} onClick={() => start('undo')}>
                  找回替换前的副本（{date(prefs.backup)}）
                </button>
              )}
              <div className="row split wrap">
                <button className="link" disabled={running} onClick={() => start('logout')}>
                  退出账号
                </button>
                <button className="link" disabled={running} onClick={() => start('erase')}>
                  删除云端账号
                </button>
              </div>
            </>
          )}
          {step !== 'idle' && (
            <>
              {registration && (
                <>
                  <b>请先保存恢复码</b>
                  <p>
                    它只显示一次。换设备或登录到期时需要它。持有者可以读取和删除云存档，遗失后无法找回。
                  </p>
                </>
              )}
              {step === 'erase' && (
                <p>
                  删除账号会永久清除服务器上的加密存档和所有设备的推送绑定。内测参与资格需在内测设置里单独退出。
                </p>
              )}
              {credential && (
                <label className="stack short">
                  <span>恢复码</span>
                  <textarea
                    className="cloud-code"
                    readOnly={registration}
                    value={secret}
                    rows={registration ? 4 : 3}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label="恢复码"
                    placeholder="HY1.…"
                    onFocus={(e) => {
                      if (registration) e.target.select()
                    }}
                    onChange={(e) => type(e.target.value)}
                    maxLength={180}
                  />
                </label>
              )}
              {registration && (
                <label className="cloud-toggle">
                  <input type="checkbox" checked={checked} onChange={(e) => check(e.target.checked)} />
                  我已单独保存恢复码
                </label>
              )}
              {step === 'logout' && (
                <p>
                  退出会移除本机登录凭据、替换前的副本和本机推送绑定。离线时会留下一张只用于注销的回执，联网后补办。再次登录需要恢复码。学习进度将保留。
                </p>
              )}
              {step === 'undo' && <p>当前本机进度将被替换。自动同步会暂停，云存档保持原样。</p>}
              {(step === 'pull' || step === 'push') && (
                <p>
                  此操作会替换{step === 'pull' ? '本机' : '云端'}
                  的整份学习进度。将只在这台设备保留最近一份替换前的加密副本，退出账号时清除。请先导出想保留的进度。
                </p>
              )}
              <div className="row wrap">
                <button
                  className="btn primary"
                  disabled={running || (credential && !secret.trim()) || (registration && !checked)}
                  onClick={() => void confirm()}
                >
                  {confirmLabel}
                </button>
                <button className="link" disabled={running} onClick={() => start('idle')}>
                  取消
                </button>
              </div>
            </>
          )}
        </>
      )}
      {(notice || message || running) && (
        <small role="status">{running ? '处理中…' : notice || message}</small>
      )}
    </section>
  )
}
