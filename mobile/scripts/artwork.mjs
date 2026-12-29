import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { root } from './config.mjs'

const paper = '#fffaf1'
const sun = '#ffcc48'
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const master = join(root, 'art/haru-1024.png')
const icons = join(root, '../public/icons')
const res = 'app/src/main/res/'
const assets = 'App/App/Assets.xcassets/'
const adaptive = 'xmlns:android="http://schemas.android.com/apk/res/android"'
const overrides = {
  'drawable-v24/ic_launcher_foreground.xml':
    '<bitmap ' + adaptive + ' android:src="@mipmap/ic_launcher_foreground" />\n',
  'drawable/ic_launcher_background.xml':
    '<shape ' +
    adaptive +
    ' android:shape="rectangle"><solid android:color="@color/ic_launcher_background" /></shape>\n',
  'values/ic_launcher_background.xml':
    '<resources><color name="ic_launcher_background">' + sun + '</color></resources>\n',
}
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']

// Match the stock files from the *installed* pinned CLI. No platform or
// network access is needed for the comparisons or the pure fixture tests.
export function stockArtwork(platform) {
  if (!['ios', 'android'].includes(platform)) throw Error('未知的移动平台')
  const template = platform === 'ios' ? 'ios-spm' : 'android'
  const archive = join(root, 'node_modules/@capacitor/cli/assets', template + '-template.tar.gz')
  const names =
    platform === 'ios'
      ? [
          'AppIcon.appiconset/AppIcon-512@2x.png',
          ...['', '-1', '-2'].map((s) => 'Splash.imageset/splash-2732x2732' + s + '.png'),
        ]
      : [
          ...Object.keys(overrides),
          'values/styles.xml',
          'drawable/splash.png',
          ...densities.flatMap((d) => [
            'drawable-port-' + d + '/splash.png',
            'drawable-land-' + d + '/splash.png',
            ...['', '_foreground', '_round'].map((s) => 'mipmap-' + d + '/ic_launcher' + s + '.png'),
          ]),
        ]
  return new Map(
    names.map((name) => {
      const file = (platform === 'ios' ? assets : res) + name
      return [file, execFileSync('tar', ['-xzOf', archive, file], { maxBuffer: 2 ** 23 })]
    }),
  )
}

function pngSize(bytes) {
  if (bytes.readUInt32BE() !== 0x89504e47 || bytes.toString('ascii', 12, 16) !== 'IHDR')
    throw Error('图标格式无效')
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

function resize(source, kind, w, h) {
  const inset = kind === 'foreground' ? Math.round((w * 14) / 108) : 0
  const size = kind === 'splash' ? Math.round((Math.max(w, h) * 3) / 16) : w - 2 * inset
  const args = ['-limit', 'thread', '1', 'png:-', '-filter', 'Lanczos', '-resize', size + 'x' + size]
  // Keep the entire face and letter in the center of the adaptive icon.
  // Extend the existing edge pixels into the part exposed by launcher motion.
  if (inset)
    args.push(
      '-virtual-pixel',
      'edge',
      '-set',
      'option:distort:viewport',
      w + 'x' + h + '-' + inset + '-' + inset,
      '-filter',
      'point',
      '-distort',
      'SRT',
      '0',
      '+repage',
    )
  if (kind === 'round' || kind === 'splash')
    args.push(
      '-alpha',
      'set',
      '-channel',
      'A',
      '-fx',
      'max(0,min(1,w/2+0.5-hypot(i-(w-1)/2,j-(h-1)/2)))',
      '+channel',
    )
  if (kind === 'splash')
    args.push(
      '-background',
      paper,
      '-alpha',
      'remove',
      '-alpha',
      'off',
      '-gravity',
      'center',
      '-extent',
      w + 'x' + h,
    )
  args.push(
    '-strip',
    '-depth',
    '8',
    '-define',
    'png:exclude-chunks=all',
    kind === 'round' ? 'PNG32:-' : 'PNG24:-',
  )
  try {
    return execFileSync('magick', args, { input: source, maxBuffer: 2 ** 23 })
  } catch (err) {
    if (err.code === 'ENOENT') throw Error('同步原生图标需要 ImageMagick 7，请确保 magick 在 PATH 中。')
    throw err
  }
}

function launchTheme(stock) {
  const marker = '<item name="android:background">@drawable/splash</item>'
  if (!stock.includes(marker)) throw Error('Android 启动主题模板已更新，请检查适配规则')
  return stock
    .replace('<resources>', '<resources>\n    <color name="hiyori_launch_paper">' + paper + '</color>')
    .replace(
      marker,
      [
        marker,
        '<item name="windowSplashScreenBackground">@color/hiyori_launch_paper</item>',
        '<item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher</item>',
        '<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>',
      ].join('\n        '),
    )
}

function artwork(file, original, cache) {
  if (file.endsWith('values/styles.xml')) return Buffer.from(launchTheme(original.toString()))
  if (file.endsWith('.xml')) return Buffer.from(overrides[file.slice(res.length)])
  const [w, h] = pngSize(original)
  if (file.includes('AppIcon.appiconset/')) {
    const image = readFileSync(master)
    const [width, height] = pngSize(image)
    if (width !== w || height !== h || image[24] !== 8 || image[25] !== 2)
      throw Error('iOS 图标需要 1024 × 1024 的 8 位 RGB PNG')
    return image
  }
  const kind = /[sS]plash/.test(file)
    ? 'splash'
    : file.endsWith('_round.png')
      ? 'round'
      : file.endsWith('_foreground.png')
        ? 'foreground'
        : 'standard'
  const key = [kind, w, h].join('/')
  if (!cache.has(key)) {
    const source = readFileSync(
      join(icons, kind === 'standard' ? 'hiyori-512.png' : 'hiyori-maskable.png'),
    )
    cache.set(key, resize(source, kind, w, h))
  }
  return cache.get(key)
}

function replaceFile(path, bytes) {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, bytes, { flag: 'wx' })
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
}

export function installArtwork(platform, target = join(root, platform)) {
  if (lstatSync(target).isSymbolicLink()) throw Error('平台目录为符号链接，已保留目录中的资源')
  const stock = stockArtwork(platform)
  const base = realpathSync(target)
  const receipt = join(dirname(base), '.build', 'artwork-' + platform + '.json')
  const previous = existsSync(receipt) ? JSON.parse(readFileSync(receipt, 'utf8')) : {}
  const next = {}
  const cache = new Map()
  const changes = []
  const preserved = []
  // Prepare everything before touching the platform project. Never recreate
  // deliberately deleted resources or follow links out of the project.
  for (const [file, original] of stock) {
    const path = join(base, file)
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile() || realpathSync(path) !== path) {
      preserved.push(file)
      continue
    }
    const current = readFileSync(path)
    const value = artwork(file, original, cache)
    if (!current.equals(value) && !current.equals(original) && digest(current) !== previous[file]) {
      preserved.push(file)
      continue
    }
    next[file] = digest(value)
    if (!current.equals(value)) changes.push({ path, current, value })
  }
  for (const { path, current, value } of changes) {
    if (realpathSync(path) !== path || !readFileSync(path).equals(current))
      throw Error('同步期间平台资源被修改，已停止覆盖 ' + path)
    replaceFile(path, value)
  }
  mkdirSync(dirname(receipt), { recursive: true })
  if (JSON.stringify(previous) !== JSON.stringify(next))
    replaceFile(receipt, JSON.stringify(next, null, 2) + '\n')
  return { updated: changes.length, preserved }
}
