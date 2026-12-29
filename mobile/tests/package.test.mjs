import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { bridge, prepare } from '../scripts/build.mjs'
import { root, settings } from '../scripts/config.mjs'
import { inspectRelease } from '../scripts/release.mjs'
import { androidManifest, googleClient, iosDelegate, iosInfo } from '../scripts/templates.mjs'

const hosted = { HIYORI_FEATURES: 'cloud,push,pilot', HIYORI_SERVICE_URL: 'https://example.invalid/api/' }
const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16)
const read = (path) => readFileSync(path, 'utf8')

test('独立构建默认使用离线资源，服务地址仅接受指定的 HTTPS 后端，推送需同时启用账号', () => {
  const { config, services } = settings({})
  assert.equal(config.server.url, undefined)
  assert.equal(config.webDir, 'www')
  assert.equal(config.loggingBehavior, 'none')
  assert.equal(services.base, '')
  assert.equal(services.push, false)
  assert.ok(!config.includePlugins.includes('@capacitor/push-notifications'))
  const online = settings(hosted)
  assert.ok(online.config.includePlugins.includes('@capacitor/push-notifications'))
  assert.equal(online.services.pronunciation, false)
  assert.ok(Buffer.from(bridge(online.services)).includes(hosted.HIYORI_SERVICE_URL))
  assert.ok(!Buffer.from(bridge(services)).includes(hosted.HIYORI_SERVICE_URL))
  for (const url of [
    'http://example.invalid/api/',
    'https://user:pass@example.invalid/api/',
    'https://example.invalid/api/?key=secret',
    'https://example.invalid/api/#name',
    'file:./api/',
    'https://example.invalid/',
    '',
  ]) {
    assert.throws(() => settings({ ...hosted, HIYORI_SERVICE_URL: url }))
  }
  for (const flags of ['push', 'coach', 'pronunciation', 'cloud,invalid', '']) {
    assert.throws(() => settings({ ...hosted, HIYORI_FEATURES: flags }))
  }
  assert.throws(() => settings({ HIYORI_APP_ID: '../demo' }))
})

test('锁定版本的原生模板可重复更新，Android 不自动注册 FCM，iOS 回调按功能装卸', () => {
  function template(name, file) {
    const archive = join(root, 'node_modules/@capacitor/cli/assets', name + '-template.tar.gz')
    return execFileSync('tar', ['-xzOf', archive, file], { encoding: 'utf8' })
  }
  const android = androidManifest(template('android', 'app/src/main/AndroidManifest.xml'))
  assert.equal(androidManifest(android), android)
  assert.match(android, /android\.permission\.RECORD_AUDIO/)
  assert.match(android, /SCHEDULE_EXACT_ALARM" tools:node="remove"/)
  assert.match(android, /firebase_messaging_auto_init_enabled" android:value="false"/)
  assert.match(android, /firebase_analytics_collection_enabled" android:value="false"/)
  const info = iosInfo(template('ios-spm', 'App/App/Info.plist'))
  assert.equal(iosInfo(info), info)
  assert.match(info, /NSMicrophoneUsageDescription/)
  const delegate = template('ios-spm', 'App/App/AppDelegate.swift')
  const enabled = iosDelegate(delegate, true)
  assert.match(enabled, /\.capacitorDidRegisterForRemoteNotifications/)
  assert.match(enabled, /\.capacitorDidFailToRegisterForRemoteNotifications/)
  assert.equal(iosDelegate(enabled, true), enabled)
  assert.equal(iosDelegate(enabled, false), delegate)
  const appId = settings({}).config.appId
  const client = JSON.stringify({
    client: [{ client_info: { android_client_info: { package_name: appId } } }],
  })
  assert.equal(googleClient(client, appId), client)
  assert.throws(() => googleClient(client, 'invalid.name'))
  assert.throws(() => googleClient('{"type":"service_account"}', appId))
})

function fixture(t, modern = true) {
  const build = join(root, '.build')
  mkdirSync(build, { recursive: true })
  const tmp = mkdtempSync(join(build, 'fixture-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const source = join(tmp, 'dist')
  const out = join(tmp, 'mobile')
  const write = (file, data) => {
    const target = join(source, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, data)
    return file
  }
  const hashed = (label, text) => write('data/' + label + '-' + hash(text) + '.json', text)
  const item = hashed('practice', '{}')
  const all = hashed('downloads', JSON.stringify([[item, 2]]))
  const catalog = hashed('catalog', JSON.stringify({ all }))
  const code = modern
    ? '__HIYORI_NATIVE__ hiyori-native-pause __HIYORI_SERVICES__ hiyori.native.notifications.v1'
    : 'previous'
  const main = write('assets/main-' + hash(code) + '.js', code)
  const html =
    '<head><meta content="./' +
    catalog +
    '" /><script type="module" src="./' +
    main +
    '"></script></head>'
  write('index.html', html)
  const shell = JSON.stringify({ 'index.html': hash(html), [main]: hash(code) })
  const worker = 'self;'
  write('sw.js', 'const version="hiyori-' + hash(shell + worker) + '",shell=' + shell + ';\n' + worker)
  for (const name of [
    'credits.txt',
    'fonts/OFL.txt',
    'fonts/Journal-OFL.txt',
    'open.html',
    'open.js',
    'assets/old.js',
    'assets/debug.js.map',
    '.env',
  ])
    write(name, 'fixture')
  return { source, out, env: {}, item }
}

test('只收录当前发布清单，原始发布目录不变，校验课件内容和桥接脚本，保护非生成文件', (t) => {
  const f = fixture(t)
  const report = prepare(f)
  assert.deepEqual(prepare({ ...f, check: true }), report)
  assert.deepEqual(prepare(f), report)
  const staged = join(f.out, 'www')
  const html = read(join(staged, 'index.html'))
  assert.equal(read(join(f.source, 'credits.txt')), 'fixture')
  const credits = read(join(staged, 'credits.txt'))
  assert.ok(credits.startsWith('fixture'))
  assert.ok(credits.includes('@capacitor/local-notifications@'))
  assert.ok(credits.includes('MIT License'))
  assert.match(html, /native-bridge\.js/)
  assert.ok(html.indexOf('native-bridge.js') < html.indexOf('type="module"'))
  assert.doesNotMatch(read(join(f.source, 'index.html')), /native-bridge/)
  for (const excluded of [
    'sw.js',
    'open.js',
    'open.html',
    'assets/old.js',
    'assets/debug.js.map',
    '.env',
  ])
    assert.equal(existsSync(join(staged, excluded)), false)
  assert.throws(() => prepare({ ...f, check: true, env: hosted }), /配置/)
  writeFileSync(join(staged, 'private.txt'), 'unmanaged')
  assert.throws(() => prepare(f), /额外文件/)
  assert.equal(read(join(staged, 'private.txt')), 'unmanaged')
  writeFileSync(join(f.source, f.item), '[]')
  assert.throws(() => inspectRelease(f.source), /资源校验失败/)
  const old = fixture(t, false)
  assert.throws(() => prepare(old), /原生桥/)
  assert.equal(existsSync(join(old.out, 'www')), false)
})
