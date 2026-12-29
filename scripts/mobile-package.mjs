// Build a static installable site, preserving project-relative URLs. The ZIP
// contains one active release, never the previous version retained in dist/.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'
import { join } from 'node:path'
import { releaseFiles } from './release-files.mjs'

const root = 'dist'
const name = readFileSync(join(root, 'sw.js'), 'utf8').match(
  /^const version="hiyori-([a-f0-9]{16})"/,
)?.[1]
assert(name, 'Run npm run build first')
const release = releaseFiles(root)
for (const k of [
  'index.html',
  'sw.js',
  'manifest.webmanifest',
  'icons/hiyori-192.png',
  'credits.txt',
  'licenses/kanjivg/NOTICE.txt',
  'licenses/kanjivg/strokes.json',
  'fonts/OFL.txt',
  'fonts/Journal-OFL.txt',
])
  assert(release.includes(k))
const files = Object.create(null)
for (const path of release) {
  assert(/^[\w./-]+$/.test(path) && !path.startsWith('/') && !path.includes('..') && !path.includes('\\'))
  assert(!/\.map$|\.env|node_modules|^scripts\/|^models\//.test(path))
  const body = readFileSync(join(root, path))
  const level = /\.(webp|png|pack|mp3|woff2)$/.test(path) ? 0 : 7
  files[path] = [body, { level, mtime: new Date(2026, 0, 1) }]
}
const bytes = zipSync(files)
const filename = 'Hiyori-mobile-' + name + '.zip'
mkdirSync('release', { recursive: true })
const target = join('release', filename)
const stage = target + '.pending-' + process.pid
writeFileSync(stage, bytes, { flag: 'wx' })
const reopened = readFileSync(stage)
const list = unzipSync(reopened)
assert.deepEqual(Object.keys(list).sort(), release)
for (const file of release) assert(files[file][0].equals(list[file]), file)
if (existsSync(target))
  assert(reopened.equals(readFileSync(target)), 'Existing archive differs from this build.')
renameSync(stage, target)
const hash = createHash('sha256').update(reopened).digest('hex')
writeFileSync(target + '.sha256', hash + '  ' + filename + '\n')
console.log(JSON.stringify({ target, files: release.length, bytes: bytes.length, sha256: hash }))
