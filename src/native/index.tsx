import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useApp } from '../lib/app'
import { stop } from '../lib/voice'
import { access, api, useAccount, useServices } from '../services/api'
import { pageHidden, resetSound } from '../sound/mix'
import { Device } from './device'
import { observeLifecycle } from './lifecycle'
import { validDestination } from './reminders'
import { nativeRuntime, type NativeRuntime } from './runtime'

const devices = new WeakMap<NativeRuntime, Device>()
function getDevice(runtime: NativeRuntime) {
  let device = devices.get(runtime)
  if (!device) {
    device = new Device(runtime, async (request, account) => {
      // A token callback can land between a session change and React cleanup.
      if (access()?.account !== account) throw Error('登录账号已更换。')
      return api('push/device', request)
    })
    devices.set(runtime, device)
  }
  return device
}

export function NativeBridge() {
  const runtime = nativeRuntime()
  return runtime ? <NativeSession runtime={runtime} /> : null
}

function NativeSession({ runtime }: { runtime: NativeRuntime }) {
  const app = useApp()
  const { push } = useServices()
  const { signedIn, account, ready } = useAccount()
  const device = getDevice(runtime)
  const current = useRef(app)
  current.current = app
  useEffect(() => {
    device.committed(app.committed)
    const timer = window.setTimeout(() => void device.syncLocal(), 350)
    return () => window.clearTimeout(timer)
  }, [device, app.committed])
  useEffect(
    () =>
      runtime.onOpen((route) => {
        const { locked, assessment, go } = current.current
        if (!locked && !assessment && validDestination(route)) go(route)
      }),
    [runtime],
  )
  useEffect(() => {
    const syncPush = () => {
      if (ready && (!signedIn || (push && account)))
        void device.remote?.sync(signedIn ? account : undefined)
    }
    const detach = observeLifecycle(
      runtime,
      () => {
        pageHidden(true)
        stop()
        resetSound(current.current.committed.sound)
        void device.syncLocal()
      },
      () => {
        pageHidden(false)
        void device.syncLocal()
        syncPush()
      },
    )
    syncPush()
    window.addEventListener('online', syncPush)
    return () => {
      detach()
      window.removeEventListener('online', syncPush)
      device.remote?.disconnect()
    }
  }, [runtime, device, account, signedIn, ready, push])
  return null
}

export function ReminderSettings() {
  const runtime = nativeRuntime()
  if (!runtime?.local && !runtime?.push) return null
  return <Settings runtime={runtime} />
}

function Settings({ runtime }: { runtime: NativeRuntime }) {
  const device = getDevice(runtime)
  const state = useSyncExternalStore(device.subscribe, device.snapshot)
  const { signedIn, account } = useAccount()
  const { push } = useServices()
  const available = runtime.push && push && signedIn && account
  const subscribed = !!available && !!state.binding?.enabled && state.binding.account === account
  const enabled = Object.values(state.choices).some(Boolean) || subscribed
  if (!runtime.local && !available) return null
  return (
    <details className="travel-sounds">
      <summary>
        旅途提醒 <small>{enabled ? '已开启' : '关'}</small>
      </summary>
      {runtime.local && (
        <>
          <p>只在这台设备提醒。每类每天最多一次，晚上九点到早上九点之间的提醒顺延到早上九点。</p>
          {(
            [
              ['call', '值班后的次日回电'],
              ['note', '过站七天后的小纸条'],
              ['review', '今日回想到期'],
            ] as const
          ).map(([kind, title]) => (
            <label key={kind}>
              <input
                type="checkbox"
                checked={state.choices[kind]}
                disabled={state.busy}
                onChange={(e) => void device.syncLocal({ kind, enabled: e.target.checked })}
              />
              {title}
            </label>
          ))}
          {state.localStatus && <p role="status">{state.localStatus}</p>}
        </>
      )}
      {available && (
        <>
          <p>开启账号推送会将本机推送令牌和随机安装编号发送到账号服务。关闭或退出账号后将取消订阅。</p>
          <label>
            <input
              type="checkbox"
              checked={subscribed}
              onChange={(e) => void device.remote?.sync(account, e.target.checked)}
            />
            接收本账号的消息
          </label>
          {state.pushStatus && <p role="status">{state.pushStatus}</p>}
        </>
      )}
    </details>
  )
}
