// Lifecycle for reproducible build outputs. Never delete an arbitrary folder,
// unindexed file, modified archive, active dist, Git checkout or personal data.
import { appIcons } from './app-icons.mjs'
import {
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  existsSync,
  unlinkSync,
  rmdirSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve, dirname, sep, relative } from 'node:path'
import { releaseFiles } from './release-files.mjs'
const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
if (
  root !== realpathSync('.') ||
  JSON.parse(readFileSync('package.json', 'utf8')).name !== 'hiyori-journey'
)
  throw Error('Run at the Hiyori root')
const temp = resolve(root, '.scratch')
if (!existsSync(temp)) process.exit(0)
const plan = new Map(),
  directories = new Set()
function check(file) {
  const full = resolve(file)
  if (!full.startsWith(temp + sep)) throw Error('Outside build cache')
  for (let path = full; path !== root; path = dirname(path)) {
    if (!path.startsWith(root + sep) || lstatSync(path).isSymbolicLink() || realpathSync(path) !== path)
      throw Error('Not a regular project path')
  }
  if (!lstatSync(full).isFile()) throw Error('Only individual files allowed')
  return full
}
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const read = (name) => readFileSync(check(name))
const json = (name) => JSON.parse(read(name).toString('utf8'))
function schedule(file, reason, expected) {
  const full = check(file)
  const buf = read(full),
    hash = sha(buf)
  if (hash !== expected) return
  plan.set(full, { hash, reason, bytes: buf.length })
  for (let d = dirname(full); d !== temp; d = dirname(d)) directories.add(d)
}
// Files in the Vite staging area are safe to release only after an exact byte
// comparison with the published copy. An interrupted build is never cleaned here.
const stage = resolve(temp, 'site')
if (existsSync(resolve(stage, 'sw.js'))) {
  const outputs = releaseFiles(stage)
  const maps = outputs
    .filter((n) => n === 'sw.js' || /^assets\/[\w-]+\.(?:js|css)$/.test(n))
    .map((n) => n + '.map')
  for (const name of [...outputs, ...maps]) {
    if (!existsSync(resolve(stage, name))) continue
    const copy = resolve(root, 'dist', name)
    if (!copy.startsWith(resolve(root, 'dist') + sep) || !existsSync(copy)) continue
    schedule(resolve(stage, name), 'verified dist mirror', sha(readFileSync(copy)))
  }
  const trace = resolve(stage, '.css-inputs.json')
  if (existsSync(trace)) {
    const inputs = JSON.parse(readFileSync(trace, 'utf8'))
    if (Array.isArray(inputs) && inputs.every((id) => /^src\/[\w/-]+\.css$/.test(id) && existsSync(id)))
      schedule(trace, 'generated CSS trace', sha(readFileSync(trace)))
  }
}
// A dev catalog records all generated shards and lengths. Confirm every
// fingerprint before accepting any of them. Non-listed paths stay untouched.
const dev = resolve(temp, 'provided'),
  devIndex = resolve(dev, 'catalog.json')
