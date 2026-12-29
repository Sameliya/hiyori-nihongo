import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('..', import.meta.url))
export const dist = fileURLToPath(new URL('../../dist', import.meta.url))
const flags = ['cloud', 'push', 'pilot', 'coach', 'pronunciation']

export function settings(env = process.env) {
  const appId = env.HIYORI_APP_ID || 'io.github.sameliya.hiyori'
  if (
    !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*){2,}$/.test(appId) ||
    appId.length > 150 ||
    appId
      .split('.')
      .some((x) =>
        ['java', 'android', 'class', 'default', 'public', 'new', 'native', 'package'].includes(x),
      )
  )
    throw Error('请使用有效的反向域名作为 HIYORI_APP_ID')
  const features = (env.HIYORI_FEATURES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (features.some((s) => !flags.includes(s))) throw Error('HIYORI_FEATURES 含有未知服务')
  if (features.some((s) => ['push', 'coach', 'pronunciation'].includes(s)) && !features.includes('cloud'))
    throw Error('推送和托管批改需要同时开启 cloud')
  const url = env.HIYORI_SERVICE_URL || ''
  if (Boolean(url) !== Boolean(features.length))
    throw Error('请同时配置 HIYORI_SERVICE_URL 和 HIYORI_FEATURES')
  if (url) {
    let endpoint
    try {
      endpoint = new URL(url)
    } catch {
      throw Error('服务地址无效')
    }
    if (
      endpoint.protocol !== 'https:' ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash ||
      !endpoint.pathname.endsWith('/api/') ||
      /[?#\\\s]/.test(url) ||
      endpoint.href !== url
    )
      throw Error('服务地址需为 HTTPS，路径以 /api/ 结尾，不能含凭据、查询参数或锚点')
  }
  const services = {
    base: url,
    ...Object.fromEntries(flags.map((flag) => [flag, features.includes(flag)])),
  }
  const config = {
    appId,
    appName: '日和日语',
    webDir: 'www',
    loggingBehavior: 'none',
    server: { hostname: 'localhost', iosScheme: 'capacitor', androidScheme: 'https', cleartext: false },
    includePlugins: [
      '@capacitor/app',
      '@capacitor/haptics',
      '@capacitor/local-notifications',
      ...(services.push ? ['@capacitor/push-notifications'] : []),
    ],
    plugins: {
      LocalNotifications: { presentationOptions: [] },
      ...(services.push ? { PushNotifications: { presentationOptions: [] } } : {}),
    },
  }
  return { config, services }
}
