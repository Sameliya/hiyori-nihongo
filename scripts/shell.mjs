import { appIcons } from './app-icons.mjs'
import { renameSync, readFileSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs'
import path from 'node:path'
import { digest } from './parts.mjs'
export const shellNotices = [
  'credits.txt',
  'licenses/kanjivg/NOTICE.txt',
  'licenses/kanjivg/strokes.json',
]
export function makeShell(stage, catalog) {
  let html = readFileSync(path.join(stage, 'index.html'), 'utf8').replace(
    './catalog.json',
    './' + catalog,
  )
  // Rollup includes the associated stylesheet in the entry *name* even when
  // the JS bytes are identical. Bind the published path to its actual bytes.
  const names = readdirSync(path.join(stage, 'assets'))
  const main = names.find((f) => /^index-[\w-]+\.js$/.test(f))
  if (!main) throw Error('Missing JS entry')
  for (const file of names.filter((n) => n !== main && n.endsWith('.js'))) {
    if (readFileSync(path.join(stage, 'assets', file), 'utf8').includes(main))
      throw Error('Unexpected circular chunk: ' + file)
  }
  const script = path.join(stage, 'assets', main)
  const published = 'main-' + digest(readFileSync(script)) + '.js'
  const finalScript = path.join(stage, 'assets', published)
  renameSync(script, finalScript)
  if (names.includes(main + '.map')) renameSync(script + '.map', finalScript + '.map')
  html = html.replaceAll(main, published)
  if (!html.includes(catalog)) throw Error('Missing catalog')
  writeFileSync(path.join(stage, 'index.html'), html)
  const shell = {}
  let size = 0
  const notices = shellNotices
  const files = [
    ...notices,
    'index.html',
    'hiyori.svg',
    'manifest.webmanifest',
    ...appIcons,
    ...readdirSync(path.join(stage, 'assets')).map((n) => 'assets/' + n),
  ].sort()
  for (const name of files) {
    if (
      !notices.includes(name) &&
      !appIcons.includes(name) &&
      !/^(?:index\.html|hiyori\.svg|manifest\.webmanifest|assets\/[\w.-]+\.(?:js|css|woff2))$/.test(name)
    )
      continue
    const buf = readFileSync(path.join(stage, name))
    size += buf.length
    shell[name] = digest(buf)
  }
  if (size > 3000000) throw Error('App shell exceeds three million bytes')
  const code = readFileSync('scripts/worker.js', 'utf8')
  const version = digest(JSON.stringify(shell) + code)
  writeFileSync(
    path.join(stage, 'sw.js'),
    'const version="hiyori-' + version + '",shell=' + JSON.stringify(shell) + ';\n' + code,
  )
  for (const file of ['open.html', 'open.js']) copyFileSync('public/' + file, path.join(stage, file))
  return { version, shell, size }
}
