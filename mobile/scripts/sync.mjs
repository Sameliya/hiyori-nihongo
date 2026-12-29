import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { installArtwork } from './artwork.mjs'
import { prepare, typecheck } from './build.mjs'
import { root, settings } from './config.mjs'
import { androidManifest, googleClient, iosDelegate, iosInfo } from './templates.mjs'

const platform = process.argv[2]
if (!['android', 'ios'].includes(platform)) throw Error('请指定 android 或 ios')
const { config, services } = settings()
const target = join(root, platform)
const google = join(target, 'app/google-services.json')
const read = (file) => readFileSync(file, 'utf8')
let client
if (platform === 'android') {
  if (services.push) {
    const source = process.env.HIYORI_GOOGLE_SERVICES
    if (!source && !existsSync(google))
      throw Error('请用 HIYORI_GOOGLE_SERVICES 指定 Android 客户端配置路径')
    client = googleClient(read(source || google), config.appId)
    if (existsSync(google) && read(google) !== client) throw Error('请先移走旧的 google-services.json')
  } else if (existsSync(google)) throw Error('离线构建前请先移走 android/app/google-services.json')
}
function cap(task) {
  execFileSync(
    process.execPath,
    [join(root, 'node_modules/@capacitor/cli/bin/capacitor'), task, platform],
    {
      cwd: root,
      stdio: ['ignore', 'inherit', 'inherit'],
      env: { ...process.env, CI: '1' },
    },
  )
}
function patch(file, transform) {
  const path = join(target, file)
  const original = read(path)
  const updated = transform(original)
  if (updated !== original) writeFileSync(path, updated)
}

typecheck()
console.log('移动离线课件已核对并打包', prepare())
if (!existsSync(target)) cap('add')
const project = platform === 'ios' ? 'App/App.xcodeproj/project.pbxproj' : 'app/build.gradle'
const ids = [
  ...read(join(target, project)).matchAll(
    /(?:PRODUCT_BUNDLE_IDENTIFIER\s*=\s*|applicationId\s+)"?([a-zA-Z0-9_.-]+)/g,
  ),
]
if (!ids.some(([, id]) => id === config.appId))
  throw Error('已有工程的包名与 HIYORI_APP_ID 不一致，请先移走原工程')
const { updated, preserved } = installArtwork(platform, target)
console.log('已更新 ' + updated + ' 份图标和启动资源。')
if (preserved.length) console.warn('已保留手工调整或移除的资源', preserved)
if (platform === 'android') {
  patch('app/src/main/AndroidManifest.xml', androidManifest)
  if (client && !existsSync(google)) writeFileSync(google, client, { flag: 'wx', mode: 0o600 })
} else {
  patch('App/App/Info.plist', iosInfo)
  patch('App/App/AppDelegate.swift', (input) => iosDelegate(input, services.push))
}
cap('sync')
