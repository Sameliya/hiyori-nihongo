/** Optional source release. Keep deployment caches and browser history out of the ZIP. */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, statSync, renameSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, posix } from 'node:path'
import assert from 'node:assert/strict'
import { zipSync, unzipSync } from 'fflate'
const files = Object.create(null)
const tracked = existsSync('.git')
  ? new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', windowsHide: true }).split('\0'))
  : null
function add(file) {
  if (tracked && !tracked.has(file)) return
  assert(!file.includes('..') && !file.startsWith('/') && !file.includes('\\'))
  if (
    /(?:^|\/)(?:\.env[^/]*|\.git|__pycache__|node_modules|test-results|\.scratch)(?:\/|$)|\.(?:pyc|exe|local|tsbuildinfo)$/.test(
      file,
    )
  )
    return
  const key = 'Hiyori-source/' + file
  files[key] = [readFileSync(file), { level: /\.(?:pack|mp3|webp|woff2)$/.test(file) ? 0 : 6 }]
}
function include(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = posix.join(dir, entry.name)
    if (entry.isFile()) add(name)
    else if (entry.isDirectory() && entry.name !== '__pycache__') include(name)
  }
}
for (const dir of [
  'src',
  'public',
  'scripts',
  'server',
  'content',
  'tests',
  'sourcemaps',
  'models/scenes',
])
  include(dir)
for (const path of [
  'mobile/package.json',
  'mobile/package-lock.json',
  'mobile/tsconfig.json',
  'mobile/bridge.ts',
])
  if (existsSync(path)) add(path)
if (existsSync('mobile/art/haru-1024.png')) add('mobile/art/haru-1024.png')
if (existsSync('mobile/scripts')) include('mobile/scripts')
if (existsSync('mobile/tests')) include('mobile/tests')
if (existsSync('mobile/.gitignore')) add('mobile/.gitignore')
for (const entry of readdirSync('models', { withFileTypes: true })) {
  if (entry.isDirectory() && entry.name !== 'scenes') {
    for (const f of readdirSync('models/' + entry.name))
      if (f.endsWith('.blend')) add('models/' + entry.name + '/' + f)
  }
}
for (const name of readdirSync('docs')) if (name.endsWith('.md')) add('docs/' + name)
for (const name of readdirSync('models')) {
  if (/^(?:[a-z_]+\.py|README\.md|requirements\.txt)$/.test(name) && name !== 'turntable.py')
    add('models/' + name)
}
for (const name of readdirSync('docs/evidence/railway')) {
  if (/^(?:(?:kyushu|kansai|chubu|kanto|tokyo)(?:-square)?|haru|blender|geometry)\.json$/.test(name))
    add('docs/evidence/railway/' + name)
}
for (const name of [
  '.gitattributes',
  '.gitignore',
  '.prettierrc',
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'playwright.config.ts',
  '启动日和日语.cmd',
  'README.md',
  'docs/evidence/runtime.json',
  'docs/evidence/lexicon/voice.json',
])
  add(name)
for (const entry of [
  'src/main.tsx',
  'package-lock.json',
  'models/scenes/haru.blend',
  'sourcemaps/manifest.json',
  'scripts/relay.mjs',
])
  assert(files['Hiyori-source/' + entry], entry)
assert(Object.keys(files).some((f) => f.includes('/public/voice/')))
if (process.argv.includes('--list')) console.log('Source inputs:', Object.keys(files).length, 'files')
else {
  const zip = zipSync(files)
  mkdirSync('release', { recursive: true })
  const dest = join('release', 'Hiyori-source.zip')
  const stage = dest + '.pending-' + process.pid
  writeFileSync(stage, zip, { flag: 'wx' })
  assert.equal(statSync(stage).size, zip.length)
  const check = unzipSync(readFileSync(stage))
  for (const [name, [source]] of Object.entries(files)) assert(source.equals(check[name]), name)
  renameSync(stage, dest)
  const hash = createHash('sha256').update(zip).digest('hex')
  writeFileSync(dest + '.sha256', hash + '  Hiyori-source.zip\n')
  console.log('Verified', dest, Object.keys(files).length, zip.length)
}
