import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { buildSync } from 'esbuild'
import { dist, root, settings } from './config.mjs'
import { inspectRelease } from './release.mjs'

export function typecheck() {
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', root], {
    stdio: 'inherit',
  })
}

export function bridge(services) {
  return buildSync({
    absWorkingDir: root,
    entryPoints: ['bridge.ts'],
    format: 'iife',
    bundle: true,
    write: false,
    minify: true,
    target: ['safari15', 'chrome100'],
    define: { __MOBILE_SERVICES__: JSON.stringify(services) },
  }).outputFiles[0].contents
}

const hash = (data) => createHash('sha256').update(data).digest('hex')
const configName = 'capacitor.config.json'
const json = (obj) => JSON.stringify(obj, null, 2) + '\n'

// Keep the original course notices, then append the locked packages'
// verbatim notices once per distinct license file in the native copy only.
function nativeNotices() {
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const groups = new Map()
  for (const [name, version] of Object.entries(dependencies)) {
    const dir = join(root, 'node_modules', name)
    const installed = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    if (installed.version !== version) throw Error('移动依赖与锁定版本不一致 ' + name)
    const license = readFileSync(join(dir, 'LICENSE'), 'utf8')
    if (!groups.has(license)) groups.set(license, [])
    groups.get(license).push(name + '@' + version)
  }
  const sections = [...groups].map(([license, names]) => names.join('\n') + '\n\n' + license)
  return Buffer.from('\n\n移动应用组件\n\n' + sections.join('\n\n'))
}

function filesOf(dir) {
  const names = readdirSync(dir, { recursive: true, withFileTypes: true })
  const paths = []
  for (const entry of names) {
    if (entry.isDirectory()) continue
    if (!entry.isFile()) throw Error('移动打包目录包含意外的链接或文件')
    paths.push(relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
  }
  return paths.sort()
}

function validateCopy(dir, manifest) {
  const names = filesOf(dir)
  if (JSON.stringify(names) !== JSON.stringify(Object.keys(manifest).sort()))
    throw Error('移动打包目录有缺漏或混入额外文件，请先移走自行添加的文件')
  for (const name of names) {
    if (hash(readFileSync(join(dir, name))) !== manifest[name]) throw Error('移动打包文件已变化 ' + name)
  }
}

export function prepare({ source = dist, out = root, env = process.env, check = false } = {}) {
  const { config, services } = settings(env)
  const build = join(out, '.build')
  const www = join(out, config.webDir)
  const stamp = join(build, 'release.json')
  const cap = join(out, configName)
  mkdirSync(build, { recursive: true })
  const temp = mkdtempSync(join(build, 'stage-'))
  const next = join(temp, config.webDir)
  const manifest = {}
  let bytes = 0
  function record(name, data) {
    if (name === 'credits.txt') data = Buffer.concat([data, nativeNotices()])
    bytes += data.length
    manifest[name] = hash(data)
    if (check) return
    const path = join(next, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data)
  }
  try {
    const release = inspectRelease(source, record)
    const script = bridge(services)
    record('native-bridge.js', script)
    const report = {
      version: release.version,
      files: release.count + 1,
      bytes,
    }
    const receipt = { ...report, config, manifest }
    if (check) {
      if (readFileSync(cap, 'utf8') !== json(config) || readFileSync(stamp, 'utf8') !== json(receipt))
        throw Error('课件或配置已更新，请重新运行 npm --prefix mobile run stage')
      validateCopy(www, manifest)
      return report
    }
    validateCopy(next, manifest)
    // Never remove or overwrite an unrecognized directory or hand-edited
    // platform config. Only rotate the prior output of this same script.
    const old = existsSync(stamp) && JSON.parse(readFileSync(stamp, 'utf8'))
    if (existsSync(cap) && (!old || readFileSync(cap, 'utf8') !== json(old.config)))
      throw Error('请先移走手工修改的 capacitor.config.json')
    if (existsSync(www)) {
      if (!old) throw Error('请先移走并非由此脚本创建的 www 目录')
      validateCopy(www, old.manifest)
      renameSync(www, join(temp, 'previous'))
    }
    try {
      renameSync(next, www)
      writeFileSync(cap, json(config))
      writeFileSync(stamp, json(receipt))
    } catch (e) {
      if (existsSync(www)) renameSync(www, next)
      if (existsSync(join(temp, 'previous'))) renameSync(join(temp, 'previous'), www)
      if (old) {
        writeFileSync(cap, json(old.config))
        writeFileSync(stamp, json(old))
      }
      throw e
    }
    return report
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
