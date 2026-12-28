import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { transformSync } from 'esbuild'
import ts from 'typescript'
import { SourceMapConsumer, SourceMapGenerator } from 'source-map-js'

const text = (file) => readFileSync(file, 'utf8')
const pos = (file, node) => {
  const loc = file.getLineAndCharacterOfPosition(node.getStart(file))
  return { line: loc.line + 1, column: loc.character }
}

// Vite turns plain JSON into a virtual JS module without any mappings. Map
// each key and path string in the actual output back to the JSON syntax tree.
function strokeMap(file, output) {
  const name = '../../src/data/strokes.json'
  const input = text('src/data/strokes.json')
  const original = ts.parseJsonText(name, input)
  const generated = ts.createSourceFile(file, output, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const object = generated.statements.find(ts.isVariableStatement)?.declarationList.declarations[0]
    .initializer
  const source = original.statements[0].expression
  assert(
    ts.isObjectLiteralExpression(source) && object && ts.isObjectLiteralExpression(object),
    'Unexpected kana chunk',
  )
  const properties = new Map(source.properties.map((p) => [p.name.text, p]))
  assert.equal(object.properties.length, properties.size)
  const map = new SourceMapGenerator({ file })
  map.setSourceContent(name, input)
  for (const field of object.properties) {
    const key = field.name.text,
      prop = properties.get(key)
    assert(
      prop &&
        ts.isArrayLiteralExpression(prop.initializer) &&
        ts.isArrayLiteralExpression(field.initializer),
    )
    map.addMapping({
      source: name,
      original: pos(original, prop.name),
      generated: pos(generated, field.name),
      name: key,
    })
    assert.equal(field.initializer.elements.length, prop.initializer.elements.length)
    field.initializer.elements.forEach((node, i) => {
      const from = prop.initializer.elements[i]
      assert.equal(node.text, from.text)
      map.addMapping({ source: name, original: pos(original, from), generated: pos(generated, node) })
    })
  }
  return map.toJSON()
}

// Reuse the exact production minifier on the CSS modules in Rollup order.
// A byte mismatch aborts the build, since such a map could mislead a debugger.
function styleMap(file, output, inputs, assets) {
  const lines = [],
    sourceByPath = new Map()
  let combined = ''
  for (const id of inputs) {
    assert(/^src\/(?:[\w-]+\/)*[\w-]+\.css$/.test(id), id)
    const source = '../../' + id
    const original = text(id)
    sourceByPath.set(source, original)
    const sheet = original.endsWith('\n') ? original : original + '\n'
    const rows = sheet.split('\n')
    rows.pop()
    rows.forEach((line, i) => {
      const changes = []
      const css = line.replace(/\.\/fonts\/([\w-]+)\.woff2/g, (match, stem, start) => {
        const path = assets.find((x) => basename(x).startsWith(stem + '-') && x.endsWith('.woff2'))
        assert(path, 'Unresolved font ' + stem)
        const replacement = './' + basename(path)
        changes.push({ start, delta: replacement.length - match.length, width: replacement.length })
        return replacement
      })
      combined += css + '\n'
      lines.push({ source, line: i + 1, changes })
    })
  }
  const compiled = transformSync(combined, {
    loader: 'css',
    target: 'es2022',
    charset: 'utf8',
    minify: true,
    sourcefile: 'bundle.css',
    sourcemap: 'external',
  })
  assert(compiled.code === output, 'Vite and the CSS map builder emitted different bytes')
  const trace = new SourceMapConsumer(JSON.parse(compiled.map))
  const map = new SourceMapGenerator({ file })
  for (const [id, source] of sourceByPath) map.setSourceContent(id, source)
  trace.eachMapping((m) => {
    if (m.originalLine == null) return
    const row = lines[m.originalLine - 1]
    if (!row) return
    let column = m.originalColumn
    for (const change of row.changes) {
      if (column >= change.start + change.width) column -= change.delta
      else if (column > change.start) column = change.start
    }
    map.addMapping({
      source: row.source,
      original: { line: row.line, column },
      generated: { line: m.generatedLine, column: m.generatedColumn },
    })
  })
  return map.toJSON()
}

function workerMap(script) {
  const original = text('scripts/worker.js')
  assert.equal(script.slice(script.indexOf('\n') + 1), original)
  const name = '../scripts/worker.js',
    map = new SourceMapGenerator({ file: 'sw.js' })
  map.setSourceContent(name, original)
  original.split('\n').forEach((line, i) => {
    const column = line.search(/\S/)
    if (column >= 0)
      map.addMapping({
        source: name,
        original: { line: i + 1, column },
        generated: { line: i + 2, column },
      })
  })
  return map.toJSON()
}

export function buildSourceMaps(stage, shell) {
  const assets = Object.keys(shell)
  const inputs = JSON.parse(text(join(stage, '.css-inputs.json')))
  const entries = assets.filter((key) => /\.(css|js)$/.test(key))
  for (const key of entries) {
    const path = join(stage, key),
      file = basename(path)
    let map
    if (file.endsWith('.css')) map = styleMap(file, text(path), inputs, assets)
    else if (file.startsWith('strokes-')) map = strokeMap(file, text(path))
    else {
      map = JSON.parse(text(path + '.map'))
      map.file = file
      // .scratch/site/assets and dist/assets have different directory depths.
      map.sources = map.sources.map((source) => {
        const id = relative(process.cwd(), resolve(dirname(path), source))
          .split(sep)
          .join('/')
        if (!/^(src|node_modules|content)\//.test(id)) throw Error('Outside source root: ' + id)
        return '../../' + id
      })
    }
    assert(map.mappings.length > 0 && map.sources.length > 0, file)
    writeFileSync(path + '.map', JSON.stringify(map) + '\n')
  }
  writeFileSync(join(stage, 'sw.js.map'), JSON.stringify(workerMap(text(join(stage, 'sw.js')))) + '\n')
}
