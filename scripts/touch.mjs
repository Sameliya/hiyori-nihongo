import { quietMedia } from './quiet-media.mjs'
/** Touch input in a mobile Chromium context, distinct from narrowing the desktop viewport. */
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
const folder = process.argv[2] || 'docs/evidence/touch'
mkdirSync(folder, { recursive: true })
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198)
const worker = await fetch(baseURL + '/sw.js')
assert.equal(worker.status, 200)
const script = await worker.text()
const b = await chromium.launch()
const data = {
  release: createHash('sha256').update(script).digest('hex').slice(0, 16),
  version: script.match(/hiyori-[0-9a-f]{16}/)?.[0],
  started: new Date().toISOString(),
  mode: 'Chromium mobile touch emulation',
  browser: b.version(),
  samples: [],
  errors: [],
}
const quick = process.argv.includes('--rapid')
// Independent expectations for an empty passport. Labels on the artwork may be abbreviated.
const regions = [
  ['冲绳', [12]],
  ['近畿与濑户内海', [16, 22, 29, 36, 40]],
  ['中部', [43, 50, 57]],
  ['关东', [61, 82, 86, 92]],
  ['青森', [71]],
  ['北海道', [78]],
  ['九州', [1, 8]],
]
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
  context.setDefaultTimeout(6000)
  context.on('page', (p) => {
    p.on('pageerror', (e) => data.errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') data.errors.push([m.text(), m.location().url])
    })
    p.on('response', (r) => {
      if (r.status() >= 400) data.errors.push([r.status(), r.url()])
    })
  })
  await quietMedia(context)
  await context.addInitScript(() => {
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
  let page = await context.newPage()
  let driver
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
  async function pinch(box, from, to) {
    for (let i = 0; i <= 8; i++) {
      const radius = from + ((to - from) * i) / 8
      await driver.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [-1, 1].map((side, j) => ({
          id: j + 1,
          x: box.x + box.width * (0.5 + side * radius),
          y: box.y + box.height * 0.39,
          radiusX: 3,
          radiusY: 3,
          force: 0.62,
        })),
      })
    }
    await driver.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await page.evaluate(() => visualViewport.scale), 1, '双指缩放不应改变整页比例')
  }
  const shot = (name) =>
    page.screenshot({
      path: folder + '/' + name + '-' + width + '.jpg',
      type: 'jpeg',
      quality: 52,
      scale: 'css',
    })
  const decoded = async (selector) => {
    const img = page.locator(selector + '[src]').first()
    await img.waitFor()
    await img.evaluate((el) => el.decode())
  }
  const check = () =>
    page.evaluate(() => {
      const root = document.documentElement
      return {
        touch: navigator.maxTouchPoints,
        online: navigator.onLine,
        angle: screen.orientation.angle,
        width: innerWidth,
        overflow: root.scrollWidth - root.getBoundingClientRect().width,
        orientation: innerWidth > innerHeight ? 'landscape' : 'portrait',
      }
    })
  async function checkRegions() {
    item.regions = []
    const map = page.locator('.archipelago')
    const panel = page.locator('.postal-panel')
    for (const [area, days] of regions) {
      await decoded('.archipelago img')
      await map.evaluate(async (el) => {
        await document.fonts.ready
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
      })
      const pinName = area === '近畿与濑户内海' ? '西日本（近畿与濑户内海）' : area
      const pin = map.getByRole('button', { name: pinName + '，已回信 0/' + days.length, exact: true })
      await pin.tap()
      await panel
        .getByRole('heading', { name: area + '（' + days.length + ' 封信）', exact: true })
        .waitFor()
      assert.equal(await pin.getAttribute('aria-pressed'), 'true')
      assert.equal(await map.locator('button[aria-pressed=true]').count(), 1)
      const routes = panel.locator('.postal-actions button:last-child')
      const stations = (await routes.allTextContents()).map((s) =>
        Number(s.match(/第\s*(\d+)\s*站/)?.[1]),
      )
      assert.deepEqual(stations, days, area + ' 的来信和委托不一致')
      // Selecting a pin raises its z-index. Recheck all seven hit boxes, not just its center.
      const collisions = await map.evaluate(async (el) => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
        const pins = [...el.querySelectorAll('button')]
        const issues = []
        if (pins.length !== 7) issues.push('地区数 ' + pins.length)
        for (const target of pins) {
          const rect = target.getBoundingClientRect()
          const label = target.innerText
          if (rect.width < 44 || rect.height < 44) issues.push(label + ' 触控区过小')
          for (const part of [target, target.querySelector('span'), target.querySelector('i, svg')]) {
            const r = part.getBoundingClientRect()
            for (const x of [r.left + 2, r.left + r.width / 2, r.right - 2])
              for (const y of [r.top + 2, r.top + r.height / 2, r.bottom - 2]) {
                const hit = document.elementFromPoint(x, y)?.closest('button')
                if (hit !== target) issues.push([label, Math.round(x), Math.round(y), hit?.innerText])
              }
          }
        }
        return issues
      })
      if (collisions.length) data.errors.push({ width, area, collisions })
      if (area === '近畿与濑户内海') await shot('postmap')
      const opened = []
      for (const day of days.toReversed()) {
        const station = '第 ' + String(day).padStart(2, '0') + ' 站'
        const target = panel.locator('.postal-stop[data-day="' + day + '"]')
        const title = (await target.locator('.postal-course b').innerText()).replace(
          /^第\s*\d+\s*站\s+/,
          '',
        )
        await routes.filter({ hasText: station }).tap()
        await page.waitForURL('**/#adventure/' + day)
        const heading = page.locator('.scene-sheet h1')
        await heading.waitFor()
        assert.equal((await heading.innerText()).trim(), title.trim())
        assert.ok((await page.locator('.scene-sheet > .row').first().innerText()).includes(station))
        assert.equal((await check()).overflow, 0)
        opened.push({ day, mission: await heading.innerText() })
        await tap('路线')
        await pin.waitFor()
        await routes.first().waitFor()
        assert.ok((await routes.first().innerText()).includes(station))
        assert.equal(await pin.getAttribute('aria-pressed'), 'true')
      }
      item.regions.push({ area, stations, opened, collisions })
    }
  }
  try {
    await page.goto('/')
    await page.locator('.status-dot.ready').waitFor({ timeout: 35000 })
    await page.locator('main.journal').waitFor()
    if (quick) {
      await tap('路线')
      await tap('课程线')
      await decoded('.canvas-world img.landscape')
    } else {
      await tap('更多')
      await page.getByRole('button', { name: /离线课件/ }).tap()
      await page.getByLabel('下载范围').selectOption('-2')
      await tap('下载文字课件')
      await btn('文字课件已存好').waitFor({ timeout: 35000 })
    }
    await context.setOffline(true)
    await page.waitForFunction(() => !navigator.onLine)
    await page.close()
    page = await context.newPage()
    driver = await context.newCDPSession(page)
    const entry = await page.goto(quick ? '/#map/1' : '/')
    assert.ok(entry?.fromServiceWorker(), '离线重开时未从 Service Worker 取得入口')
    // Chromium can reset the renderer's online signal on the first navigation of a fresh tab,
    // even though the context is still disconnected. Reapply the transport setting to this target.
    await driver.send('Network.enable')
    await driver.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    })
    await page.waitForFunction(() => !navigator.onLine)
    await page.locator(quick ? '.map-paper' : 'main.journal').waitFor()
    item.initial = await check()
    assert.ok(item.initial.touch > 0)
    assert.equal(item.initial.online, false)
    assert.equal(item.initial.overflow, 0)
    if (!quick) {
      await tap('路线')
      await checkRegions()
      await tap('课程线')
    }
    await decoded('.canvas-world img.landscape')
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
    // Exercise the map's two-finger path too. The browser page itself must not zoom.
    const box = await terrain.boundingBox()
    await pinch(box, 0.15, 0.26)
    item.pinchZoom = (await world.boundingBox()).width / item.start.width
    assert.ok(item.pinchZoom > 1.5)
    await pinch(box, 0.27, 0.15)
    await page.waitForFunction(
      (w) => document.querySelector('.canvas-world').getBoundingClientRect().width === w,
      item.start.width,
    )
    await tap('更多')
    await page.locator('[aria-controls="tools-study"]').tap()
    await page
      .locator('#tools-study')
      .getByRole('button', { name: /五十音/ })
      .tap()
    await tap('练习手写')
    const canvas = page.getByLabel('あ 手写描红板')
    await canvas.waitFor()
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
    item.rotation = []
    for (const [angle, type] of [
      [90, 'landscapePrimary'],
      [180, 'portraitSecondary'],
      [270, 'landscapeSecondary'],
      [0, 'portraitPrimary'],
    ]) {
      const sideways = angle % 180 !== 0
      const w = sideways ? height : width
      const h = sideways ? width : height
      await driver.send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        screenWidth: w,
        screenHeight: h,
        mobile: true,
        deviceScaleFactor: dpr,
        screenOrientation: { type, angle },
      })
      await page.waitForFunction(
        ([x, y, a]) => innerWidth === x && innerHeight === y && screen.orientation.angle === a,
        [w, h, angle],
      )
      await page.getByText('描红完成', { exact: true }).waitFor()
      const turned = await check()
      assert.equal(turned.overflow, 0)
      assert.equal(turned.orientation, sideways ? 'landscape' : 'portrait')
      item.rotation.push(turned)
    }
    item.rotated = item.rotation[0]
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
    const fragments = page.locator('.parsed .fragment')
    await fragments.first().waitFor()
    item.fragments = await fragments.count()
    assert.equal(item.fragments, 13)
    for (const fragment of await fragments.all()) {
      await fragment.tap()
      assert.equal(await fragment.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.locator('.parsed .fragment.lit').count(), 1)
      await page.locator('.parsed .fragment-note').waitFor()
    }
    await tap('主干自测')
    const options = page.locator('.parsed-test button')
    await options.filter({ hasNotText: 'からではない' }).first().tap()
    await page.locator('.clause-test .feedback.warn').waitFor()
    await tap('复习')
    const back = page.locator('.today-nav').getByRole('button', { name: '今日清单', exact: true })
    const errors = page.locator('.today-tools').getByRole('button', { name: /^错题本/ })
    await back.or(errors).first().waitFor()
    if (await back.isVisible()) await back.tap()
    await errors.first().tap()
    const dialog = page.getByRole('dialog')
    await dialog.locator('.error-item').filter({ hasText: '哪一段收束了主句的判断' }).tap()
    await dialog.locator('button.answer').filter({ hasText: 'からではない' }).tap()
    await dialog.getByText(/已订正，约 1 分钟后复习。/).waitFor()
    await shot('corrected')
    await page.reload()
    await page.locator('.status-dot.ready').waitFor()
    item.corrected = await page.evaluate(
      () => JSON.parse(localStorage.getItem('hiyori.v1')).mistakes['clause:95']?.solved,
    )
    assert.equal(item.corrected, true)
    assert.equal((await check()).online, false)
    item.passed = true
  } catch (e) {
    item.error = String(e.stack || e).slice(0, 720)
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
if (data.errors.length) console.error(data.errors.slice(0, 6))
writeFileSync(folder + '/result.json', JSON.stringify(data, null, 2) + '\n')
assert.ok(data.passed)
