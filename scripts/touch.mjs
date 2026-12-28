/** Touch input in a mobile Chromium context, distinct from narrowing the desktop viewport. */
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
const folder = process.argv[2] || 'docs/evidence/touch'
mkdirSync(folder, { recursive: true })
const b = await chromium.launch()
const data = {
  release: createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex').slice(0, 16),
  started: new Date().toISOString(),
  mode: 'Chromium mobile touch emulation',
  browser: b.version(),
  samples: [],
  errors: [],
}
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198)
const quick = process.argv.includes('--rapid')
const sizes = [
  [390, 844, 3],
  [320, 740, 2],
]
const cases = quick ? Array.from({ length: 7 }, (_, i) => sizes[(i + 1) % 2]) : sizes
for (const [width, height, dpr] of cases) {
  const item = { width, height, dpr }
  const context = await b.newContext({
    baseURL,
    viewport: { width, height },
    deviceScaleFactor: dpr,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => data.errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') data.errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) data.errors.push(r.url())
  })
  await page.addInitScript(() => {
    window.inputs = []
    for (const kind of [
      'pointerdown',
      'pointerup',
      'pointercancel',
      'touchstart',
      'touchend',
      'click',
      'contextmenu',
    ]) {
      window.addEventListener(
        kind,
        (e) => {
          const element = e.target.closest?.('button')
          window.inputs.push({
            kind,
            at: Math.round(performance.now()),
            label: element?.getAttribute('aria-label') || e.target.tagName,
            source: e.isTrusted ? 'browser' : 'application',
          })
        },
        true,
      )
    }
  })
  const driver = await context.newCDPSession(page)
  const btn = (name) => page.getByRole('button', { name, exact: true }).first()
  const tap = (name) => btn(name).tap()
  async function draw(points) {
    for (const [i, { x, y }] of points.entries()) {
      assert.ok(x > 0 && x < width && y > 0 && y < height)
      await driver.send('Input.dispatchTouchEvent', {
        type: i === 0 ? 'touchStart' : 'touchMove',
        touchPoints: [{ id: 1, x, y, radiusX: 3, radiusY: 3, force: 0.63 }],
      })
    }
    await driver.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const shot = (name) =>
    page.screenshot({ path: folder + '/' + name + '-' + width + '.png', scale: 'css' })
  const check = () =>
    page.evaluate(() => {
      const root = document.documentElement
      return {
        touch: navigator.maxTouchPoints,
        width: innerWidth,
        overflow: root.scrollWidth - root.getBoundingClientRect().width,
        orientation: innerWidth > innerHeight ? 'landscape' : 'portrait',
      }
    })
  try {
    await page.goto('/')
    await page.locator('.status-dot.ready').waitFor({ timeout: 35000 })
    await context.setOffline(true)
    await page.reload()
    await page.locator('.map-paper').waitFor()
    item.initial = await check()
    assert.ok(item.initial.touch > 0)
    assert.equal(item.initial.overflow, 0)
    const terrain = page.locator('.terrain')
    const world = page.locator('.canvas-world')
    item.start = await world.boundingBox()
    await tap('放大地图')
    await tap('放大地图')
    item.zoom = await world.boundingBox()
    assert.ok(item.zoom.width > item.start.width * 1.2)
    const origin = await terrain.evaluate((el) => {
      const r = el.getBoundingClientRect()
      for (let i = 0; i < 16; i++) {
        const x = r.left + r.width * (0.55 + 0.05 * (i % 4)),
          y = r.top + r.height * (0.24 + 0.11 * Math.floor(i / 4))
        const hit = document.elementFromPoint(x, y)
        if (hit && el.contains(hit) && !hit.closest('button')) return { x, y }
      }
      throw Error('No free point for drag')
    })
    await draw(Array.from({ length: 16 }, (_, i) => ({ x: origin.x - i * 4, y: origin.y + i * 3 })))
    item.pan = await world.boundingBox()
    assert.ok(Math.abs(item.pan.x - item.zoom.x) > 25)
    await shot('panned')
    const resetStart = Date.now()
    if (quick) {
      const rect = await btn('适应窗口').boundingBox()
      await driver.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          {
            x: rect.x + rect.width / 2,
            y: rect.y + rect.height / 2,
            radiusX: 4,
            radiusY: 4,
            force: 0.55,
            id: 1,
          },
        ],
      })
      await page.waitForTimeout(64)
      await driver.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else await tap('适应窗口')
    await page.waitForFunction(
      (width) => document.querySelector('.canvas-world')?.getBoundingClientRect().width === width,
      item.start.width,
      { timeout: 900 },
    )
    item.resetMs = Date.now() - resetStart
    assert.equal((await world.boundingBox()).width, item.start.width)
    await page.waitForTimeout(370)
    item.events = await page.evaluate(() => window.inputs)
    item.activations = item.events.filter((e) => e.kind === 'click' && e.label === '适应窗口').length
    assert.equal(item.activations, 1)
    if (quick) {
      item.passed = true
      continue
    }
    await tap('五十音')
    await tap('动手写')
    const canvas = page.locator('canvas')
    await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const offsets = []
    const strokes = page.locator('[data-stroke]')
    assert.equal(await strokes.count(), 3)
    for (let i = 0; i < 3; i++) {
      const points = await strokes.nth(i).evaluate((path) =>
        Array.from({ length: 36 }, (_, j) => {
          const p = path
            .getPointAtLength((j * path.getTotalLength()) / 35)
            .matrixTransform(path.getScreenCTM())
          return { x: p.x, y: p.y }
        }),
      )
      offsets.push(await page.evaluate(() => scrollY))
      await draw(points)
      offsets.push(await page.evaluate(() => scrollY))
    }
    await page.getByText('描红完成', { exact: true }).waitFor()
    item.drawSteps = 3
    item.drawPageDrift = Math.max(...offsets) - Math.min(...offsets)
    assert.equal(item.drawPageDrift, 0)
    await shot('ink')
    await page.setViewportSize({ width: height, height: width })
    await page.getByText('描红完成', { exact: true }).waitFor()
    item.rotated = await check()
    assert.equal(item.rotated.overflow, 0)
    await page.setViewportSize({ width, height })
    await page.reload()
    await page.locator('.kana-page').waitFor()
    item.saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')).kanaLog['あ'])
    assert.ok(item.saved.includes('手写'))
    await page.goto('/#lesson/95/3')
    await page.locator('.reading [data-word="録音"]').first().tap()
    const card = page.locator('dialog .word-card').first()
    await card.getByRole('button', { name: '加入生词本', exact: true }).tap()
    await card.getByRole('button', { name: '已加入生词本' }).waitFor()
    item.read = await check()
    assert.equal(item.read.overflow, 0)
    await shot('dictionary')
    await tap('关闭')
    await tap('点亮全句')
    assert.equal(await page.locator('.parsed .lit').count(), 13)
    item.passed = true
  } catch (e) {
    item.error = String(e).slice(0, 530)
    await shot('interruption').catch(() => {})
  } finally {
    item.events ??= await page.evaluate(() => window.inputs)
    data.samples.push(item)
    await context.close()
    console.log(width, {
      passed: item.passed,
      reset: item.resetMs,
      actions: item.activations,
      error: item.error,
    })
  }
}
await b.close()
data.passed = data.samples.every((s) => s.passed) && !data.errors.length
writeFileSync(folder + '/result.json', JSON.stringify(data, null, 2) + '\n')
assert.ok(data.passed)
