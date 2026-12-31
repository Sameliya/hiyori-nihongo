import { quietMedia } from './quiet-media.mjs'
// Fresh lockfile install in a new directory. Record an app-tree digest, not a
// second copy of the test/browser profiles. Always dispose of our own workspace.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { resolve, join, dirname, basename, sep } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { releaseFiles } from './release-files.mjs'
const root = realpathSync('.'),
  tmp = resolve(root, '.scratch')
mkdirSync(tmp, { recursive: true })
assert.equal(realpathSync(tmp), tmp)
const dir = mkdtempSync(join(tmp, 'clean-install-'))
const target = realpathSync(dir)
assert.equal(target, dir)
const started = new Date().toISOString()
const inputs = [
  'src',
  'server',
  'scripts',
  'tests',
  'public',
  'models/cast',
  'models/counter',
  'models/handoff',
  'models/letters',
  'models/mementos',
  'models/weekpins',
  'models/waypoints',
  'models/pieces',
  'sourcemaps',
  'content',
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'playwright.config.ts',
  'vite.config.ts',
  '启动日和日语.cmd',
  '.prettierrc',
]
const report = {
  started,
  node: process.version,
  platform: process.platform,
  inputs,
  steps: [],
  errors: [],
  ok: false,
}
const port = 5347
const env = {
  ...process.env,
  HIYORI_PORT: String(port),
  HIYORI_NO_OPEN: '1',
  npm_config_audit: 'false',
  npm_config_fund: 'false',
}
function run(args) {
  return new Promise((ok, fail) => {
    const t0 = performance.now(),
      proc = spawn(process.execPath, [process.env.npm_execpath, ...args], {
        cwd: target,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    let text = ''
    for (const stream of [proc.stdout, proc.stderr])
      stream.on('data', (b) => (text = (text + b.toString('utf8')).slice(-2400)))
    proc.once('error', fail)
    proc.once('close', (code) => {
      const result = {
        command: 'npm ' + args.join(' '),
        durationMs: Math.round(performance.now() - t0),
        code,
      }
      report.steps.push(result)
      console.log(result)
      if (code !== 0) fail(Error(text))
      else ok()
    })
  })
}
function signature(path) {
  const names = releaseFiles(path)
  const hash = createHash('sha256')
  for (const file of names) hash.update(file + '\0').update(readFileSync(join(path, file)))
  return { files: names.length, sha256: hash.digest('hex') }
}
let child, browser
try {
  assert(process.env.npm_execpath, 'Use npm run test:clean')
  for (const input of inputs)
    cpSync(resolve(root, input), join(dir, input), {
      recursive: true,
      filter: (key) => !key.includes('__pycache__'),
    })
  report.before = {
    dist: existsSync(join(dir, 'dist')),
    nodeModules: existsSync(join(dir, 'node_modules')),
  }
  assert.deepEqual(report.before, { dist: false, nodeModules: false })
  mkdirSync(join(target, 'docs/rework'), { recursive: true })
  await run(['ci', '--no-audit', '--no-fund', '--prefer-offline'])
  await run(['run', 'audit-content'])
  await run(['test'])
  await run(['run', 'build'])
  await run(['run', 'audit:maps'])
  await run(['run', 'audit:delivery'])
  report.dist = signature(join(dir, 'dist'))
  assert.deepEqual(report.dist, signature(resolve(root, 'dist')))
  report.matchesWorkspace = true
  child = spawn(process.execPath, ['scripts/launcher.mjs'], {
    cwd: target,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const message = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('launcher stopped')
    }),
  ])
  assert(message[0].toString().includes('127.0.0.1:' + port))
  const base = 'http://127.0.0.1:' + port
  const head = await fetch(base, { method: 'HEAD' })
  const entry = head.headers.get('X-Hiyori-Entry')
  assert.match(entry, /^\/open\.html\?v=hiyori-[a-f0-9]{16}$/)
  assert.equal(head.headers.get('X-Hiyori-Relay'), '1')
  const { assets } = JSON.parse(readFileSync(join(target, 'sourcemaps/manifest.json'), 'utf8'))
  report.servedMaps = []
  for (const { asset, map, mapSha256 } of assets) {
    const js = await fetch(base + '/' + asset, { method: 'HEAD' })
    assert.equal(js.status, 200)
    assert.equal(js.headers.get('SourceMap'), '/' + map)
    const response = await fetch(base + js.headers.get('SourceMap'))
    assert.equal(response.status, 200)
    assert.match(response.headers.get('Content-Type'), /^application\/json/)
    assert.equal(
      createHash('sha256')
        .update(Buffer.from(await response.arrayBuffer()))
        .digest('hex'),
      mapSha256,
    )
    report.servedMaps.push(map)
  }
  browser = await chromium.launch()
  const page = await browser.newPage({
    locale: 'zh-CN',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await quietMedia(page)
  page.on('pageerror', (e) => report.errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) report.errors.push([r.url(), r.status()])
  })
  await page.goto(base + entry)
  await page.getByRole('main', { name: '旅行手帐' }).locator('.journal-photo img[src]').waitFor()
  await page.waitForSelector('.status-dot.ready')
  await page.locator('.journal-lesson').tap()
  await page.locator('.grammar-block').waitFor()
  report.opened = await page.title()
  assert(report.opened.includes('第 01 站'))
  assert.deepEqual(report.errors, [])
  report.ok = true
} finally {
  if (browser) await browser.close()
  if (child && !child.killed && child.exitCode === null) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  // Only the mkdtemp directory created by this invocation can be removed.
  assert.equal(realpathSync(dir), target)
  assert.equal(dirname(target), tmp)
  assert(target.startsWith(root + sep + '.scratch' + sep))
  assert(/^clean-install-[a-zA-Z0-9]{6}$/.test(basename(target)))
  rmSync(target, { recursive: true, force: false, maxRetries: 3, retryDelay: 140 })
  report.disposed = !existsSync(target)
  report.finished = new Date().toISOString()
  mkdirSync('docs/rework', { recursive: true })
  writeFileSync('docs/rework/clean-install.json', JSON.stringify(report, null, 2) + '\n')
  console.log({ ok: report.ok, files: report.dist?.files, disposed: report.disposed })
}