if (existsSync(devIndex)) {
  const catalog = json(devIndex)
  const index = sha(read(devIndex))
  const stamp = resolve(dev, 'data/catalog-' + index.slice(0, 16) + '.json')
  if (
    existsSync(stamp) &&
    sha(read(stamp)) === index &&
    catalog.directory?.length === 100 &&
    catalog.voice?.paths?.length === 64
  ) {
    const rows = json(resolve(dev, catalog.all))
    rows.push([catalog.all, read(resolve(dev, catalog.all)).length])
    for (const [name, size] of rows) {
      const match = /^(?:voice|data|art)\/[\w-]+-([0-9a-f]{16})\.(?:json|webp|pack|mp3|woff2)$/.exec(name)
      const path = resolve(dev, name)
      if (!match || !existsSync(path)) continue
      const bytes = read(path),
        hash = sha(bytes)
      if (size === bytes.length && hash.startsWith(match[1]))
        schedule(path, 'reproducible dev part', hash)
    }
    schedule(devIndex, 'generated index', index)
    schedule(stamp, 'fingerprinted index', index)
    for (const name of [
      'credits.txt',
      'fonts/OFL.txt',
      'fonts/Journal-OFL.txt',
      'manifest.webmanifest',
      ...appIcons,
      'hiyori.svg',
    ]) {
      const file = resolve(dev, name)
      if (existsSync(file)) schedule(file, 'public copy', sha(readFileSync('public/' + name)))
    }
  }
}
const audit = 'docs/rework/lexicon.json'
if (existsSync(audit)) {
  const record = JSON.parse(readFileSync(audit, 'utf8'))
  if (record.core === 3000 && record.dictionarySha256 === sha(readFileSync('public/dictionary.json'))) {
    const checkFile = resolve(temp, 'recheck-dictionary.json')
    if (existsSync(checkFile)) schedule(checkFile, 'verified lexicon replica', record.dictionarySha256)
    const download = resolve(temp, 'ja.jsonl')
    if (
      existsSync(download) &&
      readFileSync('docs/lexicon.md', 'utf8').includes(
        'e47873e3a86273cf449d8bd272d22ba65173f84039840ac533cd7a64620fd5df',
      )
    )
      schedule(
        download,
        'published Kaikki raw download',
        'e47873e3a86273cf449d8bd272d22ba65173f84039840ac533cd7a64620fd5df',
      )
  }
}
const runtime = resolve(temp, 'runtime-win-x64')
if (
  process.argv.includes('--packed') &&
  existsSync('release/Hiyori-Windows-x64.zip') &&
  existsSync('docs/evidence/runtime.json')
) {
  const origin = JSON.parse(readFileSync('docs/evidence/runtime.json', 'utf8'))
  const { unzipSync } = await import('fflate')
  const archive = readFileSync('release/Hiyori-Windows-x64.zip')
  if (sha(archive) !== readFileSync('release/Hiyori-Windows-x64.zip.sha256', 'utf8').slice(0, 64))
    throw Error('Release checksum mismatch')
  const contents = unzipSync(archive, { filter: (f) => f.name.startsWith('Hiyori/runtime/') })
  if (
    sha(contents['Hiyori/runtime/node.exe']) === origin.executableSha256 &&
    sha(contents['Hiyori/runtime/LICENSE']) === origin.licenseSha256
  ) {
    for (const [name, hash] of [
      ['node.exe', origin.executableSha256],
      ['LICENSE', origin.licenseSha256],
      [origin.release.split('/').at(-1), origin.archiveSha256],
    ]) {
      const file = resolve(runtime, name)
      if (existsSync(file)) schedule(file, 'verified packaged runtime', hash)
    }
  }
}
const summary = {}
for (const file of plan.values()) {
  const entry = (summary[file.reason] ??= { count: 0, bytes: 0 })
  entry.count++
  entry.bytes += file.bytes
}
const execute = process.argv.includes('--apply')
if (execute) {
  for (const [path, entry] of plan) {
    if (sha(read(path)) !== entry.hash) throw Error('Changed since verification: ' + relative(temp, path))
    unlinkSync(path)
  }
  for (const dir of [...directories].sort((a, b) => b.length - a.length)) {
    if (
      dir.startsWith(temp + sep) &&
      existsSync(dir) &&
      realpathSync(dir) === dir &&
      !readdirSync(dir).length
    )
      rmdirSync(dir)
  }
  if (plan.size) {
    mkdirSync('docs/rework', { recursive: true })
    const report = 'docs/rework/build-cleanup.json'
    const history = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : []
    writeFileSync(
      report,
      JSON.stringify([...history, { at: new Date().toISOString(), summary }], null, 2) + '\n',
    )
  }
}
console.log(execute ? 'Verified and removed' : 'Dry run only', summary)
