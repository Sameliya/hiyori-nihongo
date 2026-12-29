import { readFileSync, existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
// Follow the actual entry instead of walking the output directory. One previous
// set of content-named files may coexist there for tabs opened before a rebuild.
export function releaseFiles(root) {
  const base = resolve(root)
  function read(file) {
    const path = resolve(base, file)
    if (!path.startsWith(base + sep)) throw Error('Invalid release path')
    return readFileSync(path, 'utf8')
  }
  if (!existsSync(resolve(base, 'sw.js'))) return []
  const bootstrap = read('sw.js')
    .split('\n')[0]
    .match(/,shell=(\{.+\});$/)
  if (!bootstrap) return []
  const catalogName = read('index.html').match(/content="\.\/(data\/catalog-[a-f0-9]+\.json)"/)?.[1]
  if (!catalogName) throw Error('Missing directory reference')
  const catalog = JSON.parse(read(catalogName))
  const resources = JSON.parse(read(catalog.all)).map(([file]) => file)
  return [
    ...new Set([
      ...Object.keys(JSON.parse(bootstrap[1])),
      ...resources,
      catalogName,
      catalog.all,
      'sw.js',
      'open.html',
      'open.js',
      'credits.txt',
      'fonts/OFL.txt',
      'fonts/Journal-OFL.txt',
    ]),
  ].sort()
}
