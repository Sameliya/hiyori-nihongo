import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { root, settings } from '../scripts/config.mjs'

async function harness(platform, push = false) {
  const services = settings(
    push ? { HIYORI_SERVICE_URL: 'https://example.invalid/api/', HIYORI_FEATURES: 'cloud,push' } : {},
  ).services
  const calls = []
  const installed = new Map()
  function events(id) {
    return {
      async addListener(name, fn) {
        const key = id + ':' + name
        installed.set(key, fn)
        return {
          remove: async () => {
            installed.delete(key)
          },
        }
      },
    }
  }
  const plugins = {
    Capacitor: {
      getPlatform: () => platform,
      isNativePlatform: () => platform !== 'web',
      isPluginAvailable: () => true,
    },
    App: { ...events('app'), getState: async () => ({ isActive: true }) },
    Haptics: { impact: async (args) => calls.push(['impact', args.style]) },
    ImpactStyle: { Light: 'light', Medium: 'medium' },
    LocalNotifications: {
      ...events('local'),
      checkPermissions: async () => ({ display: 'granted' }),
      requestPermissions: async () => {
        calls.push(['local-permission'])
        return { display: 'granted' }
      },
      getPending: async () => ({
        notifications: [
          { id: '12', extra: { source: 'other' } },
          { id: '13', extra: { source: 'hiyori.study.v1', signature: 'owned' } },
        ],
      }),
      createChannel: async (channel) => calls.push(['channel', channel]),
      schedule: async (batch) => calls.push(['schedule', batch]),
      cancel: async (batch) => calls.push(['cancel', batch]),
    },
    PushNotifications: {
      ...events('push'),
      checkPermissions: async () => ({ receive: 'granted' }),
      requestPermissions: async () => {
        calls.push(['push-permission'])
        return { receive: 'granted' }
      },
      register: async () => calls.push(['register']),
      unregister: async () => calls.push(['unregister']),
    },
  }
  // Bundle the same adapter with pure JS doubles. No browser or device is used.
  const bundled = await build({
    absWorkingDir: root,
    entryPoints: ['bridge.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    define: { __MOBILE_SERVICES__: JSON.stringify(services) },
    plugins: [
      {
        name: 'mock-native',
        setup(builder) {
          builder.onResolve({ filter: /^@capacitor\// }, () => ({ path: 'test', namespace: 'fake' }))
          builder.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({
            contents: Object.keys(plugins)
              .map((name) => 'export const ' + name + '=globalThis.plugins.' + name)
              .join('\n'),
          }))
        },
      },
    ],
  })
  const window = {}
  const document = { hidden: false }
  runInNewContext(bundled.outputFiles[0].text, { window, document, plugins })
  return {
    adapter: window.__HIYORI_NATIVE__,
    preset: window.__HIYORI_SERVICES__,
    calls,
    installed,
    document,
  }
}

test('通用页面不安装桥。默认离线包不注册远程推送，也不弹出系统权限框', async () => {
  const web = await harness('web', true)
  assert.equal(web.adapter, undefined)
  assert.equal(web.preset, undefined)
  assert.equal(web.installed.size, 0)
  const { adapter, preset, calls, installed } = await harness('ios')
  assert.equal(adapter.push, undefined)
  assert.equal(preset.cloud, false)
  assert.equal(
    [...installed.keys()].some((name) => name.startsWith('push:')),
    false,
  )
  assert.deepEqual(calls, [])
  assert.equal(await adapter.local.permission(false), 'granted')
  assert.deepEqual(calls, [])
})

test('Android 低优先级、非精确的一次性通知，只处理自己的点击和待发项，后台无触感', async () => {
  const { adapter, installed, calls } = await harness('android')
  const pending = await adapter.local.pending()
  assert.equal(pending[0].signature, undefined)
  assert.equal(pending[1].id, 13)
  assert.equal(pending[1].signature, 'owned')
  await adapter.local.permission(true)
  const at = Date.now() + 60000
  const item = { id: 10, kind: 'review', at, title: 'title', body: 'body', route: 'today' }
  await adapter.local.schedule([item, { ...item, at: 1 }])
  assert.equal(calls[0][0], 'local-permission')
  const channel = calls.find((row) => row[0] === 'channel')[1]
  assert.equal(channel.importance, 2)
  assert.equal(channel.vibration, false)
  const { notifications } = calls.find((row) => row[0] === 'schedule')[1]
  assert.equal(notifications.length, 1)
  const [data] = notifications
  assert.equal(data.schedule.at.getTime(), at)
  assert.equal(data.isExactNotification, false)
  assert.equal(data.foreground, false)
  assert.equal(data.sound, undefined)
  const tap = installed.get('local:localNotificationActionPerformed')
  tap({ actionId: 'tap', notification: data })
  const pages = []
  const remove = adapter.onOpen((route) => pages.push(route))
  tap({ actionId: 'dismiss', notification: data })
  tap({ actionId: 'tap', notification: { extra: { source: 'other', route: 'journal' } } })
  assert.deepEqual(pages, ['today'])
  remove()
  await adapter.local.cancel([10])
  assert.equal(calls.at(-1)[1].notifications[0].id, 10)
  const events = []
  const detach = adapter.onActive((active) => events.push(active))
  installed.get('app:pause')()
  await adapter.impact('stamp')
  assert.equal(calls.at(-1)[0], 'cancel')
  installed.get('app:resume')()
  await adapter.impact('stamp')
  assert.deepEqual(calls.at(-1), ['impact', 'medium'])
  detach()
  installed.get('app:appStateChange')({ isActive: false })
  assert.deepEqual(events, [true, false, true])
})

test('iOS 在允许远程推送后才注册。设备令牌和错误回调可移除，点击使用 data.route', async () => {
  const { adapter, installed, calls, preset } = await harness('ios', true)
  assert.equal(preset.base, 'https://example.invalid/api/')
  assert.deepEqual(calls, [])
  assert.equal(await adapter.push.permission(true), 'granted')
  const tokens = []
  const remove = await adapter.push.subscribe(
    (token) => tokens.push(token),
    () => tokens.push('failed'),
  )
  await adapter.push.register()
  installed.get('push:registration')({ value: 'test-only' })
  installed.get('push:registrationError')({})
  assert.deepEqual(tokens, ['test-only', 'failed'])
  remove()
  assert.equal(installed.has('push:registration'), false)
  assert.equal(installed.has('push:registrationError'), false)
  const pages = []
  adapter.onOpen((route) => pages.push(route))
  installed.get('push:pushNotificationActionPerformed')({
    actionId: 'tap',
    notification: { data: { route: 'journal' } },
  })
  assert.deepEqual(pages, ['journal'])
  await adapter.push.unregister()
  assert.deepEqual(calls, [['push-permission'], ['register'], ['unregister']])
})
