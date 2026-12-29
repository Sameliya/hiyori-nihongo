/** Stage the current static release in the dedicated GitHub Pages checkout.
 * This command never pushes, operates on the source tree, or stages personal data.
 */
import { execFileSync } from 'node:child_process'
import {
  readFileSync,
  existsSync,
  realpathSync,
  lstatSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs'
import { resolve, sep, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { releaseFiles } from './release-files.mjs'
const root = realpathSync('.'),
  repo = realpathSync('sites/github-hiyori-nihongo')
assert.equal(repo, resolve(root, 'sites/github-hiyori-nihongo'))
const git = (...args) =>
  execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 2000000,
  }).trim()
assert.equal(git('remote', 'get-url', 'origin'), 'https://github.com/Sameliya/hiyori-nihongo.git')
assert.equal(git('branch', '--show-current'), 'gh-pages', 'Pages files must only be staged on gh-pages')
assert.equal(git('status', '--porcelain', '--untracked-files=all'), '', 'Checkout must be clean')
const current = git('rev-parse', 'HEAD')
assert.equal(current, git('rev-parse', 'origin/gh-pages'))
const prior = git('ls-files').split('\n')
const published = releaseFiles('dist')
const distribution = JSON.parse(readFileSync('docs/rework/delivery.json', 'utf8'))
assert(
  distribution.passed &&
    readFileSync('dist/sw.js', 'utf8').startsWith('const version="' + distribution.version + '"'),
)
assert.equal(distribution.releaseFiles, published.length)
const runtime =
  /^(?:(?:voice|art|data|assets)\/[\w-]+\.(?:pack|mp3|webp|woff2|json|js|css)|index\.html|credits\.txt|open\.html|open\.js|sw\.js|hiyori\.svg|manifest\.webmanifest|fonts\/(?:Journal-)?OFL\.txt|icons\/(?:apple-touch-icon|hiyori-192|hiyori-512|hiyori-maskable)\.png)$/
const legacy =
  /^(?:library\.json|dictionary\.json|glossary\.json|furigana\.json|fonts\/Hiyori(?:JP|SC|Title)\.woff2)$/
assert(prior.every((file) => file === '.nojekyll' || runtime.test(file) || legacy.test(file)))
const destination = (name) => {
  const path = resolve(repo, name)
  assert(path.startsWith(repo + sep))
  if (existsSync(dirname(path))) assert.equal(realpathSync(dirname(path)), dirname(path))
  if (existsSync(path)) assert(lstatSync(path).isFile() && !lstatSync(path).isSymbolicLink())
  return path
}
let size = 0
const ids = new Map()
for (const file of published) {
  assert(runtime.test(file), 'Unexpected path ' + file)
  const bytes = readFileSync('dist/' + file)
  if (/\.(?:json|js|css|txt|html)$/.test(file))
    assert(
      !/(?:[A-Z]:[\\/]Users[\\/]|sk-[a-z0-9_-]{28,}|ghp_[a-zA-Z0-9]{28,}|(?:fixture-only|static-migration-check|test-only\.local\.key))/.test(
        bytes.toString('utf8'),
      ),
      'Non-runtime input ' + file,
    )
  size += bytes.length
  ids.set(
    file,
    createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex'),
  )
  destination(file)
}
const obsolete = prior.filter((p) => p !== '.nojekyll' && !ids.has(p))
assert.equal(size, distribution.releaseBytes)
const result = {
  current,
  release: distribution.version,
  files: published.length,
  bytes: size,
  replaced: obsolete.length,
  apply: process.argv.includes('--apply'),
}
console.log(result)
if (result.apply) {
  if (git('config', '--default', 'false', '--bool', 'core.sparseCheckout') === 'true') {
    git('sparse-checkout', 'disable')
    assert.equal(git('status', '--porcelain', '--untracked-files=all'), '')
  }
  for (const file of published) {
    const target = destination(file)
    mkdirSync(dirname(target), { recursive: true })
    if (!existsSync(target) || !readFileSync(target).equals(readFileSync('dist/' + file)))
      copyFileSync('dist/' + file, target)
  }
  if (!existsSync(destination('.nojekyll'))) writeFileSync(destination('.nojekyll'), '')
  for (const name of obsolete) unlinkSync(destination(name))
  git('-c', 'core.autocrlf=false', 'add', '-A', '--', '.')
  const index = git('ls-files', '--stage').split('\n')
  assert.equal(index.length, published.length + 1)
  for (const row of index) {
    const [info, name] = row.split('\t')
    if (name !== '.nojekyll') assert.equal(info.split(' ')[1], ids.get(name), name)
  }
  writeFileSync(
    'docs/rework/pages-stage.json',
    JSON.stringify({ ...result, tree: git('write-tree') }, null, 2) + '\n',
  )
}
