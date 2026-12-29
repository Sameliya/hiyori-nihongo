import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { releaseFiles } from '../../scripts/release-files.mjs'

const short = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16)
const resource = /^(?:art|voice|data)\/[a-zA-Z0-9_-]+-([a-f0-9]{16})\.(?:json|pack|mp3|webp|woff2)$/
const shellFile =
  /^(?:index\.html|hiyori\.svg|credits\.txt|licenses\/kanjivg\/(?:NOTICE\.txt|strokes\.json)|manifest\.webmanifest|icons\/[\w.-]+\.png|assets\/[\w.-]+\.(?:css|js|woff2))$/
const notices = new Set(['credits.txt', 'fonts/OFL.txt', 'fonts/Journal-OFL.txt'])
const webOnly = new Set(['sw.js', 'open.html', 'open.js'])

export function inject(html) {
  const entry = '<script type="module"'
  if (html.split(entry).length !== 2 || html.includes('native-bridge.js')) throw Error('入口脚本格式有变')
  return html.replace(entry, '<script src="./native-bridge.js"></script>\n    ' + entry)
}

// Only use files reachable from this release. Older hashed files may coexist
// in dist to serve tabs opened before an upgrade. Never include those or maps.
export function inspectRelease(input, visit = () => {}, requireBridge = true) {
  const base = realpathSync(input)
  function read(name) {
    const full = join(base, name)
    if (realpathSync(full) !== full) throw Error('拒绝符号链接 ' + name)
    return readFileSync(full)
  }
  const sw = read('sw.js').toString()
  const match = /^const version="hiyori-([a-f0-9]{16})",shell=(\{.+\});\n/.exec(sw)
  if (!match || short(match[2] + sw.substring(match[0].length)) !== match[1])
    throw Error('发布版本校验失败，请先在仓库根目录运行 npm run build')
  const shell = JSON.parse(match[2])
  if (!Object.hasOwn(shell, 'index.html') || Object.keys(shell).some((k) => !shellFile.test(k)))
    throw Error('发布入口文件清单无效')
  const html = read('index.html').toString()
  const catalogName = html.match(/content="\.\/(data\/catalog-[a-f0-9]{16}\.json)"/)?.[1]
  const main = html.match(/src="\.\/(assets\/main-[a-f0-9]{16}\.js)"/)?.[1]
  if (!catalogName || !main || !Object.hasOwn(shell, main)) throw Error('缺少课件目录或主脚本')
  const catalog = JSON.parse(read(catalogName))
  if (!resource.test(catalog.all)) throw Error('离线目录地址无效')
  const expected = new Map(JSON.parse(read(catalog.all)))
  if (
    !expected.size ||
    [...expected].some(
      ([path, bytes]) => !resource.test(path) || !Number.isSafeInteger(bytes) || bytes < 0,
    )
  )
    throw Error('离线资源清单无效')
  const paths = releaseFiles(base)
  let count = 0
  let bytes = 0
  const required = new Set([
    '__HIYORI_NATIVE__',
    '__HIYORI_SERVICES__',
    'hiyori-native-pause',
    'hiyori.native.notifications.v1',
  ])
  for (const file of paths) {
    if (webOnly.has(file)) continue
    const hashed = resource.exec(file)
    if (!hashed && !notices.has(file) && !Object.hasOwn(shell, file)) throw Error('非发布资源 ' + file)
    const data = read(file)
    if (expected.has(file) && expected.get(file) !== data.length) throw Error('资源长度不符 ' + file)
    if (
      (!notices.has(file) || Object.hasOwn(shell, file)) &&
      short(data) !== (hashed?.[1] ?? shell[file])
    )
      throw Error('资源校验失败 ' + file)
    if (file.endsWith('.js'))
      for (const marker of required) if (data.includes(marker)) required.delete(marker)
    const payload = file === 'index.html' ? Buffer.from(inject(data.toString())) : data
    visit(file, payload)
    count++
    bytes += payload.length
  }
  const bridge = required.size === 0
  if (requireBridge && !bridge) throw Error('当前发布包还没有原生桥，请先在仓库根目录运行 npm run build')
  if (read('sw.js').toString() !== sw || read('index.html').toString() !== html)
    throw Error('打包时发布版本发生变化，请重试')
  return { version: match[1], count, bytes, bridge }
}
