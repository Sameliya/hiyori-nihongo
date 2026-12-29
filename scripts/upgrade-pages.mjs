import { quietMedia } from './quiet-media.mjs'
// Old published commit -> rebuilt application at the same project subdirectory.
// Only local Git blobs and an isolated Chromium context are used.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { releaseFiles } from './release-files.mjs'
const previous = 'ed2d5ff94d6c7838d4049aed1f3fbfeba7cf7722'
const old = (...args) =>
  execFileSync('git', ['-C', 'sites/github-hiyori-nihongo', ...args], {
    maxBuffer: 18000000,
    windowsHide: true,
  })
const oldNames = new Set(old('ls-tree', '--name-only', '-r', previous).toString('utf8').split('\n'))
const newNames = new Set(releaseFiles('dist'))
const dir = '/hiyori-nihongo/'
const types = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.pack': 'application/octet-stream',
}
let changed = false
const errors = [],
  postUpgrade = []
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname,
    name = pathname.slice(dir.length) || 'index.html'
  if (!pathname.startsWith(dir) || !(changed ? newNames : oldNames).has(name)) {
    res.writeHead(404)
    res.end()
    errors.push('Not in release: ' + name)
    return
  }
  if (changed) postUpgrade.push(name)
  const body = changed ? readFileSync('dist/' + name) : old('show', previous + ':' + name)
  res.writeHead(200, {
    'Content-Type': types[extname(name)] || 'text/plain',
    'Cache-Control': 'no-cache',
    'Content-Length': body.length,
  })
  res.end(body)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const site = 'http://127.0.0.1:' + server.address().port + dir
const browser = await chromium.launch()
const result = { previous, subdirectory: dir, errors, passed: false }
try {
  const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } })
  await quietMedia(ctx)
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const click = async (name) => page.getByRole('button', { name, exact: true }).first().click()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(site + '#lesson/1/0')
  await click('加入生词本')
  await click('收藏语法')
  await click('学完新知，加入复习')
  await page.locator('.jp-input textarea').fill('わたしわりんです')
  await click('提交听写')
  await click('设置')
  await page.getByLabel('旅行者昵称').fill('回程验证')
  const previousModelOptions = page.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await previousModelOptions.isVisible()) await previousModelOptions.click()
  await page.getByLabel('Base URL').fill('https://hiyori-static.test/v1')
  await page.getByLabel('日常模型 Model').fill('local-e2e')
  await page.getByLabel('API Key').fill('static-migration-check')
  await click('保存设置')
  await expect(page.getByText(/已保存到此浏览器/)).toBeVisible()
  await click('关闭')
  await page.goto(site + '#exam/N4')
  await click('自由练习')
  await page.locator('.answer').first().click()
  await click('标记回看')
  await page.waitForFunction(
    async () =>
      !!navigator.serviceWorker.controller &&
      (await navigator.serviceWorker.ready).active?.state === 'activated',
  )
  await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.includes('pending.')))
  const snapshot = () => page.evaluate((key) => JSON.parse(localStorage.getItem('hiyori.v1:' + key)), dir)
  const first = await snapshot()
  assert.equal(first.name, '回程验证')
  assert(first.vault && first.mistakes && first.attempts.N4)
  assert(!JSON.stringify(first).includes('static-migration-check'))
  changed = true
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    const live = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Update did not activate')), 12000)
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          const worker = navigator.serviceWorker.controller
          function check() {
            if (worker.state === 'activated') {
              clearTimeout(timer)
              resolve('active')
            }
          }
          worker.addEventListener('statechange', check)
          check()
        },
        { once: true },
      )
    })
    await reg.update()
    return live
  })
  await page.reload()
  await expect(page.locator('.numbers .flagged')).toHaveCount(1)
  await expect(page.locator('.answer[aria-pressed="true"]')).toHaveCount(1)
  const next = await snapshot()
  assert.deepEqual(next, first)
  assert.equal(await page.evaluate(() => localStorage.getItem('hiyori.v1')), null)
  const migrated = await page.evaluate(async () => {
    const keys = await caches.keys()
    return (await (await caches.open(keys.find((k) => k.endsWith(':art')))).keys()).length
  })
  assert.equal(migrated, 11)
  let authenticated = false
  await page.route('https://hiyori-static.test/v1/chat/completions', (route) => {
    const req = route.request()
    if (req.method() === 'POST')
      authenticated = req.headers().authorization === 'Bearer static-migration-check'
    return route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type, authorization',
        'access-control-allow-methods': 'POST,OPTIONS',
      },
      json: { choices: [{ message: { content: 'OK' } }] },
    })
  })
  await click('设置')
  await page.getByLabel('旅行者昵称').waitFor()
  const modelOptions = page.locator('button[aria-controls="model-fields"][aria-expanded="false"]')
  if (await modelOptions.isVisible()) await modelOptions.click()
  await expect(page.getByRole('group', { name: '浏览器直连预设' }).locator('button')).toHaveCount(4)
  await click('测试连接')
  await expect(page.locator('dialog')).toContainText('连接成功')
  assert(authenticated)
  const templates = []
  for (const name of ['OpenAI', 'DeepSeek', 'Gemini', 'OpenRouter']) {
    await click(name)
    const url = await page.getByLabel('服务地址').inputValue()
    const model = await page.getByLabel('日常模型').inputValue()
    assert(model && url.startsWith('https://'))
    templates.push({ name, url, model })
  }
  await click('关闭')
  await page.goto(site + '#map')
  await page.locator('.landscape[src]').waitFor()
  assert(
    !postUpgrade.some((p) => p.startsWith('voice/') || p.startsWith('art/') || p.includes('__hiyori/')),
  )
  Object.assign(result, {
    activeExam: next.attempts.N4.id,
    fieldsMatched: Object.keys(first),
    items: Object.keys(next.items).length,
    mistakes: Object.keys(next.mistakes).length,
    cards: Object.keys(next.cards).length,
    oldKeyDecryptedByNewBuild: authenticated,
    directPresets: templates,
    retainedArtwork: migrated,
    networkAfterSwitch: postUpgrade,
  })
  assert.equal(errors.length, 0, errors.join('\n'))
  result.passed = true
  console.log({
    previous,
    installed: next.attempts.N4.id,
    authenticated,
    artwork: migrated,
    mediaGETs: postUpgrade.filter((p) => p.startsWith('voice/') || p.startsWith('art/')).length,
    templates: templates.length,
    errors,
  })
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
  writeFileSync('docs/rework/pages-migration.json', JSON.stringify(result, null, 2) + '\n')
}
