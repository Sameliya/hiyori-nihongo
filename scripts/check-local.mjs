import { quietMedia } from './quiet-media.mjs'
// Open the exact verified Windows runtime and server from an unpacked ZIP.
// HIYORI_NO_OPEN prevents Explorer opening a second browser during the test.
import assert from 'node:assert/strict'
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { resolve, dirname, join, basename, sep } from 'node:path'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { chromium, expect } from '@playwright/test'
import { releaseFiles } from './release-files.mjs'
const file = 'release/Hiyori-Windows-x64.zip',
  archive = readFileSync(file)
const hash = (b) => createHash('sha256').update(b).digest('hex')
const sum = hash(archive)
assert.equal(sum, readFileSync(file + '.sha256', 'utf8').slice(0, 64))
const tmp = resolve(realpathSync('.'), '.scratch')
mkdirSync(tmp, { recursive: true })
assert.equal(realpathSync(tmp), tmp)
const unpack = mkdtempSync(join(tmp, 'local-check-'))
let server, browser
const result = { file, sha256: sum, bytes: archive.length, errors: [], passed: false }
try {
  const entries = unzipSync(archive)
  for (const [path, bytes] of Object.entries(entries)) {
    assert(path.startsWith('Hiyori/') && !path.includes('..') && !path.includes('\\'))
    const out = resolve(unpack, path)
    assert(out.startsWith(unpack + sep + 'Hiyori' + sep))
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, bytes, { flag: 'wx' })
  }
  result.files = Object.keys(entries).length
  const root = join(unpack, 'Hiyori'),
    bin = join(root, 'runtime', 'node.exe')
  const command = readFileSync(join(root, 'Start.cmd'), 'utf8')
  assert(command.includes('"%~dp0runtime\\node.exe" "%~dp0scripts\\serve.mjs" --open'))
  const provenance = JSON.parse(readFileSync('docs/evidence/runtime.json', 'utf8'))
  assert.equal(hash(readFileSync(bin)), provenance.executableSha256)
  const runtime = execFileSync(bin, ['--version'], { encoding: 'utf8', windowsHide: true }).trim()
  assert.equal(runtime, provenance.version)
  result.runtime = runtime
  const app = join(root, 'dist')
  const files = releaseFiles(app)
  assert.deepEqual(files, releaseFiles('dist'))
  for (const name of files)
    assert(readFileSync(join(app, name)).equals(readFileSync(resolve('dist', name))), name)
  result.filesMatchingWeb = files.length
  for (const name of ['scripts/serve.mjs', 'scripts/relay.mjs'])
    assert(readFileSync(join(root, name)).equals(readFileSync(name)))
  const doc = readFileSync(join(root, '使用说明.md'), 'utf8')
  assert(doc.includes('Start.cmd') && !doc.includes('启动日和日语.cmd') && !doc.includes('npm ci'))
  const origin = 'http://127.0.0.1:5348'
  server = spawn(bin, [join(root, 'scripts', 'serve.mjs'), '--open'], {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, HIYORI_NO_OPEN: '1', HIYORI_PORT: '5348' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('local launcher failed')
    }),
  ])
  const headers = (await fetch(origin, { method: 'HEAD' })).headers
  const entry = headers.get('X-Hiyori-Entry')
  assert(entry && headers.get('X-Hiyori-Relay') === '1')
  result.entry = entry
  browser = await chromium.launch()
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => result.errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') result.errors.push(m.text().slice(0, 180))
  })
  p.on('response', (r) => {
    if (r.status() >= 400) result.errors.push(r.status() + ' ' + r.url())
  })
  await quietMedia(p)
  await p.goto(origin + entry + '#lesson/95/3')
  await p.waitForSelector('.status-dot.ready')
  await p.waitForSelector('.reading [data-word="録音"]')
  await p.locator('.reading [data-word="録音"]').first().click()
  await expect(p.locator('.word-card strong').first()).toHaveText('録音')
  await p.getByRole('button', { name: '加入生词本', exact: true }).first().click()
  await p.getByRole('button', { name: '关闭', exact: true }).click()
  await p.goto(origin + entry + '#map/95')
  await p.locator('.ticket .start-lesson').waitFor()
  result.lesson = await p.locator('.ticket-ordinal').innerText()
  await p.getByRole('button', { name: '设置', exact: true }).click()
  await p.getByLabel('旅行者昵称').waitFor()
  const modelOptions = p.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await modelOptions.isVisible()) await modelOptions.click()
  result.templates = await p.locator('.local-presets button').allTextContents()
  assert.equal(result.templates.length, 6)
  await p.getByRole('button', { name: '关闭', exact: true }).click()
  await p.context().setOffline(true)
  await p.reload()
  await p.locator('.ticket .start-lesson').waitFor()
  result.reopenedOffline = await p.evaluate(
    () => JSON.parse(localStorage.getItem('hiyori.v1')).items['word:録音・ろくおん']?.front,
  )
  assert.equal(result.reopenedOffline, '録音')
  assert.deepEqual(result.errors, [])
  result.passed = true
  console.log(result)
} finally {
  if (browser) await browser.close()
  if (server && server.exitCode === null && !server.killed) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  if (
    dirname(unpack) !== tmp ||
    realpathSync(unpack) !== unpack ||
    !/^local-check-[a-zA-Z0-9]{6}$/.test(basename(unpack))
  )
    throw Error('Invalid test folder')
  rmSync(unpack, { recursive: true, force: false, maxRetries: 3, retryDelay: 160 })
  result.disposed = !existsSync(unpack)
  writeFileSync('docs/rework/local.json', JSON.stringify(result, null, 2) + '\n')
}
