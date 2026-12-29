// Supplemental mobile check for text over the textured paper. Unlike a CSS
// color comparison it samples the rendered background behind actual text.
// In-memory pixels only. Does not change production styles or proof images.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openRoute, phoneRoutes } from './screens.mjs'
import { quiet, quietMedia } from './quiet-media.mjs'
assert(quiet, 'Simulated media required')
const base = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5196) + '/'
const root = process.argv[2] || 'docs/rework/contrast'
mkdirSync(root, { recursive: true })
const routes = [
  ['journal', '.journal-photo img[src]', 'journal'],
  ...phoneRoutes,
  ['map', '.start-lesson', 'railmap'],
  ['kana', '.kana-work', 'kana'],
  ['lesson/1/0', '.grammar-block', 'day1'],
  ['lesson/95/3', '.reading .japanese', 'reading'],
  ['lesson/45/1', '.jp-input textarea', 'dictation'],
  ['lesson/62/4', '.writing-tabs', 'writing'],
  ['practice', '.practice-grid', 'practice'],
  ['sound-laws', '.sound-card', 'sound-laws'],
  ['contrast', '.compare-card', 'contrast'],
  ['exam', '.exam-row', 'exam'],
  ['review', '.review .paper', 'review'],
]
// Record text bounds before suppressing the glyph paint for one screenshot.
function visibleText() {
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const runs = [],
    range = document.createRange()
  while (nodes.nextNode()) {
    const node = nodes.currentNode,
      el = node.parentElement
    const text = node.textContent?.trim()
    if (
      !el ||
      !text ||
      el.closest('script,style,noscript,option,button:disabled,[aria-hidden=true],.visually-hidden')
    )
      continue
    const style = getComputedStyle(el)
    if (style.visibility !== 'visible' || style.display === 'none') continue
    const color = style.webkitTextFillColor || style.color
    if (!color.startsWith('rgb')) continue
    const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number)
    let alpha = a
    for (let root = el; root; root = root.parentElement) alpha *= Number(getComputedStyle(root).opacity)
    if (alpha < 0.05) continue
    const font = parseFloat(style.fontSize),
      threshold = font >= 24 || (font >= 18.666 && Number(style.fontWeight) >= 700) ? 3 : 4.5
    range.selectNodeContents(node)
    for (const c of range.getClientRects()) {
      if (
        c.width < 2 ||
        c.height < 2 ||
        c.left >= innerWidth ||
        c.right <= 0 ||
        c.top >= innerHeight ||
        c.bottom <= 0
      )
        continue
      const points = []
      for (const h of [0.33, 0.57, 0.74])
        for (const w of [0.16, 0.35, 0.5, 0.65, 0.84]) {
          const x = Math.floor(c.left + w * c.width),
            y = Math.floor(c.top + h * c.height)
          if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) continue
          const hit = document.elementFromPoint(x, y)
          if (hit === el || (style.pointerEvents === 'none' && hit?.contains(el))) points.push([x, y])
        }
      if (points.length >= 4)
        runs.push({
          name: el.tagName + '.' + el.className,
          parent: el.parentElement?.className,
          text: text.slice(0, 30),
          font,
          threshold,
          fg: [r, g, b],
          alpha,
          points,
        })
    }
  }
  return runs
}
async function contrast({ data, runs }) {
  const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' })
  const image = await createImageBitmap(blob),
    canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  image.close()
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  function lum(rgb) {
    const values = rgb
      .map((v) => v / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722
  }
  return runs.map(({ points, ...run }) => {
    const samples = points
      .map(([x, y]) => {
        const n = (x + y * canvas.width) * 4
        const bg = Array.from(pixels.slice(n, n + 3))
        const paint = run.fg.map((v, i) => v * run.alpha + bg[i] * (1 - run.alpha))
        const a = lum(bg),
          b = lum(paint)
        return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), bg, x, y }
      })
      .sort((a, b) => a.ratio - b.ratio)
    const mid = samples[Math.floor(samples.length / 2)]
    return { ...run, ...mid, low: samples[0].ratio }
  })
}
async function measure(page) {
  const runs = await page.evaluate(visibleText)
  const data = await page.screenshot({
    type: 'png',
    scale: 'css',
    animations: 'disabled',
    style:
      '*,*::before,*::after{-webkit-text-fill-color:transparent!important;-webkit-text-stroke-color:transparent!important;text-shadow:none!important;caret-color:transparent!important} ',
  })
  return page.evaluate(contrast, { data: data.toString('base64'), runs })
}
const observations = []
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-audio-output'] })
try {
  for (const [width, height] of [
    [390, 844],
    [320, 568],
  ]) {
    const ctx = await browser.newContext({
      isMobile: true,
      hasTouch: true,
      viewport: { width, height },
      locale: 'zh-CN',
      reducedMotion: 'reduce',
      deviceScaleFactor: 1,
    })
    await quietMedia(ctx)
    const page = await ctx.newPage()
    page.setDefaultTimeout(12000)
    // A known failing sample and a passing one exercise the full pixel path.
    await page.setContent(
      '<meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:white"><p style="color:#eee">浅灰字</p><p style="color:black">黑字</p></body>',
    )
    const probes = await measure(page)
    assert.equal(probes.length, 2)
    assert(probes[0].ratio > 1.1 && probes[0].ratio < 1.2)
    assert(Math.abs(probes[1].ratio - 21) < 0.01)
    for (const [route, selector, label] of routes) {
      await openRoute(page, base, route, selector)
      const tall = await page.evaluate(() => document.documentElement.scrollHeight > 1.2 * innerHeight)
      for (const position of tall ? ['start', 'end'] : ['start']) {
        await page.evaluate(async (position) => {
          scrollTo({ top: position === 'start' ? 0 : document.body.scrollHeight, behavior: 'instant' })
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        }, position)
        const items = await measure(page)
        assert(
          items.length > 0 && items.every((v) => Number.isFinite(v.low) && Number.isFinite(v.ratio)),
          route,
        )
        const risks = items.filter((v) => v.low < v.threshold)
        observations.push({
          width,
          height,
          route,
          label,
          position,
          count: items.length,
          minimum: Math.min(...items.map((v) => v.low)),
          minimumNormal: Math.min(...items.filter((v) => v.threshold === 4.5).map((v) => v.low)),
          risks,
        })
      }
    }
    await ctx.close()
    writeFileSync(join(root, 'contrast.json'), JSON.stringify(observations, null, 2) + '\n')
    console.log(width, 'viewports', observations.filter((row) => row.width === width).length)
  }
} finally {
  await browser.close()
}
const hits = observations.flatMap((r) => r.risks)
console.log(
  'text runs',
  observations.reduce((n, v) => n + v.count, 0),
  'to inspect',
  hits.length,
)
if (hits.length) process.exitCode = 1
