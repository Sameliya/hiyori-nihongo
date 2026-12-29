import { App } from '@capacitor/app'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { LocalNotifications } from '@capacitor/local-notifications'
import { PushNotifications } from '@capacitor/push-notifications'
import {
  reminderSignature,
  type Local,
  type NativeRuntime,
  type Platform,
  type Push,
} from '../src/native/runtime'

declare const __MOBILE_SERVICES__: null | {
  base: string
  cloud: boolean
  push: boolean
  coach: boolean
  pronunciation: boolean
  pilot: boolean
}

const marker = 'hiyori.study.v1'
const ignore = () => {}

function localAdapter(platform: Platform): Local {
  return {
    async permission(ask) {
      const result = ask
        ? await LocalNotifications.requestPermissions()
        : await LocalNotifications.checkPermissions()
      return result.display
    },
    async pending() {
      const { notifications } = await LocalNotifications.getPending()
      return notifications.map(({ id, extra }) => ({
        id: Number(id),
        signature: extra?.source === marker ? String(extra.signature) : undefined,
      }))
    },
    cancel: (ids) => LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) }),
    async schedule(list) {
      if (platform === 'android') {
        try {
          await LocalNotifications.createChannel({
            id: marker,
            name: '旅途提醒',
            importance: 2,
            visibility: 0,
            vibration: false,
            lights: false,
          })
        } catch (e) {
          // Android below API 26 has no channel API.
          if ((e as { code?: string }).code !== 'UNAVAILABLE') throw e
        }
      }
      const notifications = list
        .filter((item) => item.at > Date.now())
        .map((item) => ({
          id: item.id,
          title: item.title,
          body: item.body,
          schedule: { at: new Date(item.at) },
          isExactNotification: false,
          foreground: false,
          silent: true,
          channelId: marker,
          extra: { source: marker, signature: reminderSignature(item), route: item.route },
        }))
      if (notifications.length) await LocalNotifications.schedule({ notifications })
    },
  }
}

const pushAdapter: Push = {
  async permission(ask) {
    const result = ask
      ? await PushNotifications.requestPermissions()
      : await PushNotifications.checkPermissions()
    if (result.receive === 'granted' && Capacitor.isPluginAvailable('LocalNotifications'))
      return (await LocalNotifications.checkPermissions()).display
    return result.receive
  },
  async subscribe(onToken, onError) {
    const callbacks: PluginListenerHandle[] = []
    const detach = () => callbacks.forEach((h) => void h.remove().catch(ignore))
    try {
      callbacks.push(await PushNotifications.addListener('registration', (data) => onToken(data.value)))
      callbacks.push(await PushNotifications.addListener('registrationError', onError))
      return detach
    } catch (e) {
      detach()
      throw e
    }
  },
  register: () => PushNotifications.register(),
  unregister: () => PushNotifications.unregister(),
}

function install(platform: Platform) {
  const services = __MOBILE_SERVICES__
  if (services) Object.defineProperty(window, '__HIYORI_SERVICES__', { value: Object.freeze(services) })
  let active = true
  let openRoute: string | undefined
  const lifecycle = new Set<(active: boolean) => void>()
  const actions = new Set<(route: string) => void>()
  let eventReceived = false
  function change(value: boolean) {
    eventReceived = true
    active = value
    lifecycle.forEach((fn) => fn(value))
  }
  function open(route: unknown) {
    if (typeof route !== 'string' || route.length > 96) return
    if (!actions.size) openRoute = route
    else actions.forEach((fn) => fn(route))
  }
  const runtime: NativeRuntime = {
    kind: 'hiyori-native-v1',
    platform,
    onActive(fn) {
      lifecycle.add(fn)
      fn(active)
      return () => {
        lifecycle.delete(fn)
      }
    },
    onOpen(fn) {
      actions.add(fn)
      if (openRoute) {
        const route = openRoute
        openRoute = undefined
        fn(route)
      }
      return () => {
        actions.delete(fn)
      }
    },
  }
  if (Capacitor.isPluginAvailable('App')) {
    void App.addListener('appStateChange', (state) => change(state.isActive)).catch(ignore)
    void App.addListener('pause', () => change(false)).catch(ignore)
    void App.addListener('resume', () => change(true)).catch(ignore)
    void App.getState()
      .then((state) => {
        if (!eventReceived) change(state.isActive)
      })
      .catch(ignore)
  }
  if (Capacitor.isPluginAvailable('Haptics')) {
    runtime.impact = async (name) => {
      if (!active || document.hidden) return
      const style = ['arrival', 'stamp', 'erase'].includes(name) ? ImpactStyle.Medium : ImpactStyle.Light
      await Haptics.impact({ style })
    }
  }
  if (Capacitor.isPluginAvailable('LocalNotifications')) {
    runtime.local = localAdapter(platform)
    void LocalNotifications.addListener(
      'localNotificationActionPerformed',
      ({ actionId, notification }) => {
        if (actionId === 'tap' && notification.extra?.source === marker) open(notification.extra?.route)
      },
    ).catch(ignore)
  }
  if (services?.push && Capacitor.isPluginAvailable('PushNotifications')) {
    runtime.push = pushAdapter
    void PushNotifications.addListener(
      'pushNotificationActionPerformed',
      ({ actionId, notification }) => {
        if (actionId === 'tap') open(notification.data?.route)
      },
    ).catch(ignore)
  }
  Object.defineProperty(window, '__HIYORI_NATIVE__', { value: Object.freeze(runtime) })
}

const platform = Capacitor.getPlatform()
if (Capacitor.isNativePlatform() && (platform === 'ios' || platform === 'android')) install(platform)
