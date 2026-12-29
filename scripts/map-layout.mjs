import { quietMedia } from './quiet-media.mjs'
/** Stress all stops, map widths, actual decoded pictures, offline fonts and Day 95 reading in two engines. */
import { chromium, firefox } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { createHash } from 'node:crypto'
const useFirefox = process.argv.includes('--firefox')
const folder =
  process.argv.slice(2).find((arg) => !arg.startsWith('--')) ||
  'docs/evidence/railway/' + (useFirefox ? 'gecko' : 'breakpoints')
mkdirSync(folder, { recursive: true })
mkdirSync('.scratch', { recursive: true })
const settings = {
  baseURL: 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198),
  viewport: { width: 1440, height: 960 },
  reducedMotion: 'reduce',
}
const ctx = useFirefox
  ? await firefox.launchPersistentContext(mkdtempSync('.scratch/firefox-map-'), {
      headless: true,
      ...settings,
    })
  : await (await chromium.launch()).newContext(settings)
await quietMedia(ctx)
const page = ctx.pages()[0] ?? (await ctx.newPage())
const browser = ctx.browser()
const widths = [
  320, 345, 360, 375, 400, 431, 460, 499, 520, 575, 600, 610, 655, 699, 700, 701, 760, 810, 840, 841, 880,
  944, 959, 960, 986, 1008, 1040, 1120, 1135, 1136, 1199, 1200, 1366, 1536, 1920,
]
const report = {
  release: createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex').slice(0, 16),
  browser: browser?.version(),
  engine: useFirefox ? 'Firefox' : 'Chromium',
  runs: [],
  errors: [],
  images: [],
  failures: [],
  measurements: 0,
  issues: 0,
}
page.on('requestfailed', (r) =>
  report.failures.push({ url: r.url(), what: r.failure(), hash: page.url() }),
)
page.on('response', (r) => {
  if (r.url().includes('/art/'))
    report.images.push({ item: r.url().split('/').at(-1), ok: r.ok(), day: page.url().split('#').pop() })
})
page.on('pageerror', (e) => report.errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') {
    report.errors.push(m.text())
    console.log('CONSOLE', page.url(), m.text())
  }
})
try {
  await page.addInitScript(() => {
    window.policy = []
    document.addEventListener('securitypolicyviolation', (e) => {
      window.policy.push([e.effectiveDirective, e.blockedURI])
    })
    const faults = []
    window.broken = faults
    addEventListener(
      'error',
      (e) => {
        if (e.target?.tagName === 'IMG') faults.push([e.target.src, location.hash])
      },
      true,
    )
  })
  await page.goto('/')
  await page.locator('.status-dot.ready').waitFor({ timeout: 40000 })
  report.client = await page.evaluate(async () => {
    await document.fonts.ready
    await document.querySelector('.landscape').decode()
    return {
      ua: navigator.userAgent,
      cache: await caches.keys(),
      fonts: [...document.fonts].map((x) => [x.family, x.status]),
      screen: document.querySelector('.landscape').naturalWidth,
    }
  })
  console.log('engine', JSON.stringify(report.client))
  await page.screenshot({ path: folder + '/desktop.png' })
  assert.deepEqual(await page.evaluate(() => window.policy), [])
  await ctx.setOffline(true)
  await page.reload()
  await page.locator('.map-paper').waitFor()
  await page.evaluate(() => document.fonts.ready)
  report.offline = await page.evaluate(() => !navigator.onLine)
  assert.ok(report.offline)
  for (const width of widths) {
    const height = width < 540 ? 804 : 1200
    await page.setViewportSize({ width, height })
    const samples = await page.evaluate(async () => {
      const next = () => new Promise((resolve) => requestAnimationFrame(resolve))
      await next()
      await next()
      await next()
      const selected = Array.from({ length: 100 }, (_, i) => i + 1)
      const results = []
      let lastSource = ''
      for (const n of selected) {
        location.hash = 'map/' + n
        for (let k = 0; k < 18; k++) {
          await next()
          if (Number(document.querySelector('.active-pin button')?.textContent) === n) break
        }
        const elements = Array.from(
          document.querySelectorAll('.pin,.pin-shiba,.boss-tag,.map-foot button'),
        )
        const problems = []
        const field = document.querySelector('.terrain').getBoundingClientRect()
        const image = document.querySelector('.landscape')
        const expectedName =
          n <= 15 ? 'kyushu' : n <= 35 ? 'kansai' : n <= 60 ? 'chubu' : n <= 85 ? 'kanto' : 'tokyo'
        const compact = document.querySelector('.compact-chart') !== null
        const source = image.getAttribute('src')
        let decode = null
        if (source !== lastSource) {
          // A reused <img> can still expose the previous decoded image while a replacement is pending.
          const begin = performance.now()
          const initial = {
            current: image.currentSrc.split('/').at(-1),
            complete: image.complete,
            size: image.naturalWidth,
          }
          const expected = new URL(source, location.href).href
          while ((!image.complete || image.currentSrc !== expected) && performance.now() - begin < 1500)
            await next()
          await image.decode()
          decode = {
            file: source,
            initial,
            current: image.currentSrc.split('/').at(-1),
            ms: Math.round(performance.now() - begin),
          }
          if (image.currentSrc !== expected || decode.ms > 1500)
            problems.push('image did not settle ' + source)
          lastSource = source
        }
        if (
          source !== '/art/' + expectedName + (compact ? '-square' : '') + '.webp' ||
          !image.complete ||
          image.naturalWidth !== (compact ? 1440 : 2160) ||
          image.naturalHeight !== (compact ? 1440 : 1200)
        )
          problems.push('wrong or unreadable map ' + source)
        const line = document.querySelector('.ticket-line')
        const example = line.querySelector('p[lang]')
        const ticket = line.parentElement
        const style = getComputedStyle(ticket)
        const unused =
          ticket.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight) -
          line.clientWidth
        if (unused > 1 || example.clientWidth < 170)
          problems.push('ticket line ' + example.clientWidth + 'px, unused ' + unused)
        const controls = [
          ...document.querySelectorAll(
            '.ticket-ordinal,.ticket-level,.ticket-head .ticket-stamp,.ticket-body h2,.ticket-goal,.ticket-line,.ticket-stats,.ticket-actions .row,.ticket-actions button',
          ),
        ]
          .map((el) => [el.className, el.getBoundingClientRect()])
          .filter(([, r]) => r.width > 0 && r.height > 0)
        for (const [idx, [a, r]] of controls.entries()) {
          for (const [b, q] of controls.slice(idx + 1)) {
            if (
              Math.min(r.bottom, q.bottom) > Math.max(r.top, q.top) + 0.75 &&
              Math.min(r.right, q.right) > Math.max(r.left, q.left) + 0.75
            )
              problems.push('ticket overlap ' + a + ' / ' + b)
          }
        }
        for (let i = 0; i < elements.length; i++) {
          const element = elements[i],
            a = element.getBoundingClientRect()
          if (!a.width || getComputedStyle(element).visibility === 'hidden')
            problems.push('hidden ' + element.className)
          if (
            element.closest('.terrain') &&
            (a.left < field.left - 0.5 ||
              a.right > field.right + 0.5 ||
              a.top < field.top - 0.5 ||
              a.bottom > field.bottom + 0.5)
          )
            problems.push('clipped ' + element.className)
          for (const el of elements.slice(i + 1)) {
            if (element.closest('.pin-wrap') && element.closest('.pin-wrap') === el.closest('.pin-wrap'))
              continue
            const b = el.getBoundingClientRect()
            const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left),
              dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
            if (dx > 0.5 && dy > 0.5) problems.push('overlap ' + element.className + ' / ' + el.className)
          }
        }
        if (Number(document.querySelector('.active-pin button').textContent) !== n)
          problems.push('wrong selection')
        for (const e of document.querySelectorAll(
          '.journey button,.ticket-stats,.ticket-line,.main-nav,.map-foot,.ticket-body h2',
        )) {
          if (e.offsetWidth && e.scrollWidth - e.clientWidth > 1)
            problems.push('width ' + e.className + ' ' + (e.scrollWidth - e.clientWidth))
        }
        if (
          document.documentElement.scrollWidth >
          document.documentElement.getBoundingClientRect().width + 0.51
        )
          problems.push('page overflow')
        results.push({ day: n, problems, decode })
      }
      return results
    })
    report.measurements += samples.length
    if ([320, 375, 840, 1366].includes(width)) {
      await page.locator('.landscape').evaluate((i) => i.decode())
      await page.screenshot({ path: folder + '/map-' + width + '.png' })
    }
    const issues = samples.filter((s) => s.problems.length)
    report.runs.push({
      width,
      days: samples.length,
      issues,
      loads: samples.map((s) => s.decode).filter(Boolean),
    })
    report.issues += issues.length
    if (issues.length) console.log(width, issues.length, issues[0])
    writeFileSync(folder + '/geometry.json', JSON.stringify(report, null, 2) + '\n')
  }
  report.broken = await page.evaluate(() => window.broken)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => (location.hash = 'lesson/95/3'))
  await page.locator('.passage.reading').waitFor()
  const toggle = page.getByRole('button', { name: /^注音/ }).first()
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
  const reading = page.locator('.passage.reading')
  await reading.scrollIntoViewIfNeeded()
  const kana = await reading.locator('rt:visible').count()
  assert.ok(kana > 10)
  await page.screenshot({ path: folder + '/ruby.png' })
  await toggle.click()
  assert.equal(await reading.locator('rt:visible').count(), 0)
  await page.getByRole('button', { name: '点亮全句' }).click()
  const marked = await page.locator('.parsed .lit').count()
  assert.equal(marked, 13)
  await page.locator('.breakdown').scrollIntoViewIfNeeded()
  await page.screenshot({ path: folder + '/long-sentence.png' })
  const flow = await page.evaluate(async () => {
    await document.fonts.ready
    return {
      width: document.documentElement.scrollWidth,
      inner: innerWidth,
      fonts: [...document.fonts].map((x) => [x.family, x.status]),
    }
  })
  report.language = { kana, marked, ...flow }
  assert.equal(flow.width, flow.inner)
  assert.ok(flow.fonts.every((f) => f[1] === 'loaded'))
  report.policy = await page.evaluate(() => window.policy)
  assert.deepEqual(report.policy, [])
  assert.deepEqual(report.broken, [])
  assert.deepEqual(report.failures, [])
  assert.ok(report.images.every((i) => i.ok))
  assert.deepEqual(report.errors, [])
  assert.equal(report.issues, 0)
  report.passed = true
  console.log('Geometry', widths.length, 'widths', report.measurements, 'checks')
} finally {
  writeFileSync(folder + '/geometry.json', JSON.stringify(report, null, 2) + '\n')
  await ctx.close()
  if (!useFirefox) await browser.close()
}
