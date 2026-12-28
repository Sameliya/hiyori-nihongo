// Validate every location against the generated asset and original input.
// Updating the repository's map snapshot is a separate, explicit step.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, join, resolve, relative, sep } from 'node:path'
import assert from 'node:assert/strict'
import { SourceMapConsumer } from 'source-map-js'
const read = (f) => readFileSync(f, 'utf8')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const sync = process.argv.includes('--sync')
const output = 'sourcemaps'
const sw = read('dist/sw.js')
const shell = JSON.parse(sw.split('\n')[0].split('shell=')[1].slice(0, -1))
const manifest = { version: sw.match(/version="([^"]+)"/)[1], assets: [] }
const originalFiles = new Set()
const maps = new Map()
for (const asset of [
  ...Object.keys(shell).filter((n) => n.endsWith('.js') || n.endsWith('.css')),
  'sw.js',
]) {
  const path = join('dist', asset)
  const original = read(path)
  const generated = original.split('\n')
  const binary = readFileSync(path + '.map')
  const data = JSON.parse(binary.toString('utf8'))
  assert.equal(data.version, 3)
  assert.equal(data.file, basename(asset))
  assert(data.sources.length > 0 && data.mappings.length > 0, asset)
  assert.equal(data.sources.length, data.sourcesContent.length)
  const consumer = new SourceMapConsumer(data)
  const files = new Map()
  for (const [i, k] of data.sources.entries()) {
    assert(!k.includes('\\') && !k.includes(':') && !k.startsWith('/'), k)
    const absolute = resolve(dirname(path), k)
    const source = relative(process.cwd(), absolute).split(sep).join('/')
    assert(/^(?:src|content|scripts|node_modules)\//.test(source), source)
    assert.equal(resolve(output, dirname(asset), k), absolute, 'Bad repository source path')
    const text = read(absolute)
    assert(text === data.sourcesContent[i], 'Stale sourcesContent: ' + source)
    originalFiles.add(source)
    files.set(k, text.split('\n'))
  }
  const covered = new Set()
  let count = 0
  consumer.eachMapping((m) => {
    if (m.source == null) return
    const line = files.get(m.source)?.[m.originalLine - 1],
      compiled = generated[m.generatedLine - 1]
    assert(
      line != null && m.originalColumn >= 0 && m.originalColumn <= line.length,
      'Source mapping out of bounds ' + m.source,
    )
    assert(
      compiled != null && m.generatedColumn >= 0 && m.generatedColumn <= compiled.length,
      'Compiled column out of bounds ' + asset,
    )
    if (!covered.has(m.source)) {
      const position = consumer.originalPositionFor({ line: m.generatedLine, column: m.generatedColumn })
      assert.equal(position.source, m.source)
      assert.equal(position.line, m.originalLine)
      assert.equal(position.column, m.originalColumn)
      covered.add(m.source)
    }
    count++
  })
  assert.equal(covered.size, data.sources.length, 'Unreachable inputs in ' + asset)
  const key = asset + '.map'
  manifest.assets.push({
    asset,
    map: key,
    sha256: sha(original),
    mapSha256: sha(binary),
    sources: data.sources.length,
    mappings: count,
  })
  maps.set(key, binary)
}
const expected = readdirSync('src', { recursive: true })
  .filter((n) => /\.(?:tsx?|css)$/.test(n) && !n.endsWith('.d.ts'))
  .map((n) => 'src/' + n.split(sep).join('/'))
const missing = expected.filter((n) => !originalFiles.has(n))
// Build-only types and tree-shaken modules legitimately have no runtime offsets.
assert(!missing.some((n) => n.endsWith('.tsx') || n.endsWith('.css')), JSON.stringify(missing))
assert(originalFiles.has('src/data/strokes.json'))
assert(originalFiles.has('scripts/worker.js'))
const index = join(output, 'manifest.json')
const contents = JSON.stringify(manifest, null, 2) + '\n'
if (sync) {
  const old = existsSync(index) ? JSON.parse(read(index)).assets : []
  for (const [file, bytes] of maps) {
    const target = join(output, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
  }
  writeFileSync(index, contents)
  for (const { map, mapSha256 } of old) {
    if (!/^assets\/[\w-]+\.(css|js)\.map$/.test(map) || maps.has(map)) continue
    const previous = join(output, map)
    if (existsSync(previous) && sha(readFileSync(previous)) === mapSha256) unlinkSync(previous)
  }
}
if (sync || process.argv.includes('--snapshot')) {
  assert.equal(read(index), contents, 'Run npm run maps:sync after building a new release')
  for (const [name, bytes] of maps)
    assert(bytes.equals(readFileSync(join(output, name))), 'Stale map ' + name)
}
console.log(
  JSON.stringify({
    release: manifest.version,
    maps: maps.size,
    locations: manifest.assets.reduce((sum, x) => sum + x.mappings, 0),
    reactComponents: expected.filter((f) => f.endsWith('.tsx')).length,
    stylesheets: expected.filter((f) => f.endsWith('.css')).length,
    nonRuntime: missing,
  }),
)
