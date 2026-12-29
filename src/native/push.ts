import type { Platform, Push, RemoveListener } from './runtime'

// Device consent is separate from the portable study profile. A push token
// only lives in the plugin callback and the authenticated request body.
export type Binding = { account: string; installation: string; enabled: boolean }
type DeviceRequest = {
  method: 'PUT' | 'DELETE'
  body: { installation: string; token?: string; platform?: Platform }
  signal?: AbortSignal
}
export type PushSender = (request: DeviceRequest, account: string) => Promise<unknown>
type Services = {
  platform: Platform
  push: Push
  send: PushSender
  save: (binding?: Binding) => void
  status: (message: string) => void
}

const retry = '推送暂时连接不上，回到应用或恢复网络后会重试。'
export class PushBinding {
  private generation = 0
  private dispose?: RemoveListener
  private abort?: AbortController
  private choosing?: string
  private queue = Promise.resolve()
  constructor(
    private services: Services,
    private binding?: Binding,
  ) {}

  private enqueue(action: () => Promise<void>) {
    this.queue = this.queue.then(action).catch(() => this.services.status(retry))
    return this.queue
  }

  private update(next?: Binding) {
    this.services.save(next)
    this.binding = next
  }

  disconnect() {
    ++this.generation
    this.choosing = undefined
    this.dispose?.()
    this.dispose = undefined
    this.abort?.abort()
    this.abort = undefined
  }

  // Omitting "choice" means a passive reconciliation after app activation,
  // sign-out or network recovery. Only a button can request OS permission.
  sync(account?: string, choice?: boolean) {
    // The OS permission dialog can background and reactivate the app. A
    // passive resume must not supersede an explicit tap still in progress.
    if (choice === undefined && account && this.choosing === account) return this.queue
    this.disconnect()
    this.choosing = choice !== undefined ? account : undefined
    const version = this.generation
    const current = () => version === this.generation
    const { push, send, platform, status } = this.services
    return this.enqueue(async () => {
      if (!current()) return
      const previous = this.binding
      const sameAccount = !!previous && previous.account === account
      const enabled = choice ?? (sameAccount && previous?.enabled)
      const allowed = account && enabled && (await push.permission(choice === true)) === 'granted'
      if (!current()) return
      if (previous && (!sameAccount || !allowed)) {
        // Commit opt-out before awaiting I/O, so an interrupted cleanup cannot
        // cause token re-registration the next time the app starts.
        this.update({ ...previous, enabled: false })
        let failed = false
        try {
          await push.unregister()
        } catch {
          failed = true
        }
        if (sameAccount && current()) {
          try {
            await send(
              { method: 'DELETE', body: { installation: previous.installation } },
              previous.account,
            )
          } catch {
            failed = true
          }
        }
        if (!current()) return
        if (failed) {
          status('正在停用推送，网络恢复后会重试。')
          return
        }
        // Signing out also revokes this session's subscriptions server-side.
        this.update()
      }
      if (!account || !allowed) {
        status(enabled && account ? '请先在系统设置中允许通知。' : '')
        return
      }
      const installation = this.binding?.installation ?? crypto.randomUUID()
      this.update({ account, installation, enabled: true })
      status('正在连接推送服务…')
      const onError = () => {
        if (current()) status(retry)
      }
      const remove = await push.subscribe((token) => {
        if (!current() || !token) return
        void this.enqueue(async () => {
          if (!current()) return
          this.abort = new AbortController()
          try {
            await send(
              { method: 'PUT', body: { installation, token, platform }, signal: this.abort.signal },
              account,
            )
            if (current()) status('已开启本账号的推送。')
          } catch {
            onError()
          }
        })
      }, onError)
      if (!current()) return remove()
      this.dispose = remove
      await push.register()
    }).finally(() => {
      if (current()) this.choosing = undefined
    })
  }
}
