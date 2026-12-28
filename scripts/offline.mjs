import { buildSourceMaps } from './source-maps.mjs'
import { releaseFiles } from './release-files.mjs'
import { makeShell } from './shell.mjs'
import {
  readdirSync,
  readFileSync,
  mkdirSync,
  renameSync,
  copyFileSync,
  existsSync,
  unlinkSync,
  statSync,
} from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createParts } from './parts.mjs'
const stage = path.resolve('.scratch/site'),
  dist = path.resolve('dist')
function listing(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((i) => i.isFile())
    .map((i) => path.relative(root, path.join(i.parentPath, i.name)).split(path.sep).join('/'))
    .sort()
}
const catalog = createParts(stage)
const { version, shell, size } = makeShell(stage, catalog)
buildSourceMaps(stage, shell)
const files = listing(stage).filter((n) => n !== '.css-inputs.json')
const shipping = new Set(files)
const old = existsSync(dist) ? listing(dist) : []
const previous = new Set(releaseFiles(dist))
// Stage immutable parts first, then publish the entry and worker. Skip unchanged packets.
for (const key of [...files.filter((n) => !['index.html', 'sw.js'].includes(n)), 'index.html', 'sw.js']) {
  const file = path.join(dist, key),
    source = path.join(stage, key)
  if (!path.resolve(file).startsWith(dist + path.sep)) throw Error('Invalid build path')
  mkdirSync(path.dirname(file), { recursive: true })
  if (
    key !== 'sw.js' &&
    existsSync(file) &&
    statSync(file).size === statSync(source).size &&
    readFileSync(file).equals(readFileSync(source))
  )
    continue
  const temp = file + '.pending-' + process.pid
  copyFileSync(source, temp)
  try {
    for (let n = 0; ; n++) {
      try {
        renameSync(temp, file)
        break
      } catch (error) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || n >= 8) throw error
        await delay(30 * (n + 1) ** 2)
      }
    }
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}
for (const key of old) {
  if (shipping.has(key) || previous.has(key)) continue
  const file = path.resolve(dist, key)
  if (!file.startsWith(dist + path.sep)) throw Error('Invalid prior path')
  if (
    /^(?:(?:assets|voice|art|data|fonts)\/[\w.-]+\.(?:js|css|woff2|json|pack|mp3|webp|js\.map|css\.map)|(?:dictionary|furigana|library|glossary)\.json)$/.test(
      key,
    )
  )
    unlinkSync(file)
}
console.log(
  'Shell',
  size,
  'B /',
  Object.keys(shell).length,
  'entries · on demand',
  files.length - Object.keys(shell).length,
  'files including local debug maps ·',
  version,
)
