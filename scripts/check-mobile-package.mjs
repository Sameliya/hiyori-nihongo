// Serve only the contents of the ZIP under a non-root scope, with no SPA
// rewrite rules. The checkout and its development server cannot supply files.
import { chromium, webkit, expect } from '@playwright/test'
import { quiet, quietMedia } from './quiet-media.mjs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { basename, extname } from 'node:path'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
assert(quiet, 'Use simulated media for the mobile package check')
const version = readFileSync('dist/sw.js', 'utf8').match(/^const version="hiyori-([a-f0-9]{16})"/)?.[1]
assert(version)
const zip = process.argv[2] || 'release/Hiyori-mobile-' + version + '.zip'
const bytes = readFileSync(zip)
const digest = createHash('sha256').update(bytes).digest('hex')
assert.equal(readFileSync(zip + '.sha256', 'utf8').trim(), digest + '  ' + basename(zip))
const files = unzipSync(bytes)
const decode = (key) => new TextDecoder().decode(files[key])
assert(decode('sw.js').startsWith('const version="hiyori-' + version + '"'))
const manifest = JSON.parse(decode('manifest.webmanifest'))
for (const k of ['id', 'start_url', 'scope']) assert.equal(manifest[k], './')
assert.equal(manifest.display, 'standalone')
const prefix = '/study/letters/'
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
}
const failures = []
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  const name = path === prefix ? 'index.html' : path.slice(prefix.length)
  if (!path.startsWith(prefix) || !Object.hasOwn(files, name)) {
    failures.push(path)
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, {
    'content-type': types[extname(name)] || 'application/octet-stream',
    'cache-control': 'no-cache',
    'content-length': files[name].byteLength,
  })
  res.end(files[name])
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + prefix
for (const { src } of manifest.icons) {
  const url = new URL(src, base)
  assert(url.href.startsWith(base))
  assert(files[url.pathname.slice(prefix.length)])
}
for (const shortcut of manifest.shortcuts) assert(new URL(shortcut.url, base).href.startsWith(base + '#'))
try {
  for (const [engine, width, height] of [
    [chromium, 390, 844],
    [webkit, 320, 568],
  ]) {
    const browser = await engine.launch(
      engine === chromium ? { args: ['--mute-audio', '--disable-audio-output'] } : {},
    )
    try {
      const ctx = await browser.newContext({
        isMobile: true,
        hasTouch: true,
        viewport: { width, height },
        locale: 'zh-CN',
        reducedMotion: 'reduce',
      })
      await quietMedia(ctx)
      const p = await ctx.newPage()
      p.setDefaultTimeout(12000)
      const sounds = new Set()
      p.on('pageerror', (e) => failures.push(e.message))
      p.on('request', (r) => {
        if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) failures.push(r.url())
        if (r.url().includes('/voice/sound-')) sounds.add(r.url())
      })
      const tap = (name) => p.getByRole('button', { name, exact: true }).tap()
      const open = async (route, selector) => {
        await p.goto(base + '#' + route)
        await p.locator(selector).first().waitFor()
        assert.equal(await p.evaluate(() => Reflect.get(window, '__hiyoriTestMedia')), 'simulated')
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
      }
      await open('journal', '.journal-photo img[src]')
      await expect(p.locator('.status-dot.ready')).toBeAttached()
      assert.equal(await p.evaluate(async () => (await navigator.serviceWorker.ready).scope), base)
      await tap('个人菜单')
      await tap('设置与 AI')
      const controls = p.locator('.travel-sounds')
      await controls.locator('summary').tap()
      await expect(controls.getByRole('button', { name: '关闭', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      assert.equal(sounds.size, 0)
      await controls.getByRole('button', { name: /保存旅途声音/ }).tap()
      await expect(controls.getByRole('button', { name: /旅途声音已存好/ })).toBeDisabled({
        timeout: 20000,
      })
      assert.equal(sounds.size, 8)
      await p.reload()
      await open('map/1', '.downloads.compact button')
      const save = p.locator('.downloads.compact button')
      await save.tap()
      await expect(save).toBeDisabled({ timeout: 40000 })
      await open('edition/society-01', '.ed-options')
      await open('edition/file-3', '.pair-sources')
      await p.waitForLoadState('networkidle')
      await open('postmap', '.archipelago img[src]')
      await open('exam/weekly', '.week-piece img[src]')
      await expect(p.locator('.week-piece img[src]')).toHaveCount(14)
      await p.locator('.week-piece').first().tap()
      await tap('保存本周试卷和录音')
      await expect(p.getByText('周测材料已存好')).toBeDisabled({ timeout: 20000 })
      await ctx.setOffline(true)
      await p.reload()
      await tap('自由练习')
      await p.locator('.question-card .answer').first().tap()
      await expect(p.locator('.answer[aria-pressed=true]')).toHaveCount(1)
      await p.reload()
      await expect(p.locator('.answer[aria-pressed=true]')).toHaveCount(1)
      await open('journal', '.journal-photo img[src]')
      await open('postmap', '.archipelago img[src]')
      await p.reload()
      await expect(p.locator('.archipelago img[src]')).toBeVisible()
      await expect(p.locator('.island-pin')).toHaveCount(7)
      await expect(p.locator('.postal-stop')).toHaveCount(2)
      await expect(p.locator('.postal-panel h2')).toContainText('九州')
      await open('exam/weekly', '.week-piece img[src]')
      await expect(p.locator('.week-piece').first()).toContainText('继续')
      await expect(p.locator('.week-piece img[src]')).toHaveCount(14)
      // A rapid confirmation must not start a second paper in the gap
      // between publication of the score and navigation to its receipt.
      await p.locator('.week-piece').first().tap()
      await expect(p.locator('.answer[aria-pressed=true]')).toHaveCount(1)
      await tap('交卷')
      await p.getByRole('button', { name: '确认交卷', exact: true }).click({ clickCount: 8, delay: 5 })
      await expect(p.getByTestId('score')).toBeVisible()
      await expect(p.locator('.pin-back')).toHaveCount(0)
      await tap('试卷与历史成绩')
      await expect(p.locator('button.exam-block')).toHaveCount(1)
      await p.reload()
      await expect(p.locator('button.exam-block')).toHaveCount(1)
      await open('adventure/1', '.platform-card[src]')
      await expect(p.locator('.ticket-grip')).toBeVisible()
      await tap('看日文')
      await expect(p.locator('.seat-options .decision').first()).toBeEnabled()
      await open('adventure/7', '.meal-tray')
      await tap('看日文')
      await tap('加一碗面')
      await tap('加一盘')
      await tap('端上桌')
      await expect(p.locator('.scene-outcome .good')).toBeVisible()
      await open('finale/15', '.region-photo[src]')
      await tap('看日文')
      await tap('去看便签')
      await expect(p.locator('.region-work')).toBeVisible()
      await open('edition/society-01', '.ed-options')
      await p.reload()
      await expect(p.locator('.ed-options button')).toHaveCount(4)
      await open('edition/file-3', '.pair-sources')
      await p.locator('.pair-switch button').last().tap()
      await expect(p.locator('[data-source="B"]')).toBeVisible()
      const paths = await p.evaluate(async () => {
        const data = await (await fetch('./licenses/kanjivg/strokes.json')).json()
        const note = await (await fetch('./licenses/kanjivg/NOTICE.txt')).text()
        return { glyphs: Object.keys(data).length, credit: note.includes('CC BY-SA 3.0') }
      })
      assert.deepEqual(paths, { glyphs: 153, credit: true })
      await open('finale/11', '.final-view img[src]')
      await tap('看日文')
      await tap('回到柜台')
      await expect(p.locator('.final-stock')).toBeVisible()
      await tap('个人菜单')
      await tap('设置与 AI')
      await controls.locator('summary').tap()
      await expect(controls.getByRole('button', { name: /旅途声音已存好/ })).toBeDisabled()
      await expect(controls.getByRole('button', { name: '关闭', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      assert.deepEqual(failures, [])
      console.log(
        engine.name(),
        width,
        height,
        'ZIP scope, service worker, silent sounds, main route, finales, map, pins, editorial, paired reading and credits offline, one receipt after 8 clicks',
      )
    } finally {
      await browser.close()
    }
  }
  console.log(
    JSON.stringify({
      version,
      scope: prefix,
      files: Object.keys(files).length,
      bytes: bytes.length,
      digest,
      failures,
    }),
  )
} finally {
  server.close()
}
