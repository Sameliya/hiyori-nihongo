import type { Profile } from '../lib/profile'
import { disabled, planReminders, reconcile, type Choices, type Slots } from './reminders'
import { PushBinding, type Binding, type PushSender } from './push'
import type { NativeRuntime, ReminderKind } from './runtime'

const key = 'hiyori.native.notifications.v1'
const denied = '请先在系统设置中允许通知。'
const failure = '未能更新本机提醒，回到应用时会重试。'
type Preferences = { choices: Choices; slots: Slots; binding?: Binding }
type DeviceState = Preferences & { localStatus: string; pushStatus: string; busy: boolean }

function restore() {
  const prefs: Preferences = { choices: { ...disabled }, slots: {} }
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    for (const k of Object.keys(disabled) as ReminderKind[])
      prefs.choices[k] = saved?.choices?.[k] === true
    for (const [id, at] of Object.entries(saved?.slots ?? {})) {
      if (/^\d{9,10}$/.test(id) && typeof at === 'number' && Number.isSafeInteger(at))
        prefs.slots[+id] = at
    }
    const b = saved?.binding
    if (
      typeof b?.account === 'string' &&
      typeof b.enabled === 'boolean' &&
      typeof b.installation === 'string' &&
      /^[a-f0-9-]{36}$/i.test(b.installation)
    )
      prefs.binding = { account: b.account, enabled: b.enabled, installation: b.installation }
  } catch {
    // A corrupt preferences record must not grant permission or block startup.
  }
  return prefs
}

export class Device {
  private listeners = new Set<() => void>()
  private state: DeviceState = { ...restore(), localStatus: '', pushStatus: '', busy: false }
  private profile?: Profile
  private cleared = false
  private changes = Promise.resolve()
  readonly remote?: PushBinding

  constructor(
    private runtime: NativeRuntime,
    send: PushSender,
  ) {
    if (runtime.push)
      this.remote = new PushBinding(
        {
          platform: runtime.platform,
          push: runtime.push,
          send,
          save: (binding) => this.write({ binding }),
          status: (pushStatus) => this.notify({ pushStatus }),
        },
        this.state.binding,
      )
  }
  snapshot = () => this.state
  subscribe = (callback: () => void) => {
    this.listeners.add(callback)
    return () => {
      this.listeners.delete(callback)
    }
  }
  private notify(patch: Partial<DeviceState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((notify) => notify())
  }
  private write(patch: Partial<Preferences>) {
    const { choices, slots, binding } = { ...this.state, ...patch }
    try {
      localStorage.setItem(key, JSON.stringify({ choices, slots, binding }))
    } catch (err) {
      // Never start a new subscription without durable consent. On opt-out
      // keep cancelling at the OS and server even if device storage is full.
      const optOut =
        ('binding' in patch && !binding?.enabled) ||
        (patch.choices &&
          !Object.entries(patch.choices).some(
            ([name, enabled]) => enabled && !this.state.choices[name as ReminderKind],
          ))
      if (!optOut) throw err
      try {
        localStorage.setItem(key, JSON.stringify({ choices, slots: {}, binding }))
      } catch {
        try {
          localStorage.removeItem(key)
        } catch {
          /* storage unavailable */
        }
      }
    }
    this.notify(patch)
  }

  committed(profile: Profile) {
    this.profile = profile
  }

  syncLocal(toggle?: { kind: ReminderKind; enabled: boolean }) {
    const { local } = this.runtime
    if (!local) return Promise.resolve()
    if (toggle) this.notify({ busy: true })
    this.changes = this.changes
      .then(async () => {
        const profile = this.profile
        if (!profile) return
        const options = { ...this.state.choices }
        if (toggle) options[toggle.kind] = toggle.enabled
        const any = Object.values(options).some(Boolean)
        if (!toggle && !any && this.cleared) return
        this.cleared = false
        const granted = any && (await local.permission(!!toggle?.enabled)) === 'granted'
        const choices = granted ? options : { ...disabled }
        if (toggle || (any && !granted)) this.write({ choices })
        const now = Date.now()
        const slots = this.state.slots
        const proposed = granted ? planReminders(profile, choices, now, slots) : []
        const updated = await reconcile(local, proposed, slots, now)
        this.cleared = !granted
        if (JSON.stringify(updated) !== JSON.stringify(slots)) this.write({ slots: updated })
        const localStatus =
          any && !granted
            ? denied
            : !granted
              ? ''
              : proposed.length
                ? '下一次提醒在 ' +
                  new Date(proposed[0].at).toLocaleString('zh-CN', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  }) +
                  '。'
                : '有新的到期任务后再提醒。'
        this.notify({ localStatus })
      })
      .catch(() => this.notify({ localStatus: failure }))
      .finally(() => {
        if (toggle) this.notify({ busy: false })
      })
    return this.changes
  }
}
